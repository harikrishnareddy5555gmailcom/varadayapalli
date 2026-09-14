import { describe, expect, it } from 'vitest';
import {
  SegmentBoundaryPolicy,
  VodSegmenter,
  RepresentationPackager,
  InitializationBuilder,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';

describe('VME V2.9: Segmentation & Boundary Policy Unit Suite', () => {
  const assetId = createMediaAssetId('asset_vod_seg_1');
  const repId = createRepresentationId('rep_1080p');

  const createMockCertifiedRepresentation = (durationSeconds = 10.0): MediaRepresentation => ({
    canonicalKey: `${assetId}:${repId}:v1`,
    identity: {
      representationId: repId,
      assetId,
      version: 1,
    },
    mediaType: 'video',
    container: 'mp4',
    durationSeconds,
    totalBitrateBps: 8_000_000,
    video: {
      codec: 'avc1.640028',
      width: 1920,
      height: 1080,
      frameRate: 30,
      bitrateBps: 8_000_000,
    },
    lifecycleState: 'CERTIFIED',
    certificationState: 'CERTIFIED',
    createdAt: new Date().toISOString(),
  });

  describe('1. SegmentBoundaryPolicy & Keyframe Alignment', () => {
    it('calculates uniform candidate intervals when no keyframes are provided', () => {
      const policy = new SegmentBoundaryPolicy({ targetDurationSeconds: 4.0 });
      const intervals = policy.calculateBoundaries(10.0);

      expect(intervals).toHaveLength(3);
      // Segment 0: [0.0s, 4.0s] (4s)
      expect(intervals[0]?.startTimeSeconds).toBe(0.0);
      expect(intervals[0]?.endTimeSeconds).toBe(4.0);
      expect(intervals[0]?.durationSeconds).toBe(4.0);

      // Segment 1: [4.0s, 8.0s] (4s)
      expect(intervals[1]?.startTimeSeconds).toBe(4.0);
      expect(intervals[1]?.endTimeSeconds).toBe(8.0);
      expect(intervals[1]?.durationSeconds).toBe(4.0);

      // Segment 2: [8.0s, 10.0s] (2s)
      expect(intervals[2]?.startTimeSeconds).toBe(8.0);
      expect(intervals[2]?.endTimeSeconds).toBe(10.0);
      expect(intervals[2]?.durationSeconds).toBe(2.0);
    });

    it('aligns segment boundaries to actual keyframe timestamps without rewriting PTS', () => {
      const policy = new SegmentBoundaryPolicy({ targetDurationSeconds: 2.0 });
      // Keyframes located at 0s, 2.05s, 4.10s, 6.00s, 8.15s
      const keyframes = [0.0, 2.05, 4.10, 6.00, 8.15];
      const intervals = policy.calculateBoundaries(10.0, keyframes);

      expect(intervals.length).toBeGreaterThan(1);
      expect(intervals[0]?.startTimeSeconds).toBe(0.0);
      expect(intervals[0]?.endTimeSeconds).toBe(2.05);
      expect(intervals[0]?.isKeyframeAligned).toBe(true);

      expect(intervals[1]?.startTimeSeconds).toBe(2.05);
      expect(intervals[1]?.endTimeSeconds).toBe(4.10);
      expect(intervals[1]?.isKeyframeAligned).toBe(true);
    });
  });

  describe('2. VodSegmenter & InitializationBuilder', () => {
    it('generates deterministic MediaSegments and InitializationSegment', () => {
      const rep = createMockCertifiedRepresentation(6.0);

      const initResult = InitializationBuilder.build({
        representation: rep,
        locationUri: 'init_1080p.mp4',
      });
      expect(initResult.segment.isInitializationSegment).toBe(true);
      expect(initResult.segment.canonicalKey).toBe(`${assetId}:${repId}:v1:init`);

      const policy = new SegmentBoundaryPolicy({ targetDurationSeconds: 2.0 });
      const segmentResult = VodSegmenter.segment({
        representation: rep,
        boundaryPolicy: policy,
      });

      expect(segmentResult.segments).toHaveLength(3);
      expect(segmentResult.segments[0]?.canonicalKey).toBe(`${assetId}:${repId}:v1:seq_0`);
      expect(segmentResult.segments[1]?.canonicalKey).toBe(`${assetId}:${repId}:v1:seq_1`);
      expect(segmentResult.segments[2]?.canonicalKey).toBe(`${assetId}:${repId}:v1:seq_2`);
    });

    it('packages representation into continuous timeline and index via RepresentationPackager', () => {
      const rep = createMockCertifiedRepresentation(8.0);
      const policy = new SegmentBoundaryPolicy({ targetDurationSeconds: 4.0 });

      const result = RepresentationPackager.package({
        representation: rep,
        boundaryPolicy: policy,
      });

      expect(result.segments).toHaveLength(2);
      expect(result.timeline.segmentCount).toBe(2);
      expect(result.timeline.getDuration()).toBe(8.0);
      expect(result.index.segmentCount).toBe(2);
      expect(result.index.getSegmentAtTime(1.0)?.sequenceNumber).toBe(0);
      expect(result.index.getSegmentAtTime(5.0)?.sequenceNumber).toBe(1);
    });
  });
});
