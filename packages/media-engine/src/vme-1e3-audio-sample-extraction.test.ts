/**
 * Universal Media Engine (VME) - VME-1E.3 Audio Sample Extraction Unit & Integration Tests
 * Verifies real metadata-driven audio sample extraction, AudioSampleReader bounded byte reads,
 * AAC codec configuration parsing (esds / AudioSpecificConfig), and end-to-end MP4 audio demuxing.
 */

import { describe, expect, it } from 'vitest';
import {
  AacSampleAdapter,
  AudioSampleReader,
  BrowserBlobPayload,
  Mp4AudioDemuxer,
  SampleIndexBuilder,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  type ByteReadablePayload,
  type OutputPayload,
  type SampleIndex,
} from './index.js';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';

describe('VME-1E.3 — Real Audio Sample Extraction', () => {
  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_1e3_test'),
    assetId: createMediaAssetId('asset_1e3_test'),
  });

  // =========================================================================
  // A. AudioSampleReader Unit Tests
  // =========================================================================
  describe('A. AudioSampleReader', () => {
    // 1. One Sample Read
    it('1. reads exact audio sample bytes for a single-sample index', async () => {
      const sourceBuffer = new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
      const payload: ByteReadablePayload = {
        readRange: async (start, end) => sourceBuffer.subarray(start, end),
      };

      const sampleIndex: SampleIndex = {
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 2, size: 3 }],
        totalSamples: 1,
        totalSizeBytes: 3,
      };

      const reader = new AudioSampleReader({ payload, sampleIndex });
      expect(reader.totalSamples).toBe(1);
      expect(reader.totalSizeBytes).toBe(3);

      const sampleBytes = await reader.readSample(0);
      expect(sampleBytes).toEqual(new Uint8Array([0x33, 0x44, 0x55]));
      expect(sampleBytes.byteLength).toBe(3);
    });

    // 2. Multiple Samples Read
    it('2. reads multiple audio samples accurately at non-contiguous offsets', async () => {
      const sourceBuffer = new Uint8Array(120);
      sourceBuffer.set([0xaa, 0xbb], 20);
      sourceBuffer.set([0xcc, 0xdd, 0xee], 60);

      const payload: ByteReadablePayload = {
        readRange: async (start, end) => sourceBuffer.subarray(start, end),
      };

      const sampleIndex: SampleIndex = {
        entries: [
          { sampleIndex: 0, chunkIndex: 0, offset: 20, size: 2 },
          { sampleIndex: 1, chunkIndex: 1, offset: 60, size: 3 },
        ],
        totalSamples: 2,
        totalSizeBytes: 5,
      };

      const reader = new AudioSampleReader({ payload, sampleIndex });
      const s0 = await reader.readSample(0);
      const s1 = await reader.readSample(1);

      expect(s0).toEqual(new Uint8Array([0xaa, 0xbb]));
      expect(s1).toEqual(new Uint8Array([0xcc, 0xdd, 0xee]));
    });

    // 3. Exact Range Bounds
    it('3. requests exact [offset, offset + size) range from payload without extra byte expansion', async () => {
      let requestedStart = -1;
      let requestedEnd = -1;

      const payload: ByteReadablePayload = {
        readRange: async (start, end) => {
          requestedStart = start;
          requestedEnd = end;
          return new Uint8Array(end - start);
        },
      };

      const sampleIndex: SampleIndex = {
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 5000, size: 345 }],
        totalSamples: 1,
        totalSizeBytes: 345,
      };

      const reader = new AudioSampleReader({ payload, sampleIndex });
      await reader.readSample(0);

      expect(requestedStart).toBe(5000);
      expect(requestedEnd).toBe(5345);
    });

    // 4. Truncated Audio Sample Detection
    it('4. throws ERR_SAMPLE_TRUNCATED when payload returns fewer bytes than audio sample size', async () => {
      const payload: ByteReadablePayload = {
        readRange: async (_start, _end) => new Uint8Array(5), // returns only 5 bytes
      };

      const sampleIndex: SampleIndex = {
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 100, size: 20 }], // expects 20
        totalSamples: 1,
        totalSizeBytes: 20,
      };

      const reader = new AudioSampleReader({ payload, sampleIndex });

      await expect(reader.readSample(0)).rejects.toThrowError(VmeError);
      try {
        await reader.readSample(0);
      } catch (err: unknown) {
        expect((err as VmeError).code).toBe('ERR_SAMPLE_TRUNCATED');
        expect((err as VmeError).message).toContain('truncated');
      }
    });

    // 5. Out of Bounds Audio Sample Index
    it('5. throws ERR_INVALID_SAMPLE_INDEX for out of bounds sample index', async () => {
      const payload: ByteReadablePayload = {
        readRange: async (start, end) => new Uint8Array(end - start),
      };

      const sampleIndex: SampleIndex = {
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 0, size: 10 }],
        totalSamples: 1,
        totalSizeBytes: 10,
      };

      const reader = new AudioSampleReader({ payload, sampleIndex });

      await expect(reader.readSample(-1)).rejects.toThrowError(VmeError);
      await expect(reader.readSample(1)).rejects.toThrowError(VmeError);
      await expect(reader.readSample(10)).rejects.toThrowError(VmeError);
    });

    // 6. Invalid Sample Entry Boundaries
    it('6. throws ERR_INVALID_SAMPLE_OFFSET or ERR_INVALID_SAMPLE_SIZE for corrupt entries', async () => {
      const payload: ByteReadablePayload = {
        readRange: async (start, end) => new Uint8Array(end - start),
      };

      const reader = new AudioSampleReader({
        payload,
        sampleIndex: { entries: [], totalSamples: 0, totalSizeBytes: 0 },
      });

      // Negative offset
      await expect(
        reader.readSampleEntry({ sampleIndex: 0, chunkIndex: 0, offset: -5, size: 50 }),
      ).rejects.toThrowError(VmeError);

      // Non-positive size
      await expect(
        reader.readSampleEntry({ sampleIndex: 0, chunkIndex: 0, offset: 50, size: 0 }),
      ).rejects.toThrowError(VmeError);
      await expect(
        reader.readSampleEntry({ sampleIndex: 0, chunkIndex: 0, offset: 50, size: -10 }),
      ).rejects.toThrowError(VmeError);
    });
  });

  // =========================================================================
  // B. AAC Codec & Sample Preparation Tests
  // =========================================================================
  describe('B. AAC Codec & Decoder Configuration', () => {
    // 7. Codec Identification
    it('7. correctly identifies AAC codecs and rejects non-AAC codecs', () => {
      expect(AacSampleAdapter.isAacCodec('mp4a')).toBe(true);
      expect(AacSampleAdapter.isAacCodec('mp4a.40.2')).toBe(true);
      expect(AacSampleAdapter.isAacCodec('mp4a.40.5')).toBe(true);
      expect(AacSampleAdapter.isAacCodec('aac')).toBe(true);
      expect(AacSampleAdapter.isAacCodec('audio/aac')).toBe(true);
      expect(AacSampleAdapter.isAacCodec('audio/mp4')).toBe(true);

      expect(AacSampleAdapter.isAacCodec('opus')).toBe(false);
      expect(AacSampleAdapter.isAacCodec('ac-3')).toBe(false);
      expect(AacSampleAdapter.isAacCodec('ec-3')).toBe(false);
      expect(AacSampleAdapter.isAacCodec('flac')).toBe(false);
      expect(AacSampleAdapter.isAacCodec('')).toBe(false);
    });

    // 8. Normalization from AudioSpecificConfig
    it('8. derives standard RFC 6381 AAC codec string from AudioSpecificConfig', () => {
      // AudioSpecificConfig: AOT 2 (AAC LC) -> [0x12, 0x10]
      const ascAacLc = new Uint8Array([0x12, 0x10]);
      expect(AacSampleAdapter.normalizeCodecString('mp4a', ascAacLc)).toBe('mp4a.40.2');

      // AOT 5 (HE-AAC / SBR): [0x2b, 0x90] -> (0x2b >> 3) = 5
      const ascHeAac = new Uint8Array([0x2b, 0x90]);
      expect(AacSampleAdapter.normalizeCodecString('mp4a', ascHeAac)).toBe('mp4a.40.5');
    });

    // 9. Decoder Configuration Creation
    it('9. builds valid AudioDecoderConfig matching WebCodecs requirements', () => {
      const asc = new Uint8Array([0x12, 0x10]);
      const config = AacSampleAdapter.createDecoderConfig({
        codec: 'mp4a.40.2',
        sampleRate: 48000,
        numberOfChannels: 2,
        description: asc,
      });

      expect(config.codec).toBe('mp4a.40.2');
      expect(config.sampleRate).toBe(48000);
      expect(config.numberOfChannels).toBe(2);
      expect(config.description).toBe(asc);
    });

    // 10. Rejection of Unsupported Codecs in Decoder Config
    it('10. throws ERR_CODEC_UNSUPPORTED when building decoder config for non-AAC codec', () => {
      expect(() =>
        AacSampleAdapter.createDecoderConfig({
          codec: 'opus',
          sampleRate: 48000,
          numberOfChannels: 2,
        }),
      ).toThrowError(VmeError);

      try {
        AacSampleAdapter.createDecoderConfig({
          codec: 'opus',
          sampleRate: 48000,
          numberOfChannels: 2,
        });
      } catch (err: unknown) {
        expect((err as VmeError).code).toBe('ERR_CODEC_UNSUPPORTED');
        expect((err as VmeError).hasFallback).toBe(true);
      }
    });

    // 11. AudioSpecificConfig Synthesis
    it('11. synthesizes valid 2-byte AudioSpecificConfig for sample rate and channels', () => {
      // 44.1 kHz (index 4) + stereo (2 channels) => [0x12, 0x10]
      const asc44k = AacSampleAdapter.synthesizeAudioSpecificConfig(44100, 2);
      expect(asc44k).toEqual(new Uint8Array([0x12, 0x10]));

      // 48 kHz (index 3) + stereo (2 channels) => [0x11, 0x90]
      // 0x11 = (2 << 3) | (3 >> 1) = 16 | 1 = 17 = 0x11
      // 0x90 = ((3 & 1) << 7) | (2 << 3) = 128 | 16 = 144 = 0x90
      const asc48k = AacSampleAdapter.synthesizeAudioSpecificConfig(48000, 2);
      expect(asc48k).toEqual(new Uint8Array([0x11, 0x90]));
    });
  });

  // =========================================================================
  // C. Real MP4 Audio Demux Integration Tests
  // =========================================================================
  describe('C. Real MP4 Audio Integration (Synthetic ISO-BMFF Fixture)', () => {
    // 12. Real MP4 Audio Metadata, SampleIndex, and Byte Verification
    it('12. parses MP4 audio track metadata, builds real SampleIndex, and extracts exact audio frame bytes', async () => {
      const sampleSizes = [192, 180, 210, 195, 200];
      const audioMp4Bytes = createSyntheticMp4AudioFixture({
        sampleRate: 44100,
        channels: 2,
        sampleSizes,
      });

      const blob = new Blob([audioMp4Bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
      const payload = new BrowserBlobPayload(blob);

      // 1. Parse Audio Track Metadata
      const metadata = await IsobmffParser.parse(payload as OutputPayload, dummyContext);
      expect(metadata.audioTrack).toBeDefined();

      const aTrack = metadata.audioTrack!;
      expect(aTrack.handlerType).toBe('soun');
      expect(aTrack.timescale).toBe(44100);
      expect(aTrack.sampleTable.codec).toBe('mp4a');
      expect(aTrack.sampleTable.channelCount).toBe(2);
      expect(aTrack.sampleTable.sampleRateHz).toBe(44100);
      expect(aTrack.sampleTable.codecString).toBe('mp4a.40.2');
      expect(aTrack.sampleTable.description).toBeDefined();
      expect(aTrack.sampleTable.description!).toEqual(new Uint8Array([0x12, 0x10]));

      // 2. Build Real Audio SampleIndex
      const sampleIndex = SampleIndexBuilder.build(aTrack.sampleTable.rawTables, {
        sourceSize: payload.sizeBytes,
      });
      expect(sampleIndex.totalSamples).toBe(5);
      expect(sampleIndex.totalSizeBytes).toBe(192 + 180 + 210 + 195 + 200);

      // 3. Read Exact Audio Sample Bytes via AudioSampleReader
      const sampleReader = new AudioSampleReader({ payload, sampleIndex });

      for (let s = 0; s < 5; s++) {
        const sampleBytes = await sampleReader.readSample(s);
        expect(sampleBytes.byteLength).toBe(sampleSizes[s]);

        // Verify byte consistency with raw fixture offsets
        const entry = sampleIndex.entries[s]!;
        const expectedSlice = audioMp4Bytes.subarray(entry.offset, entry.offset + entry.size);
        expect(sampleBytes).toEqual(expectedSlice);
      }
    });

    // 13. Mp4AudioDemuxer End-to-End Real Extraction
    it('13. Mp4AudioDemuxer parses real audio header and yields real AudioDemuxedSample stream without fake chunking', async () => {
      const sampleSizes = [220, 215, 230, 205, 210];
      const audioMp4Bytes = createSyntheticMp4AudioFixture({
        sampleRate: 44100,
        channels: 2,
        sampleSizes,
      });

      const blob = new Blob([audioMp4Bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
      const demuxer = new Mp4AudioDemuxer();

      // 1. parseAudioHeader returns real metadata and description
      const trackInfo = await demuxer.parseAudioHeader(blob);
      expect(trackInfo.codec).toBe('mp4a.40.2');
      expect(trackInfo.sampleRate).toBe(44100);
      expect(trackInfo.numberOfChannels).toBe(2);
      expect(trackInfo.description).toBeDefined();

      // 2. extractAudioSamples yields real sample count and exact byte lengths
      const extractedSamples = [];
      for await (const sample of demuxer.extractAudioSamples(blob)) {
        extractedSamples.push(sample);
      }

      expect(extractedSamples.length).toBe(5);

      for (let i = 0; i < 5; i++) {
        expect(extractedSamples[i]!.data.byteLength).toBe(sampleSizes[i]);
        expect(extractedSamples[i]!.ptsUs).toBeGreaterThanOrEqual(0);
      }
    });

    // 14. Unsupported Audio Codec Rejection
    it('14. throws ERR_CODEC_UNSUPPORTED when parsing container with non-AAC audio track', async () => {
      const nonAacMp4 = createSyntheticMp4WithAudioCodec('opus');
      const blob = new Blob([nonAacMp4.buffer as ArrayBuffer], { type: 'video/mp4' });
      const demuxer = new Mp4AudioDemuxer();

      await expect(demuxer.parseAudioHeader(blob)).rejects.toThrowError(VmeError);
      try {
        await demuxer.parseAudioHeader(blob);
      } catch (err: unknown) {
        expect((err as VmeError).code).toBe('ERR_CODEC_UNSUPPORTED');
        expect((err as VmeError).hasFallback).toBe(true);
      }
    });
  });
});

/**
 * Creates a synthetic ISO-BMFF MP4 buffer with genuine audio box structures:
 * ftyp, moov (mvhd, trak: tkhd, mdia: mdhd, hdlr 'soun', minf: smhd, stbl: stsd(mp4a + esds), stts, stsc, stsz, stco), mdat.
 */
function createSyntheticMp4AudioFixture(options: {
  sampleRate: number;
  channels: number;
  sampleSizes: number[];
}): Uint8Array {
  const buffer = new ArrayBuffer(16384);
  const view = new DataView(buffer);
  let ptr = 0;

  // 1. ftyp box (32 bytes)
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x66);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x79);
  view.setUint8(ptr + 7, 0x70); // 'ftyp'
  view.setUint8(ptr + 8, 0x69);
  view.setUint8(ptr + 9, 0x73);
  view.setUint8(ptr + 10, 0x6f);
  view.setUint8(ptr + 11, 0x6d); // 'isom'
  view.setUint32(ptr + 12, 512);
  ptr += 32;

  // 2. moov box
  const moovStart = ptr;
  ptr += 8;

  // mvhd box (108 bytes)
  view.setUint32(ptr, 108);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x76);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'mvhd'
  view.setUint32(ptr + 20, options.sampleRate); // timescale
  view.setUint32(ptr + 24, options.sampleSizes.length * 1024); // duration
  ptr += 108;

  // trak box
  const trakStart = ptr;
  ptr += 8;

  // tkhd box (92 bytes)
  view.setUint32(ptr, 92);
  view.setUint8(ptr + 4, 0x74);
  view.setUint8(ptr + 5, 0x6b);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'tkhd'
  view.setUint32(ptr + 20, 2); // trackId = 2 (audio)
  view.setUint32(ptr + 28, options.sampleSizes.length * 1024);
  ptr += 92;

  // mdia box
  const mdiaStart = ptr;
  ptr += 8;

  // mdhd box (32 bytes)
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'mdhd'
  view.setUint32(ptr + 20, options.sampleRate);
  view.setUint32(ptr + 24, options.sampleSizes.length * 1024);
  ptr += 32;

  // hdlr box (32 bytes) - 'soun' handler
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x68);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x6c);
  view.setUint8(ptr + 7, 0x72); // 'hdlr'
  view.setUint8(ptr + 16, 0x73);
  view.setUint8(ptr + 17, 0x6f);
  view.setUint8(ptr + 18, 0x75);
  view.setUint8(ptr + 19, 0x6e); // 'soun'
  ptr += 32;

  // minf box
  const minfStart = ptr;
  ptr += 8;

  // smhd box (16 bytes)
  view.setUint32(ptr, 16);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x6d);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'smhd'
  ptr += 16;

  // stbl box
  const stblStart = ptr;
  ptr += 8;

  // stsd box containing mp4a AudioSampleEntry + esds child box
  const stsdStart = ptr;
  view.setUint32(ptr, 0); // Placeholder for stsd size
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x64); // 'stsd'
  view.setUint32(ptr + 8, 0); // version & flags
  view.setUint32(ptr + 12, 1); // entry count = 1
  ptr += 16;

  // AudioSampleEntry 'mp4a' (36 bytes standard header)
  const mp4aStart = ptr;
  view.setUint32(ptr, 0); // Placeholder for mp4a size
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x70);
  view.setUint8(ptr + 6, 0x34);
  view.setUint8(ptr + 7, 0x61); // 'mp4a'
  view.setUint16(ptr + 14, 1); // data reference index
  view.setUint16(ptr + 24, options.channels); // channelCount
  view.setUint16(ptr + 26, 16); // sampleSize = 16 bits
  view.setUint32(ptr + 32, options.sampleRate << 16); // sampleRate (16.16)
  ptr += 36;

  // esds child box inside mp4a
  const esdsStart = ptr;
  view.setUint32(ptr, 0); // Placeholder for esds size
  view.setUint8(ptr + 4, 0x65);
  view.setUint8(ptr + 5, 0x73);
  view.setUint8(ptr + 6, 0x64);
  view.setUint8(ptr + 7, 0x73); // 'esds'
  view.setUint32(ptr + 8, 0); // version(1) + flags(3)
  ptr += 12;

  // ES_Descriptor (tag 0x03)
  view.setUint8(ptr, 0x03); // tag = 0x03
  view.setUint8(ptr + 1, 23); // length = 23 bytes
  view.setUint16(ptr + 2, 1); // ES_ID = 1
  view.setUint8(ptr + 4, 0); // flags = 0
  ptr += 5;

  // DecoderConfigDescriptor (tag 0x04)
  view.setUint8(ptr, 0x04); // tag = 0x04
  view.setUint8(ptr + 1, 15); // length = 15 bytes
  view.setUint8(ptr + 2, 0x40); // objectTypeIndication = 0x40 (Audio ISO/IEC 14496-3)
  view.setUint8(ptr + 3, 0x15); // streamType = 0x15 (AudioStream)
  view.setUint8(ptr + 4, 0x00);
  view.setUint16(ptr + 5, 0x0000); // bufferSizeDB
  view.setUint32(ptr + 7, 128000); // maxBitrate
  view.setUint32(ptr + 11, 128000); // avgBitrate
  ptr += 15;

  // DecoderSpecificInfo (tag 0x05) containing AudioSpecificConfig ([0x12, 0x10])
  view.setUint8(ptr, 0x05); // tag = 0x05
  view.setUint8(ptr + 1, 2); // length = 2
  view.setUint8(ptr + 2, 0x12);
  view.setUint8(ptr + 3, 0x10);
  ptr += 4;

  // Close esds & mp4a & stsd
  view.setUint32(esdsStart, ptr - esdsStart);
  view.setUint32(mp4aStart, ptr - mp4aStart);
  view.setUint32(stsdStart, ptr - stsdStart);

  // stts box (time to sample)
  view.setUint32(ptr, 24);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x74);
  view.setUint8(ptr + 7, 0x73); // 'stts'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, options.sampleSizes.length);
  view.setUint32(ptr + 20, 1024); // 1024 ticks per AAC frame
  ptr += 24;

  // stsc (sample to chunk) - 1 chunk containing all samples
  view.setUint32(ptr, 28);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x63); // 'stsc'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1); // first_chunk = 1
  view.setUint32(ptr + 20, options.sampleSizes.length); // samples_per_chunk
  view.setUint32(ptr + 24, 1); // sample_description_index
  ptr += 28;

  // stsz (per-sample sizes)
  view.setUint32(ptr, 20 + options.sampleSizes.length * 4);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x7a); // 'stsz'
  view.setUint32(ptr + 12, 0); // variable size
  view.setUint32(ptr + 16, options.sampleSizes.length);
  ptr += 20;
  for (let s = 0; s < options.sampleSizes.length; s++) {
    view.setUint32(ptr, options.sampleSizes[s]!);
    ptr += 4;
  }

  // stco placeholder (will patch with exact mdat payload start offset)
  const stcoStart = ptr;
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x63);
  view.setUint8(ptr + 7, 0x6f); // 'stco'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 0); // Placeholder
  ptr += 20;

  // Close containers
  view.setUint32(stblStart, ptr - stblStart);
  view.setUint8(stblStart + 4, 0x73);
  view.setUint8(stblStart + 5, 0x74);
  view.setUint8(stblStart + 6, 0x62);
  view.setUint8(stblStart + 7, 0x6c);

  view.setUint32(minfStart, ptr - minfStart);
  view.setUint8(minfStart + 4, 0x6d);
  view.setUint8(minfStart + 5, 0x69);
  view.setUint8(minfStart + 6, 0x6e);
  view.setUint8(minfStart + 7, 0x66);

  view.setUint32(mdiaStart, ptr - mdiaStart);
  view.setUint8(mdiaStart + 4, 0x6d);
  view.setUint8(mdiaStart + 5, 0x64);
  view.setUint8(mdiaStart + 6, 0x69);
  view.setUint8(mdiaStart + 7, 0x61);

  view.setUint32(trakStart, ptr - trakStart);
  view.setUint8(trakStart + 4, 0x74);
  view.setUint8(trakStart + 5, 0x72);
  view.setUint8(trakStart + 6, 0x61);
  view.setUint8(trakStart + 7, 0x6b);

  view.setUint32(moovStart, ptr - moovStart);
  view.setUint8(moovStart + 4, 0x6d);
  view.setUint8(moovStart + 5, 0x6f);
  view.setUint8(moovStart + 6, 0x6f);
  view.setUint8(moovStart + 7, 0x76);

  // 3. mdat box
  const mdatHeaderStart = ptr;
  const mdatPayloadStart = ptr + 8;
  view.setUint32(stcoStart + 16, mdatPayloadStart); // Patch stco chunk offset

  ptr += 8;

  // Populate sample bytes in mdat
  for (let s = 0; s < options.sampleSizes.length; s++) {
    const size = options.sampleSizes[s]!;
    for (let b = 0; b < size; b++) {
      view.setUint8(ptr + b, (s * 31 + b + 7) & 0xff);
    }
    ptr += size;
  }

  // Close mdat header
  view.setUint32(mdatHeaderStart, ptr - mdatHeaderStart);
  view.setUint8(mdatHeaderStart + 4, 0x6d);
  view.setUint8(mdatHeaderStart + 5, 0x64);
  view.setUint8(mdatHeaderStart + 6, 0x61);
  view.setUint8(mdatHeaderStart + 7, 0x74);

  return new Uint8Array(buffer, 0, ptr);
}

/** Helper for creating an MP4 container with a specific audio codec */
function createSyntheticMp4WithAudioCodec(codecFourCC: string): Uint8Array {
  const buffer = new ArrayBuffer(2048);
  const view = new DataView(buffer);
  let ptr = 0;

  // ftyp
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x66);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x79);
  view.setUint8(ptr + 7, 0x70);
  ptr += 32;

  const moovStart = ptr;
  ptr += 8;

  // mvhd
  view.setUint32(ptr, 108);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x76);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 48000);
  view.setUint32(ptr + 24, 1000);
  ptr += 108;

  // trak
  const trakStart = ptr;
  ptr += 8;

  // tkhd
  view.setUint32(ptr, 92);
  view.setUint8(ptr + 4, 0x74);
  view.setUint8(ptr + 5, 0x6b);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 2);
  ptr += 92;

  // mdia
  const mdiaStart = ptr;
  ptr += 8;

  // mdhd
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 48000);
  view.setUint32(ptr + 24, 1000);
  ptr += 32;

  // hdlr (soun)
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x68);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x6c);
  view.setUint8(ptr + 7, 0x72);
  view.setUint8(ptr + 16, 0x73);
  view.setUint8(ptr + 17, 0x6f);
  view.setUint8(ptr + 18, 0x75);
  view.setUint8(ptr + 19, 0x6e);
  ptr += 32;

  // minf
  const minfStart = ptr;
  ptr += 8;

  // smhd
  view.setUint32(ptr, 16);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x6d);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  ptr += 16;

  // stbl
  const stblStart = ptr;
  ptr += 8;

  // stsd with custom codecFourCC
  view.setUint32(ptr, 86);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 70);
  for (let c = 0; c < 4; c++) {
    view.setUint8(ptr + 20 + c, codecFourCC.charCodeAt(c));
  }
  ptr += 86;

  // stts
  view.setUint32(ptr, 24);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x74);
  view.setUint8(ptr + 7, 0x73);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1);
  view.setUint32(ptr + 20, 1024);
  ptr += 24;

  // stsc
  view.setUint32(ptr, 28);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x63);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1);
  view.setUint32(ptr + 20, 1);
  view.setUint32(ptr + 24, 1);
  ptr += 28;

  // stsz
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x7a);
  view.setUint32(ptr + 12, 100);
  view.setUint32(ptr + 16, 1);
  ptr += 20;

  // stco
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x63);
  view.setUint8(ptr + 7, 0x6f);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1000);
  ptr += 20;

  // Close containers
  view.setUint32(stblStart, ptr - stblStart);
  view.setUint8(stblStart + 4, 0x73);
  view.setUint8(stblStart + 5, 0x74);
  view.setUint8(stblStart + 6, 0x62);
  view.setUint8(stblStart + 7, 0x6c);

  view.setUint32(minfStart, ptr - minfStart);
  view.setUint8(minfStart + 4, 0x6d);
  view.setUint8(minfStart + 5, 0x69);
  view.setUint8(minfStart + 6, 0x6e);
  view.setUint8(minfStart + 7, 0x66);

  view.setUint32(mdiaStart, ptr - mdiaStart);
  view.setUint8(mdiaStart + 4, 0x6d);
  view.setUint8(mdiaStart + 5, 0x64);
  view.setUint8(mdiaStart + 6, 0x69);
  view.setUint8(mdiaStart + 7, 0x61);

  view.setUint32(trakStart, ptr - trakStart);
  view.setUint8(trakStart + 4, 0x74);
  view.setUint8(trakStart + 5, 0x72);
  view.setUint8(trakStart + 6, 0x61);
  view.setUint8(trakStart + 7, 0x6b);

  view.setUint32(moovStart, ptr - moovStart);
  view.setUint8(moovStart + 4, 0x6d);
  view.setUint8(moovStart + 5, 0x6f);
  view.setUint8(moovStart + 6, 0x6f);
  view.setUint8(moovStart + 7, 0x76);

  return new Uint8Array(buffer, 0, ptr);
}
