import { describe, expect, it } from 'vitest';
import {
  PackagingPlanBuilder,
  VodPackager,
  PackagingProviderRegistry,
} from './index.js';
import type { PackagingStrategy } from '../streaming/packaging/packaging-port.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';

describe('VME V2.9: Packaging Orchestration & Validation Unit Suite', () => {
  const assetId = createMediaAssetId('asset_vod_orch_1');

  const createMockCertifiedRepresentation = (
    repId: string,
    width = 1920,
    height = 1080,
    bitrate = 8_000_000,
    duration = 6.0,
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

  it('orchestrates complete multi-representation VOD packaging into certified result', async () => {
    const rep1080 = createMockCertifiedRepresentation('rep_1080p', 1920, 1080, 8_000_000, 6.0);
    const rep720 = createMockCertifiedRepresentation('rep_720p', 1280, 720, 4_000_000, 6.0);

    const plan = PackagingPlanBuilder.create({
      packageId: 'pkg_full_vod_1',
      assetId,
      representations: [rep1080, rep720],
      targetFormat: 'fragmented_mp4',
      targetSegmentDurationSeconds: 2.0,
      outputDirectoryUri: 'https://cdn.example.com/vod/asset_1/',
      manifestOptions: {
        generateHls: true,
        generateDash: true,
      },
    });

    const result = await VodPackager.package(plan);

    expect(result.packageId).toBe('pkg_full_vod_1');
    expect(result.status).toBe('SUCCESS');
    expect(result.isCertified).toBe(true);
    expect(result.representations).toHaveLength(2);
    expect(result.initializationSegments).toHaveLength(2);
    expect(result.mediaSegments).toHaveLength(6); // 3 segments per representation (6s / 2s)
    expect(result.timelines.size).toBe(2);
    expect(result.indexes.size).toBe(2);
    expect(result.manifests.hlsMasterPlaylist).toBeDefined();
    expect(result.manifests.hlsMediaPlaylists.size).toBe(2);
    expect(result.manifests.dashMpd).toBeDefined();
    expect(result.validationResult.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('registers and retrieves strategies in PackagingProviderRegistry', () => {
    const registry = new PackagingProviderRegistry();

    const mockStrategy: PackagingStrategy = {
      id: 'custom_cmaf_packager',
      format: 'cmaf',
      getCapabilities: () => ({
        supportedFormats: ['cmaf'],
        supportsSegmentDurationTargeting: true,
        supportsByteRangeSplitting: true,
        supportsMultiTrackMuxing: true,
      }),
      package: async () => ({
        isSuccessful: true,
        packagingType: 'cmaf',
        segmentCount: 4,
        totalDurationSeconds: 8.0,
      }),
    };

    registry.register(mockStrategy);
    expect(registry.has('custom_cmaf_packager')).toBe(true);
    expect(registry.getByFormat('cmaf')?.id).toBe('custom_cmaf_packager');
    expect(registry.list()).toHaveLength(1);

    registry.remove('custom_cmaf_packager');
    expect(registry.has('custom_cmaf_packager')).toBe(false);
  });
});
