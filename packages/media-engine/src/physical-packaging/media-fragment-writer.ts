/**
 * Universal Media Engine (VME) - Physical Media Fragment Writer (V3.0)
 * Generates standards-compliant ISOBMFF fMP4 / CMAF media fragments (styp + moof + mdat).
 * Supports VIDEO_ONLY, AUDIO_ONLY, and MUXED_AUDIO_VIDEO packaging modes.
 * Calculates exact trun data_offset for each track traf pointing directly to its contiguous mdat payload.
 * Preserves original sample bytes, durations, flags, and DTS/PTS without modification.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentIdentityBuilder } from '../streaming/segment-identity.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type {
  EncodedMediaSample,
  PackagingTrackMode,
  PhysicalFragment,
  TrackSampleGroup,
} from './physical-packaging-types.js';

export interface MediaFragmentWriterOptions {
  readonly representation: MediaRepresentation;
  readonly sequenceNumber: number; // 0-based sequence in VME, mapped to mfhd sequenceNumber = seq + 1
  readonly samples?: readonly EncodedMediaSample[] | undefined;
  readonly trackId?: number | undefined;
  readonly locationUri?: string | undefined;
  readonly trackMode?: PackagingTrackMode | undefined;
  readonly trackSampleGroups?: readonly TrackSampleGroup[] | undefined;
}

export interface MultiTrackFragmentWriterOptions {
  readonly representation: MediaRepresentation;
  readonly sequenceNumber: number;
  readonly trackGroups: readonly TrackSampleGroup[];
  readonly trackMode?: PackagingTrackMode | undefined;
  readonly locationUri?: string | undefined;
}

export class MediaFragmentWriter {
  /**
   * Generates a real physical fMP4 / CMAF media fragment containing styp, moof, and mdat boxes.
   */
  static write(options: MediaFragmentWriterOptions): PhysicalFragment {
    const { representation, sequenceNumber } = options;

    if (!representation) {
      throw new Error('MediaRepresentation is required for MediaFragmentWriter');
    }

    // Determine track sample groups
    let trackGroups: TrackSampleGroup[] = [];
    if (options.trackSampleGroups && options.trackSampleGroups.length > 0) {
      trackGroups = [...options.trackSampleGroups];
    } else if (options.samples && options.samples.length > 0) {
      const trackId = options.trackId ?? options.samples[0]?.trackId ?? 1;
      const mediaType = representation.mediaType === 'video' ? 'video' : 'audio';
      const timescale = options.samples[0]?.timescale ?? (mediaType === 'video' ? 90000 : 48000);

      trackGroups.push({
        trackId,
        mediaType,
        timescale,
        samples: options.samples,
      });
    } else {
      throw new Error(`Cannot create fragment with 0 samples for sequence ${sequenceNumber}`);
    }

    return this.writeMultiTrack({
      representation,
      sequenceNumber,
      trackGroups,
      trackMode: options.trackMode,
      locationUri: options.locationUri,
    });
  }

  /**
   * Generates a multi-track physical fMP4 / CMAF media fragment containing styp, moof (with multiple trafs), and mdat.
   */
  static writeMultiTrack(options: MultiTrackFragmentWriterOptions): PhysicalFragment {
    const { representation, sequenceNumber, trackGroups } = options;

    if (!representation) {
      throw new Error('MediaRepresentation is required for MediaFragmentWriter');
    }

    if (!trackGroups || trackGroups.length === 0) {
      throw new Error(`Cannot create fragment with 0 track groups for sequence ${sequenceNumber}`);
    }

    let totalSampleCount = 0;
    for (const group of trackGroups) {
      if (!group.samples || group.samples.length === 0) {
        throw new Error(`Empty sample group for track ${group.trackId} in sequence ${sequenceNumber}`);
      }
      totalSampleCount += group.samples.length;
    }

    const { assetId, representationId, version } = representation.identity;
    const trackMode: PackagingTrackMode = options.trackMode ?? (
      trackGroups.length > 1
        ? 'MUXED_AUDIO_VIDEO'
        : trackGroups[0]?.mediaType === 'audio'
        ? 'AUDIO_ONLY'
        : 'VIDEO_ONLY'
    );

    const primaryGroup = trackGroups[0]!;
    const primaryFirstSample = primaryGroup.samples[0]!;
    const primaryTimescale = primaryGroup.timescale;

    if (!Number.isFinite(primaryTimescale) || primaryTimescale <= 0) {
      throw new Error(`Invalid sample timescale: ${primaryTimescale}`);
    }

    const baseMediaDecodeTimeTicks = primaryFirstSample.dtsTicks;
    const startTimeSeconds = primaryFirstSample.ptsTicks / primaryTimescale;

    let primaryDurationTicks = 0;
    let containsKeyframe = false;

    // Calculate sample sizes per track and global metrics
    const trackPayloadSizes: number[] = [];
    for (const group of trackGroups) {
      let groupPayloadSize = 0;
      for (const sample of group.samples) {
        if (!sample || !sample.data) {
          throw new Error(`Null sample encountered in sequence ${sequenceNumber}`);
        }
        if (sample.isKeyframe) containsKeyframe = true;
        groupPayloadSize += sample.data.byteLength;
        if (group === primaryGroup) {
          primaryDurationTicks += sample.durationTicks;
        }
      }
      trackPayloadSizes.push(groupPayloadSize);
    }

    const durationSeconds = primaryDurationTicks / primaryTimescale;
    const endTimeSeconds = startTimeSeconds + durationSeconds;

    // 1. Build styp Box (CMAF Fragment: cmfs)
    const stypBox = this.createStypBox();

    // 2. Build moof and mdat with exact data_offset calculation
    const { moofBox, mdatBox } = this.createMoofAndMdatBoxes({
      sequenceNumber: sequenceNumber + 1, // mfhd is 1-based
      trackGroups,
      trackPayloadSizes,
    });

    // Concatenate styp + moof + mdat
    const totalFragmentLength = stypBox.byteLength + moofBox.byteLength + mdatBox.byteLength;
    const fragmentPayload = new Uint8Array(totalFragmentLength);
    fragmentPayload.set(stypBox, 0);
    fragmentPayload.set(moofBox, stypBox.byteLength);
    fragmentPayload.set(mdatBox, stypBox.byteLength + moofBox.byteLength);

    const canonicalKey = SegmentIdentityBuilder.buildMediaSegmentKey(
      assetId,
      representationId,
      version,
      sequenceNumber,
    );

    const locationUri =
      options.locationUri ?? `${representationId}_seg_${sequenceNumber}.m4s`;

    return Object.freeze({
      segmentId: `seg_${sequenceNumber}`,
      canonicalKey,
      assetId,
      representationId,
      representationVersion: version,
      sequenceNumber,
      startTimeSeconds,
      durationSeconds,
      endTimeSeconds,
      baseMediaDecodeTimeTicks,
      timescale: primaryTimescale,
      payload: fragmentPayload,
      byteLength: fragmentPayload.byteLength,
      mediaType: representation.mediaType,
      container: representation.container,
      sampleCount: totalSampleCount,
      containsKeyframe,
      trackMode,
      trackSampleGroups: Object.freeze([...trackGroups]),
      sourceType: 'REAL_BYTES',
      locationUri,
    });
  }

  private static createStypBox(): Uint8Array {
    // Major brand: cmfs (CMAF Fragment)
    // Compatible brands: cmfs, iso6, msdh
    const brands = ['cmfs', 'iso6', 'msdh'];
    const size = 8 + 4 + 4 + brands.length * 4; // 28 bytes
    const box = new Uint8Array(size);
    const view = new DataView(box.buffer);

    view.setUint32(0, size);
    this.writeFourCC(box, 4, 'styp');
    this.writeFourCC(box, 8, 'cmfs');
    view.setUint32(12, 0);

    for (let i = 0; i < brands.length; i++) {
      const b = brands[i];
      if (b) {
        this.writeFourCC(box, 16 + i * 4, b);
      }
    }

    return box;
  }

  private static createMoofAndMdatBoxes(options: {
    sequenceNumber: number;
    trackGroups: readonly TrackSampleGroup[];
    trackPayloadSizes: readonly number[];
  }): { moofBox: Uint8Array; mdatBox: Uint8Array } {
    const { sequenceNumber, trackGroups, trackPayloadSizes } = options;

    // 1. mfhd Box
    const mfhdData = new Uint8Array(8);
    new DataView(mfhdData.buffer).setUint32(4, sequenceNumber);
    const mfhdBox = this.createBox('mfhd', mfhdData);

    // 2. Pre-calculate sizes for all traf boxes to know exact final moof size
    // Each traf contains: 8 (box header) + tfhdBox(8) + tfdtBox(12) + trunBox(8 + 12 + samples.length * 16)
    const trunHeaderSize = 12; // version/flags(4) + sample_count(4) + data_offset(4)
    const trunEntrySize = 16;  // duration(4) + size(4) + flags(4) + composition_offset(4)

    let totalTrafsByteLength = 0;
    for (const group of trackGroups) {
      const tfhdBoxSize = 8 + 8; // 16 bytes
      const tfdtBoxSize = 8 + 12; // 20 bytes
      const trunDataSize = trunHeaderSize + group.samples.length * trunEntrySize;
      const trunBoxSize = 8 + trunDataSize;
      const trafBoxSize = 8 + tfhdBoxSize + tfdtBoxSize + trunBoxSize;
      totalTrafsByteLength += trafBoxSize;
    }

    const totalMoofSize = 8 + mfhdBox.byteLength + totalTrafsByteLength;

    // 3. Assemble each traf with exact data_offset pointing to its payload in mdat
    // mdat payload starts at offset totalMoofSize + 8 (for mdat box header)
    const trafBoxes: Uint8Array[] = [];
    let accumulatedMdatOffset = 0;

    for (let trackIdx = 0; trackIdx < trackGroups.length; trackIdx++) {
      const group = trackGroups[trackIdx]!;
      const samples = group.samples;
      const firstSample = samples[0]!;

      // tfhd (default-base-is-moof flag: 0x020000)
      const tfhdData = new Uint8Array(8);
      const tfhdView = new DataView(tfhdData.buffer);
      tfhdData[1] = 0x02; // flag 0x020000
      tfhdView.setUint32(4, group.trackId);
      const tfhdBox = this.createBox('tfhd', tfhdData);

      // tfdt (version 1: 64-bit baseMediaDecodeTime)
      const tfdtData = new Uint8Array(12);
      const tfdtView = new DataView(tfdtData.buffer);
      tfdtData[0] = 1; // version 1
      tfdtView.setBigUint64(4, BigInt(Math.round(Math.max(0, firstSample.dtsTicks))));
      const tfdtBox = this.createBox('tfdt', tfdtData);


      // trun
      const trunData = new Uint8Array(trunHeaderSize + samples.length * trunEntrySize);
      const trunView = new DataView(trunData.buffer);

      trunData[1] = 0x00;
      trunData[2] = 0x0f;
      trunData[3] = 0x01; // flags: 0x000F01 (data-offset-present | duration | size | flags | cto)
      trunView.setUint32(4, samples.length);

      // Exact data_offset from start of moof to start of this track's sample payload in mdat
      const trackDataOffset = totalMoofSize + 8 + accumulatedMdatOffset;
      trunView.setInt32(8, trackDataOffset);

      for (let i = 0; i < samples.length; i++) {
        const sample = samples[i]!;
        const entryOffset = trunHeaderSize + i * trunEntrySize;

        trunView.setUint32(entryOffset, Math.max(1, sample.durationTicks));
        trunView.setUint32(entryOffset + 4, sample.data.byteLength);

        // Flags: 0x02000000 (keyframe/sync) or 0x01010000 (non-sync)
        const flags = sample.sampleFlags ?? (sample.isKeyframe ? 0x02000000 : 0x01010000);
        trunView.setUint32(entryOffset + 8, flags);

        // Composition time offset = PTS - DTS
        const cto = sample.compositionTimeOffsetTicks ?? (sample.ptsTicks - sample.dtsTicks);
        trunView.setInt32(entryOffset + 12, cto);
      }

      const trunBox = this.createBox('trun', trunData);

      // Assemble traf
      const trafChildren = [tfhdBox, tfdtBox, trunBox];
      const trafPayload = this.concat(trafChildren);
      trafBoxes.push(this.createBox('traf', trafPayload));

      accumulatedMdatOffset += trackPayloadSizes[trackIdx] ?? 0;
    }

    // Assemble moof
    const moofChildren = [mfhdBox, ...trafBoxes];
    const moofPayload = this.concat(moofChildren);
    const moofBox = this.createBox('moof', moofPayload);

    // 4. Assemble mdat box with contiguous sample payloads per track
    const totalMdatPayloadSize = trackPayloadSizes.reduce((sum, s) => sum + s, 0);
    const mdatHeader = new Uint8Array(8);
    const totalMdatSize = 8 + totalMdatPayloadSize;
    new DataView(mdatHeader.buffer).setUint32(0, totalMdatSize);
    this.writeFourCC(mdatHeader, 4, 'mdat');

    const mdatPayload = new Uint8Array(totalMdatPayloadSize);
    let sampleOffset = 0;
    for (const group of trackGroups) {
      for (const sample of group.samples) {
        mdatPayload.set(sample.data, sampleOffset);
        sampleOffset += sample.data.byteLength;
      }
    }

    const mdatBox = new Uint8Array(totalMdatSize);
    mdatBox.set(mdatHeader, 0);
    mdatBox.set(mdatPayload, 8);

    return { moofBox, mdatBox };
  }

  private static createBox(type: string, data: Uint8Array): Uint8Array {
    const size = 8 + data.byteLength;
    const box = new Uint8Array(size);
    new DataView(box.buffer).setUint32(0, size);
    this.writeFourCC(box, 4, type);
    box.set(data, 8);
    return box;
  }

  private static writeFourCC(target: Uint8Array, offset: number, fourcc: string): void {
    for (let i = 0; i < 4; i++) {
      target[offset + i] = fourcc.charCodeAt(i);
    }
  }

  private static concat(buffers: readonly Uint8Array[]): Uint8Array {
    const totalLength = buffers.reduce((sum, b) => sum + b.byteLength, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const b of buffers) {
      result.set(b, offset);
      offset += b.byteLength;
    }
    return result;
  }
}

