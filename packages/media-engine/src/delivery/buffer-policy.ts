/**
 * Universal Media Engine (VME) - Buffer Policy & Targets (V2.2)
 * Framework-independent buffer evaluation policy and target configuration.
 * Purely declarative reasoning: does not perform network requests or modify media.
 */

import type { PlaybackState } from '../playback/playback-state.js';

export type BufferDecision =
  | 'START_PLAYBACK'
  | 'STARTUP_WAIT'
  | 'BUFFER_ENOUGH'
  | 'BUFFER_LOW'
  | 'BUFFER_CRITICAL'
  | 'RECOVERY_REQUIRED';

export interface BufferTargetsConfig {
  readonly minBufferSeconds?: number | undefined;
  readonly targetBufferSeconds?: number | undefined;
  readonly maxBufferSeconds?: number | undefined;
  readonly startupMinBufferSeconds?: number | undefined;
  readonly criticalThresholdSeconds?: number | undefined;
  readonly memoryConstrainedMaxBufferSeconds?: number | undefined;
}

export interface BufferEvaluationContext {
  readonly bufferedAheadSeconds: number;
  readonly playbackState: PlaybackState;
  readonly isStartup?: boolean | undefined;
  readonly stallCount?: number | undefined;
  readonly estimatedThroughputBps?: number | undefined;
  readonly isMemoryConstrained?: boolean | undefined;
  readonly isOnline?: boolean | undefined;
}

export interface BufferEvaluationResult {
  readonly decision: BufferDecision;
  readonly bufferedAheadSeconds: number;
  readonly targetBufferSeconds: number;
  readonly minBufferSeconds: number;
  readonly maxBufferSeconds: number;
  readonly isBufferLow: boolean;
  readonly isBufferCritical: boolean;
  readonly reason: string;
}

export class BufferPolicy {
  private readonly _minBufferSeconds: number;
  private readonly _targetBufferSeconds: number;
  private readonly _maxBufferSeconds: number;
  private readonly _startupMinBufferSeconds: number;
  private readonly _criticalThresholdSeconds: number;
  private readonly _memoryConstrainedMaxBufferSeconds: number;

  constructor(config?: BufferTargetsConfig) {
    this._minBufferSeconds = config?.minBufferSeconds ?? 2.0;
    this._targetBufferSeconds = config?.targetBufferSeconds ?? 10.0;
    this._maxBufferSeconds = config?.maxBufferSeconds ?? 30.0;
    this._startupMinBufferSeconds = config?.startupMinBufferSeconds ?? 1.0;
    this._criticalThresholdSeconds = config?.criticalThresholdSeconds ?? 0.5;
    this._memoryConstrainedMaxBufferSeconds = config?.memoryConstrainedMaxBufferSeconds ?? 6.0;
  }

  get minBufferSeconds(): number {
    return this._minBufferSeconds;
  }

  get targetBufferSeconds(): number {
    return this._targetBufferSeconds;
  }

  get maxBufferSeconds(): number {
    return this._maxBufferSeconds;
  }

  get startupMinBufferSeconds(): number {
    return this._startupMinBufferSeconds;
  }

  get criticalThresholdSeconds(): number {
    return this._criticalThresholdSeconds;
  }

  evaluate(context: BufferEvaluationContext): BufferEvaluationResult {
    const {
      bufferedAheadSeconds,
      playbackState,
      isStartup = false,
      stallCount = 0,
      isMemoryConstrained = false,
      isOnline = true,
    } = context;

    // Apply memory constraints to maximum buffer target
    const effectiveMaxBuffer = isMemoryConstrained
      ? Math.min(this._maxBufferSeconds, this._memoryConstrainedMaxBufferSeconds)
      : this._maxBufferSeconds;

    // 1. Critical offline / recovery condition
    if (!isOnline && bufferedAheadSeconds <= 0) {
      return {
        decision: 'RECOVERY_REQUIRED',
        bufferedAheadSeconds,
        targetBufferSeconds: this._targetBufferSeconds,
        minBufferSeconds: this._minBufferSeconds,
        maxBufferSeconds: effectiveMaxBuffer,
        isBufferLow: true,
        isBufferCritical: true,
        reason: 'Device is offline and buffer is depleted',
      };
    }

    // 2. High stall frequency requiring recovery
    if (stallCount >= 3 && bufferedAheadSeconds <= this._criticalThresholdSeconds) {
      return {
        decision: 'RECOVERY_REQUIRED',
        bufferedAheadSeconds,
        targetBufferSeconds: this._targetBufferSeconds,
        minBufferSeconds: this._minBufferSeconds,
        maxBufferSeconds: effectiveMaxBuffer,
        isBufferLow: true,
        isBufferCritical: true,
        reason: `Repeated stalls (${stallCount}) with critical buffer (${bufferedAheadSeconds.toFixed(2)}s)`,
      };
    }

    // 3. Startup Buffering Evaluation
    if (isStartup || playbackState === 'LOADING' || playbackState === 'READY') {
      if (bufferedAheadSeconds >= this._startupMinBufferSeconds) {
        return {
          decision: 'START_PLAYBACK',
          bufferedAheadSeconds,
          targetBufferSeconds: this._targetBufferSeconds,
          minBufferSeconds: this._minBufferSeconds,
          maxBufferSeconds: effectiveMaxBuffer,
          isBufferLow: false,
          isBufferCritical: false,
          reason: `Startup buffer met (${bufferedAheadSeconds.toFixed(2)}s >= ${this._startupMinBufferSeconds}s)`,
        };
      } else {
        return {
          decision: 'STARTUP_WAIT',
          bufferedAheadSeconds,
          targetBufferSeconds: this._targetBufferSeconds,
          minBufferSeconds: this._minBufferSeconds,
          maxBufferSeconds: effectiveMaxBuffer,
          isBufferLow: true,
          isBufferCritical: bufferedAheadSeconds < this._criticalThresholdSeconds,
          reason: `Awaiting startup buffer (${bufferedAheadSeconds.toFixed(2)}s < ${this._startupMinBufferSeconds}s)`,
        };
      }
    }

    // 4. Steady-State Playback Buffering Evaluation
    if (bufferedAheadSeconds <= this._criticalThresholdSeconds) {
      return {
        decision: 'BUFFER_CRITICAL',
        bufferedAheadSeconds,
        targetBufferSeconds: this._targetBufferSeconds,
        minBufferSeconds: this._minBufferSeconds,
        maxBufferSeconds: effectiveMaxBuffer,
        isBufferLow: true,
        isBufferCritical: true,
        reason: `Buffer critically low (${bufferedAheadSeconds.toFixed(2)}s <= ${this._criticalThresholdSeconds}s)`,
      };
    }

    if (bufferedAheadSeconds < this._minBufferSeconds) {
      return {
        decision: 'BUFFER_LOW',
        bufferedAheadSeconds,
        targetBufferSeconds: this._targetBufferSeconds,
        minBufferSeconds: this._minBufferSeconds,
        maxBufferSeconds: effectiveMaxBuffer,
        isBufferLow: true,
        isBufferCritical: false,
        reason: `Buffer below minimum threshold (${bufferedAheadSeconds.toFixed(2)}s < ${this._minBufferSeconds}s)`,
      };
    }

    return {
      decision: 'BUFFER_ENOUGH',
      bufferedAheadSeconds,
      targetBufferSeconds: this._targetBufferSeconds,
      minBufferSeconds: this._minBufferSeconds,
      maxBufferSeconds: effectiveMaxBuffer,
      isBufferLow: false,
      isBufferCritical: false,
      reason: `Buffer healthy (${bufferedAheadSeconds.toFixed(2)}s >= ${this._minBufferSeconds}s)`,
    };
  }
}
