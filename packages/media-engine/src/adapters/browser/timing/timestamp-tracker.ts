/**
 * Universal Media Engine (VME) - Timestamp Tracker
 * Internal timing abstraction for presentation timestamps (PTS), duration, monotonicity tracking,
 * and VFR timing preservation without inventing artificial frame rates.
 */

import { VmeError } from '../../../errors.js';

export interface TimestampEntry {
  readonly ptsMicroseconds: number;
  readonly durationMicroseconds?: number;
}

export class TimestampTracker {
  private lastPtsUs = -1;
  private firstPtsUs = -1;
  private totalFrameCount = 0;
  private readonly ptsHistoryUs: number[] = [];

  registerTimestamp(ptsMicroseconds: number, durationMicroseconds?: number): TimestampEntry {
    if (ptsMicroseconds < 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `Invalid negative timestamp: ${ptsMicroseconds}µs`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (this.lastPtsUs >= 0 && ptsMicroseconds <= this.lastPtsUs) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `Non-monotonic timestamp detected: current ${ptsMicroseconds}µs <= previous ${this.lastPtsUs}µs`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (this.firstPtsUs < 0) {
      this.firstPtsUs = ptsMicroseconds;
    }

    this.lastPtsUs = ptsMicroseconds;
    this.totalFrameCount++;
    this.ptsHistoryUs.push(ptsMicroseconds);

    return {
      ptsMicroseconds,
      ...(durationMicroseconds !== undefined ? { durationMicroseconds } : {}),
    };
  }

  get frameCount(): number {
    return this.totalFrameCount;
  }

  get startPtsUs(): number {
    return this.firstPtsUs >= 0 ? this.firstPtsUs : 0;
  }

  get lastPtsUsValue(): number {
    return this.lastPtsUs >= 0 ? this.lastPtsUs : 0;
  }

  get durationUs(): number {
    if (this.totalFrameCount === 0 || this.firstPtsUs < 0) return 0;
    return this.lastPtsUs - this.firstPtsUs;
  }

  get durationSeconds(): number {
    return this.durationUs / 1000000;
  }

  calculateObservedFps(): number | undefined {
    if (this.totalFrameCount < 2 || this.durationUs <= 0) return undefined;
    return (this.totalFrameCount - 1) / (this.durationUs / 1000000);
  }

  reset(): void {
    this.lastPtsUs = -1;
    this.firstPtsUs = -1;
    this.totalFrameCount = 0;
    this.ptsHistoryUs.length = 0;
  }
}
