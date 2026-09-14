import { describe, expect, it } from 'vitest';
import {
  SegmentIdentityBuilder,
  SegmentValidator,
  type ByteRange,
  type InitializationSegment,
  type MediaSegment,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';

describe('VME V2.8: Streaming Segment Unit Suite', () => {
  const assetId = createMediaAssetId('asset_stream_1');
  const repId = createRepresentationId('rep_1080p');

  const createMockSegment = (
    seq: number,
    start: number,
    duration: number,
    byteRange?: ByteRange,
  ): MediaSegment => {
    const canonicalKey = SegmentIdentityBuilder.buildMediaSegmentKey(assetId, repId, 1, seq);
    const end = start + duration;
    return {
      segmentId: `seg_${seq}`,
      canonicalKey,
      assetId,
      representationId: repId,
      representationVersion: 1,
      sequenceNumber: seq,
      startTimeSeconds: start,
      durationSeconds: duration,
      endTimeSeconds: end,
      byteRange,
      byteLength: byteRange ? byteRange.end - byteRange.start + 1 : undefined,
      mediaType: 'video',
      container: 'mp4',
      isInitializationSegment: false,
      locationUri: `https://media.example.com/${assetId}/${repId}/seg_${seq}.m4s`,
      certificationState: 'CERTIFIED',
    };
  };

  describe('1. Canonical Identity Construction & Parsing', () => {
    it('builds and parses deterministic media segment canonical keys', () => {
      const key = SegmentIdentityBuilder.buildMediaSegmentKey(assetId, repId, 2, 42);
      expect(key).toBe(`${assetId}:${repId}:v2:seq_42`);

      const parsed = SegmentIdentityBuilder.parseCanonicalKey(key);
      expect(parsed.assetId).toBe(assetId);
      expect(parsed.representationId).toBe(repId);
      expect(parsed.version).toBe(2);
      expect(parsed.sequenceNumber).toBe(42);
      expect(parsed.isInitializationSegment).toBe(false);
    });

    it('builds and parses deterministic initialization segment canonical keys', () => {
      const initKey = SegmentIdentityBuilder.buildInitSegmentKey(assetId, repId, 1);
      expect(initKey).toBe(`${assetId}:${repId}:v1:init`);

      const parsed = SegmentIdentityBuilder.parseCanonicalKey(initKey);
      expect(parsed.assetId).toBe(assetId);
      expect(parsed.representationId).toBe(repId);
      expect(parsed.version).toBe(1);
      expect(parsed.isInitializationSegment).toBe(true);
      expect(parsed.sequenceNumber).toBeUndefined();
    });

    it('throws error when building identity with invalid parameters', () => {
      expect(() => SegmentIdentityBuilder.buildMediaSegmentKey('', repId, 1, 0)).toThrow();
      expect(() => SegmentIdentityBuilder.buildMediaSegmentKey(assetId, '', 1, 0)).toThrow();
      expect(() => SegmentIdentityBuilder.buildMediaSegmentKey(assetId, repId, 0, 0)).toThrow(); // version < 1
      expect(() => SegmentIdentityBuilder.buildMediaSegmentKey(assetId, repId, 1, -1)).toThrow(); // seq < 0
    });
  });

  describe('2. MediaSegment Creation & ByteRange Validation', () => {
    it('creates a valid MediaSegment with startTimeSeconds >= 0 and duration > 0', () => {
      const seg0 = createMockSegment(0, 0.0, 2.0, { start: 0, end: 499 }); // start 0.0s is valid
      expect(() => SegmentValidator.validateSegment(seg0)).not.toThrow();

      const seg1 = createMockSegment(1, 2.0, 2.0, { start: 500, end: 999 });
      expect(() => SegmentValidator.validateSegment(seg1)).not.toThrow();
      expect(seg1.byteLength).toBe(500);
    });

    it('validates ByteRange where end is inclusive and end >= start', () => {
      const validRange: ByteRange = { start: 0, end: 1023 }; // 1024 bytes
      expect(() => SegmentValidator.validateByteRange(validRange)).not.toThrow();

      const singleByteRange: ByteRange = { start: 50, end: 50 }; // 1 byte
      expect(() => SegmentValidator.validateByteRange(singleByteRange)).not.toThrow();

      expect(() => SegmentValidator.validateByteRange({ start: -1, end: 100 })).toThrow();
      expect(() => SegmentValidator.validateByteRange({ start: 200, end: 100 })).toThrow(); // end < start
    });
  });

  describe('3. InitializationSegment Validation', () => {
    it('validates a valid InitializationSegment model', () => {
      const initKey = SegmentIdentityBuilder.buildInitSegmentKey(assetId, repId, 1);
      const initSegment: InitializationSegment = {
        segmentId: 'init_seg_1',
        canonicalKey: initKey,
        assetId,
        representationId: repId,
        representationVersion: 1,
        byteRange: { start: 0, end: 720 },
        byteLength: 721,
        mediaType: 'video',
        container: 'mp4',
        isInitializationSegment: true,
        locationUri: `https://media.example.com/${assetId}/${repId}/init.mp4`,
        certificationState: 'CERTIFIED',
      };

      expect(() => SegmentValidator.validateInitializationSegment(initSegment)).not.toThrow();
    });
  });
});
