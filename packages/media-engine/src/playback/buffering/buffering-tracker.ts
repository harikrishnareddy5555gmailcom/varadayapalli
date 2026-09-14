/**
 * Universal Media Engine (VME) - Buffering Tracker (V2.1)
 * Framework-independent tracker for buffered ranges, buffer-ahead duration, and buffer health.
 */

export interface BufferedTimeRange {
  readonly start: number;
  readonly end: number;
}

export interface BufferingSnapshot {
  readonly currentTime: number;
  readonly duration: number;
  readonly bufferedRanges: readonly BufferedTimeRange[];
  readonly bufferedAheadSeconds: number;
  readonly isBufferDepleted: boolean;
  readonly isFullyBuffered: boolean;
}

export class BufferingTracker {
  private _ranges: BufferedTimeRange[] = [];
  private _currentTime = 0;
  private _duration = 0;

  update(ranges: readonly BufferedTimeRange[], currentTime: number, duration: number): BufferingSnapshot {
    this._ranges = ranges.map((r) => ({
      start: Math.max(0, r.start),
      end: Math.max(r.start, r.end),
    }));
    this._currentTime = Math.max(0, currentTime);
    this._duration = Math.max(0, duration);

    return this.getSnapshot();
  }

  getSnapshot(): BufferingSnapshot {
    const bufferedAheadSeconds = this.calculateBufferedAhead(this._currentTime);
    const isBufferDepleted = bufferedAheadSeconds <= 0.1 && this._currentTime < this._duration - 0.5;
    const isFullyBuffered = this._duration > 0 && this.isRangeCovered(0, this._duration);

    return {
      currentTime: this._currentTime,
      duration: this._duration,
      bufferedRanges: [...this._ranges],
      bufferedAheadSeconds,
      isBufferDepleted,
      isFullyBuffered,
    };
  }

  calculateBufferedAhead(position: number): number {
    for (const range of this._ranges) {
      // Allow a small 0.05s tolerance for continuous playback
      if (position >= range.start - 0.05 && position <= range.end) {
        return Math.max(0, range.end - position);
      }
    }
    return 0;
  }

  isRangeCovered(start: number, end: number): boolean {
    if (this._ranges.length === 0) return false;
    for (const range of this._ranges) {
      if (range.start <= start + 0.1 && range.end >= end - 0.1) {
        return true;
      }
    }
    return false;
  }

  reset(): void {
    this._ranges = [];
    this._currentTime = 0;
    this._duration = 0;
  }
}
