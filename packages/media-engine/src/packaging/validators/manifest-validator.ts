/**
 * Universal Media Engine (VME) - Manifest Validator (V2.9)
 * Validates structural and syntactic correctness of generated HLS (.m3u8) and DASH (.mpd) manifests.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { GeneratedManifests } from '../manifest/manifest-serializer.js';
import type { PackagingValidationResult } from './packaging-validator.js';

export class ManifestValidator {
  /**
   * Validates HLS and DASH manifests structurally.
   */
  static validate(manifests: GeneratedManifests): PackagingValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // 1. Validate HLS Master Playlist
    if (manifests.hlsMasterPlaylist !== undefined) {
      const master = manifests.hlsMasterPlaylist;
      if (!master.startsWith('#EXTM3U')) {
        errors.push('HLS Master playlist must start with #EXTM3U');
      }
      if (!master.includes('#EXT-X-VERSION:')) {
        warnings.push('HLS Master playlist missing #EXT-X-VERSION tag');
      }
      if (!master.includes('#EXT-X-STREAM-INF:')) {
        errors.push('HLS Master playlist contains no #EXT-X-STREAM-INF variant streams');
      }
    }

    // 2. Validate HLS Media Playlists
    for (const [repId, mediaM3u8] of manifests.hlsMediaPlaylists) {
      if (!mediaM3u8.startsWith('#EXTM3U')) {
        errors.push(`HLS Media playlist for "${repId}" must start with #EXTM3U`);
      }
      if (!mediaM3u8.includes('#EXT-X-TARGETDURATION:')) {
        errors.push(`HLS Media playlist for "${repId}" is missing #EXT-X-TARGETDURATION`);
      }
      if (!mediaM3u8.includes('#EXTINF:')) {
        errors.push(`HLS Media playlist for "${repId}" contains no #EXTINF segments`);
      }
      if (!mediaM3u8.trim().endsWith('#EXT-X-ENDLIST')) {
        errors.push(`HLS VOD Media playlist for "${repId}" must end with #EXT-X-ENDLIST`);
      }
      if (mediaM3u8.includes('NaN') || mediaM3u8.includes('Infinity')) {
        errors.push(`HLS Media playlist for "${repId}" contains NaN or Infinity numeric corruption`);
      }
    }

    // 3. Validate DASH MPD
    if (manifests.dashMpd !== undefined) {
      const mpd = manifests.dashMpd.trim();
      if (!mpd.startsWith('<?xml') || !mpd.includes('<MPD') || !mpd.endsWith('</MPD>')) {
        errors.push('DASH MPD manifest must be well-formed XML enclosed in <MPD> ... </MPD>');
      }
      if (!mpd.includes('<Period')) {
        errors.push('DASH MPD manifest is missing <Period>');
      }
      if (!mpd.includes('<AdaptationSet')) {
        errors.push('DASH MPD manifest is missing <AdaptationSet>');
      }
      if (!mpd.includes('<Representation')) {
        errors.push('DASH MPD manifest is missing <Representation>');
      }
      if (mpd.includes('NaN') || mpd.includes('Infinity')) {
        errors.push('DASH MPD manifest contains NaN or Infinity numeric corruption');
      }
    }

    return Object.freeze({
      isValid: errors.length === 0,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
    });
  }
}
