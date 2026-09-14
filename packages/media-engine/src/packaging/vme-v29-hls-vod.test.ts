import { describe, expect, it } from 'vitest';
import {
  HlsVodManifestGenerator,
  RepresentationPackager,
  SegmentBoundaryPolicy,
  ManifestValidator,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';

describe('VME V2.9: HLS VOD Manifest Generator Unit Suite', () => {
  const assetId = createMediaAssetId('asset_hls_vod');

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

  it('generates standard RFC 8216 HLS VOD media playlist with EXT-X-MAP and ENDLIST', () => {
    const rep1080 = createMockCertifiedRepresentation('rep_1080p', 1920, 1080, 8_000_000, 6.0);
    const policy = new SegmentBoundaryPolicy({ targetDurationSeconds: 2.0 });

    const packResult = RepresentationPackager.package({
      representation: rep1080,
      boundaryPolicy: policy,
      initLocationUri: 'init.mp4',
    });

    const m3u8 = HlsVodManifestGenerator.generateMediaPlaylist(
      packResult.representation,
      packResult.timeline,
      packResult.initializationSegment,
    );

    expect(m3u8).toContain('#EXTM3U');
    expect(m3u8).toContain('#EXT-X-VERSION:7');
    expect(m3u8).toContain('#EXT-X-TARGETDURATION:2');
    expect(m3u8).toContain('#EXT-X-PLAYLIST-TYPE:VOD');
    expect(m3u8).toContain('#EXT-X-MAP:URI="init.mp4"');
    expect(m3u8).toContain('#EXTINF:2.000000,');
    expect(m3u8).toContain('#EXT-X-ENDLIST');

    // Structural validation check
    const validation = ManifestValidator.validate({
      hlsMediaPlaylists: new Map([['rep_1080p', m3u8]]),
    });
    expect(validation.isValid).toBe(true);
  });

  it('generates standard RFC 8216 HLS Multivariant Master Playlist', () => {
    const rep1080 = createMockCertifiedRepresentation('rep_1080p', 1920, 1080, 8_000_000);
    const rep720 = createMockCertifiedRepresentation('rep_720p', 1280, 720, 4_000_000);

    const masterM3u8 = HlsVodManifestGenerator.generateMasterPlaylist([rep1080, rep720]);

    expect(masterM3u8).toContain('#EXTM3U');
    expect(masterM3u8).toContain('#EXT-X-STREAM-INF:BANDWIDTH=8000000,RESOLUTION=1920x1080');
    expect(masterM3u8).toContain('#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1280x720');
    expect(masterM3u8).toContain('rep_1080p.m3u8');
    expect(masterM3u8).toContain('rep_720p.m3u8');

    const validation = ManifestValidator.validate({
      hlsMasterPlaylist: masterM3u8,
      hlsMediaPlaylists: new Map(),
    });
    expect(validation.isValid).toBe(true);
  });
});
