import { describe, expect, it } from 'vitest';
import {
  DashVodManifestGenerator,
  RepresentationPackager,
  SegmentBoundaryPolicy,
  ManifestValidator,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';

describe('VME V2.9: DASH VOD Manifest Generator Unit Suite', () => {
  const assetId = createMediaAssetId('asset_dash_vod');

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

  it('generates standard ISO/IEC 23009-1 static DASH MPD XML', () => {
    const rep1080 = createMockCertifiedRepresentation('rep_1080p', 1920, 1080, 8_000_000, 6.0);
    const rep720 = createMockCertifiedRepresentation('rep_720p', 1280, 720, 4_000_000, 6.0);
    const policy = new SegmentBoundaryPolicy({ targetDurationSeconds: 2.0 });

    const pack1080 = RepresentationPackager.package({
      representation: rep1080,
      boundaryPolicy: policy,
      initLocationUri: 'init_1080p.mp4',
    });

    const pack720 = RepresentationPackager.package({
      representation: rep720,
      boundaryPolicy: policy,
      initLocationUri: 'init_720p.mp4',
    });

    const timelines = new Map([
      ['rep_1080p', pack1080.timeline],
      ['rep_720p', pack720.timeline],
    ]);

    const initSegments = new Map([
      ['rep_1080p', pack1080.initializationSegment],
      ['rep_720p', pack720.initializationSegment],
    ]);

    const mpd = DashVodManifestGenerator.generateMpd(
      assetId,
      [rep1080, rep720],
      timelines,
      initSegments,
    );

    expect(mpd).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(mpd).toContain('<MPD xmlns="urn:mpeg:dash:schema:mpd:2011"');
    expect(mpd).toContain('type="static"');
    expect(mpd).toContain('mediaPresentationDuration="PT6.000S"');
    expect(mpd).toContain('<AdaptationSet id="0" contentType="video"');
    expect(mpd).toContain('<Representation id="rep_1080p" bandwidth="8000000" width="1920" height="1080"');
    expect(mpd).toContain('<Representation id="rep_720p" bandwidth="4000000" width="1280" height="720"');
    expect(mpd).toContain('<Initialization sourceURL="init_1080p.mp4"/>');
    expect(mpd).toContain('</MPD>');

    // Structural validation check
    const validation = ManifestValidator.validate({
      dashMpd: mpd,
      hlsMediaPlaylists: new Map(),
    });
    expect(validation.isValid).toBe(true);
  });
});
