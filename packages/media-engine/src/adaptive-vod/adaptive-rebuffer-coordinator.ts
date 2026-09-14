/**
 * Universal Media Engine (VME) - Adaptive Rebuffer Coordinator (V3.2 Stage 4E)
 * Platform-neutral rebuffer recovery orchestrator managing stall recovery,
 * generation invalidation, emergency downswitch delegation via V2.6/V2.7/Stage 4C,
 * and playback resume with monotonic generation safety.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { RepresentationId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import { SegmentDeliveryRuntime } from '../vod-runtime/segment-delivery-runtime.js';
import type { SelectionEngine } from '../adaptive/selection-engine.js';

import type { SelectionContext, SelectionEvidence } from '../adaptive/selection-types.js';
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
import { SwitchingCoordinator } from '../switching/switching-coordinator.js';

import { DEFAULT_SWITCH_POLICY } from '../switching/switching-policy.js';
import type {
  RepresentationSwitchRequest,
  SwitchCoordinatorContext,
  SwitchablePlaybackPort,
} from '../switching/switching-types.js';
import type { AdaptiveSwitchOrchestrator } from './adaptive-switch-orchestrator.js';


export type RebufferRecoveryOutcome =
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'STALE'
  | 'REJECTED'
  | 'NO_OP';

export interface RebufferRecoveryInput {
  readonly triggerReason?: string | undefined;
  readonly evidence?: Partial<SelectionEvidence> | undefined;
  readonly maxRecoveryAttempts?: number | undefined;
}

export interface RebufferRecoveryResult {
  readonly outcome: RebufferRecoveryOutcome;
  readonly playheadSeconds: number;
  readonly rebufferDurationMs: number;
  readonly activeRepresentation: MediaRepresentation;
  readonly didSwitchRepresentation: boolean;
  readonly generation: GenerationToken;
  readonly attemptCount: number;
  readonly error?: string | undefined;
}

export interface AdaptiveRebufferCoordinatorOptions {
  readonly stateMachine: AdaptiveVodStateMachine;
  readonly playbackPort: AdaptivePlaybackPort;
  readonly deliveryRuntime: SegmentDeliveryRuntime;
  readonly initialRepresentation: MediaRepresentation;
  readonly selectionEngine?: SelectionEngine | undefined;
  readonly switchOrchestrator?: AdaptiveSwitchOrchestrator | undefined;
  readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
  readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
  readonly events?: AdaptiveVodEventEmitter | undefined;
  readonly catalog?: RepresentationCatalog | undefined;
  readonly segmentIndexMap?: Map<RepresentationId, SegmentIndex> | undefined;
}

export class AdaptiveRebufferCoordinator {
  private readonly _stateMachine: AdaptiveVodStateMachine;
  private readonly _playbackPort: AdaptivePlaybackPort;
  private readonly _deliveryRuntime: SegmentDeliveryRuntime;
  private _currentDeliveryRuntime: SegmentDeliveryRuntime;
  private readonly _selectionEngine?: SelectionEngine | undefined;
  private readonly _switchOrchestrator?: AdaptiveSwitchOrchestrator | undefined;
  private readonly _policy: AdaptiveVodPolicy;
  private readonly _telemetry?: AdaptiveVodTelemetryCollector | undefined;
  private readonly _events?: AdaptiveVodEventEmitter | undefined;
  private readonly _catalog?: RepresentationCatalog | undefined;
  private readonly _segmentIndexMap?: Map<RepresentationId, SegmentIndex> | undefined;

  private _activeRepresentation: MediaRepresentation;
  private _isRebuffering = false;
  private _isDisposed = false;
  private _activeRecoveryPromise?: Promise<RebufferRecoveryResult> | undefined;

  constructor(options: AdaptiveRebufferCoordinatorOptions) {
    if (
      !options ||
      !options.stateMachine ||
      !options.playbackPort ||
      !options.deliveryRuntime ||
      !options.initialRepresentation
    ) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message:
          'AdaptiveRebufferCoordinator requires stateMachine, playbackPort, deliveryRuntime, and initialRepresentation.',
      });
    }

    this._stateMachine = options.stateMachine;
    this._playbackPort = options.playbackPort;
    this._deliveryRuntime = options.deliveryRuntime;
    this._currentDeliveryRuntime = options.deliveryRuntime;
    this._activeRepresentation = options.initialRepresentation;
    this._selectionEngine = options.selectionEngine;
    this._switchOrchestrator = options.switchOrchestrator;
    this._policy = AdaptiveVodPolicyValidator.create(options.policy);
    this._telemetry = options.telemetry;
    this._events = options.events;
    this._catalog = options.catalog;
    this._segmentIndexMap = options.segmentIndexMap;
  }


  get isRebuffering(): boolean {
    return this._isRebuffering;
  }

  get isDisposed(): boolean {
    return this._isDisposed || this._stateMachine.isDisposed;
  }

  get activeRepresentation(): MediaRepresentation {
    return this._activeRepresentation;
  }

  get policy(): AdaptiveVodPolicy {
    return this._policy;
  }

  /**
   * Orchestrates the rebuffer entry, stall recovery, emergency downswitch (if needed), and playback resume.
   */
  async handleRebuffer(input?: RebufferRecoveryInput | string): Promise<RebufferRecoveryResult> {
    this.assertNotDisposed('handleRebuffer');

    // Concurrency: Coalesce into existing in-flight recovery if already rebuffering
    if (this._isRebuffering && this._activeRecoveryPromise) {
      return await this._activeRecoveryPromise;
    }

    const triggerReason =
      typeof input === 'string'
        ? input
        : input?.triggerReason ?? 'Playback stall / buffer starvation';
    const evidenceOverrides = typeof input === 'object' ? input.evidence : undefined;
    const maxAttempts =
      (typeof input === 'object' && input.maxRecoveryAttempts)
        ? input.maxRecoveryAttempts
        : this._policy.maxRetries;

    const currentState = this._stateMachine.state;
    const playheadSeconds = this._playbackPort.getCurrentTime();
    const startTime = Date.now();

    // 1. Compatibility check: State must permit rebuffering
    const validRebufferSourceStates: ReadonlySet<AdaptiveVodState> = new Set([
      'PLAYING',
      'EVALUATING_SELECTION',
      'SWITCHING',
      'REBUFFERING',
    ]);

    if (!validRebufferSourceStates.has(currentState)) {
      const errorMsg = `State '${currentState}' does not permit rebuffer recovery.`;
      return Object.freeze({
        outcome: 'REJECTED',
        playheadSeconds,
        rebufferDurationMs: 0,
        activeRepresentation: this._activeRepresentation,
        didSwitchRepresentation: false,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'REBUFFER' as const,
          initiatedAt: startTime,
        },
        attemptCount: 0,
        error: errorMsg,
      });
    }

    this._isRebuffering = true;

    // 2. Begin Monotonic REBUFFER Generation Operation
    let token = this._stateMachine.beginOperation('REBUFFER', triggerReason);


    const recoveryPromise = (async (): Promise<RebufferRecoveryResult> => {
      try {
        // 3. Transition: -> REBUFFERING
        if (this._stateMachine.state !== 'REBUFFERING') {
          this._stateMachine.transition('REBUFFERING', triggerReason);
          this._telemetry?.record({
            type: 'STATE_CHANGED',
            from: currentState,
            to: 'REBUFFERING',
            generation: token.epoch,
            reason: triggerReason,
            timestamp: Date.now(),
          });
        }

        this._telemetry?.record({
          type: 'REBUFFER_STARTED',
          playheadSeconds,
          generation: token.epoch,
          timestamp: Date.now(),
        });

        this._events?.emit('rebufferstarted', {
          sessionId: this._stateMachine.sessionId,
          playheadSeconds,
          bufferedAheadSeconds: this._playbackPort.getBufferedAhead(),
          generation: token,
          timestamp: Date.now(),
        });

        // Check generation before recovery work
        if (!this._stateMachine.isCurrentGeneration(token)) {
          return this.abortStale('Stale before recovery loop', token, startTime, playheadSeconds);
        }

        // Pause playback port during rebuffer to freeze playhead
        await this._playbackPort.pause();

        let attemptCount = 0;
        let recoverySucceeded = false;
        let didSwitch = false;

        while (attemptCount < maxAttempts && !recoverySucceeded) {
          attemptCount++;

          // Check generation before attempt
          if (!this._stateMachine.isCurrentGeneration(token)) {
            return this.abortStale(`Stale at recovery attempt ${attemptCount}`, token, startTime, playheadSeconds);
          }

          let currentBuffer = this._playbackPort.getBufferedAhead();

          // 4. Check V2.6 SelectionEngine for emergency downswitch if evidence or low throughput requires it
          if (this._selectionEngine && this._switchOrchestrator && this._catalog) {
            const selectionContext: SelectionContext = {
              assetId: this._activeRepresentation.identity.assetId,
              currentRepresentation: this._activeRepresentation,
              catalog: this._catalog,
              throughputEstimate: {
                estimatedBps: evidenceOverrides?.throughputBps ?? 500_000,
                confidence: evidenceOverrides?.throughputConfidence ?? 0.8,
              },
              bufferState: {
                bufferedAheadSeconds: currentBuffer,
              },
              playbackQoS: evidenceOverrides?.qosScore !== undefined ? {
                score: evidenceOverrides.qosScore,
                classification: (evidenceOverrides.qosScore >= 80 ? 'EXCELLENT' : evidenceOverrides.qosScore >= 60 ? 'GOOD' : 'POOR') as any,
              } : undefined,
            };

            const decision = this._selectionEngine.evaluate(selectionContext);

            // Check generation after selection evaluation
            if (!this._stateMachine.isCurrentGeneration(token)) {
              return this.abortStale('Stale after selection evaluation', token, startTime, playheadSeconds);
            }

            if (
              decision.decision === 'SELECT' &&
              decision.selectedRepresentation &&
              decision.selectedRepresentation.canonicalKey !== this._activeRepresentation.canonicalKey
            ) {
              const targetRep = decision.selectedRepresentation;
              const targetSegIndex = this._segmentIndexMap?.get(targetRep.identity.representationId);

              const switchingCoordinator = new SwitchingCoordinator();
              const switchRequest: RepresentationSwitchRequest = {
                requestId: `sw_reb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                assetId: this._activeRepresentation.identity.assetId,
                fromRepresentation: this._activeRepresentation,
                toRepresentation: targetRep,
                trigger: 'ADAPTIVE_SELECTION',
                reason: 'Emergency rebuffer downswitch',
                requestedAt: new Date().toISOString(),
                mode: 'SAFE_RESTART',
                decisionEvidence: decision.evidence,
                policy: DEFAULT_SWITCH_POLICY,
              };

              const switchContext: SwitchCoordinatorContext = {
                assetId: this._activeRepresentation.identity.assetId,
                currentRepresentation: this._activeRepresentation,
                runtimeCapabilities: this._playbackPort.getCapabilities ? (this._playbackPort.getCapabilities() as any) : undefined,
                bufferState: {
                  bufferedAheadSeconds: currentBuffer,
                },
              };

              const switchablePort: SwitchablePlaybackPort = {
                getCurrentTime: () => this._playbackPort.getCurrentTime(),
                loadRepresentation: async (_rep: MediaRepresentation, _pos?: number) => {},
              };



              const verificationResult = await switchingCoordinator.executeSwitch(
                switchRequest,
                switchContext,
                switchablePort,
              );

              // Check generation after switch request
              if (!this._stateMachine.isCurrentGeneration(token)) {
                return this.abortStale('Stale after switch orchestrator', token, startTime, playheadSeconds);
              }

              if (verificationResult.isVerified && verificationResult.state === 'VERIFIED') {
                this._activeRepresentation = targetRep;
                if (targetSegIndex) {
                  this._currentDeliveryRuntime = new SegmentDeliveryRuntime({
                    representation: targetRep,
                    segmentIndex: targetSegIndex,
                    sourceAdapter: this._deliveryRuntime.sourceAdapter,
                  });
                }
                didSwitch = true;
              }
            }
          }

          // 5. Deliver segment for active representation
          try {
            const currentPos = this._playbackPort.getCurrentTime();
            const segIndex = this._segmentIndexMap?.get(this._activeRepresentation.identity.representationId) ?? this._currentDeliveryRuntime.segmentIndex;
            const targetSeg = segIndex.getSegmentAtTime(currentPos) ?? segIndex.getFirstSegment();
            if (targetSeg) {
              const segResult = await this._currentDeliveryRuntime.requestSegment(targetSeg, 'IMMEDIATE');
              const segBytes =
                segResult.data instanceof Uint8Array
                  ? segResult.data
                  : new Uint8Array(segResult.data);
              await this._playbackPort.appendSegment(segBytes, targetSeg.sequenceNumber);
            }
          } catch {
            // Delivery failed on attempt
          }


          // Check generation after segment delivery
          if (!this._stateMachine.isCurrentGeneration(token)) {
            return this.abortStale(`Stale after segment delivery on attempt ${attemptCount}`, token, startTime, playheadSeconds);
          }

          // Evaluate buffer
          currentBuffer = this._playbackPort.getBufferedAhead();
          if (currentBuffer >= this._policy.startupMinBufferSeconds || currentBuffer >= this._policy.minBufferSeconds) {
            recoverySucceeded = true;
            break;
          }
        }



        // 6. Outcome evaluation
        if (!recoverySucceeded) {
          // Unrecoverable rebuffer failure
          this._isRebuffering = false;
          const errorMsg = `Rebuffer recovery failed after ${attemptCount} attempts (UNRECOVERABLE_REBUFFER).`;

          if (this._stateMachine.canTransition('FAILED')) {
            this._stateMachine.transition('FAILED', errorMsg);
            this._telemetry?.record({
              type: 'STATE_CHANGED',
              from: 'REBUFFERING',
              to: 'FAILED',
              generation: token.epoch,
              reason: errorMsg,
              timestamp: Date.now(),
            });
          }

          const vodErr = new AdaptiveVodError({
            code: 'UNRECOVERABLE_REBUFFER',
            message: errorMsg,
            sessionId: this._stateMachine.sessionId,
            generation: token.epoch,
          });

          this._events?.emit('failed', {
            sessionId: this._stateMachine.sessionId,
            error: vodErr,
            stateBeforeFailure: 'REBUFFERING',
            generation: token.epoch,
            timestamp: Date.now(),
          });

          return Object.freeze({
            outcome: 'FAILED',
            playheadSeconds: this._playbackPort.getCurrentTime(),
            rebufferDurationMs: Math.max(1, Date.now() - startTime),
            activeRepresentation: this._activeRepresentation,
            didSwitchRepresentation: didSwitch,
            generation: token,
            attemptCount,
            error: errorMsg,
          });
        }

        // Check generation before final resume
        if (!this._stateMachine.isCurrentGeneration(token)) {
          return this.abortStale('Stale before resume commit', token, startTime, playheadSeconds);
        }

        // 7. Success: Resume playback and transition REBUFFERING -> PLAYING
        await this._playbackPort.play();

        if (this._stateMachine.state === 'REBUFFERING' && this._stateMachine.canTransition('PLAYING')) {
          this._stateMachine.transition('PLAYING', 'Rebuffer recovery completed');
          this._telemetry?.record({
            type: 'STATE_CHANGED',
            from: 'REBUFFERING',
            to: 'PLAYING',
            generation: token.epoch,
            reason: 'Rebuffer recovery completed',
            timestamp: Date.now(),
          });
        }

        const rebufferDurationMs = Math.max(1, Date.now() - startTime);

        this._telemetry?.record({
          type: 'REBUFFER_ENDED',
          durationMs: rebufferDurationMs,
          generation: token.epoch,
          timestamp: Date.now(),
        });

        this._events?.emit('rebufferended', {
          sessionId: this._stateMachine.sessionId,
          playheadSeconds: this._playbackPort.getCurrentTime(),
          rebufferDurationMs,
          generation: token,
          timestamp: Date.now(),
        });

        this._isRebuffering = false;

        return Object.freeze({
          outcome: 'COMPLETED',
          playheadSeconds: this._playbackPort.getCurrentTime(),
          rebufferDurationMs,
          activeRepresentation: this._activeRepresentation,
          didSwitchRepresentation: didSwitch,
          generation: token,
          attemptCount,
        });
      } catch (err) {
        this._isRebuffering = false;

        if (!this._stateMachine.isCurrentGeneration(token)) {
          return this.abortStale('Stale during exception', token, startTime, playheadSeconds);
        }

        const errMsg = err instanceof Error ? err.message : String(err);
        if (this._stateMachine.state === 'REBUFFERING' && this._stateMachine.canTransition('FAILED')) {
          this._stateMachine.transition('FAILED', errMsg);
        }

        return Object.freeze({
          outcome: 'FAILED',
          playheadSeconds: this._playbackPort.getCurrentTime(),
          rebufferDurationMs: Math.max(1, Date.now() - startTime),
          activeRepresentation: this._activeRepresentation,
          didSwitchRepresentation: false,
          generation: token,
          attemptCount: 1,
          error: errMsg,
        });
      } finally {
        this._activeRecoveryPromise = undefined;
      }
    })();

    this._activeRecoveryPromise = recoveryPromise;
    return await recoveryPromise;
  }

  cancel(_reason = 'Rebuffer cancelled'): void {
    this._isRebuffering = false;
    this._activeRecoveryPromise = undefined;
  }

  dispose(): void {
    this._isDisposed = true;
    this._isRebuffering = false;
    this._activeRecoveryPromise = undefined;
  }

  private abortStale(
    reason: string,
    token: GenerationToken,
    startTime: number,
    playheadSeconds: number,
  ): RebufferRecoveryResult {
    this._isRebuffering = false;
    return Object.freeze({
      outcome: 'STALE',
      playheadSeconds,
      rebufferDurationMs: Math.max(1, Date.now() - startTime),
      activeRepresentation: this._activeRepresentation,
      didSwitchRepresentation: false,
      generation: token,
      attemptCount: 1,
      error: `Aborted stale generation: ${reason}`,
    });
  }

  private assertNotDisposed(operation: string): void {
    if (this.isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: `Cannot execute '${operation}' on disposed AdaptiveRebufferCoordinator.`,
        sessionId: this._stateMachine.sessionId,
        generation: this._stateMachine.generation,
      });
    }
  }
}
