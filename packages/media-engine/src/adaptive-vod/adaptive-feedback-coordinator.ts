/**
 * Universal Media Engine (VME) - Adaptive Feedback Coordinator (V3.2 Stage 4B)
 * Orchestrates periodic and event-triggered representation selection evaluations.
 * Strictly delegates representation selection decision logic to V2.6 SelectionEngine.
 * Hands off approved switch decisions to the future Stage 4C Switch Orchestrator.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaRepresentation } from '../representation/representation-types.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';
import { SelectionEngine } from '../adaptive/selection-engine.js';
import type {
  RepresentationSelectionDecision,
  ThroughputSignal,
  QoSSignal,
} from '../adaptive/selection-types.js';
import { AdaptiveVodStateMachine } from './adaptive-vod-state-machine.js';
import type { AdaptivePlaybackPort, GenerationToken } from './adaptive-vod-types.js';
import { AdaptiveVodPolicyValidator, type AdaptiveVodPolicy } from './adaptive-vod-policy.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';
import { AdaptiveVodEventEmitter } from './adaptive-vod-events.js';
import { AdaptiveVodTelemetryCollector } from './adaptive-vod-telemetry.js';

export type FeedbackEvaluationOutcome =
  | 'KEEP_CURRENT'
  | 'SWITCH_REQUESTED'
  | 'WAITING_FOR_EVIDENCE'
  | 'NO_SAFE_REPRESENTATION'
  | 'FAILED'
  | 'STALE';

export interface FeedbackEvaluationResult {
  readonly outcome: FeedbackEvaluationOutcome;
  readonly decision?: RepresentationSelectionDecision | undefined;
  readonly currentRepresentation: MediaRepresentation;
  readonly targetRepresentation?: MediaRepresentation | undefined;
  readonly triggerReason: string;
  readonly isUpswitch?: boolean | undefined;
  readonly isDownswitch?: boolean | undefined;
  readonly generation: GenerationToken;
  readonly evaluatedAt: number;
}

export interface AdaptiveFeedbackCoordinatorOptions {
  readonly stateMachine: AdaptiveVodStateMachine;
  readonly playbackPort: AdaptivePlaybackPort;
  readonly selectionEngine?: SelectionEngine | undefined;
  readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
  readonly events?: AdaptiveVodEventEmitter | undefined;
  readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
  readonly catalog: RepresentationCatalog;
  readonly initialRepresentation: MediaRepresentation;
  readonly getThroughputEstimate?: (() => ThroughputSignal | undefined) | undefined;
  readonly getQoSSignal?: (() => QoSSignal | undefined) | undefined;
  readonly onSwitchRequested?: ((result: FeedbackEvaluationResult) => void | Promise<void>) | undefined;
}

export class AdaptiveFeedbackCoordinator {
  private readonly _stateMachine: AdaptiveVodStateMachine;
  private readonly _playbackPort: AdaptivePlaybackPort;
  private readonly _selectionEngine: SelectionEngine;
  private readonly _telemetry?: AdaptiveVodTelemetryCollector | undefined;
  private readonly _events?: AdaptiveVodEventEmitter | undefined;
  private readonly _policy: AdaptiveVodPolicy;
  private readonly _catalog: RepresentationCatalog;
  private readonly _getThroughputEstimate?: (() => ThroughputSignal | undefined) | undefined;
  private readonly _getQoSSignal?: (() => QoSSignal | undefined) | undefined;
  private readonly _onSwitchRequested?: ((result: FeedbackEvaluationResult) => void | Promise<void>) | undefined;

  private _activeRepresentation: MediaRepresentation;
  private _isRunning = false;
  private _isEvaluating = false;
  private _isDisposed = false;
  private _lastEvaluationTime = 0;
  private _timerId: ReturnType<typeof setInterval> | null = null;

  constructor(options: AdaptiveFeedbackCoordinatorOptions) {
    if (!options || !options.stateMachine || !options.playbackPort || !options.catalog || !options.initialRepresentation) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveFeedbackCoordinator requires stateMachine, playbackPort, catalog, and initialRepresentation.',
      });
    }

    this._stateMachine = options.stateMachine;
    this._playbackPort = options.playbackPort;
    this._selectionEngine = options.selectionEngine ?? new SelectionEngine();
    this._telemetry = options.telemetry;
    this._events = options.events;
    this._policy = AdaptiveVodPolicyValidator.create(options.policy);
    this._catalog = options.catalog;
    this._activeRepresentation = options.initialRepresentation;
    this._getThroughputEstimate = options.getThroughputEstimate;
    this._getQoSSignal = options.getQoSSignal;
    this._onSwitchRequested = options.onSwitchRequested;
  }

  get activeRepresentation(): MediaRepresentation {
    return this._activeRepresentation;
  }

  setActiveRepresentation(rep: MediaRepresentation): void {
    this._activeRepresentation = rep;
  }

  get isRunning(): boolean {
    return this._isRunning;
  }

  get isEvaluating(): boolean {
    return this._isEvaluating;
  }

  get isDisposed(): boolean {
    return this._isDisposed || this._stateMachine.isDisposed;
  }

  /**
   * Starts periodic feedback evaluation cadence.
   */
  start(): void {
    this.assertNotDisposed('start');
    if (this._isRunning) return;

    this._isRunning = true;
    this._timerId = setInterval(() => {
      if (this.canTriggerEvaluation()) {
        this.evaluateNow('Periodic evaluation timer').catch((err) => {
          console.error('[AdaptiveFeedbackCoordinator] Periodic evaluation error:', err);
        });
      }
    }, this._policy.evaluationIntervalMs);
  }

  /**
   * Stops periodic evaluation cadence.
   */
  stop(): void {
    this._isRunning = false;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  /**
   * Triggers an immediate selection evaluation.
   */
  async evaluateNow(triggerReason = 'Manual / Threshold Trigger'): Promise<FeedbackEvaluationResult> {
    this.assertNotDisposed('evaluateNow');

    const now = Date.now();
    const elapsedSinceLast = now - this._lastEvaluationTime;

    // Enforce minEvaluationIntervalMs cadence limit (unless forced/critical)
    if (elapsedSinceLast < this._policy.minEvaluationIntervalMs && this._lastEvaluationTime > 0) {
      return Object.freeze({
        outcome: 'KEEP_CURRENT',
        currentRepresentation: this._activeRepresentation,
        triggerReason: `Throttled: ${elapsedSinceLast}ms < minInterval ${this._policy.minEvaluationIntervalMs}ms`,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SELECTION' as const,
          initiatedAt: now,
        },
        evaluatedAt: now,
      });
    }

    // Suppress duplicate concurrent evaluations
    if (this._isEvaluating) {
      return Object.freeze({
        outcome: 'KEEP_CURRENT',
        currentRepresentation: this._activeRepresentation,
        triggerReason: 'Evaluation already in progress',
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SELECTION' as const,
          initiatedAt: now,
        },
        evaluatedAt: now,
      });
    }

    // State machine check: evaluation is only valid in PLAYING or PAUSED states
    const currentState = this._stateMachine.state;
    if (currentState !== 'PLAYING' && currentState !== 'PAUSED') {
      return Object.freeze({
        outcome: 'KEEP_CURRENT',
        currentRepresentation: this._activeRepresentation,
        triggerReason: `State '${currentState}' does not permit evaluation`,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SELECTION' as const,
          initiatedAt: now,
        },
        evaluatedAt: now,
      });
    }

    this._isEvaluating = true;
    this._lastEvaluationTime = now;

    // 1. Begin Monotonic SELECTION generation operation
    const token = this._stateMachine.beginOperation('SELECTION', `Evaluation: ${triggerReason}`);

    let wasTransitionedToEvaluating = false;
    try {
      // 2. Guarded transition: PLAYING -> EVALUATING_SELECTION
      if (currentState === 'PLAYING') {
        this._stateMachine.transition('EVALUATING_SELECTION', triggerReason);
        wasTransitionedToEvaluating = true;
        this._telemetry?.record({
          type: 'STATE_CHANGED',
          from: 'PLAYING',
          to: 'EVALUATING_SELECTION',
          generation: token.epoch,
          reason: triggerReason,
          timestamp: now,
        });
      }

      // Check generation
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale before evidence collection', token);
      }

      // 3. Collect real-time evidence
      const bufferedAheadSeconds = this._playbackPort.getBufferedAhead();
      const isBufferLow = bufferedAheadSeconds < this._policy.minBufferSeconds;
      const isBufferCritical = bufferedAheadSeconds < this._policy.criticalBufferSeconds;


      if (isBufferCritical) {
        this._events?.emit('buffercritical', {
          sessionId: this._stateMachine.sessionId,
          bufferedAheadSeconds,
          criticalThresholdSeconds: this._policy.criticalBufferSeconds,
          generation: token.epoch,
          timestamp: now,
        });
      } else if (isBufferLow) {
        this._events?.emit('bufferlow', {
          sessionId: this._stateMachine.sessionId,
          bufferedAheadSeconds,
          minBufferSeconds: this._policy.minBufferSeconds,
          generation: token.epoch,
          timestamp: now,
        });
      }

      const throughputEstimate = this._getThroughputEstimate ? this._getThroughputEstimate() : undefined;
      const qosSignal = this._getQoSSignal ? this._getQoSSignal() : undefined;

      const certifiedReps = this._catalog.getCertified(this._activeRepresentation.identity.assetId);

      // Check generation before delegating to V2.6
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale before V2.6 evaluation', token);
      }

      // 4. Delegate Representation Selection to V2.6 SelectionEngine
      const decision = this._selectionEngine.evaluate({
        assetId: this._activeRepresentation.identity.assetId,
        catalog: this._catalog,
        certifiedRepresentations: certifiedReps,
        currentRepresentation: this._activeRepresentation,
        throughputEstimate,
        bufferState: {
          bufferedAheadSeconds,
          targetBufferSeconds: this._policy.targetBufferSeconds,
          isBufferLow,
          isBufferCritical,
          isStartup: false,
          stallCount: 0,
        },
        playbackQoS: qosSignal,
      });

      // Check generation after V2.6 evaluation
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale after V2.6 evaluation', token);
      }

      // 5. Categorize Evaluation Outcome
      let outcome: FeedbackEvaluationOutcome = 'KEEP_CURRENT';
      let isUpswitch = false;
      let isDownswitch = false;
      const targetRep = decision.selectedRepresentation;

      if (decision.decision === 'INSUFFICIENT_EVIDENCE') {
        outcome = 'WAITING_FOR_EVIDENCE';
      } else if (decision.decision === 'NO_SAFE_REPRESENTATION' || !targetRep) {
        outcome = 'NO_SAFE_REPRESENTATION';
      } else if (targetRep.identity.representationId === this._activeRepresentation.identity.representationId) {
        outcome = 'KEEP_CURRENT';
      } else {
        outcome = 'SWITCH_REQUESTED';
        const currentBitrate = this._activeRepresentation.video?.bitrateBps ?? 0;
        const targetBitrate = targetRep.video?.bitrateBps ?? 0;
        isUpswitch = targetBitrate > currentBitrate;
        isDownswitch = targetBitrate < currentBitrate;
      }

      // 6. Record Telemetry & Emit Event
      this._telemetry?.record({
        type: 'SELECTION_EVALUATED',
        decisionReason: decision.reason,
        targetRepresentationId: targetRep?.identity.representationId,
        generation: token.epoch,
        timestamp: Date.now(),
      });
      this._events?.emit('selectionevaluated', {
        sessionId: this._stateMachine.sessionId,
        decision,
        generation: token,
        timestamp: Date.now(),
      });

      // 7. Transition State Back: EVALUATING_SELECTION -> PLAYING (or hand off to Stage 4C)
      if (wasTransitionedToEvaluating && this._stateMachine.state === 'EVALUATING_SELECTION') {
        this._stateMachine.transition('PLAYING', `Evaluation complete: ${outcome}`);
        this._telemetry?.record({
          type: 'STATE_CHANGED',
          from: 'EVALUATING_SELECTION',
          to: 'PLAYING',
          generation: token.epoch,
          reason: `Evaluation complete: ${outcome}`,
          timestamp: Date.now(),
        });
      }

      const result: FeedbackEvaluationResult = Object.freeze({
        outcome,
        decision,
        currentRepresentation: this._activeRepresentation,
        targetRepresentation: targetRep,
        triggerReason,
        isUpswitch,
        isDownswitch,
        generation: token,
        evaluatedAt: Date.now(),
      });

      // 8. Hand off switch decision to listener if requested
      if (outcome === 'SWITCH_REQUESTED' && this._onSwitchRequested) {
        try {
          const switchRes = this._onSwitchRequested(result);
          if (switchRes instanceof Promise) {
            switchRes.catch((err) => {
              console.error('[AdaptiveFeedbackCoordinator] onSwitchRequested async error:', err);
            });
          }
        } catch (err) {
          console.error('[AdaptiveFeedbackCoordinator] onSwitchRequested thrown:', err);
        }
      }

      this._isEvaluating = false;
      return result;
    } catch (err) {
      this._isEvaluating = false;

      // Restore PLAYING state if stuck in EVALUATING_SELECTION
      if (wasTransitionedToEvaluating && this._stateMachine.state === 'EVALUATING_SELECTION') {
        if (this._stateMachine.canTransition('PLAYING')) {
          this._stateMachine.transition('PLAYING', 'Restoring state after evaluation error');
        }
      }

      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale during exception', token);
      }

      const vodErr =
        err instanceof AdaptiveVodError
          ? err
          : new AdaptiveVodError({
              code: 'INITIALIZATION_FAILED',
              message: err instanceof Error ? err.message : String(err),
              sessionId: this._stateMachine.sessionId,
              generation: token.epoch,
            });

      this._telemetry?.record({
        type: 'ERROR',
        category: 'RUNTIME',
        message: vodErr.message,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      throw vodErr;
    }
  }

  dispose(): void {
    this._isDisposed = true;
    this.stop();
  }

  private canTriggerEvaluation(): boolean {
    if (this.isDisposed || !this._isRunning || this._isEvaluating) return false;
    const state = this._stateMachine.state;
    return state === 'PLAYING';
  }

  private assertNotDisposed(operation: string): void {
    if (this.isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: `Cannot execute '${operation}' on disposed AdaptiveFeedbackCoordinator.`,
        sessionId: this._stateMachine.sessionId,
        generation: this._stateMachine.generation,
      });
    }
  }

  private abortStale(reason: string, token: GenerationToken): FeedbackEvaluationResult {
    return Object.freeze({
      outcome: 'STALE',
      currentRepresentation: this._activeRepresentation,
      triggerReason: `Aborted stale generation: ${reason}`,
      generation: token,
      evaluatedAt: Date.now(),
    });
  }
}
