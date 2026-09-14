/**
 * Universal Media Engine (VME) - DASH VOD Manifest Generator (V2.9)
 * Provider-neutral ISO/IEC 23009-1 compliant static DASH MPD generator.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { InitializationSegment } from '../../streaming/segment-types.js';
import type { SegmentTimeline } from '../../streaming/segment-timeline.js';
import type { MediaRepresentation } from '../../representation/representation-types.js';

export interface DashMpdOptions {
  readonly minBufferTimeSeconds?: number | undefined;
}

export class DashVodManifestGenerator {
  /**
   * Generates standard ISO/IEC 23009-1 static DASH MPD XML for VOD.
   */
  static generateMpd(
    assetId: string,
    representations: readonly MediaRepresentation[],
    timelines: ReadonlyMap<string, SegmentTimeline>,
    initSegments: ReadonlyMap<string, InitializationSegment>,
    options?: DashMpdOptions,
  ): string {
    if (!assetId) {
      throw new Error('assetId is required for DASH MPD generation');
    }
    if (!representations || representations.length === 0) {
      throw new Error('At least one MediaRepresentation is required for DASH MPD generation');
    }

    // Calculate maximum duration across representations
    let maxDuration = 0;
    for (const rep of representations) {
      const tl = timelines.get(rep.identity.representationId);
      const dur = tl ? tl.getDuration() : rep.durationSeconds ?? 0;
      if (dur > maxDuration) maxDuration = dur;
    }

    const minBufferTime = options?.minBufferTimeSeconds ?? 2.0;

    // Group representations by mediaType
    const videoReps = representations.filter((r) => r.mediaType === 'video');
    const audioReps = representations.filter((r) => r.mediaType === 'audio');

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" minBufferTime="PT${minBufferTime.toFixed(1)}S" type="static" mediaPresentationDuration="PT${maxDuration.toFixed(3)}S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">\n`;
    xml += `  <Period id="1" duration="PT${maxDuration.toFixed(3)}S">\n`;

    // 1. Video AdaptationSet
    if (videoReps.length > 0) {
      xml += `    <AdaptationSet id="0" contentType="video" mimeType="video/mp4" subsegmentAlignment="true">\n`;

      for (const rep of videoReps) {
        const repId = rep.identity.representationId;
        const bitrate = rep.totalBitrateBps ?? 1_000_000;
        const width = rep.video?.width ?? 1920;
        const height = rep.video?.height ?? 1080;
        const codec = rep.video?.codec ?? 'avc1.640028';
        const frameRate = rep.video?.frameRate ? ` frameRate="${rep.video.frameRate}"` : '';

        xml += `      <Representation id="${repId}" bandwidth="${bitrate}" width="${width}" height="${height}" codecs="${codec}"${frameRate}>\n`;

        const init = initSegments.get(repId);
        const tl = timelines.get(repId);

        xml += `        <SegmentList timescale="1000">\n`;
        if (init) {
          const rangeAttr = init.byteRange ? ` range="${init.byteRange.start}-${init.byteRange.end}"` : '';
          xml += `          <Initialization sourceURL="${init.locationUri}"${rangeAttr}/>\n`;
        }

        if (tl) {
          for (const seg of tl.getAll()) {
            const rangeAttr = seg.byteRange ? ` mediaRange="${seg.byteRange.start}-${seg.byteRange.end}"` : '';
            xml += `          <SegmentURL media="${seg.locationUri}"${rangeAttr}/>\n`;
          }
        }
        xml += `        </SegmentList>\n`;
        xml += `      </Representation>\n`;
      }

      xml += `    </AdaptationSet>\n`;
    }

    // 2. Audio AdaptationSet
    if (audioReps.length > 0) {
      xml += `    <AdaptationSet id="1" contentType="audio" mimeType="audio/mp4" subsegmentAlignment="true">\n`;

      for (const rep of audioReps) {
        const repId = rep.identity.representationId;
        const bitrate = rep.totalBitrateBps ?? 128_000;
        const codec = rep.audio?.codec ?? 'mp4a.40.2';
        const sampleRate = rep.audio?.sampleRate ? ` audioSamplingRate="${rep.audio.sampleRate}"` : '';

        xml += `      <Representation id="${repId}" bandwidth="${bitrate}" codecs="${codec}"${sampleRate}>\n`;

        const init = initSegments.get(repId);
        const tl = timelines.get(repId);

        xml += `        <SegmentList timescale="1000">\n`;
        if (init) {
          const rangeAttr = init.byteRange ? ` range="${init.byteRange.start}-${init.byteRange.end}"` : '';
          xml += `          <Initialization sourceURL="${init.locationUri}"${rangeAttr}/>\n`;
        }

        if (tl) {
          for (const seg of tl.getAll()) {
            const rangeAttr = seg.byteRange ? ` mediaRange="${seg.byteRange.start}-${seg.byteRange.end}"` : '';
            xml += `          <SegmentURL media="${seg.locationUri}"${rangeAttr}/>\n`;
          }
        }
        xml += `        </SegmentList>\n`;
        xml += `      </Representation>\n`;
      }

      xml += `    </AdaptationSet>\n`;
    }

    xml += `  </Period>\n`;
    xml += `</MPD>\n`;
    return xml;
  }
}
