import { describe, expect, it } from 'vitest';
import {
  PackagingPlanBuilder,
  type PackagingPlan,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';

describe('VME V2.9: Packaging Plan Unit Suite', () => {
  const assetId = createMediaAssetId('asset_vod_plan_1');
  const rep1080pId = createRepresentationId('rep_1080p');

  const createMockCertifiedRepresentation = (
    repId: string,
    width = 1920,
    height = 1080,
    bitrate = 8_000_000,
    duration = 10.0,
  ): MediaRepresentation => ({
    canonicalKey: `${assetId}:${repId}:v1`,
    identity: {
      representationId: createRepresentationId(repId),
      assetId,
      version: 1,
    },
    mediaType: 'video',
    container: 'mp4',
    durationSeconds: duration,
    totalBitrateBps: bitrate,
    video: {
      codec: 'avc1.640028',
      width,
      height,
      frameRate: 30,
      bitrateBps: bitrate,
    },
    lifecycleState: 'CERTIFIED',
    certificationState: 'CERTIFIED',
    createdAt: new Date().toISOString(),
  });

  it('creates and freezes a valid multi-representation PackagingPlan', () => {
    const rep1080 = createMockCertifiedRepresentation('rep_1080p', 1920, 1080, 8_000_000);
    const rep720 = createMockCertifiedRepresentation('rep_720p', 1280, 720, 4_000_000);

    const plan: PackagingPlan = PackagingPlanBuilder.create({
      packageId: 'pkg_vod_001',
      assetId,
      representations: [rep1080, rep720],
      targetFormat: 'fragmented_mp4',
      targetSegmentDurationSeconds: 4.0,
      outputDirectoryUri: 'https://cdn.example.com/vod/pkg_001/',
    });

    expect(plan.packageId).toBe('pkg_vod_001');
    expect(plan.assetId).toBe(assetId);
    expect(plan.representations).toHaveLength(2);
    expect(plan.targetSegmentDurationSeconds).toBe(4.0);
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.representations)).toBe(true);
  });

  it('rejects uncertified representations in PackagingPlan', () => {
    const uncertifiedRep: MediaRepresentation = {
      ...createMockCertifiedRepresentation('rep_bad'),
      certificationState: 'UNVALIDATED',
    };

    expect(() =>
      PackagingPlanBuilder.create({
        packageId: 'pkg_bad',
        assetId,
        representations: [uncertifiedRep],
        targetFormat: 'cmaf',
        targetSegmentDurationSeconds: 2.0,
        outputDirectoryUri: 'https://cdn.example.com/vod/',
      }),
    ).toThrow(/Uncertified representation rejected/);
  });

  it('rejects cross-asset representations in PackagingPlan', () => {
    const otherAssetRep: MediaRepresentation = {
      ...createMockCertifiedRepresentation('rep_1080p'),
      identity: {
        representationId: rep1080pId,
        assetId: createMediaAssetId('other_asset'),
        version: 1,
      },
    };

    expect(() =>
      PackagingPlanBuilder.create({
        packageId: 'pkg_bad_asset',
        assetId,
        representations: [otherAssetRep],
        targetFormat: 'segmented_hls',
        targetSegmentDurationSeconds: 4.0,
        outputDirectoryUri: 'https://cdn.example.com/vod/',
      }),
    ).toThrow(/Cross-asset representation rejected/);
  });

  it('rejects non-positive or invalid target segment durations', () => {
    const rep = createMockCertifiedRepresentation('rep_1080p');

    expect(() =>
      PackagingPlanBuilder.create({
        packageId: 'pkg_bad_dur',
        assetId,
        representations: [rep],
        targetFormat: 'segmented_dash',
        targetSegmentDurationSeconds: 0,
        outputDirectoryUri: 'https://cdn.example.com/vod/',
      }),
    ).toThrow(/targetSegmentDurationSeconds/);

    expect(() =>
      PackagingPlanBuilder.create({
        packageId: 'pkg_bad_dur_nan',
        assetId,
        representations: [rep],
        targetFormat: 'segmented_dash',
        targetSegmentDurationSeconds: Number.NaN,
        outputDirectoryUri: 'https://cdn.example.com/vod/',
      }),
    ).toThrow(/targetSegmentDurationSeconds/);
  });
});
