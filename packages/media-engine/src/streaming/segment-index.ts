/**
 * Universal Media Engine (VME) - Segment Index (V2.8)
 * High-performance indexed storage offering O(1) sequence lookup and O(log n) binary search for presentation times.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentValidator } from './segment-validator.js';
import type { SegmentTimeline } from './segment-timeline.js';
import type { InitializationSegment, MediaSegment } from './segment-types.js';

export class SegmentIndex {
  private readonly _segments: readonly MediaSegment[];
  private readonly _sequenceMap: ReadonlyMap<number, MediaSegment>;
  private readonly _initializationSegment?: InitializationSegment | undefined;
  private readonly _totalDurationSeconds: number;

  constructor(timeline: SegmentTimeline, initializationSegment?: InitializationSegment | undefined) {
    if (!timeline) {
      throw new Error('SegmentTimeline is required to construct a SegmentIndex');
    }

    if (initializationSegment) {
      SegmentValidator.validateInitializationSegment(initializationSegment);
      this._initializationSegment = Object.freeze({ ...initializationSegment });
    }

    const segments = timeline.getAll();
    this._segments = Object.freeze([...segments]);

    const seqMap = new Map<number, MediaSegment>();
    for (const seg of this._segments) {
      seqMap.set(seg.sequenceNumber, seg);
    }
    this._sequenceMap = seqMap;
    this._totalDurationSeconds = timeline.getDuration();
  }

  get segmentCount(): number {
    return this._segments.length;
  }

  get totalDurationSeconds(): number {
    return this._totalDurationSeconds;
  }

  getInitializationSegment(): InitializationSegment | undefined {
    return this._initializationSegment;
  }

  getAllSegments(): readonly MediaSegment[] {
    return this._segments;
  }

  getFirstSegment(): MediaSegment | undefined {
    return this._segments[0];
  }

  getLastSegment(): MediaSegment | undefined {
    return this._segments[this._segments.length - 1];
  }

  /**
   * O(1) direct lookup by sequence number.
   */
  getSegmentBySequence(sequenceNumber: number): MediaSegment | undefined {
    return this._sequenceMap.get(sequenceNumber);
  }

  /**
   * O(log n) binary search lookup for the media segment covering the given presentation time.
   * Returns undefined if timeSeconds is negative or beyond timeline boundaries.
   */
  getSegmentAtTime(timeSeconds: number): MediaSegment | undefined {
    if (!Number.isFinite(timeSeconds) || timeSeconds < 0 || this._segments.length === 0) {
      return undefined;
    }

    const first = this._segments[0];
    const last = this._segments[this._segments.length - 1];
    if (!first || !last) return undefined;

    if (timeSeconds < first.startTimeSeconds || timeSeconds > last.endTimeSeconds) {
      return undefined;
    }

    // Binary search across sorted segments
    let low = 0;
    let high = this._segments.length - 1;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const seg = this._segments[mid];
      if (!seg) break;

      if (timeSeconds >= seg.startTimeSeconds && timeSeconds < seg.endTimeSeconds) {
        return seg;
      }

      // Edge case: exactly at the end boundary of the last segment
      if (mid === this._segments.length - 1 && Math.abs(timeSeconds - seg.endTimeSeconds) < 0.0001) {
        return seg;
      }

      if (timeSeconds < seg.startTimeSeconds) {
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }

    return undefined;
  }

  /**
   * Efficient range query returning all segments intersecting [startTimeSeconds, endTimeSeconds].
   */
  getSegmentsInRange(startTimeSeconds: number, endTimeSeconds: number): readonly MediaSegment[] {
    if (
      !Number.isFinite(startTimeSeconds) ||
      !Number.isFinite(endTimeSeconds) ||
      endTimeSeconds < startTimeSeconds ||
      this._segments.length === 0
    ) {
      return [];
    }

    const result: MediaSegment[] = [];
    for (const seg of this._segments) {
      // Overlap condition: segment.start < range.end && segment.end > range.start
      if (seg.startTimeSeconds < endTimeSeconds && seg.endTimeSeconds > startTimeSeconds) {
        result.push(seg);
      } else if (seg.startTimeSeconds >= endTimeSeconds) {
        break; // Timeline is ordered; subsequent segments will be past the range
      }
    }

    return result;
  }
}
