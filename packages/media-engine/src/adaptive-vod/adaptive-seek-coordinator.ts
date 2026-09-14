/**
 * Universal Media Engine (VME) - Adaptive Seek Coordinator (V3.2 Stage 4D)
 * Platform-neutral VOD seek orchestrator delegating timeline resolution strictly to V2.8 SegmentIndex
 * and segment delivery/prefetch invalidation strictly to V3.1 SegmentDeliveryRuntime.
 * Enforces monotonic generation safety, latest-seek-wins, and clean playing/paused restoration.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { SegmentIndex } from '../streaming/segment-index.js';
import type { SegmentDeliveryRuntime } from '../vod-runtime/segment-delivery-runtime.js';
import { AdaptiveVodStateMachine } from './adaptive-vod-state-machine.js';
import type {
  AdaptivePlaybackPort,
  AdaptiveVodState,
  GenerationToken,
} from './adaptive-vod-types.js';
import { AdaptiveVodPolicyValidator, type AdaptiveVodPolicy } from './adaptive-vod-policy.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';
import { AdaptiveVodEventEmitter } from './adaptive-vod-events.js';
import { AdaptiveVodTelemetryCollector } from './adaptive-vod-telemetry.js';

export type SeekOrchestrationOutcome =
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'STALE'
  | 'REJECTED'
  | 'NO_OP';

export interface SeekOrchestrationInput {
  readonly targetTimeSeconds: number;
  readonly reason?: string | undefined;
  readonly segmentIndex?: SegmentIndex | undefined;
}

export interface SeekOrchestrationResult {
  readonly outcome: SeekOrchestrationOutcome;
  readonly targetTimeSeconds: number;
  readonly actualTimeSeconds: number;
  readonly targetSegmentSequence?: number | undefined;
  readonly seekDurationMs: number;
  readonly previousState: AdaptiveVodState;
  readonly restoredState: AdaptiveVodState;
  readonly generation: GenerationToken;
  readonly cancelledPrefetchCount?: number | undefined;
  readonly error?: string | undefined;
}

export interface AdaptiveSeekCoordinatorOptions {
  readonly stateMachine: AdaptiveVodStateMachine;
  readonly playbackPort: AdaptivePlaybackPort;
  readonly deliveryRuntime: SegmentDeliveryRuntime;
  readonly segmentIndex: SegmentIndex;
  readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
  readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
  readonly events?: AdaptiveVodEventEmitter | undefined;
}

export class AdaptiveSeekCoordinator {
  private readonly _stateMachine: AdaptiveVodStateMachine;
  private readonly _playbackPort: AdaptivePlaybackPort;
  private readonly _deliveryRuntime: SegmentDeliveryRuntime;
  private readonly _segmentIndex: SegmentIndex;
  private readonly _policy: AdaptiveVodPolicy;
  private readonly _telemetry?: AdaptiveVodTelemetryCollector | undefined;
  private readonly _events?: AdaptiveVodEventEmitter | undefined;

  private _isSeeking = false;
  private _isDisposed = false;

  constructor(options: AdaptiveSeekCoordinatorOptions) {
    if (
      !options ||
      !options.stateMachine ||
      !options.playbackPort ||
      !options.deliveryRuntime ||
      !options.segmentIndex
    ) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message:
          'AdaptiveSeekCoordinator requires stateMachine, playbackPort, deliveryRuntime, and segmentIndex.',
      });
    }

    this._stateMachine = options.stateMachine;
    this._playbackPort = options.playbackPort;
    this._deliveryRuntime = options.deliveryRuntime;
    this._segmentIndex = options.segmentIndex;
    this._policy = AdaptiveVodPolicyValidator.create(options.policy);
    this._telemetry = options.telemetry;
    this._events = options.events;
  }

  get policy(): AdaptiveVodPolicy {
    return this._policy;
  }

  get isSeeking(): boolean {
    return this._isSeeking;
  }


  get isDisposed(): boolean {
    return this._isDisposed || this._stateMachine.isDisposed;
  }

  get segmentIndex(): SegmentIndex {
    return this._segmentIndex;
  }

  get deliveryRuntime(): SegmentDeliveryRuntime {
    return this._deliveryRuntime;
  }

  /**
   * Orchestrates a seek operation to the requested target time.
   */
  async seek(input: SeekOrchestrationInput | number): Promise<SeekOrchestrationResult> {
    this.assertNotDisposed('seek');

    const startTime = Date.now();
    const targetTimeSeconds = typeof input === 'number' ? input : input.targetTimeSeconds;
    const reason = (typeof input === 'object' && input.reason) ? input.reason : `Seek to ${targetTimeSeconds}s`;
    const effectiveSegmentIndex = (typeof input === 'object' && input.segmentIndex) ? input.segmentIndex : this._segmentIndex;

    const previousState = this._stateMachine.state;
    const previousTimeSeconds = this._playbackPort.getCurrentTime();
    const wasPaused = this._playbackPort.isPaused() || previousState === 'PAUSED';

    // 1. Validation: target time must be finite and non-negative
    if (!Number.isFinite(targetTimeSeconds) || targetTimeSeconds < 0) {
      const errorMsg = `Invalid seek target time: ${targetTimeSeconds}. Must be finite and >= 0.`;
      const latencyMs = Math.max(1, Date.now() - startTime);
      return Object.freeze({
        outcome: 'FAILED',
        targetTimeSeconds,
        actualTimeSeconds: previousTimeSeconds,
        seekDurationMs: latencyMs,
        previousState,
        restoredState: previousState,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SEEK' as const,
          initiatedAt: startTime,
        },
        error: errorMsg,
      });
    }

    // Check duration boundary if segment index has segments
    const totalDuration = effectiveSegmentIndex.totalDurationSeconds;
    if (totalDuration > 0 && targetTimeSeconds > totalDuration) {
      const errorMsg = `Seek target time ${targetTimeSeconds}s exceeds total duration ${totalDuration}s.`;
      const latencyMs = Math.max(1, Date.now() - startTime);
      return Object.freeze({
        outcome: 'FAILED',
        targetTimeSeconds,
        actualTimeSeconds: previousTimeSeconds,
        seekDurationMs: latencyMs,
        previousState,
        restoredState: previousState,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SEEK' as const,
          initiatedAt: startTime,
        },
        error: errorMsg,
      });
    }

    // 2. State Machine Compatibility: State must permit seek
    const validSeekSourceStates: ReadonlySet<AdaptiveVodState> = new Set([
      'READY',
      'PLAYING',
      'PAUSED',
      'EVALUATING_SELECTION',
      'SWITCHING',
      'SEEKING',
    ]);

    if (!validSeekSourceStates.has(previousState)) {
      const errorMsg = `State '${previousState}' does not permit seek operation.`;
      const latencyMs = Math.max(1, Date.now() - startTime);
      return Object.freeze({
        outcome: 'REJECTED',
        targetTimeSeconds,
        actualTimeSeconds: previousTimeSeconds,
        seekDurationMs: latencyMs,
        previousState,
        restoredState: previousState,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SEEK' as const,
          initiatedAt: startTime,
        },
        error: errorMsg,
      });
    }

    this._isSeeking = true;

    // 3. Begin Monotonic SEEK Generation Operation
    const token = this._stateMachine.beginOperation('SEEK', reason);

    let wasTransitionedToSeeking = false;

    try {
      // 4. Guarded Transition: -> SEEKING
      if (this._stateMachine.state !== 'SEEKING') {
        this._stateMachine.transition('SEEKING', reason);
        wasTransitionedToSeeking = true;
        this._telemetry?.record({
          type: 'STATE_CHANGED',
          from: previousState,
          to: 'SEEKING',
          generation: token.epoch,
          reason,
          timestamp: Date.now(),
        });
      }

      this._telemetry?.record({
        type: 'SEEK_STARTED',
        targetTimeSeconds,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      this._events?.emit('seekstarted', {
        sessionId: this._stateMachine.sessionId,
        targetTimeSeconds,
        previousTimeSeconds,
        generation: token,
        timestamp: Date.now(),
      });

      // Check generation before V3.1 delivery runtime seek
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale before delivery runtime seek', token, startTime, targetTimeSeconds, previousState);
      }

      // 5. Delegate Target Resolution & Segment Delivery to V3.1 SegmentDeliveryRuntime
      const seekResult = await this._deliveryRuntime.seek(targetTimeSeconds);

      // Check generation after segment delivery
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale after segment delivery', token, startTime, targetTimeSeconds, previousState);
      }

      if (seekResult.status === 'FAILED') {
        this.restoreStateAfterSeek(previousState, wasPaused, token);
        this._isSeeking = false;
        this._telemetry?.record({
          type: 'SEEK_FAILED',
          reason: seekResult.error ?? 'Delivery runtime seek failed',
          generation: token.epoch,
          timestamp: Date.now(),
        });

        return Object.freeze({
          outcome: 'FAILED',
          targetTimeSeconds,
          actualTimeSeconds: this._playbackPort.getCurrentTime(),
          seekDurationMs: Math.max(1, Date.now() - startTime),
          previousState,
          restoredState: this._stateMachine.state,
          generation: token,
          cancelledPrefetchCount: seekResult.cancelledPrefetchCount,
          error: seekResult.error,
        });
      }

      // Append target segment to playback port if delivered
      if (seekResult.targetSegment) {
        const segData = (seekResult as any).data;
        if (segData instanceof Uint8Array) {
          await this._playbackPort.appendSegment(segData, seekResult.targetSegment.sequenceNumber);
        }
      }

      // 6. Playback Port Positioning
      await this._playbackPort.seek(targetTimeSeconds);

      // Check generation after playback port seek
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale after playback port seek', token, startTime, targetTimeSeconds, previousState);
      }

      // 7. Transition: SEEKING -> BUFFERING_STARTUP -> READY
      if (this._stateMachine.canTransition('BUFFERING_STARTUP')) {
        this._stateMachine.transition('BUFFERING_STARTUP', 'Buffering after seek');
        this._telemetry?.record({
          type: 'STATE_CHANGED',
          from: 'SEEKING',
          to: 'BUFFERING_STARTUP',
          generation: token.epoch,
          reason: 'Buffering after seek',
          timestamp: Date.now(),
        });
      }

      if (this._stateMachine.canTransition('READY')) {
        this._stateMachine.transition('READY', 'Ready after seek buffer primed');
        this._telemetry?.record({
          type: 'STATE_CHANGED',
          from: 'BUFFERING_STARTUP',
          to: 'READY',
          generation: token.epoch,
          reason: 'Ready after seek buffer primed',
          timestamp: Date.now(),
        });
      }

      // 8. Restore Playback State (PLAYING or PAUSED)
      let restoredState: AdaptiveVodState = 'READY';
      if (wasPaused) {
        if (this._stateMachine.canTransition('PAUSED')) {
          this._stateMachine.transition('PAUSED', 'Restoring paused state after seek');
          restoredState = 'PAUSED';
          await this._playbackPort.pause();
        }
      } else {
        if (this._stateMachine.canTransition('PLAYING')) {
          this._stateMachine.transition('PLAYING', 'Restoring playing state after seek');
          restoredState = 'PLAYING';
          await this._playbackPort.play();
        }
      }

      // Check generation before final completion commit
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale before seek completion commit', token, startTime, targetTimeSeconds, previousState);
      }

      const seekDurationMs = Math.max(1, Date.now() - startTime);
      const actualTimeSeconds = this._playbackPort.getCurrentTime();

      this._telemetry?.record({
        type: 'SEEK_COMPLETED',
        targetTimeSeconds,
        durationMs: seekDurationMs,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      this._events?.emit('seekcompleted', {
        sessionId: this._stateMachine.sessionId,
        targetTimeSeconds,
        durationMs: seekDurationMs,
        generation: token,
        timestamp: Date.now(),
      });

      this._isSeeking = false;

      return Object.freeze({
        outcome: 'COMPLETED',
        targetTimeSeconds,
        actualTimeSeconds,
        targetSegmentSequence: seekResult.targetSegmentSequence,
        seekDurationMs,
        previousState,
        restoredState,
        generation: token,
        cancelledPrefetchCount: seekResult.cancelledPrefetchCount,
      });
    } catch (err) {
      this._isSeeking = false;

      // Restore safe state if caught during seek
      if (wasTransitionedToSeeking && this._stateMachine.state === 'SEEKING') {
        this.restoreStateAfterSeek(previousState, wasPaused, token);
      }

      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale during exception', token, startTime, targetTimeSeconds, previousState);
      }

      const errMsg = err instanceof Error ? err.message : String(err);
      this._telemetry?.record({
        type: 'SEEK_FAILED',
        reason: errMsg,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      return Object.freeze({
        outcome: 'FAILED',
        targetTimeSeconds,
        actualTimeSeconds: this._playbackPort.getCurrentTime(),
        seekDurationMs: Math.max(1, Date.now() - startTime),
        previousState,
        restoredState: this._stateMachine.state,
        generation: token,
        error: errMsg,
      });
    }
  }

  cancel(_reason = 'Seek cancelled'): void {
    this._isSeeking = false;
  }

  dispose(): void {
    this._isDisposed = true;
    this._isSeeking = false;
  }

  private restoreStateAfterSeek(
    _previousState: AdaptiveVodState,
    wasPaused: boolean,
    _token: GenerationToken,
  ): void {

    if (this._stateMachine.state === 'SEEKING') {
      if (this._stateMachine.canTransition('BUFFERING_STARTUP')) {
        this._stateMachine.transition('BUFFERING_STARTUP', 'Restoring state after seek');
        if (this._stateMachine.canTransition('READY')) {
          this._stateMachine.transition('READY', 'Restoring state after seek');
          if (wasPaused && this._stateMachine.canTransition('PAUSED')) {
            this._stateMachine.transition('PAUSED', 'Restoring paused state after seek');
          } else if (!wasPaused && this._stateMachine.canTransition('PLAYING')) {
            this._stateMachine.transition('PLAYING', 'Restoring playing state after seek');
          }
        }
      }
    }
  }

  private abortStale(
    reason: string,
    token: GenerationToken,
    startTime: number,
    targetTimeSeconds: number,
    previousState: AdaptiveVodState,
  ): SeekOrchestrationResult {
    this._isSeeking = false;
    return Object.freeze({
      outcome: 'STALE',
      targetTimeSeconds,
      actualTimeSeconds: this._playbackPort.getCurrentTime(),
      seekDurationMs: Math.max(1, Date.now() - startTime),
      previousState,
      restoredState: this._stateMachine.state,
      generation: token,
      error: `Aborted stale generation: ${reason}`,
    });
  }

  private assertNotDisposed(operation: string): void {
    if (this.isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: `Cannot execute '${operation}' on disposed AdaptiveSeekCoordinator.`,
        sessionId: this._stateMachine.sessionId,
        generation: this._stateMachine.generation,
      });
    }
  }
}
