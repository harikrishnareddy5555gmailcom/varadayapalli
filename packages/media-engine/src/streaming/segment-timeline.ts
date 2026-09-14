/**
 * Universal Media Engine (VME) - Segment Timeline (V2.8)
 * Deterministic ordered storage and continuity verification for streaming media segments.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentValidator } from './segment-validator.js';
import type {
  MediaSegment,
  TimelineGap,
  TimelineOverlap,
  TimelineValidationResult,
} from './segment-types.js';

export interface SegmentTimelineOptions {
  readonly maxSegments?: number | undefined;
}

export class SegmentTimeline {
  private readonly _segments: MediaSegment[] = [];
  private readonly _sequenceMap = new Map<number, MediaSegment>();
  private readonly _keyMap = new Map<string, MediaSegment>();
  private readonly _maxSegments: number;
  private _isFrozen = false;

  constructor(options?: SegmentTimelineOptions) {
    this._maxSegments = options?.maxSegments ?? 20000;
  }

  get segmentCount(): number {
    return this._segments.length;
  }

  get isFrozen(): boolean {
    return this._isFrozen;
  }

  /**
   * Appends a valid MediaSegment to the timeline.
   * Enforces strict validation and duplicate rejection.
   */
  append(segment: MediaSegment): void {
    if (this._isFrozen) {
      throw new Error('Cannot append to a frozen SegmentTimeline');
    }

    if (this._segments.length >= this._maxSegments) {
      throw new Error(`SegmentTimeline capacity limit reached (${this._maxSegments} segments)`);
    }

    SegmentValidator.validateSegment(segment);

    if (this._sequenceMap.has(segment.sequenceNumber)) {
      throw new Error(
        `Duplicate sequence number ${segment.sequenceNumber} already exists in SegmentTimeline`,
      );
    }

    if (this._keyMap.has(segment.canonicalKey)) {
      throw new Error(`Duplicate canonical key "${segment.canonicalKey}" already exists in SegmentTimeline`);
    }

    // Monotonic sequence and start time check against previous segment
    const prev = this.getLast();
    if (prev) {
      if (segment.sequenceNumber <= prev.sequenceNumber) {
        throw new Error(
          `Sequence number must be strictly monotonic: received ${segment.sequenceNumber}, previous was ${prev.sequenceNumber}`,
        );
      }
      if (segment.startTimeSeconds < prev.startTimeSeconds) {
        throw new Error(
          `Start time must be monotonic: received ${segment.startTimeSeconds}s, previous was ${prev.startTimeSeconds}s`,
        );
      }
    }

    this._segments.push(segment);
    this._sequenceMap.set(segment.sequenceNumber, segment);
    this._keyMap.set(segment.canonicalKey, segment);
  }

  /**
   * Returns all segments on the timeline in chronological order.
   */
  getAll(): readonly MediaSegment[] {
    return [...this._segments];
  }

  /**
   * Returns the first segment on the timeline.
   */
  getFirst(): MediaSegment | undefined {
    return this._segments[0];
  }

  /**
   * Returns the last segment on the timeline.
   */
  getLast(): MediaSegment | undefined {
    return this._segments[this._segments.length - 1];
  }

  /**
   * Looks up a segment by exact sequence number in O(1).
   */
  getBySequence(sequenceNumber: number): MediaSegment | undefined {
    return this._sequenceMap.get(sequenceNumber);
  }

  /**
   * Calculates total duration of the timeline.
   */
  getDuration(): number {
    if (this._segments.length === 0) return 0;
    const first = this._segments[0];
    const last = this._segments[this._segments.length - 1];
    if (!first || !last) return 0;
    return Math.max(0, last.endTimeSeconds - first.startTimeSeconds);
  }

  /**
   * Returns the start time of the timeline (usually 0.0s).
   */
  getStartTime(): number {
    return this._segments[0]?.startTimeSeconds ?? 0;
  }

  /**
   * Returns the end presentation time of the timeline.
   */
  getEndTime(): number {
    return this._segments[this._segments.length - 1]?.endTimeSeconds ?? 0;
  }

  /**
   * Performs full continuity validation across all segments in the timeline.
   * Reports gaps, overlaps, and structural anomalies.
   */
  validate(toleranceSeconds = 0.001): TimelineValidationResult {
    const errors: string[] = [];
    const gaps: TimelineGap[] = [];
    const overlaps: TimelineOverlap[] = [];

    if (this._segments.length === 0) {
      return {
        isValid: true,
        errors: [],
        totalDurationSeconds: 0,
        segmentCount: 0,
        gaps: [],
        overlaps: [],
      };
    }

    for (let i = 0; i < this._segments.length; i++) {
      const seg = this._segments[i];
      if (!seg) continue;

      try {
        SegmentValidator.validateSegment(seg);
      } catch (err: any) {
        errors.push(`Segment index [${i}] invalid: ${err.message}`);
      }

      if (i > 0) {
        const prev = this._segments[i - 1];
        if (prev) {
          const pairResult = SegmentValidator.validatePair(prev, seg, toleranceSeconds);
          if (pairResult.error) {
            errors.push(pairResult.error);
          }
          if (pairResult.gap) {
            gaps.push(pairResult.gap);
            errors.push(
              `Gap of ${pairResult.gap.gapDurationSeconds.toFixed(3)}s detected between sequences ${prev.sequenceNumber} and ${seg.sequenceNumber}`,
            );
          }
          if (pairResult.overlap) {
            overlaps.push(pairResult.overlap);
            errors.push(
              `Overlap of ${pairResult.overlap.overlapDurationSeconds.toFixed(3)}s detected between sequences ${prev.sequenceNumber} and ${seg.sequenceNumber}`,
            );
          }
        }
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      totalDurationSeconds: this.getDuration(),
      segmentCount: this._segments.length,
      gaps,
      overlaps,
    };
  }

  /**
   * Deeply freezes the timeline and all contained segment objects.
   */
  freeze(): this {
    this._isFrozen = true;
    for (const segment of this._segments) {
      Object.freeze(segment);
      if (segment.byteRange) Object.freeze(segment.byteRange);
      if (segment.metadata) Object.freeze(segment.metadata);
    }
    Object.freeze(this._segments);
    return this;
  }
}
