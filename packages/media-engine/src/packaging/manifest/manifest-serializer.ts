/**
 * Universal Media Engine (VME) - Manifest Serializer (V2.9)
 * Unified facade to serialize HLS and DASH VOD manifests from packaged representation results.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { HlsVodManifestGenerator } from './hls-vod-manifest.js';
import { DashVodManifestGenerator } from './dash-vod-manifest.js';
import type { PackagedRepresentationResult } from '../representation-packager.js';
import type { PackagingPlan } from '../packaging-plan.js';
import type { SegmentTimeline } from '../../streaming/segment-timeline.js';
import type { InitializationSegment } from '../../streaming/segment-types.js';

export interface GeneratedManifests {
  readonly hlsMasterPlaylist?: string | undefined;
  readonly hlsMediaPlaylists: ReadonlyMap<string, string>; // repId -> m3u8 string
  readonly dashMpd?: string | undefined;
}

export class ManifestSerializer {
  /**
   * Serializes HLS and/or DASH VOD manifests according to the PackagingPlan.
   */
  static serialize(
    plan: PackagingPlan,
    packagedResults: readonly PackagedRepresentationResult[],
  ): GeneratedManifests {
    const { manifestOptions, assetId } = plan;
    const hlsMediaPlaylists = new Map<string, string>();
    let hlsMasterPlaylist: string | undefined;
    let dashMpd: string | undefined;

    const timelines = new Map<string, SegmentTimeline>();
    const initSegments = new Map<string, InitializationSegment>();
    const representations = packagedResults.map((r) => {
      timelines.set(r.representation.identity.representationId, r.timeline);
      initSegments.set(r.representation.identity.representationId, r.initializationSegment);
      return r.representation;
    });

    // 1. HLS VOD Playlists
    if (manifestOptions.generateHls !== false && representations.length > 0) {
      // Individual Media Playlists
      for (const result of packagedResults) {
        const repId = result.representation.identity.representationId;
        const mediaM3u8 = HlsVodManifestGenerator.generateMediaPlaylist(
          result.representation,
          result.timeline,
          result.initializationSegment,
        );
        hlsMediaPlaylists.set(repId, mediaM3u8);
      }

      // Master Multivariant Playlist
      hlsMasterPlaylist = HlsVodManifestGenerator.generateMasterPlaylist(representations);
    }

    // 2. DASH VOD MPD
    if (manifestOptions.generateDash !== false && representations.length > 0) {
      dashMpd = DashVodManifestGenerator.generateMpd(assetId, representations, timelines, initSegments);
    }

    return Object.freeze({
      hlsMasterPlaylist,
      hlsMediaPlaylists,
      dashMpd,
    });
  }
}
