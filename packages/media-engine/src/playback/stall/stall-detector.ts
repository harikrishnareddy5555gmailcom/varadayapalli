/**
 * Universal Media Engine (VME) - Playback Stall Detector (V2.1)
 * Deterministic stall detector separating genuine MEDIA_STALL from
 * environmental conditions (BACKGROUND_TAB, CI_ENVIRONMENT, GPU_COMPOSITOR).
 */

export type StallAttribution =
  | 'MEDIA_STALL'
  | 'BACKGROUND_TAB'
  | 'CI_ENVIRONMENT'
  | 'GPU_COMPOSITOR';

export interface StallEnvironmentContext {
  readonly isBackgroundTab?: boolean;
  readonly isHeadlessEnvironment?: boolean;
  readonly isCompositorThrottled?: boolean;
}

export interface StallEventDetails {
  readonly stallCount: number;
  readonly stallDurationMs: number;
  readonly currentPosition: number;
  readonly attribution: StallAttribution;
  readonly isVmeDefect: boolean;
}

export class StallDetector {
  private _stallCount = 0;
  private _totalStallDurationMs = 0;
  private _maxContinuousStallMs = 0;
  private _stallStartTime: number | null = null;
  private _lastPosition = 0;
  private _lastProgressTime = Date.now();
  private readonly _stallThresholdMs: number;

  constructor(options?: { stallThresholdMs?: number }) {
    this._stallThresholdMs = options?.stallThresholdMs ?? 250;
  }

  get stallCount(): number {
    return this._stallCount;
  }

  get totalStallDurationMs(): number {
    return this._totalStallDurationMs;
  }

  get maxContinuousStallMs(): number {
    return this._maxContinuousStallMs;
  }

  get isCurrentlyStalled(): boolean {
    return this._stallStartTime !== null;
  }

  /**
   * Called on playback time update or timer checkpoint to evaluate progress.
   */
  checkProgress(
    currentPosition: number,
    isPlaying: boolean,
    env?: StallEnvironmentContext,
  ): StallEventDetails | null {
    const now = Date.now();

    if (!isPlaying) {
      if (this._stallStartTime !== null) {
        this.resolveStall();
      }
      this._lastPosition = currentPosition;
      this._lastProgressTime = now;
      return null;
    }

    const posDelta = Math.abs(currentPosition - this._lastPosition);

    if (posDelta > 0.01) {
      // Position progressed cleanly
      if (this._stallStartTime !== null) {
        this.resolveStall();
      }
      this._lastPosition = currentPosition;
      this._lastProgressTime = now;
      return null;
    }

    // Position did not advance
    const timeSinceLastProgress = now - this._lastProgressTime;

    if (timeSinceLastProgress >= this._stallThresholdMs) {
      if (this._stallStartTime === null) {
        // New stall event triggered
        this._stallStartTime = this._lastProgressTime;
        this._stallCount += 1;
      }

      const currentStallDuration = now - this._stallStartTime;
      const attribution = this.attributeStall(env);

      return {
        stallCount: this._stallCount,
        stallDurationMs: currentStallDuration,
        currentPosition,
        attribution,
        isVmeDefect: attribution === 'MEDIA_STALL',
      };
    }

    return null;
  }

  resolveStall(): number {
    if (this._stallStartTime === null) {
      return 0;
    }

    const stallDuration = Date.now() - this._stallStartTime;
    this._totalStallDurationMs += stallDuration;
    if (stallDuration > this._maxContinuousStallMs) {
      this._maxContinuousStallMs = stallDuration;
    }
    this._stallStartTime = null;
    return stallDuration;
  }

  attributeStall(env?: StallEnvironmentContext): StallAttribution {
    if (env?.isBackgroundTab) {
      return 'BACKGROUND_TAB';
    }
    if (env?.isHeadlessEnvironment) {
      return 'CI_ENVIRONMENT';
    }
    if (env?.isCompositorThrottled) {
      return 'GPU_COMPOSITOR';
    }
    return 'MEDIA_STALL';
  }

  reset(): void {
    this._stallCount = 0;
    this._totalStallDurationMs = 0;
    this._maxContinuousStallMs = 0;
    this._stallStartTime = null;
    this._lastPosition = 0;
    this._lastProgressTime = Date.now();
  }
}
