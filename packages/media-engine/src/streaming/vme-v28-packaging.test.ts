import { describe, expect, it } from 'vitest';
import {
  InMemorySegmentCache,
  PackagingRegistry,
  StreamingManifestBuilder,
  type PackagingStrategy,
  type SegmentRequest,
  type SegmentResponse,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';

describe('VME V2.8: Packaging, Manifest & Delivery Unit Suite', () => {
  const assetId = createMediaAssetId('asset_pack_1');
  const rep1080p = createRepresentationId('rep_1080p');
  const rep720p = createRepresentationId('rep_720p');

  describe('1. PackagingRegistry', () => {
    it('registers, retrieves, lists, and disposes packaging strategies', () => {
      const registry = new PackagingRegistry();

      const mockStrategy: PackagingStrategy = {
        id: 'mock_fmp4_packager',
        format: 'fragmented_mp4',
        getCapabilities: () => ({
          supportedFormats: ['fragmented_mp4'],
          supportsSegmentDurationTargeting: true,
          supportsByteRangeSplitting: true,
          supportsMultiTrackMuxing: true,
        }),
        package: async () => ({
          isSuccessful: true,
          packagingType: 'fragmented_mp4',
          segmentCount: 5,
          totalDurationSeconds: 10.0,
        }),
      };

      registry.register(mockStrategy);
      expect(registry.has('mock_fmp4_packager')).toBe(true);
      expect(registry.get('mock_fmp4_packager')?.format).toBe('fragmented_mp4');
      expect(registry.getByFormat('fragmented_mp4')?.id).toBe('mock_fmp4_packager');
      expect(registry.list()).toHaveLength(1);

      // Rejects duplicate strategy registration
      expect(() => registry.register(mockStrategy)).toThrow();

      registry.remove('mock_fmp4_packager');
      expect(registry.has('mock_fmp4_packager')).toBe(false);

      registry.dispose();
      expect(registry.isDisposed).toBe(true);
    });
  });

  describe('2. Neutral StreamingManifestBuilder', () => {
    it('constructs, validates, and freezes a multi-representation streaming manifest', () => {
      const manifest = StreamingManifestBuilder.create({
        manifestId: 'manifest_asset_pack_1',
        assetId,
        durationSeconds: 10.0,
        representations: [
          {
            representationId: rep1080p,
            canonicalKey: `${assetId}:${rep1080p}:v1`,
            mediaType: 'video',
            container: 'mp4',
            packagingType: 'fragmented_mp4',
            segmentCount: 5,
            bitrateBps: 8_000_000,
            width: 1920,
            height: 1080,
            codec: 'avc1.640028',
          },
          {
            representationId: rep720p,
            canonicalKey: `${assetId}:${rep720p}:v1`,
            mediaType: 'video',
            container: 'mp4',
            packagingType: 'fragmented_mp4',
            segmentCount: 5,
            bitrateBps: 3_500_000,
            width: 1280,
            height: 720,
            codec: 'avc1.640028',
          },
        ],
      });

      expect(manifest.manifestId).toBe('manifest_asset_pack_1');
      expect(manifest.representations).toHaveLength(2);
      expect(Object.isFrozen(manifest)).toBe(true);
      expect(Object.isFrozen(manifest.representations)).toBe(true);
    });

    it('rejects duplicate representation IDs in manifest', () => {
      expect(() =>
        StreamingManifestBuilder.create({
          manifestId: 'bad_manifest',
          assetId,
          durationSeconds: 10.0,
          representations: [
            {
              representationId: rep1080p,
              canonicalKey: `${assetId}:${rep1080p}:v1`,
              mediaType: 'video',
              container: 'mp4',
              packagingType: 'fragmented_mp4',
              segmentCount: 5,
              bitrateBps: 8_000_000,
            },
            {
              representationId: rep1080p, // Duplicate
              canonicalKey: `${assetId}:${rep1080p}:v1`,
              mediaType: 'video',
              container: 'mp4',
              packagingType: 'fragmented_mp4',
              segmentCount: 5,
              bitrateBps: 4_000_000,
            },
          ],
        }),
      ).toThrow();
    });
  });

  describe('3. Delivery Contracts & InMemorySegmentCache', () => {
    it('creates valid SegmentRequest and SegmentResponse contracts', () => {
      const request: SegmentRequest = {
        requestId: 'req_seg_1',
        assetId,
        representationId: rep1080p,
        sequenceNumber: 1,
        isInitializationSegment: false,
        locationUri: 'https://cdn.example.com/seg_1.m4s',
        byteRange: { start: 0, end: 1023 },
        priority: 10,
      };

      const response: SegmentResponse = {
        requestId: request.requestId,
        isSuccessful: true,
        statusCode: 200,
        payload: new Uint8Array(1024),
        byteLength: 1024,
        durationMs: 45,
      };

      expect(response.isSuccessful).toBe(true);
      expect(response.byteLength).toBe(1024);
    });

    it('manages bounded segment cache with item and byte limit eviction', () => {
      const cache = new InMemorySegmentCache({ maxItems: 3, maxBytes: 1500 });

      const chunk1 = new Uint8Array(400);
      const chunk2 = new Uint8Array(400);
      const chunk3 = new Uint8Array(400);
      const chunk4 = new Uint8Array(400);

      cache.put('seg_1', chunk1);
      cache.put('seg_2', chunk2);
      cache.put('seg_3', chunk3);

      expect(cache.size()).toBe(3);
      expect(cache.byteSize()).toBe(1200);
      expect(cache.has('seg_1')).toBe(true);

      // Access seg_1 to make it recent, then insert chunk4 -> should evict seg_2 (least recently accessed)
      cache.get('seg_1');
      cache.put('seg_4', chunk4);

      expect(cache.size()).toBe(3); // bounded at maxItems = 3
      expect(cache.has('seg_2')).toBe(false); // seg_2 evicted
      expect(cache.has('seg_1')).toBe(true);
      expect(cache.has('seg_4')).toBe(true);

      cache.dispose();
      expect(cache.size()).toBe(0);
      expect(cache.isDisposed).toBe(true);
    });
  });
});
