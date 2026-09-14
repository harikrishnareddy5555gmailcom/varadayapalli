import { describe, expect, it } from 'vitest';
import {
  SegmentIdentityBuilder,
  SegmentIndex,
  SegmentTimeline,
  type ByteRange,
  type MediaSegment,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';

describe('VME V2.8: Segment Timeline & Index Unit Suite', () => {
  const assetId = createMediaAssetId('asset_timeline_1');
  const repId = createRepresentationId('rep_720p');

  const createMockSegment = (
    seq: number,
    start: number,
    duration: number,
    byteRange?: ByteRange,
  ): MediaSegment => {
    const canonicalKey = SegmentIdentityBuilder.buildMediaSegmentKey(assetId, repId, 1, seq);
    return {
      segmentId: `seg_${seq}`,
      canonicalKey,
      assetId,
      representationId: repId,
      representationVersion: 1,
      sequenceNumber: seq,
      startTimeSeconds: start,
      durationSeconds: duration,
      endTimeSeconds: start + duration,
      byteRange,
      byteLength: byteRange ? byteRange.end - byteRange.start + 1 : undefined,
      mediaType: 'video',
      container: 'mp4',
      isInitializationSegment: false,
      locationUri: `https://media.example.com/${assetId}/${repId}/seg_${seq}.m4s`,
      certificationState: 'CERTIFIED',
    };
  };

  describe('1. SegmentTimeline Ordering, Duration & Validation', () => {
    it('appends sequential segments and validates a continuous timeline', () => {
      const timeline = new SegmentTimeline();
      timeline.append(createMockSegment(0, 0.0, 2.0));
      timeline.append(createMockSegment(1, 2.0, 2.0));
      timeline.append(createMockSegment(2, 4.0, 2.0));
      timeline.append(createMockSegment(3, 6.0, 2.0));

      expect(timeline.segmentCount).toBe(4);
      expect(timeline.getDuration()).toBe(8.0);
      expect(timeline.getStartTime()).toBe(0.0);
      expect(timeline.getEndTime()).toBe(8.0);

      const validation = timeline.validate();
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(validation.gaps).toHaveLength(0);
      expect(validation.overlaps).toHaveLength(0);
    });

    it('detects unexplained gaps in non-continuous timelines', () => {
      const timeline = new SegmentTimeline();
      timeline.append(createMockSegment(0, 0.0, 2.0));
      // Segment 1 ends at 4.0, but segment 2 starts at 4.5 -> 0.5s gap
      timeline.append(createMockSegment(1, 2.0, 2.0));
      timeline.append(createMockSegment(2, 4.5, 2.0));

      const validation = timeline.validate();
      expect(validation.isValid).toBe(false);
      expect(validation.gaps).toHaveLength(1);
      expect(validation.gaps[0]?.gapDurationSeconds).toBeCloseTo(0.5, 3);
    });

    it('detects timeline overlaps explicitly', () => {
      const timeline = new SegmentTimeline();
      timeline.append(createMockSegment(0, 0.0, 2.0));
      // Segment 0 ends at 2.0, but segment 1 starts at 1.8 -> 0.2s overlap
      timeline.append(createMockSegment(1, 1.8, 2.0));

      const validation = timeline.validate();
      expect(validation.isValid).toBe(false);
      expect(validation.overlaps).toHaveLength(1);
      expect(validation.overlaps[0]?.overlapDurationSeconds).toBeCloseTo(0.2, 3);
    });

    it('rejects duplicate sequence numbers on append', () => {
      const timeline = new SegmentTimeline();
      timeline.append(createMockSegment(0, 0.0, 2.0));
      expect(() => timeline.append(createMockSegment(0, 2.0, 2.0))).toThrow();
    });
  });

  describe('2. SegmentIndex Lookups & Boundary Cases', () => {
    const timeline = new SegmentTimeline();
    timeline.append(createMockSegment(0, 0.0, 2.0));
    timeline.append(createMockSegment(1, 2.0, 2.0));
    timeline.append(createMockSegment(2, 4.0, 2.0));
    timeline.append(createMockSegment(3, 6.0, 2.0));

    const index = new SegmentIndex(timeline);

    it('provides O(1) sequence lookup', () => {
      expect(index.getSegmentBySequence(0)?.segmentId).toBe('seg_0');
      expect(index.getSegmentBySequence(2)?.segmentId).toBe('seg_2');
      expect(index.getSegmentBySequence(99)).toBeUndefined();
    });

    it('provides O(log n) presentation time binary search lookup', () => {
      // time = 0 (start boundary)
      expect(index.getSegmentAtTime(0.0)?.sequenceNumber).toBe(0);

      // time = 1.5 (inside segment 0)
      expect(index.getSegmentAtTime(1.5)?.sequenceNumber).toBe(0);

      // time = 2.0 (boundary between segment 0 and 1 -> matches segment 1 start)
      expect(index.getSegmentAtTime(2.0)?.sequenceNumber).toBe(1);

      // time = 5.9 (inside segment 2)
      expect(index.getSegmentAtTime(5.9)?.sequenceNumber).toBe(2);

      // time = 8.0 (exact end of last segment)
      expect(index.getSegmentAtTime(8.0)?.sequenceNumber).toBe(3);

      // time out of range
      expect(index.getSegmentAtTime(-1.0)).toBeUndefined();
      expect(index.getSegmentAtTime(8.1)).toBeUndefined();
    });

    it('provides range queries covering intersecting segments', () => {
      // Range [1.0s, 5.0s] covers seq 0 (0-2s), seq 1 (2-4s), and seq 2 (4-6s)
      const range = index.getSegmentsInRange(1.0, 5.0);
      expect(range.map((s) => s.sequenceNumber)).toEqual([0, 1, 2]);

      // Range [2.1s, 3.9s] covers only seq 1
      const single = index.getSegmentsInRange(2.1, 3.9);
      expect(single.map((s) => s.sequenceNumber)).toEqual([1]);
    });
  });
});
