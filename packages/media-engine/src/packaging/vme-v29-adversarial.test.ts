import { describe, expect, it } from 'vitest';
import {
  PackagingPlanBuilder,
  SegmentBoundaryPolicy,
  ManifestValidator,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';

describe('VME V2.9: Packaging Adversarial & Anomaly Suite', () => {
  const assetId = createMediaAssetId('asset_adv_vod');
  const repId = createRepresentationId('rep_1080p');

  const createMockCertifiedRepresentation = (
    overrides?: Partial<MediaRepresentation>,
  ): MediaRepresentation => ({
    canonicalKey: `${assetId}:${repId}:v1`,
    identity: {
      representationId: repId,
      assetId,
      version: 1,
    },
    mediaType: 'video',
    container: 'mp4',
    durationSeconds: 10.0,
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
    ...overrides,
  });

  describe('1. Input & Timing Anomalies', () => {
    it('rejects SegmentBoundaryPolicy with NaN or zero duration', () => {
      expect(() => new SegmentBoundaryPolicy({ targetDurationSeconds: Number.NaN })).toThrow();
      expect(() => new SegmentBoundaryPolicy({ targetDurationSeconds: 0 })).toThrow();
      expect(() => new SegmentBoundaryPolicy({ targetDurationSeconds: -2 })).toThrow();
    });

    it('handles zero or negative media duration gracefully in boundary calculation', () => {
      const policy = new SegmentBoundaryPolicy({ targetDurationSeconds: 2.0 });
      expect(policy.calculateBoundaries(0)).toEqual([]);
      expect(policy.calculateBoundaries(-5.0)).toEqual([]);
      expect(policy.calculateBoundaries(Number.NaN)).toEqual([]);
    });

    it('rejects representation with zero or negative duration during packaging', async () => {
      const badRep = createMockCertifiedRepresentation({ durationSeconds: 0 });

      expect(() =>
        PackagingPlanBuilder.create({
          packageId: 'pkg_bad_dur',
          assetId,
          representations: [badRep],
          targetFormat: 'fragmented_mp4',
          targetSegmentDurationSeconds: 2.0,
          outputDirectoryUri: 'https://cdn.example.com/',
        }),
      ).toThrow();
    });
  });

  describe('2. Manifest Validator Anomaly Detection', () => {
    it('detects malformed HLS playlists without #EXTM3U or missing #EXT-X-ENDLIST', () => {
      const badHls = '#EXT-X-VERSION:7\n#EXTINF:2.0,\nseg_0.m4s';
      const result = ManifestValidator.validate({
        hlsMediaPlaylists: new Map([['rep_1', badHls]]),
      });

      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes('#EXTM3U'))).toBe(true);
      expect(result.errors.some((e) => e.includes('#EXT-X-ENDLIST'))).toBe(true);
    });

    it('detects NaN corruption in manifests', () => {
      const nanHls = '#EXTM3U\n#EXT-X-TARGETDURATION:NaN\n#EXTINF:2.0,\nseg_0.m4s\n#EXT-X-ENDLIST';
      const result = ManifestValidator.validate({
        hlsMediaPlaylists: new Map([['rep_1', nanHls]]),
      });

      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes('NaN'))).toBe(true);
    });

    it('detects malformed DASH MPD XML', () => {
      const badMpd = '<MPD>missing closing tag';
      const result = ManifestValidator.validate({
        dashMpd: badMpd,
        hlsMediaPlaylists: new Map(),
      });

      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes('well-formed XML'))).toBe(true);
    });
  });
});
