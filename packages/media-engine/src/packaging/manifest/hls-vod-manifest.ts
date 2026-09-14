/**
 * Universal Media Engine (VME) - HLS VOD Manifest Generator (V2.9)
 * Provider-neutral RFC 8216 compliant HLS VOD Media Playlist and Multivariant Master Playlist generator.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { InitializationSegment } from '../../streaming/segment-types.js';
import type { SegmentTimeline } from '../../streaming/segment-timeline.js';
import type { MediaRepresentation } from '../../representation/representation-types.js';

export interface HlsMediaPlaylistOptions {
  readonly includeIndependentSegmentsTag?: boolean | undefined;
}

export interface HlsMasterPlaylistOptions {
  readonly playlistUriResolver?: ((representationId: string) => string) | undefined;
}

export class HlsVodManifestGenerator {
  /**
   * Generates a standard RFC 8216 HLS VOD Media Playlist (.m3u8).
   */
  static generateMediaPlaylist(
    representation: MediaRepresentation,
    timeline: SegmentTimeline,
    initSegment?: InitializationSegment | undefined,
    options?: HlsMediaPlaylistOptions,
  ): string {
    if (!representation) {
      throw new Error('MediaRepresentation is required to generate HLS media playlist');
    }
    if (!timeline) {
      throw new Error('SegmentTimeline is required to generate HLS media playlist');
    }

    const segments = timeline.getAll();
    if (segments.length === 0) {
      throw new Error('Cannot generate HLS media playlist from an empty timeline');
    }

    let maxDuration = 0;
    for (const seg of segments) {
      if (seg.durationSeconds > maxDuration) {
        maxDuration = seg.durationSeconds;
      }
    }
    const targetDuration = Math.max(1, Math.ceil(maxDuration));

    const lines: string[] = [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      `#EXT-X-TARGETDURATION:${targetDuration}`,
      '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXT-X-PLAYLIST-TYPE:VOD',
    ];

    if (options?.includeIndependentSegmentsTag !== false) {
      lines.push('#EXT-X-INDEPENDENT-SEGMENTS');
    }

    // Include Initialization Segment (EXT-X-MAP) for fMP4/CMAF
    if (initSegment) {
      let mapTag = `#EXT-X-MAP:URI="${initSegment.locationUri}"`;
      if (initSegment.byteRange) {
        const byteLen = initSegment.byteRange.end - initSegment.byteRange.start + 1;
        mapTag += `,BYTERANGE="${byteLen}@${initSegment.byteRange.start}"`;
      }
      lines.push(mapTag);
    }

    // Media Segments
    for (const seg of segments) {
      if (seg.byteRange) {
        const byteLen = seg.byteRange.end - seg.byteRange.start + 1;
        lines.push(`#EXT-X-BYTERANGE:${byteLen}@${seg.byteRange.start}`);
      }
      lines.push(`#EXTINF:${seg.durationSeconds.toFixed(6)},`);
      lines.push(seg.locationUri);
    }

    lines.push('#EXT-X-ENDLIST');
    return lines.join('\n');
  }

  /**
   * Generates a standard RFC 8216 HLS Multivariant Master Playlist (.m3u8).
   */
  static generateMasterPlaylist(
    representations: readonly MediaRepresentation[],
    options?: HlsMasterPlaylistOptions,
  ): string {
    if (!representations || representations.length === 0) {
      throw new Error('At least one MediaRepresentation is required to generate master playlist');
    }

    const resolver = options?.playlistUriResolver ?? ((repId: string) => `${repId}.m3u8`);

    const lines: string[] = [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      '#EXT-X-INDEPENDENT-SEGMENTS',
    ];

    for (const rep of representations) {
      const repId = rep.identity.representationId;
      const bandwidth = rep.totalBitrateBps ?? 1_000_000;
      const codec = rep.video?.codec ?? (rep.mediaType === 'audio' ? rep.audio?.codec ?? 'mp4a.40.2' : 'avc1.640028');

      let streamInf = `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth}`;

      if (rep.video?.width && rep.video?.height) {
        streamInf += `,RESOLUTION=${rep.video.width}x${rep.video.height}`;
      }
      if (rep.video?.frameRate) {
        streamInf += `,FRAME-RATE=${rep.video.frameRate.toFixed(3)}`;
      }
      streamInf += `,CODECS="${codec}"`;

      lines.push(streamInf);
      lines.push(resolver(repId));
    }

    return lines.join('\n');
  }
}
