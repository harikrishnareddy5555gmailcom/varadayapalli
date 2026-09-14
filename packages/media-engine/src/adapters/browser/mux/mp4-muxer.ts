/**
 * Universal Media Engine (VME) - MP4 Container Muxer
 * Production-grade ISOBMFF container muxer for video (H.264 / AVC) and audio (AAC / mp4a) streams.
 * Dynamic avcC/esds extradata parsing, stss keyframe indexing, dynamic stco/co64 chunk offsets,
 * audio/video track multiplexing, run-length RLE stts timing, and strict ISOBMFF structural compliance.
 */

import { VmeError } from '../../../errors.js';
import { TransformationMatrix } from '../../../validation/isobmff/transformation-matrix.js';
import type {
  EncodedChunkLike,
  MuxerAudioTrackConfig,
  MuxerTrackConfig,
  VideoMuxer,
} from './video-muxer.js';

interface TrackSample {
  readonly data: Uint8Array;
  readonly isKeyframe: boolean;
  readonly timestampUs: number;
  readonly durationUs: number;
}

export class Mp4Muxer implements VideoMuxer {
  private trackConfig: MuxerTrackConfig | null = null;
  private audioTrackConfig: MuxerAudioTrackConfig | null = null;
  private readonly samples: TrackSample[] = [];
  private readonly audioSamples: TrackSample[] = [];
  private isFinalized = false;

  addVideoTrack(config: MuxerTrackConfig): void {
    if (this.trackConfig) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Video track is already configured on this Mp4Muxer',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
    const description = this.normalizeDescription(config.description);
    this.trackConfig = { ...config, ...(description ? { description } : {}) };
  }

  addAudioTrack(config: MuxerAudioTrackConfig): void {
    if (this.audioTrackConfig) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Audio track is already configured on this Mp4Muxer',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
    const description = this.normalizeDescription(config.description);
    this.audioTrackConfig = { ...config, ...(description ? { description } : {}) };
  }

  private normalizeDescription(desc: unknown): Uint8Array | undefined {
    if (!desc) return undefined;
    if (desc instanceof Uint8Array) return desc;
    if (desc instanceof ArrayBuffer) return new Uint8Array(desc);
    if (ArrayBuffer.isView(desc)) {
      return new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength);
    }
    return undefined;
  }

  addVideoSample(chunk: EncodedChunkLike): void {
    if (this.isFinalized) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Cannot add samples to a finalized Mp4Muxer instance',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const payload = this.extractChunkPayload(chunk);
    this.samples.push({
      data: payload,
      isKeyframe: chunk.type === 'key',
      timestampUs: chunk.timestamp,
      durationUs: chunk.duration ?? 33333,
    });
  }

  addAudioSample(chunk: EncodedChunkLike): void {
    if (this.isFinalized) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Cannot add audio samples to a finalized Mp4Muxer instance',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const payload = this.extractChunkPayload(chunk);
    this.audioSamples.push({
      data: payload,
      isKeyframe: true,
      timestampUs: chunk.timestamp,
      durationUs: chunk.duration ?? 23219,
    });
  }

  async finalize(): Promise<Blob> {
    if (this.isFinalized) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Mp4Muxer is already finalized',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this.isFinalized = true;

    if (!this.trackConfig) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Cannot finalize MP4 muxer without configuring video track',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const width = this.trackConfig.width;
    const height = this.trackConfig.height;

    // Normalize sample durations based on authoritative timestamps before building container atoms
    this.normalizeSampleDurations(this.samples, 33333);
    if (this.audioTrackConfig) {
      const nominalAudioDurationUs = Math.round((1024 / (this.audioTrackConfig.sampleRate || 48000)) * 1000000);
      this.normalizeSampleDurations(this.audioSamples, nominalAudioDurationUs);
    }

    // 1. Construct ftyp atom
    const ftyp = this.createFtypBox();

    // 2. Compute interleaved layout pass 1 (baseOffset = 0) to measure moov size
    const initialLayout = this.buildInterleavedLayout(this.samples, this.audioSamples, 0);
    const initialMoov = this.createMoovBox(
      width,
      height,
      this.samples,
      this.audioSamples,
      initialLayout.videoTrackChunks,
      initialLayout.audioTrackChunks,
    );
    const baseOffset = ftyp.byteLength + initialMoov.byteLength + 8; // ftyp + moov + mdat header

    // 3. Compute interleaved layout pass 2 with exact baseOffset for accurate chunk offsets
    const layout = this.buildInterleavedLayout(this.samples, this.audioSamples, baseOffset);
    const moovBox = this.createMoovBox(
      width,
      height,
      this.samples,
      this.audioSamples,
      layout.videoTrackChunks,
      layout.audioTrackChunks,
    );

    // 4. Create mdat box from interleaved payloads
    const mdatBox = this.createBox(
      'mdat',
      this.concatBuffers(layout.interleavedMdatPayloadParts, layout.totalMdatBytes),
    );

    // 5. Return assembled valid MP4 Blob
    const mp4Bytes = this.concatBuffers([ftyp, moovBox, mdatBox]);
    return new Blob([mp4Bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
  }

  close(): void {
    this.samples.length = 0;
    this.audioSamples.length = 0;
    this.trackConfig = null;
    this.audioTrackConfig = null;
    this.isFinalized = true;
  }

  private buildInterleavedLayout(
    videoSamples: TrackSample[],
    audioSamples: TrackSample[],
    baseOffset: number,
  ): {
    readonly interleavedMdatPayloadParts: Uint8Array[];
    readonly totalMdatBytes: number;
    readonly videoTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] };
    readonly audioTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] };
  } {
    if (audioSamples.length === 0) {
      const videoChunkOffsets: number[] = [];
      const videoSamplesPerChunk: number[] = [];
      const mdatParts: Uint8Array[] = [];
      let currentOffset = baseOffset;
      let totalMdatBytes = 0;

      for (const sample of videoSamples) {
        videoChunkOffsets.push(currentOffset);
        videoSamplesPerChunk.push(1);
        mdatParts.push(sample.data);
        currentOffset += sample.data.byteLength;
        totalMdatBytes += sample.data.byteLength;
      }

      return {
        interleavedMdatPayloadParts: mdatParts,
        totalMdatBytes,
        videoTrackChunks: {
          chunkOffsets: videoChunkOffsets,
          samplesPerChunk: videoSamplesPerChunk,
        },
        audioTrackChunks: {
          chunkOffsets: [],
          samplesPerChunk: [],
        },
      };
    }

    const TARGET_CHUNK_DURATION_US = 500000; // 0.5s interleaving target window

    interface RawChunk {
      readonly trackType: 'video' | 'audio';
      readonly samples: TrackSample[];
      readonly startPtsUs: number;
      readonly byteLength: number;
    }

    const videoRawChunks: RawChunk[] = [];
    let vIdx = 0;
    while (vIdx < videoSamples.length) {
      const chunkSamples: TrackSample[] = [];
      const startPts = videoSamples[vIdx]!.timestampUs;
      let chunkBytes = 0;
      while (vIdx < videoSamples.length) {
        const s = videoSamples[vIdx]!;
        if (
          chunkSamples.length > 0 &&
          (s.timestampUs - startPts >= TARGET_CHUNK_DURATION_US || chunkSamples.length >= 60)
        ) {
          break;
        }
        chunkSamples.push(s);
        chunkBytes += s.data.byteLength;
        vIdx++;
      }
      videoRawChunks.push({
        trackType: 'video',
        samples: chunkSamples,
        startPtsUs: startPts,
        byteLength: chunkBytes,
      });
    }

    const audioRawChunks: RawChunk[] = [];
    let aIdx = 0;
    while (aIdx < audioSamples.length) {
      const chunkSamples: TrackSample[] = [];
      const startPts = audioSamples[aIdx]!.timestampUs;
      let chunkBytes = 0;
      while (aIdx < audioSamples.length) {
        const s = audioSamples[aIdx]!;
        if (
          chunkSamples.length > 0 &&
          (s.timestampUs - startPts >= TARGET_CHUNK_DURATION_US || chunkSamples.length >= 100)
        ) {
          break;
        }
        chunkSamples.push(s);
        chunkBytes += s.data.byteLength;
        aIdx++;
      }
      audioRawChunks.push({
        trackType: 'audio',
        samples: chunkSamples,
        startPtsUs: startPts,
        byteLength: chunkBytes,
      });
    }

    const allChunks: RawChunk[] = [];
    let vPtr = 0;
    let aPtr = 0;
    while (vPtr < videoRawChunks.length || aPtr < audioRawChunks.length) {
      if (vPtr >= videoRawChunks.length) {
        allChunks.push(audioRawChunks[aPtr++]!);
      } else if (aPtr >= audioRawChunks.length) {
        allChunks.push(videoRawChunks[vPtr++]!);
      } else {
        const vChunk = videoRawChunks[vPtr]!;
        const aChunk = audioRawChunks[aPtr]!;
        if (vChunk.startPtsUs <= aChunk.startPtsUs) {
          allChunks.push(vChunk);
          vPtr++;
        } else {
          allChunks.push(aChunk);
          aPtr++;
        }
      }
    }

    const interleavedMdatPayloadParts: Uint8Array[] = [];
    let totalMdatBytes = 0;
    for (const chunk of allChunks) {
      for (const sample of chunk.samples) {
        interleavedMdatPayloadParts.push(sample.data);
      }
      totalMdatBytes += chunk.byteLength;
    }

    let currentOffset = baseOffset;
    const videoChunkOffsets: number[] = [];
    const videoSamplesPerChunk: number[] = [];
    const audioChunkOffsets: number[] = [];
    const audioSamplesPerChunk: number[] = [];

    for (const chunk of allChunks) {
      if (chunk.trackType === 'video') {
        videoChunkOffsets.push(currentOffset);
        videoSamplesPerChunk.push(chunk.samples.length);
      } else {
        audioChunkOffsets.push(currentOffset);
        audioSamplesPerChunk.push(chunk.samples.length);
      }
      currentOffset += chunk.byteLength;
    }

    return {
      interleavedMdatPayloadParts,
      totalMdatBytes,
      videoTrackChunks: {
        chunkOffsets: videoChunkOffsets,
        samplesPerChunk: videoSamplesPerChunk,
      },
      audioTrackChunks: {
        chunkOffsets: audioChunkOffsets,
        samplesPerChunk: audioSamplesPerChunk,
      },
    };
  }

  private normalizeSampleDurations(samples: TrackSample[], defaultDurationUs: number): void {
    if (samples.length === 0) return;

    if (samples.length === 1) {
      const s0 = samples[0];
      if (s0 && (!Number.isFinite(s0.durationUs) || s0.durationUs <= 1)) {
        samples[0] = { ...s0, durationUs: defaultDurationUs };
      }
      return;
    }

    for (let i = 0; i < samples.length - 1; i++) {
      const cur = samples[i];
      const next = samples[i + 1];
      if (!cur || !next) continue;

      const delta = next.timestampUs - cur.timestampUs;

      if (Number.isFinite(delta) && delta > 0) {
        samples[i] = { ...cur, durationUs: delta };
      } else if (!Number.isFinite(cur.durationUs) || cur.durationUs <= 1) {
        const prev = i > 0 ? samples[i - 1] : undefined;
        const fallback = prev && prev.durationUs > 1 ? prev.durationUs : defaultDurationUs;
        samples[i] = { ...cur, durationUs: fallback };
      }
    }

    // Final sample: use preceding sample duration or valid existing duration
    const lastIdx = samples.length - 1;
    const last = samples[lastIdx];
    if (last && (!Number.isFinite(last.durationUs) || last.durationUs <= 1)) {
      const prev = samples[lastIdx - 1];
      const finalDuration = prev && Number.isFinite(prev.durationUs) && prev.durationUs > 1 ? prev.durationUs : defaultDurationUs;
      samples[lastIdx] = { ...last, durationUs: finalDuration };
    }
  }

  private extractChunkPayload(chunk: EncodedChunkLike): Uint8Array {
    if (chunk.data) return chunk.data;
    if (typeof chunk.copyTo === 'function') {
      const payload = new Uint8Array(chunk.byteLength);
      chunk.copyTo(payload);
      return payload;
    }
    return new Uint8Array(chunk.byteLength);
  }

  private createFtypBox(): Uint8Array {
    const data = new Uint8Array(24);
    const view = new DataView(data.buffer);
    data.set([105, 115, 111, 109], 0); // 'isom'
    view.setUint32(4, 512);
    data.set([105, 115, 111, 109], 8);
    data.set([105, 115, 111, 50], 12);
    data.set([97, 118, 99, 49], 16);
    data.set([109, 112, 52, 49], 20);
    return this.createBox('ftyp', data);
  }

  private createMoovBox(
    width: number,
    height: number,
    videoSamples: TrackSample[],
    audioSamples: TrackSample[],
    videoTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
    audioTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
  ): Uint8Array {
    const mvhd = this.createMvhdBox(videoSamples);
    const videoTrak = this.createTrakBox(width, height, videoSamples, videoTrackChunks, 1);

    if (this.audioTrackConfig && audioSamples.length > 0) {
      const audioTrak = this.createAudioTrakBox(
        this.audioTrackConfig,
        audioSamples,
        audioTrackChunks,
        2,
      );
      return this.createBox('moov', this.concatBuffers([mvhd, videoTrak, audioTrak]));
    }

    return this.createBox('moov', this.concatBuffers([mvhd, videoTrak]));
  }

  private createMvhdBox(samples: TrackSample[]): Uint8Array {
    const data = new Uint8Array(100);
    const view = new DataView(data.buffer);
    view.setUint32(12, 1000000); // 1MHz timescale
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(16, totalDurationUs);
    view.setUint32(20, 0x00010000); // Rate 1.0
    view.setUint16(24, 0x0100); // Volume 1.0
    view.setUint32(96, this.audioTrackConfig ? 3 : 2);
    return this.createBox('mvhd', data);
  }

  private createTrakBox(
    width: number,
    height: number,
    samples: TrackSample[],
    videoTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
    trackId: number,
  ): Uint8Array {
    const tkhd = this.createTkhdBox(width, height, samples, trackId);
    const mdia = this.createMdiaBox(width, height, samples, videoTrackChunks);
    return this.createBox('trak', this.concatBuffers([tkhd, mdia]));
  }

  private createTkhdBox(
    width: number,
    height: number,
    samples: TrackSample[],
    trackId: number,
  ): Uint8Array {
    const data = new Uint8Array(84);
    const view = new DataView(data.buffer);
    data[3] = 0x03; // Track enabled & in movie
    view.setUint32(12, trackId);
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(20, totalDurationUs);

    // Matrix (36 bytes at offset 40..75): Canonical ISO-BMFF transformation matrix
    const rotation =
      this.trackConfig?.rotation ??
      (this.trackConfig?.matrix ? TransformationMatrix.deriveRotation(this.trackConfig.matrix) : 0);
    const matrix = TransformationMatrix.getCanonicalMatrix(rotation, width, height);

    for (let i = 0; i < 9; i++) {
      view.setInt32(40 + i * 4, matrix[i]!);
    }

    view.setUint32(76, width << 16);
    view.setUint32(80, height << 16);
    return this.createBox('tkhd', data);
  }

  private createMdiaBox(
    width: number,
    height: number,
    samples: TrackSample[],
    videoTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
  ): Uint8Array {
    const mdhd = this.createMdhdBox(samples);
    const hdlr = this.createHdlrBox('vide');
    const minf = this.createMinfBox(width, height, samples, videoTrackChunks);
    return this.createBox('mdia', this.concatBuffers([mdhd, hdlr, minf]));
  }

  private createAudioTrakBox(
    config: MuxerAudioTrackConfig,
    samples: TrackSample[],
    audioTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
    trackId: number,
  ): Uint8Array {
    const tkhd = this.createAudioTkhdBox(samples, trackId);
    const mdia = this.createAudioMdiaBox(config, samples, audioTrackChunks);
    return this.createBox('trak', this.concatBuffers([tkhd, mdia]));
  }

  private createAudioTkhdBox(samples: TrackSample[], trackId: number): Uint8Array {
    const data = new Uint8Array(84);
    const view = new DataView(data.buffer);
    data[3] = 0x03;
    view.setUint32(12, trackId);
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(20, totalDurationUs);
    view.setUint16(36, 0x0100); // Audio Volume 1.0 (16-bit fixed point: 1.0)
    // Identity matrix
    view.setInt32(40, 0x00010000);
    view.setInt32(56, 0x00010000);
    view.setInt32(72, 0x40000000);
    return this.createBox('tkhd', data);
  }

  private createAudioMdiaBox(
    config: MuxerAudioTrackConfig,
    samples: TrackSample[],
    audioTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
  ): Uint8Array {
    const mdhd = this.createMdhdBox(samples);
    const hdlr = this.createHdlrBox('soun');
    const minf = this.createAudioMinfBox(config, samples, audioTrackChunks);
    return this.createBox('mdia', this.concatBuffers([mdhd, hdlr, minf]));
  }

  private createAudioMinfBox(
    config: MuxerAudioTrackConfig,
    samples: TrackSample[],
    audioTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
  ): Uint8Array {
    const smhd = this.createSmhdBox();
    const dinf = this.createDinfBox();
    const stbl = this.createAudioStblBox(config, samples, audioTrackChunks);
    return this.createBox('minf', this.concatBuffers([smhd, dinf, stbl]));
  }

  private createSmhdBox(): Uint8Array {
    const data = new Uint8Array(8);
    return this.createBox('smhd', data);
  }

  private createMdhdBox(samples: TrackSample[]): Uint8Array {
    const data = new Uint8Array(24);
    const view = new DataView(data.buffer);
    view.setUint32(12, 1000000); // 1MHz timescale
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(16, totalDurationUs);
    return this.createBox('mdhd', data);
  }

  private createHdlrBox(type: 'vide' | 'soun'): Uint8Array {
    const data = new Uint8Array(25);
    const code = type === 'vide' ? [118, 105, 100, 101] : [115, 111, 117, 110];
    data.set(code, 8);
    return this.createBox('hdlr', data);
  }

  private createMinfBox(
    width: number,
    height: number,
    samples: TrackSample[],
    videoTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
  ): Uint8Array {
    const vmhd = this.createVmhdBox();
    const dinf = this.createDinfBox();
    const stbl = this.createStblBox(width, height, samples, videoTrackChunks);
    return this.createBox('minf', this.concatBuffers([vmhd, dinf, stbl]));
  }

  private createVmhdBox(): Uint8Array {
    const data = new Uint8Array(12);
    data[3] = 0x01;
    return this.createBox('vmhd', data);
  }

  private createDinfBox(): Uint8Array {
    const drefData = new Uint8Array(20);
    const view = new DataView(drefData.buffer);
    view.setUint32(4, 1);
    view.setUint32(8, 12);
    drefData.set([117, 114, 108, 32], 12);
    drefData[19] = 0x01;
    const dref = this.createBox('dref', drefData);
    return this.createBox('dinf', dref);
  }

  private createStblBox(
    width: number,
    height: number,
    samples: TrackSample[],
    videoTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
  ): Uint8Array {
    const stsd = this.createStsdBox(width, height);
    const stts = this.createSttsBox(samples);
    const stss = this.createStssBox(samples);
    const stsc = this.createStscBox(videoTrackChunks.samplesPerChunk);
    const stsz = this.createStszBox(samples);
    const stcoOrCo64 = this.createChunkOffsetBox(videoTrackChunks.chunkOffsets);

    return this.createBox('stbl', this.concatBuffers([stsd, stts, stss, stsc, stsz, stcoOrCo64]));
  }

  private createAudioStblBox(
    config: MuxerAudioTrackConfig,
    samples: TrackSample[],
    audioTrackChunks: { readonly chunkOffsets: number[]; readonly samplesPerChunk: number[] },
  ): Uint8Array {
    const stsd = this.createAudioStsdBox(config);
    const stts = this.createSttsBox(samples);
    const stsc = this.createStscBox(audioTrackChunks.samplesPerChunk);
    const stsz = this.createStszBox(samples);
    const stcoOrCo64 = this.createChunkOffsetBox(audioTrackChunks.chunkOffsets);

    return this.createBox('stbl', this.concatBuffers([stsd, stts, stsc, stsz, stcoOrCo64]));
  }

  private createStsdBox(width: number, height: number): Uint8Array {
    if (!this.trackConfig?.description || this.trackConfig.description.byteLength === 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Missing required AVC description/extradata for MP4 container muxing',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const avc1Data = new Uint8Array(78);
    const view = new DataView(avc1Data.buffer);
    view.setUint16(6, 1); // data_reference_index
    view.setUint16(24, width);
    view.setUint16(26, height);
    view.setUint32(28, 0x00480000);
    view.setUint32(32, 0x00480000);
    view.setUint16(40, 1);
    view.setUint16(74, 24);
    view.setInt16(76, -1);

    const avcC = this.createBox('avcC', this.trackConfig.description);
    const avc1 = this.createBox('avc1', this.concatBuffers([avc1Data, avcC]));

    const stsdData = new Uint8Array(8);
    new DataView(stsdData.buffer).setUint32(4, 1);

    return this.createBox('stsd', this.concatBuffers([stsdData, avc1]));
  }

  private createAudioStsdBox(config: MuxerAudioTrackConfig): Uint8Array {
    const mp4aData = new Uint8Array(28);
    const view = new DataView(mp4aData.buffer);
    view.setUint16(6, 1); // data_reference_index
    view.setUint16(16, config.numberOfChannels);
    view.setUint16(18, 16); // 16-bit sample size
    view.setUint32(24, config.sampleRate << 16);

    if (!config.description || config.description.byteLength === 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Missing required AAC description/extradata (AudioSpecificConfig) for MP4 container muxing',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const asc = config.description;

    // Dynamic esds builder
    // ES_Descriptor (tag 0x03) -> DecoderConfigDescriptor (tag 0x04) -> DecoderSpecificInfo (tag 0x05) with asc + SLConfigDescriptor (tag 0x06)
    const decSpecificInfo = this.createDescriptor(0x05, asc);
    const slConfig = this.createDescriptor(0x06, new Uint8Array([0x02]));

    const decConfigHeader = new Uint8Array(13);
    const decView = new DataView(decConfigHeader.buffer);
    decConfigHeader[0] = 0x40; // Audio ISO/IEC 14496-3 (AAC)
    decConfigHeader[1] = 0x15; // Audio stream
    decView.setUint32(5, 128000);
    decView.setUint32(9, 128000);

    const decConfigDescriptor = this.createDescriptor(
      0x04,
      this.concatBuffers([decConfigHeader, decSpecificInfo]),
    );

    const esHeader = new Uint8Array([0x00, 0x01, 0x00]);
    const esDescriptor = this.createDescriptor(
      0x03,
      this.concatBuffers([esHeader, decConfigDescriptor, slConfig]),
    );

    const esdsPayload = this.concatBuffers([new Uint8Array(4), esDescriptor]);
    const esds = this.createBox('esds', esdsPayload);
    const mp4a = this.createBox('mp4a', this.concatBuffers([mp4aData, esds]));

    const stsdData = new Uint8Array(8);
    new DataView(stsdData.buffer).setUint32(4, 1);

    return this.createBox('stsd', this.concatBuffers([stsdData, mp4a]));
  }

  private createDescriptor(tag: number, data: Uint8Array): Uint8Array {
    const header: number[] = [tag];
    const size = data.byteLength;
    if (size <= 0x7f) {
      header.push(size);
    } else {
      const bytes: number[] = [];
      let temp = size;
      while (temp > 0) {
        bytes.unshift(temp & 0x7f);
        temp >>= 7;
      }
      for (let i = 0; i < bytes.length - 1; i++) {
        const b = bytes[i];
        if (b !== undefined) {
          bytes[i] = b | 0x80;
        }
      }
      header.push(...bytes);
    }
    return this.concatBuffers([new Uint8Array(header), data]);
  }

  private createSttsBox(samples: TrackSample[]): Uint8Array {
    if (samples.length === 0) {
      const data = new Uint8Array(16);
      new DataView(data.buffer).setUint32(4, 1);
      new DataView(data.buffer).setUint32(8, 1);
      new DataView(data.buffer).setUint32(12, 33333);
      return this.createBox('stts', data);
    }

    const entries: { count: number; delta: number }[] = [];
    let currentDelta = Math.max(1, samples[0]?.durationUs ?? 33333);
    let currentCount = 1;

    for (let i = 1; i < samples.length; i++) {
      const delta = Math.max(1, samples[i]?.durationUs ?? 33333);
      if (delta === currentDelta) {
        currentCount++;
      } else {
        entries.push({ count: currentCount, delta: currentDelta });
        currentDelta = delta;
        currentCount = 1;
      }
    }
    entries.push({ count: currentCount, delta: currentDelta });

    const data = new Uint8Array(8 + entries.length * 8);
    const view = new DataView(data.buffer);
    view.setUint32(4, entries.length);

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry) {
        view.setUint32(8 + i * 8, entry.count);
        view.setUint32(12 + i * 8, entry.delta);
      }
    }

    return this.createBox('stts', data);
  }

  private createStssBox(samples: TrackSample[]): Uint8Array {
    const syncSampleIndices: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      if (samples[i]?.isKeyframe) {
        syncSampleIndices.push(i + 1);
      }
    }

    if (syncSampleIndices.length === 0 && samples.length > 0) {
      syncSampleIndices.push(1);
    }

    const data = new Uint8Array(8 + syncSampleIndices.length * 4);
    const view = new DataView(data.buffer);
    view.setUint32(4, syncSampleIndices.length);

    for (let i = 0; i < syncSampleIndices.length; i++) {
      const idx = syncSampleIndices[i];
      if (idx !== undefined) {
        view.setUint32(8 + i * 4, idx);
      }
    }

    return this.createBox('stss', data);
  }

  private createStscBox(samplesPerChunk: number[]): Uint8Array {
    if (samplesPerChunk.length === 0) {
      const data = new Uint8Array(8);
      new DataView(data.buffer).setUint32(4, 0);
      return this.createBox('stsc', data);
    }

    interface StscEntry {
      firstChunk: number;
      samplesPerChunk: number;
      sampleDescriptionIndex: number;
    }

    const entries: StscEntry[] = [];
    let prevCount = -1;

    for (let i = 0; i < samplesPerChunk.length; i++) {
      const count = samplesPerChunk[i]!;
      if (count !== prevCount) {
        entries.push({
          firstChunk: i + 1, // 1-based chunk index
          samplesPerChunk: count,
          sampleDescriptionIndex: 1,
        });
        prevCount = count;
      }
    }

    const data = new Uint8Array(8 + entries.length * 12);
    const view = new DataView(data.buffer);
    view.setUint32(4, entries.length);

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      view.setUint32(8 + i * 12, entry.firstChunk);
      view.setUint32(12 + i * 12, entry.samplesPerChunk);
      view.setUint32(16 + i * 12, entry.sampleDescriptionIndex);
    }

    return this.createBox('stsc', data);
  }

  private createStszBox(samples: TrackSample[]): Uint8Array {
    const data = new Uint8Array(12 + samples.length * 4);
    const view = new DataView(data.buffer);
    view.setUint32(4, 0);
    view.setUint32(8, samples.length);

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (s) {
        view.setUint32(12 + i * 4, s.data.byteLength);
      }
    }
    return this.createBox('stsz', data);
  }

  private createChunkOffsetBox(chunkOffsets: number[]): Uint8Array {
    const maxOffset = chunkOffsets.length > 0 ? (chunkOffsets[chunkOffsets.length - 1] ?? 0) : 0;

    if (maxOffset > 0xffffffff) {
      const data = new Uint8Array(8 + chunkOffsets.length * 8);
      const view = new DataView(data.buffer);
      view.setUint32(4, chunkOffsets.length);

      for (let i = 0; i < chunkOffsets.length; i++) {
        const offset = BigInt(chunkOffsets[i] ?? 0);
        view.setBigUint64(8 + i * 8, offset);
      }
      return this.createBox('co64', data);
    }

    const data = new Uint8Array(8 + chunkOffsets.length * 4);
    const view = new DataView(data.buffer);
    view.setUint32(4, chunkOffsets.length);

    for (let i = 0; i < chunkOffsets.length; i++) {
      view.setUint32(8 + i * 4, chunkOffsets[i] ?? 0);
    }
    return this.createBox('stco', data);
  }

  private createBox(type: string, data: Uint8Array | ArrayBuffer | ArrayBufferView): Uint8Array {
    const uint8 =
      data instanceof Uint8Array
        ? data
        : data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : new Uint8Array((data as ArrayBufferView).buffer, (data as ArrayBufferView).byteOffset, (data as ArrayBufferView).byteLength);

    const size = 8 + uint8.byteLength;
    const box = new Uint8Array(size);
    const view = new DataView(box.buffer);
    view.setUint32(0, size);
    for (let i = 0; i < 4; i++) {
      box[4 + i] = type.charCodeAt(i);
    }
    box.set(uint8, 8);
    return box;
  }

  private concatBuffers(buffers: Uint8Array[], totalLength?: number): Uint8Array {
    const len = totalLength ?? buffers.reduce((acc, curr) => acc + curr.byteLength, 0);
    const result = new Uint8Array(len);
    let offset = 0;
    for (const b of buffers) {
      result.set(b, offset);
      offset += b.byteLength;
    }
    return result;
  }
}
