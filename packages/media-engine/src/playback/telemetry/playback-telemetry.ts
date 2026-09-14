/**
 * Universal Media Engine (VME) - Playback Telemetry Engine (V2.1)
 * Captures comprehensive, auditable playback session telemetry.
 */

import type { StallAttribution } from '../stall/stall-detector.js';

export interface PlaybackTelemetry {
  readonly sessionId: string;
  readonly startupLatencyMs: number;
  readonly firstPlayableFrameLatencyMs: number;
  readonly currentPositionSeconds: number;
  readonly totalDurationSeconds: number;
  readonly bufferedAheadSeconds: number;
  readonly presentedFrames: number;
  readonly renderDroppedFrames: number;
  readonly totalStallEvents: number;
  readonly totalStallDurationMs: number;
  readonly maxContinuousStallMs: number;
  readonly totalSeeks: number;
  readonly averageSeekLatencyMs: number;
  readonly hasEndedNormally: boolean;
  readonly errorCount: number;
  readonly lastError?: string | undefined;
  readonly faultAttribution: StallAttribution | 'NONE';
  readonly isVmeDefect: boolean;
}

export class PlaybackTelemetryCollector {
  private readonly _sessionId: string;
  private _loadStartTimestamp = 0;
  private _metadataLoadedTimestamp = 0;
  private _firstPlayableTimestamp = 0;
  private _currentPositionSeconds = 0;
  private _totalDurationSeconds = 0;
  private _bufferedAheadSeconds = 0;
  private _presentedFrames = 0;
  private _renderDroppedFrames = 0;
  private _totalStalls = 0;
  private _totalStallDurationMs = 0;
  private _maxContinuousStallMs = 0;
  private _totalSeeks = 0;
  private _totalSeekDurationMs = 0;
  private _seekStartTimestamp = 0;
  private _hasEndedNormally = false;
  private _errorCount = 0;
  private _lastError: string | undefined = undefined;
  private _faultAttribution: StallAttribution | 'NONE' = 'NONE';
  private _isVmeDefect = false;

  constructor(sessionId?: string) {
    this._sessionId = sessionId ?? `play-session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  get sessionId(): string {
    return this._sessionId;
  }

  onLoadStart(): void {
    this._loadStartTimestamp = Date.now();
  }

  onMetadataLoaded(duration: number): void {
    this._metadataLoadedTimestamp = Date.now();
    this._totalDurationSeconds = duration;
  }

  onFirstPlayableFrame(): void {
    if (this._firstPlayableTimestamp === 0) {
      this._firstPlayableTimestamp = Date.now();
    }
  }

  onTimeUpdate(position: number, duration?: number): void {
    this._currentPositionSeconds = position;
    if (duration !== undefined && duration > 0) {
      this._totalDurationSeconds = duration;
    }
  }

  onBufferingUpdate(bufferedAhead: number): void {
    this._bufferedAheadSeconds = bufferedAhead;
  }

  onFrameRenderStats(presented: number, dropped: number): void {
    this._presentedFrames = presented;
    this._renderDroppedFrames = dropped;
  }

  onSeekStart(): void {
    this._totalSeeks += 1;
    this._seekStartTimestamp = Date.now();
  }

  onSeekCompleted(): void {
    if (this._seekStartTimestamp > 0) {
      const seekDuration = Date.now() - this._seekStartTimestamp;
      this._totalSeekDurationMs += seekDuration;
      this._seekStartTimestamp = 0;
    }
  }

  onStallEvent(durationMs: number, attribution: StallAttribution): void {
    this._totalStalls += 1;
    this._totalStallDurationMs += durationMs;
    if (durationMs > this._maxContinuousStallMs) {
      this._maxContinuousStallMs = durationMs;
    }
    this._faultAttribution = attribution;
    if (attribution === 'MEDIA_STALL') {
      this._isVmeDefect = true;
    }
  }

  onEnded(): void {
    this._hasEndedNormally = true;
  }

  onError(message: string): void {
    this._errorCount += 1;
    this._lastError = message;
  }

  getSnapshot(): PlaybackTelemetry {
    const startupLatencyMs =
      this._metadataLoadedTimestamp > 0 && this._loadStartTimestamp > 0
        ? this._metadataLoadedTimestamp - this._loadStartTimestamp
        : 0;

    const firstPlayableFrameLatencyMs =
      this._firstPlayableTimestamp > 0 && this._loadStartTimestamp > 0
        ? this._firstPlayableTimestamp - this._loadStartTimestamp
        : 0;

    const averageSeekLatencyMs =
      this._totalSeeks > 0 ? Number((this._totalSeekDurationMs / this._totalSeeks).toFixed(2)) : 0;

    return {
      sessionId: this._sessionId,
      startupLatencyMs,
      firstPlayableFrameLatencyMs,
      currentPositionSeconds: this._currentPositionSeconds,
      totalDurationSeconds: this._totalDurationSeconds,
      bufferedAheadSeconds: this._bufferedAheadSeconds,
      presentedFrames: this._presentedFrames,
      renderDroppedFrames: this._renderDroppedFrames,
      totalStallEvents: this._totalStalls,
      totalStallDurationMs: this._totalStallDurationMs,
      maxContinuousStallMs: this._maxContinuousStallMs,
      totalSeeks: this._totalSeeks,
      averageSeekLatencyMs,
      hasEndedNormally: this._hasEndedNormally,
      errorCount: this._errorCount,
      lastError: this._lastError,
      faultAttribution: this._faultAttribution,
      isVmeDefect: this._isVmeDefect,
    };
  }

  reset(): void {
    this._loadStartTimestamp = 0;
    this._metadataLoadedTimestamp = 0;
    this._firstPlayableTimestamp = 0;
    this._currentPositionSeconds = 0;
    this._totalDurationSeconds = 0;
    this._bufferedAheadSeconds = 0;
    this._presentedFrames = 0;
    this._renderDroppedFrames = 0;
    this._totalStalls = 0;
    this._totalStallDurationMs = 0;
    this._maxContinuousStallMs = 0;
    this._totalSeeks = 0;
    this._totalSeekDurationMs = 0;
    this._seekStartTimestamp = 0;
    this._hasEndedNormally = false;
    this._errorCount = 0;
    this._lastError = undefined;
    this._faultAttribution = 'NONE';
    this._isVmeDefect = false;
  }
}
