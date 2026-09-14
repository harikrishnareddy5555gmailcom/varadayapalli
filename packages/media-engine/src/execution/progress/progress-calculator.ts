/**
 * Universal Media Engine (VME) - Progress Calculator
 * Monotonic, truthful, policy-weighted overall progress calculator with strict bounds checking.
 */

import { VmeError } from '../../errors.js';
import type { MediaOperationId } from '../../id.js';
import type { OperationState } from '../state-machine/operation-state.js';
import type {
  LifecycleStage,
  ProgressSnapshot,
  ProgressUpdate,
  ProgressWeightPolicy,
} from './progress-types.js';
import { VIDEO_TRANSCODE_PROGRESS_POLICY } from './progress-types.js';

export interface ProgressCalculatorOptions {
  readonly operationId: MediaOperationId;
  readonly policy?: ProgressWeightPolicy | undefined;
  readonly initialState?: OperationState | undefined;
  readonly clock?: (() => number) | undefined;
}

export class ProgressCalculator {
  private readonly _operationId: MediaOperationId;
  private readonly _policy: ProgressWeightPolicy;
  private readonly _clock: () => number;

  private _state: OperationState;
  private _currentStage?: LifecycleStage | undefined;
  private _currentStageProgress?: number | undefined;
  private _isIndeterminate = false;
  private _completedStages: Set<LifecycleStage> = new Set();
  private _stageMaxProgress: Map<LifecycleStage, number> = new Map();
  private _overallProgress = 0.0;
  private _attempt = 1;
  private _lastTimestamp: string;
  private _lastDetail?: string | undefined;

  constructor(options: ProgressCalculatorOptions) {
    this._operationId = options.operationId;
    this._policy = options.policy ?? VIDEO_TRANSCODE_PROGRESS_POLICY;
    this._clock = options.clock ?? (() => Date.now());
    this._state = options.initialState ?? 'queued';
    this._lastTimestamp = new Date(this._clock()).toISOString();
  }

  setState(newState: OperationState, timestamp?: string): void {
    this._state = newState;
    this._lastTimestamp = timestamp ?? new Date(this._clock()).toISOString();

    if (newState === 'completed') {
      this._overallProgress = 1.0;
      this._currentStageProgress = 1.0;
      this._isIndeterminate = false;
    }
  }

  startStage(stage: LifecycleStage, timestamp?: string): void {
    this._currentStage = stage;
    this._currentStageProgress = 0.0;
    this._isIndeterminate = false;
    this._lastTimestamp = timestamp ?? new Date(this._clock()).toISOString();
    this._recalculateOverall();
  }

  updateStageProgress(update: ProgressUpdate): void {
    if (this._state === 'completed' || this._state === 'cancelled') {
      throw new VmeError({
        category: 'INTERNAL',
        code: 'ERR_TERMINAL_STATE_PROGRESS',
        message: `Cannot update progress on operation in terminal state '${this._state}'`,
        operationId: this._operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: update.timestamp ?? new Date(this._clock()).toISOString(),
      });
    }

    this._lastTimestamp = update.timestamp ?? new Date(this._clock()).toISOString();
    this._lastDetail = update.detail;
    this._currentStage = update.stage;

    if (update.isIndeterminate) {
      this._isIndeterminate = true;
      this._currentStageProgress = undefined;
      this._recalculateOverall();
      return;
    }

    if (update.stageProgress !== undefined) {
      if (update.stageProgress < 0 || update.stageProgress > 1) {
        throw new VmeError({
          category: 'INTERNAL',
          code: 'ERR_INVALID_PROGRESS',
          message: `Stage progress must be normalized between 0.0 and 1.0, received ${update.stageProgress}`,
          operationId: this._operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: this._lastTimestamp,
        });
      }

      const prevMax = this._stageMaxProgress.get(update.stage) ?? 0;
      if (update.stageProgress < prevMax) {
        throw new VmeError({
          category: 'INTERNAL',
          code: 'ERR_NON_MONOTONIC_PROGRESS',
          message: `Non-monotonic progress update for stage '${update.stage}': ${update.stageProgress} < ${prevMax}`,
          operationId: this._operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: this._lastTimestamp,
        });
      }

      this._stageMaxProgress.set(update.stage, update.stageProgress);
      this._currentStageProgress = update.stageProgress;
      this._isIndeterminate = false;
      this._recalculateOverall();
    }
  }

  completeStage(stage: LifecycleStage, timestamp?: string): void {
    this._completedStages.add(stage);
    this._stageMaxProgress.set(stage, 1.0);
    this._currentStageProgress = 1.0;
    this._isIndeterminate = false;
    this._lastTimestamp = timestamp ?? new Date(this._clock()).toISOString();
    this._recalculateOverall();
  }

  complete(timestamp?: string): void {
    this.setState('completed', timestamp);
  }

  resetAttempt(newAttempt: number, timestamp?: string): void {
    this._attempt = newAttempt;
    this._completedStages.clear();
    this._stageMaxProgress.clear();
    this._overallProgress = 0.0;
    this._currentStage = undefined;
    this._currentStageProgress = 0.0;
    this._isIndeterminate = false;
    this._lastTimestamp = timestamp ?? new Date(this._clock()).toISOString();
  }

  getSnapshot(): ProgressSnapshot {
    return {
      operationId: this._operationId,
      state: this._state,
      stage: this._currentStage,
      stageProgress: this._currentStageProgress,
      overallProgress: this._overallProgress,
      isIndeterminate: this._isIndeterminate,
      attempt: this._attempt,
      timestamp: this._lastTimestamp,
      detail: this._lastDetail,
    };
  }

  private _recalculateOverall(): void {
    if (this._state === 'completed') {
      this._overallProgress = 1.0;
      return;
    }

    const weights = this._policy.stageWeights;
    const totalWeight = Object.values(weights).reduce((sum, w) => sum + w, 0);

    if (totalWeight <= 0) {
      this._overallProgress = 0.0;
      return;
    }

    let completedWeight = 0;
    for (const completedStage of this._completedStages) {
      completedWeight += weights[completedStage] ?? 0;
    }

    let currentContrib = 0;
    if (this._currentStage && !this._completedStages.has(this._currentStage)) {
      const currentWeight = weights[this._currentStage] ?? 0;
      const stageProg = this._currentStageProgress ?? 0;
      currentContrib = currentWeight * stageProg;
    }

    const rawOverall = (completedWeight + currentContrib) / totalWeight;

    // MONOTONICITY & COMPLETION GUARDS:
    // 1. Overall progress must never move backwards
    // 2. Overall progress cannot reach 1.0 before explicit completion
    const clamped = Math.min(0.999, Math.max(this._overallProgress, rawOverall));
    this._overallProgress = Number(clamped.toFixed(4));
  }
}
