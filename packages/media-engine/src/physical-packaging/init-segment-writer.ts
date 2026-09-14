/**
 * Universal Media Engine (VME) - Physical Initialization Segment Writer (V3.0)
 * Generates standards-compliant ISOBMFF fMP4 / CMAF initialization segments (ftyp + moov + mvex).
 * Zero fabrication: requires real source codec configuration records (avcC for AVC, esds/ASC for AAC).
 * Supports VIDEO_ONLY, AUDIO_ONLY, and MUXED_AUDIO_VIDEO packaging modes.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentIdentityBuilder } from '../streaming/segment-identity.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type {
  PackagingTrackMode,
  PhysicalInitialization,
  TrackInitDescriptor,
} from './physical-packaging-types.js';


export interface InitSegmentWriterOptions {
  readonly representation: MediaRepresentation;
  readonly trackId?: number | undefined;
  readonly timescale?: number | undefined;
  readonly codecDescription?: Uint8Array | undefined; // Raw avcC or esds descriptor from source
  readonly locationUri?: string | undefined;
  readonly trackMode?: PackagingTrackMode | undefined;
  readonly tracks?: readonly TrackInitDescriptor[] | undefined;
}

export interface MultiTrackInitWriterOptions {
  readonly representation: MediaRepresentation;
  readonly tracks: readonly TrackInitDescriptor[];
  readonly trackMode?: PackagingTrackMode | undefined;
  readonly locationUri?: string | undefined;
}

export class InitSegmentWriter {
  /**
   * Generates a real physical fMP4 / CMAF initialization segment byte payload.
   * If required codec configuration is unavailable, returns METADATA_ONLY / REFERENCED_BYTES
   * and never produces fabricated REAL_BYTES.
   */
  static write(options: InitSegmentWriterOptions): PhysicalInitialization {
    const { representation } = options;
    if (!representation) {
      throw new Error('MediaRepresentation is required for InitSegmentWriter');
    }

    const { assetId, representationId, version } = representation.identity;
    const canonicalKey = SegmentIdentityBuilder.buildInitSegmentKey(assetId, representationId, version);
    const locationUri = options.locationUri ?? `init_${representationId}.mp4`;

    // Determine track mode and tracks
    let tracks: TrackInitDescriptor[] = [];
    let trackMode: PackagingTrackMode = options.trackMode ?? (
      representation.mediaType === 'video' ? 'VIDEO_ONLY' : 'AUDIO_ONLY'
    );

    if (options.tracks && options.tracks.length > 0) {
      tracks = [...options.tracks];
      if (tracks.length > 1) {
        trackMode = 'MUXED_AUDIO_VIDEO';
      } else if (tracks[0]?.mediaType === 'audio') {
        trackMode = 'AUDIO_ONLY';
      } else {
        trackMode = 'VIDEO_ONLY';
      }
    } else {
      // Build single track from representation
      const isVideo = representation.mediaType === 'video';
      const trackId = options.trackId ?? 1;
      const timescale = options.timescale ?? (isVideo ? 90000 : 48000);
      const codec = (isVideo ? representation.video?.codec : representation.audio?.codec) ?? (isVideo ? 'avc1' : 'mp4a');
      const codecDescription = options.codecDescription;

      if (!codecDescription || codecDescription.byteLength === 0) {
        // Honest downgrade: do NOT synthesize default codec config!
        return Object.freeze({
          segmentId: `init_${representationId}`,
          canonicalKey,
          assetId,
          representationId,
          representationVersion: version,
          byteLength: 0,
          mediaType: representation.mediaType,
          container: representation.container,
          timescale,
          codec,
          width: representation.video?.width,
          height: representation.video?.height,
          channelCount: representation.audio?.channels,
          sampleRateHz: representation.audio?.sampleRate,
          trackMode,
          sourceType: 'METADATA_ONLY',
          locationUri,
        });
      }

      tracks.push({
        trackId,
        mediaType: isVideo ? 'video' : 'audio',
        timescale,
        codec,
        codecDescription,
        width: representation.video?.width,
        height: representation.video?.height,
        channelCount: representation.audio?.channels,
        sampleRateHz: representation.audio?.sampleRate,
      });
    }

    return this.writeMultiTrack({
      representation,
      tracks,
      trackMode,
      locationUri,
    });
  }

  /**
   * Generates a multi-track physical fMP4 / CMAF initialization segment byte payload.
   */
  static writeMultiTrack(options: MultiTrackInitWriterOptions): PhysicalInitialization {
    const { representation, tracks, locationUri: customLocationUri } = options;
    if (!representation) {
      throw new Error('MediaRepresentation is required for InitSegmentWriter');
    }

    if (!tracks || tracks.length === 0) {
      throw new Error('At least one track is required for InitSegmentWriter');
    }

    const { assetId, representationId, version } = representation.identity;
    const canonicalKey = SegmentIdentityBuilder.buildInitSegmentKey(assetId, representationId, version);
    const locationUri = customLocationUri ?? `init_${representationId}.mp4`;

    const trackMode: PackagingTrackMode = options.trackMode ?? (
      tracks.length > 1
        ? 'MUXED_AUDIO_VIDEO'
        : tracks[0]?.mediaType === 'audio'
        ? 'AUDIO_ONLY'
        : 'VIDEO_ONLY'
    );

    // Verify all tracks have valid, non-fabricated codecDescription
    for (const t of tracks) {
      if (!t.codecDescription || t.codecDescription.byteLength === 0) {
        return Object.freeze({
          segmentId: `init_${representationId}`,
          canonicalKey,
          assetId,
          representationId,
          representationVersion: version,
          byteLength: 0,
          mediaType: representation.mediaType,
          container: representation.container,
          timescale: tracks[0]?.timescale ?? 90000,
          trackMode,
          tracks: Object.freeze([...tracks]),
          sourceType: 'METADATA_ONLY',
          locationUri,
        });
      }
    }

    // 1. Build ftyp Box (cmfc brand for CMAF Header)
    const ftypBox = this.createFtypBox();

    // 2. Build moov Box containing mvhd, trak for each track, and mvex with trex for each track
    const moovBox = this.createMultiTrackMoovBox({
      representation,
      tracks,
    });

    // Concatenate ftyp + moov
    const totalLength = ftypBox.byteLength + moovBox.byteLength;
    const payload = new Uint8Array(totalLength);
    payload.set(ftypBox, 0);
    payload.set(moovBox, ftypBox.byteLength);

    const primaryTrack = tracks[0]!;

    return Object.freeze({
      segmentId: `init_${representationId}`,
      canonicalKey,
      assetId,
      representationId,
      representationVersion: version,
      payload,
      byteLength: payload.byteLength,
      mediaType: representation.mediaType,
      container: representation.container,
      timescale: primaryTrack.timescale,
      codec: primaryTrack.codec,
      width: primaryTrack.width,
      height: primaryTrack.height,
      channelCount: primaryTrack.channelCount,
      sampleRateHz: primaryTrack.sampleRateHz,
      trackMode,
      tracks: Object.freeze([...tracks]),
      sourceType: 'REAL_BYTES',
      locationUri,
    });
  }

  private static createFtypBox(): Uint8Array {
    // Major brand: cmfc (CMAF Header)
    // Minor version: 0
    // Compatible brands: cmfc, iso6, isom, mp42
    const brands = ['cmfc', 'iso6', 'isom', 'mp42'];
    const size = 8 + 4 + 4 + brands.length * 4; // 32 bytes
    const box = new Uint8Array(size);
    const view = new DataView(box.buffer);

    view.setUint32(0, size);
    this.writeFourCC(box, 4, 'ftyp');
    this.writeFourCC(box, 8, 'cmfc');
    view.setUint32(12, 0); // minor version

    for (let i = 0; i < brands.length; i++) {
      const b = brands[i];
      if (b) {
        this.writeFourCC(box, 16 + i * 4, b);
      }
    }

    return box;
  }

  private static createMultiTrackMoovBox(options: {
    representation: MediaRepresentation;
    tracks: readonly TrackInitDescriptor[];
  }): Uint8Array {
    const { tracks } = options;

    // 1. mvhd Box (Duration 0 for fragmented MP4)
    const maxTrackId = Math.max(...tracks.map((t) => t.trackId), 1);
    const mvhdData = new Uint8Array(100);
    const mvhdView = new DataView(mvhdData.buffer);
    mvhdView.setUint32(12, 1000); // Movie timescale
    mvhdView.setUint32(16, 0); // Duration 0
    mvhdView.setInt32(20, 0x00010000); // Rate 1.0
    mvhdView.setInt16(24, 0x0100); // Volume 1.0
    // Unity matrix at offset 36
    mvhdView.setInt32(36, 0x00010000);
    mvhdView.setInt32(52, 0x00010000);
    mvhdView.setInt32(84, 0x40000000);
    mvhdView.setUint32(96, maxTrackId + 1); // Next track ID
    const mvhdBox = this.createBox('mvhd', mvhdData);

    // 2. trak Box for each track
    const trakBoxes: Uint8Array[] = [];
    for (const track of tracks) {
      trakBoxes.push(this.createTrakBox(track));
    }

    // 3. mvex Box containing trex for each track
    const mvexBox = this.createMultiTrackMvexBox(tracks);

    // Concatenate moov children
    const moovChildren = [mvhdBox, ...trakBoxes, mvexBox];
    const totalChildrenLength = moovChildren.reduce((sum, b) => sum + b.byteLength, 0);
    const moovPayload = new Uint8Array(totalChildrenLength);
    let offset = 0;
    for (const child of moovChildren) {
      moovPayload.set(child, offset);
      offset += child.byteLength;
    }

    return this.createBox('moov', moovPayload);
  }

  private static createTrakBox(track: TrackInitDescriptor): Uint8Array {
    const isVideo = track.mediaType === 'video';
    const width = track.width ?? (isVideo ? 1920 : 0);
    const height = track.height ?? (isVideo ? 1080 : 0);

    // 1. tkhd
    const tkhdData = new Uint8Array(84);
    const tkhdView = new DataView(tkhdData.buffer);
    tkhdData[3] = 0x07; // Track enabled, in movie, in preview
    tkhdView.setUint32(12, track.trackId);
    tkhdView.setUint32(20, 0); // Duration 0
    tkhdView.setInt32(36, 0x00010000);
    tkhdView.setInt32(52, 0x00010000);
    tkhdView.setInt32(80, 0x40000000);
    if (isVideo) {
      tkhdView.setUint32(76, width << 16);
      tkhdView.setUint32(80, height << 16);
    }
    const tkhdBox = this.createBox('tkhd', tkhdData);

    // 2. mdia
    const mdhdData = new Uint8Array(24);
    const mdhdView = new DataView(mdhdData.buffer);
    mdhdView.setUint32(12, track.timescale);
    mdhdView.setUint32(16, 0); // Duration 0
    mdhdView.setUint16(20, 0x55c4); // Undetermined language 'und'
    const mdhdBox = this.createBox('mdhd', mdhdData);

    const hdlrData = new Uint8Array(25);
    this.writeFourCC(hdlrData, 8, isVideo ? 'vide' : 'soun');
    const hdlrBox = this.createBox('hdlr', hdlrData);

    // 3. minf
    const mediaHeaderBox = isVideo
      ? this.createBox('vmhd', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]))
      : this.createBox('smhd', new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]));

    // dinf -> dref
    const drefUrlBox = this.createBox('url ', new Uint8Array([0, 0, 0, 1])); // Flag 1 = self-contained
    const drefPayload = new Uint8Array(8 + drefUrlBox.byteLength);
    new DataView(drefPayload.buffer).setUint32(4, 1); // 1 entry
    drefPayload.set(drefUrlBox, 8);
    const dinfBox = this.createBox('dinf', this.createBox('dref', drefPayload));

    // stbl
    const stblBox = this.createStblBox(track);

    // Assemble minf
    const minfChildren = [mediaHeaderBox, dinfBox, stblBox];
    const minfPayload = this.concat(minfChildren);
    const minfBox = this.createBox('minf', minfPayload);

    // Assemble mdia
    const mdiaChildren = [mdhdBox, hdlrBox, minfBox];
    const mdiaPayload = this.concat(mdiaChildren);
    const mdiaBox = this.createBox('mdia', mdiaPayload);

    // Assemble trak
    return this.createBox('trak', this.concat([tkhdBox, mdiaBox]));
  }

  private static createStblBox(track: TrackInitDescriptor): Uint8Array {
    const isVideo = track.mediaType === 'video';
    const width = track.width ?? (isVideo ? 1920 : 0);
    const height = track.height ?? (isVideo ? 1080 : 0);

    // stsd
    let sampleEntryBox: Uint8Array;
    if (isVideo) {
      const avc1Data = new Uint8Array(78);
      const avc1View = new DataView(avc1Data.buffer);
      avc1View.setUint16(6, 1); // Data reference index = 1
      avc1View.setUint16(24, width);
      avc1View.setUint16(26, height);
      avc1View.setUint32(28, 0x00480000); // 72 dpi
      avc1View.setUint32(32, 0x00480000); // 72 dpi
      avc1View.setUint16(40, 1); // Frame count = 1
      avc1View.setUint16(74, 0x0018); // Depth 24
      avc1View.setInt16(76, -1);

      // Raw avcC box
      const avcCBox = this.createBox('avcC', track.codecDescription);
      sampleEntryBox = this.createBox('avc1', this.concat([avc1Data, avcCBox]));
    } else {
      const mp4aData = new Uint8Array(28);
      const mp4aView = new DataView(mp4aData.buffer);
      mp4aView.setUint16(6, 1); // Data reference index = 1
      mp4aView.setUint16(16, track.channelCount ?? 2);
      mp4aView.setUint16(18, 16); // 16-bit
      mp4aView.setUint32(24, (track.sampleRateHz ?? 48000) << 16);

      // Check if codecDescription is already full esds payload or raw AudioSpecificConfig
      let esdsBox: Uint8Array;
      if (
        track.codecDescription.byteLength >= 4 &&
        track.codecDescription[0] === 0x03 // Elementary Stream descriptor tag
      ) {
        // Pre-formatted ES descriptor body: add version/flags(4)
        const payload = new Uint8Array(4 + track.codecDescription.byteLength);
        payload.set(track.codecDescription, 4);
        esdsBox = this.createBox('esds', payload);
      } else {
        // Raw AudioSpecificConfig wrapped into standard ES descriptor structure
        const asc = track.codecDescription;
        const esDescriptor = new Uint8Array([
          0x03, 0x19, 0x00, 0x01, 0x00, 0x04, 0x11, 0x40, 0x15, 0x00, 0x00, 0x00, 0x00, 0x01, 0xf4, 0x00,
          0x00, 0x01, 0xf4, 0x00, 0x05, asc.byteLength, ...asc, 0x06, 0x01, 0x02,
        ]);
        const payload = new Uint8Array(4 + esDescriptor.byteLength);
        payload.set(esDescriptor, 4);
        esdsBox = this.createBox('esds', payload);
      }

      sampleEntryBox = this.createBox('mp4a', this.concat([mp4aData, esdsBox]));
    }

    const stsdData = new Uint8Array(8);
    new DataView(stsdData.buffer).setUint32(4, 1); // 1 entry
    const stsdBox = this.createBox('stsd', this.concat([stsdData, sampleEntryBox]));

    // Empty stts, stsc, stsz, stco for fragmented initialization
    const emptyTable = new Uint8Array(8); // version(4) + entry_count=0(4)
    const sttsBox = this.createBox('stts', emptyTable);
    const stscBox = this.createBox('stsc', emptyTable);
    const stszBox = this.createBox('stsz', new Uint8Array(12)); // sample_size=0, count=0
    const stcoBox = this.createBox('stco', emptyTable);

    return this.createBox('stbl', this.concat([stsdBox, sttsBox, stscBox, stszBox, stcoBox]));
  }

  private static createMultiTrackMvexBox(tracks: readonly TrackInitDescriptor[]): Uint8Array {
    const trexBoxes: Uint8Array[] = [];
    for (const t of tracks) {
      const trexData = new Uint8Array(24);
      const trexView = new DataView(trexData.buffer);
      trexView.setUint32(4, t.trackId);
      trexView.setUint32(8, 1); // default_sample_description_index
      trexView.setUint32(12, 0); // default_sample_duration
      trexView.setUint32(16, 0); // default_sample_size
      trexView.setUint32(20, 0); // default_sample_flags
      trexBoxes.push(this.createBox('trex', trexData));
    }

    return this.createBox('mvex', this.concat(trexBoxes));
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

