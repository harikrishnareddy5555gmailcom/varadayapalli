/**
 * Universal Media Engine (VME) - Track Timing Resolver & Media Timeline
 * Derives exact DTS, PTS, duration, and presentation timestamps in microseconds from MP4 timing tables
 * (timescale, stts, ctts, stss, elst). Guarantees O(runs) memory overhead with zero cumulative rounding drift.
 */

import { VmeError } from '../../../errors.js';
import type {
  CttsEntry,
  SttsEntry,
} from '../../../validation/isobmff/sample-table-parser.js';
import type { ElstEntry } from '../../../validation/isobmff/isobmff-parser.js';

export interface SampleTimingInfo {
  readonly sampleIndex: number;
  readonly dtsTicks: number;
  readonly ptsTicks: number;
  readonly durationTicks: number;
  readonly dtsUs: number;
  readonly ptsUs: number;
  readonly durationUs: number;
  readonly isKeyframe: boolean;
}

export interface TrackTimingResolverOptions {
  readonly timescale: number;
  readonly totalSamples: number;
  readonly stts?: readonly SttsEntry[];
  readonly ctts?: readonly CttsEntry[];
  readonly elst?: readonly ElstEntry[];
  readonly movieTimescale?: number;
  readonly keyframeIndices?: readonly number[]; // 1-based indices from stss
}

export class TrackTimingResolver {
  readonly timescale: number;
  readonly totalSamples: number;
  readonly movieTimescale: number;

  private readonly sttsRuns: readonly SttsEntry[];
  private readonly sttsPrefixCount: number[];
  private readonly sttsPrefixTicks: number[];

  private readonly cttsRuns: readonly CttsEntry[];
  private readonly cttsPrefixCount: number[];

  private readonly elstRuns: readonly ElstEntry[];
  private readonly keyframeSet?: Set<number>;

  private readonly editListDelayTicks: number;
  private readonly editListMediaStartTicks: number;

  constructor(options: TrackTimingResolverOptions) {
    if (!Number.isSafeInteger(options.timescale) || options.timescale <= 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_TIMESCALE',
        message: `Invalid track timescale: ${options.timescale}. Timescale must be a positive integer.`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this.timescale = options.timescale;
    this.totalSamples = Math.max(0, options.totalSamples);
    this.movieTimescale =
      options.movieTimescale !== undefined && options.movieTimescale > 0
        ? options.movieTimescale
        : 1000;

    this.sttsRuns = options.stts ?? [];
    this.cttsRuns = options.ctts ?? [];
    this.elstRuns = options.elst ?? [];

    if (options.keyframeIndices && options.keyframeIndices.length > 0) {
      this.keyframeSet = new Set(options.keyframeIndices);
    }

    // Build compact prefix index for stts runs: O(runs) memory
    this.sttsPrefixCount = [0];
    this.sttsPrefixTicks = [0];
    let totalSttsSamples = 0;
    let accumulatedDts = 0;

    for (const run of this.sttsRuns) {
      if (run.sampleCount <= 0 || run.sampleDelta < 0) {
        throw new VmeError({
          category: 'PROCESSING',
          code: 'ERR_INVALID_STTS_TABLE',
          message: `Invalid stts entry: sampleCount=${run.sampleCount}, sampleDelta=${run.sampleDelta}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
      totalSttsSamples += run.sampleCount;
      accumulatedDts += run.sampleCount * run.sampleDelta;
      this.sttsPrefixCount.push(totalSttsSamples);
      this.sttsPrefixTicks.push(accumulatedDts);
    }

    // Build compact prefix index for ctts runs: O(runs) memory
    this.cttsPrefixCount = [0];
    let totalCttsSamples = 0;
    for (const run of this.cttsRuns) {
      totalCttsSamples += run.sampleCount;
      this.cttsPrefixCount.push(totalCttsSamples);
    }

    // Resolve edit list presentation offsets
    let delayTicks = 0;
    let startTicks = 0;

    if (this.elstRuns.length > 0) {
      const firstEdit = this.elstRuns[0]!;
      if (firstEdit.mediaTime === -1) {
        // Initial empty edit (dwell/delay before media starts)
        delayTicks = Math.round(
          (firstEdit.segmentDuration / this.movieTimescale) * this.timescale,
        );
        if (this.elstRuns.length > 1) {
          const secondEdit = this.elstRuns[1]!;
          if (secondEdit.mediaTime > 0) {
            startTicks = secondEdit.mediaTime;
          }
        }
      } else if (firstEdit.mediaTime > 0) {
        // Media offset: playback begins at mediaTime ticks into the media
        startTicks = firstEdit.mediaTime;
      }
    }

    this.editListDelayTicks = delayTicks;
    this.editListMediaStartTicks = startTicks;
  }

  /**
   * Resolves exact timing for sample index (0-based).
   */
  resolveSampleTiming(sampleIndex: number): SampleTimingInfo {
    if (!Number.isInteger(sampleIndex) || sampleIndex < 0 || sampleIndex >= this.totalSamples) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_SAMPLE_INDEX',
        message: `Sample index ${sampleIndex} is out of bounds [0, ${this.totalSamples})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    // 1. Calculate DTS from stts runs
    let dtsTicks = 0;
    let durationTicks = 1;

    if (this.sttsRuns.length > 0) {
      const runIdx = this.findRunIndex(sampleIndex, this.sttsPrefixCount);
      const run = this.sttsRuns[runIdx]!;
      const baseSample = this.sttsPrefixCount[runIdx]!;
      const baseTicks = this.sttsPrefixTicks[runIdx]!;
      const offsetInRun = sampleIndex - baseSample;

      dtsTicks = baseTicks + offsetInRun * run.sampleDelta;
      durationTicks = run.sampleDelta;
    } else {
      // Fallback for container without stts
      durationTicks = Math.round(this.timescale / 30);
      dtsTicks = sampleIndex * durationTicks;
    }

    // 2. Calculate PTS from ctts composition offsets
    let ptsTicks = dtsTicks;

    if (this.cttsRuns.length > 0) {
      const runIdx = this.findRunIndex(sampleIndex, this.cttsPrefixCount);
      if (runIdx < this.cttsRuns.length) {
        const run = this.cttsRuns[runIdx]!;
        ptsTicks = dtsTicks + run.sampleOffset;
      }
    }

    // 3. Apply Edit List (elst) adjustments
    ptsTicks = ptsTicks - this.editListMediaStartTicks + this.editListDelayTicks;

    // 4. Convert ticks to microseconds with deterministic rounding
    const dtsUs = TrackTimingResolver.ticksToMicroseconds(dtsTicks, this.timescale);
    const ptsUs = TrackTimingResolver.ticksToMicroseconds(ptsTicks, this.timescale);
    const durationUs = TrackTimingResolver.ticksToMicroseconds(durationTicks, this.timescale);

    // 5. Determine keyframe status (1-based sample number)
    const sampleNumber = sampleIndex + 1;
    const isKeyframe = this.keyframeSet ? this.keyframeSet.has(sampleNumber) : true;

    return {
      sampleIndex,
      dtsTicks,
      ptsTicks,
      durationTicks,
      dtsUs,
      ptsUs,
      durationUs,
      isKeyframe,
    };
  }

  /**
   * Converts timescale ticks to integer microseconds without cumulative drift.
   */
  static ticksToMicroseconds(ticks: number, timescale: number): number {
    if (timescale <= 0) return 0;
    return Math.round((ticks * 1_000_000) / timescale);
  }

  /**
   * Converts microseconds to timescale ticks.
   */
  static microsecondsToTicks(microseconds: number, timescale: number): number {
    if (timescale <= 0) return 0;
    return Math.round((microseconds * timescale) / 1_000_000);
  }

  /**
   * Finds the run index corresponding to a sample index via binary search.
   */
  private findRunIndex(sampleIndex: number, prefixCount: number[]): number {
    let low = 0;
    let high = prefixCount.length - 2;

    while (low <= high) {
      const mid = (low + high) >> 1;
      const start = prefixCount[mid]!;
      const end = prefixCount[mid + 1]!;

      if (sampleIndex >= start && sampleIndex < end) {
        return mid;
      }
      if (sampleIndex < start) {
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }

    return Math.max(0, prefixCount.length - 2);
  }
}

/**
 * Common media presentation timeline for multi-track A/V alignment.
 */
export class MediaTimeline {
  /**
   * Normalizes video and audio track presentation timing against a common presentation timeline.
   */
  static calculatePresentationAlignment(
    videoResolver: TrackTimingResolver,
    audioResolver?: TrackTimingResolver,
  ): {
    readonly videoStartUs: number;
    readonly audioStartUs: number;
    readonly trackLeadUs: number;
  } {
    const videoStartUs =
      videoResolver.totalSamples > 0
        ? videoResolver.resolveSampleTiming(0).ptsUs
        : 0;

    const audioStartUs =
      audioResolver && audioResolver.totalSamples > 0
        ? audioResolver.resolveSampleTiming(0).ptsUs
        : videoStartUs;

    // trackLeadUs = difference between audio start and video start
    const trackLeadUs = audioStartUs - videoStartUs;

    return {
      videoStartUs,
      audioStartUs,
      trackLeadUs,
    };
  }
}
