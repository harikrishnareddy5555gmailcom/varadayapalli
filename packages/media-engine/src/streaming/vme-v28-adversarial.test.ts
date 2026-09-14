import { describe, expect, it } from 'vitest';
import {
  SegmentIdentityBuilder,
  SegmentTimeline,
  SegmentValidator,
  type MediaSegment,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';

describe('VME V2.8: Streaming Segment Adversarial Suite', () => {
  const assetId = createMediaAssetId('asset_adv_stream');
  const repId = createRepresentationId('rep_adv_1080p');

  const createBaseSegment = (overrides?: Partial<MediaSegment>): MediaSegment => {
    const seq = overrides?.sequenceNumber ?? 0;
    const start = overrides?.startTimeSeconds ?? 0;
    const dur = overrides?.durationSeconds ?? 2.0;
    const end = overrides?.endTimeSeconds ?? start + dur;

    return {
      segmentId: `seg_${seq}`,
      canonicalKey: SegmentIdentityBuilder.buildMediaSegmentKey(assetId, repId, 1, seq),
      assetId,
      representationId: repId,
      representationVersion: 1,
      sequenceNumber: seq,
      startTimeSeconds: start,
      durationSeconds: dur,
      endTimeSeconds: end,
      mediaType: 'video',
      container: 'mp4',
      isInitializationSegment: false,
      locationUri: `https://media.example.com/seg_${seq}.m4s`,
      certificationState: 'CERTIFIED',
      ...overrides,
    };
  };

  describe('1. Timing & Anomaly Rejections', () => {
    it('rejects NaN, Infinity, and negative timestamps', () => {
      expect(() =>
        SegmentValidator.validateSegment(createBaseSegment({ startTimeSeconds: Number.NaN })),
      ).toThrow();

      expect(() =>
        SegmentValidator.validateSegment(createBaseSegment({ startTimeSeconds: Number.POSITIVE_INFINITY })),
      ).toThrow();

      expect(() =>
        SegmentValidator.validateSegment(createBaseSegment({ startTimeSeconds: -0.5 })),
      ).toThrow();
    });

    it('rejects zero and negative durations', () => {
      expect(() =>
        SegmentValidator.validateSegment(createBaseSegment({ durationSeconds: 0 })),
      ).toThrow();

      expect(() =>
        SegmentValidator.validateSegment(createBaseSegment({ durationSeconds: -2.0 })),
      ).toThrow();
    });

    it('rejects end time <= start time', () => {
      expect(() =>
        SegmentValidator.validateSegment(
          createBaseSegment({ startTimeSeconds: 5.0, durationSeconds: 2.0, endTimeSeconds: 4.0 }),
        ),
      ).toThrow();
    });
  });

  describe('2. Cross-Asset & Sequence Injections', () => {
    it('detects and rejects cross-asset segment pairs on a timeline', () => {
      const segA = createBaseSegment({ sequenceNumber: 0, startTimeSeconds: 0, durationSeconds: 2, endTimeSeconds: 2 });
      const segB = createBaseSegment({
        sequenceNumber: 1,
        startTimeSeconds: 2,
        durationSeconds: 2,
        endTimeSeconds: 4,
        assetId: createMediaAssetId('other_asset'),
      });

      const result = SegmentValidator.validatePair(segA, segB);
      expect(result.error).toContain('Cross-asset segment transition');
    });

    it('detects and rejects cross-representation segment transitions', () => {
      const segA = createBaseSegment({ sequenceNumber: 0, startTimeSeconds: 0, durationSeconds: 2, endTimeSeconds: 2 });
      const segB = createBaseSegment({
        sequenceNumber: 1,
        startTimeSeconds: 2,
        durationSeconds: 2,
        endTimeSeconds: 4,
        representationId: createRepresentationId('other_rep'),
      });

      const result = SegmentValidator.validatePair(segA, segB);
      expect(result.error).toContain('Cross-representation segment transition');
    });
  });

  describe('3. Frozen Timeline Protection', () => {
    it('prevents appending to a frozen timeline', () => {
      const timeline = new SegmentTimeline();
      timeline.append(createBaseSegment({ sequenceNumber: 0, startTimeSeconds: 0, durationSeconds: 2 }));
      timeline.freeze();

      expect(() =>
        timeline.append(createBaseSegment({ sequenceNumber: 1, startTimeSeconds: 2, durationSeconds: 2 })),
      ).toThrow('frozen');
    });
  });
});
