/**
 * Universal Media Engine (VME) - VME-1E.2 Video Sample Extraction Unit & Integration Tests
 * Verifies real metadata-driven video sample extraction, VideoSampleReader bounded byte reads,
 * AVC codec configuration parsing, sample format preparation, and end-to-end H.264 MP4 demuxing.
 */

import { describe, expect, it } from 'vitest';
import {
  AvcSampleAdapter,
  BrowserBlobPayload,
  Mp4Demuxer,
  SampleIndexBuilder,
  VideoSampleReader,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  type ByteReadablePayload,
  type OutputPayload,
  type SampleIndex,
} from './index.js';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';

describe('VME-1E.2 — Real Video Sample Extraction', () => {
  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_1e2_test'),
    assetId: createMediaAssetId('asset_1e2_test'),
  });

  // =========================================================================
  // A. VideoSampleReader Unit Tests
  // =========================================================================
  describe('A. VideoSampleReader', () => {
    // 1. One Sample Read
    it('1. reads exact sample bytes for a single-sample index', async () => {
      const sourceBuffer = new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
      const payload: ByteReadablePayload = {
        readRange: async (start, end) => sourceBuffer.subarray(start, end),
      };

      const sampleIndex: SampleIndex = {
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 1, size: 4 }],
        totalSamples: 1,
        totalSizeBytes: 4,
      };

      const reader = new VideoSampleReader({ payload, sampleIndex });
      expect(reader.totalSamples).toBe(1);
      expect(reader.totalSizeBytes).toBe(4);

      const sampleBytes = await reader.readSample(0);
      expect(sampleBytes).toEqual(new Uint8Array([0xbb, 0xcc, 0xdd, 0xee]));
      expect(sampleBytes.byteLength).toBe(4);
    });

    // 2. Multiple Samples Read
    it('2. reads multiple samples accurately at non-contiguous offsets', async () => {
      const sourceBuffer = new Uint8Array(100);
      sourceBuffer.set([1, 2, 3], 10);
      sourceBuffer.set([4, 5, 6, 7], 50);

      const payload: ByteReadablePayload = {
        readRange: async (start, end) => sourceBuffer.subarray(start, end),
      };

      const sampleIndex: SampleIndex = {
        entries: [
          { sampleIndex: 0, chunkIndex: 0, offset: 10, size: 3 },
          { sampleIndex: 1, chunkIndex: 1, offset: 50, size: 4 },
        ],
        totalSamples: 2,
        totalSizeBytes: 7,
      };

      const reader = new VideoSampleReader({ payload, sampleIndex });
      const sample0 = await reader.readSample(0);
      const sample1 = await reader.readSample(1);

      expect(sample0).toEqual(new Uint8Array([1, 2, 3]));
      expect(sample1).toEqual(new Uint8Array([4, 5, 6, 7]));
    });

    // 3. Exact Offset and Size Request Range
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
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 12345, size: 678 }],
        totalSamples: 1,
        totalSizeBytes: 678,
      };

      const reader = new VideoSampleReader({ payload, sampleIndex });
      await reader.readSample(0);

      expect(requestedStart).toBe(12345);
      expect(requestedEnd).toBe(12345 + 678);
    });

    // 4. Truncated Sample Detection
    it('4. throws ERR_SAMPLE_TRUNCATED when payload returns fewer bytes than sample size', async () => {
      const payload: ByteReadablePayload = {
        readRange: async (_start, _end) => new Uint8Array(2),
      };

      const sampleIndex: SampleIndex = {
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 100, size: 10 }],
        totalSamples: 1,
        totalSizeBytes: 10,
      };

      const reader = new VideoSampleReader({ payload, sampleIndex });

      await expect(reader.readSample(0)).rejects.toThrowError(VmeError);
      try {
        await reader.readSample(0);
      } catch (err: unknown) {
        expect((err as VmeError).code).toBe('ERR_SAMPLE_TRUNCATED');
        expect((err as VmeError).message).toContain('truncated');
      }
    });

    // 5. Out of Bounds Sample Index
    it('5. throws ERR_INVALID_SAMPLE_INDEX for out of bounds sample index', async () => {
      const payload: ByteReadablePayload = {
        readRange: async (start, end) => new Uint8Array(end - start),
      };

      const sampleIndex: SampleIndex = {
        entries: [{ sampleIndex: 0, chunkIndex: 0, offset: 0, size: 4 }],
        totalSamples: 1,
        totalSizeBytes: 4,
      };

      const reader = new VideoSampleReader({ payload, sampleIndex });

      await expect(reader.readSample(-1)).rejects.toThrowError(VmeError);
      await expect(reader.readSample(1)).rejects.toThrowError(VmeError);
      await expect(reader.readSample(99)).rejects.toThrowError(VmeError);
    });

    // 6. Invalid Sample Entry Boundaries
    it('6. throws ERR_INVALID_SAMPLE_OFFSET or ERR_INVALID_SAMPLE_SIZE for corrupt entries', async () => {
      const payload: ByteReadablePayload = {
        readRange: async (start, end) => new Uint8Array(end - start),
      };

      const reader = new VideoSampleReader({
        payload,
        sampleIndex: { entries: [], totalSamples: 0, totalSizeBytes: 0 },
      });

      // Negative offset
      await expect(
        reader.readSampleEntry({ sampleIndex: 0, chunkIndex: 0, offset: -10, size: 100 }),
      ).rejects.toThrowError(VmeError);

      // Zero or negative size
      await expect(
        reader.readSampleEntry({ sampleIndex: 0, chunkIndex: 0, offset: 100, size: 0 }),
      ).rejects.toThrowError(VmeError);
      await expect(
        reader.readSampleEntry({ sampleIndex: 0, chunkIndex: 0, offset: 100, size: -5 }),
      ).rejects.toThrowError(VmeError);
    });
  });

  // =========================================================================
  // B. H.264 / AVC Codec & Sample Preparation Tests
  // =========================================================================
  describe('B. H.264/AVC Codec & Sample Preparation', () => {
    // 7. Codec Identification
    it('7. correctly identifies AVC codecs and rejects non-AVC codecs', () => {
      expect(AvcSampleAdapter.isAvcCodec('avc1')).toBe(true);
      expect(AvcSampleAdapter.isAvcCodec('avc1.42E01E')).toBe(true);
      expect(AvcSampleAdapter.isAvcCodec('avc1.64001f')).toBe(true);
      expect(AvcSampleAdapter.isAvcCodec('avc3.42E01E')).toBe(true);
      expect(AvcSampleAdapter.isAvcCodec('h264')).toBe(true);
      expect(AvcSampleAdapter.isAvcCodec('video/h264')).toBe(true);

      expect(AvcSampleAdapter.isAvcCodec('vp09.00.10.08')).toBe(false);
      expect(AvcSampleAdapter.isAvcCodec('hvc1.1.6.L93.B0')).toBe(false);
      expect(AvcSampleAdapter.isAvcCodec('mp4a.40.2')).toBe(false);
      expect(AvcSampleAdapter.isAvcCodec('')).toBe(false);
    });

    // 8. Codec Normalization from avcC
    it('8. derives standard RFC 6381 AVC codec string from avcC extradata', () => {
      // avcC record: version=1, profile=0x64 (High), compat=0x00, level=0x1f (3.1)
      const avcC = new Uint8Array([
        0x01, 0x64, 0x00, 0x1f, 0xff, 0xe1, 0x00, 0x04, 0x27, 0x64, 0x00, 0x1f, 0x01, 0x00, 0x02,
        0x28, 0xce,
      ]);
      const normalized = AvcSampleAdapter.normalizeCodecString('avc1', avcC);
      expect(normalized).toBe('avc1.64001f');

      // Baseline profile 0x42, compat 0xe0, level 0x1e
      const avcCBaseline = new Uint8Array([0x01, 0x42, 0xe0, 0x1e, 0xff]);
      expect(AvcSampleAdapter.normalizeCodecString('avc1', avcCBaseline)).toBe('avc1.42e01e');
    });

    // 9. Decoder Configuration Creation
    it('9. builds valid VideoDecoderConfig matching WebCodecs requirements', () => {
      const avcC = new Uint8Array([0x01, 0x42, 0xe0, 0x1e, 0xff]);
      const config = AvcSampleAdapter.createDecoderConfig({
        codec: 'avc1',
        codedWidth: 1280,
        codedHeight: 720,
        description: avcC,
      });

      expect(config.codec).toBe('avc1.42e01e');
      expect(config.codedWidth).toBe(1280);
      expect(config.codedHeight).toBe(720);
      expect(config.description).toBe(avcC);
    });

    // 10. Rejection of Unsupported Codecs in Decoder Config
    it('10. throws ERR_CODEC_UNSUPPORTED when building decoder config for non-AVC codec', () => {
      expect(() =>
        AvcSampleAdapter.createDecoderConfig({
          codec: 'vp09.00.10.08',
          codedWidth: 1920,
          codedHeight: 1080,
        }),
      ).toThrowError(VmeError);

      try {
        AvcSampleAdapter.createDecoderConfig({
          codec: 'vp09.00.10.08',
          codedWidth: 1920,
          codedHeight: 1080,
        });
      } catch (err: unknown) {
        expect((err as VmeError).code).toBe('ERR_CODEC_UNSUPPORTED');
        expect((err as VmeError).hasFallback).toBe(true);
      }
    });

    // 11. Sample Format: Valid AVCC Sample
    it('11. validates and passes through valid AVCC length-prefixed sample', () => {
      // 4-byte length prefix (4) + 4-byte NAL payload
      const sample = new Uint8Array([0x00, 0x00, 0x00, 0x04, 0x65, 0x88, 0x84, 0x00]);
      const prepared = AvcSampleAdapter.prepareSample(sample, 4);
      expect(prepared).toEqual(sample);
    });

    // 12. Sample Format: Annex B Conversion to AVCC
    it('12. converts Annex B 4-byte and 3-byte start codes to AVCC length-prefixed format', () => {
      // Annex B: [00 00 00 01][65 88] + [00 00 01][41 9a]
      const annexB = new Uint8Array([
        0x00, 0x00, 0x00, 0x01, 0x65, 0x88, 0x00, 0x00, 0x01, 0x41, 0x9a,
      ]);

      const prepared = AvcSampleAdapter.prepareSample(annexB, 4);

      // Expected AVCC:
      // NAL 1: len=2 -> [00 00 00 02, 65, 88]
      // NAL 2: len=2 -> [00 00 00 02, 41, 9a]
      expect(prepared).toEqual(
        new Uint8Array([
          0x00, 0x00, 0x00, 0x02, 0x65, 0x88, 0x00, 0x00, 0x00, 0x02, 0x41, 0x9a,
        ]),
      );
    });

    // 13. Rejection of Corrupt Sample
    it('13. throws ERR_INVALID_SAMPLE_FORMAT for corrupt AVCC length prefix', () => {
      // Declares NAL length 100 in an 8-byte buffer
      const corrupt = new Uint8Array([0x00, 0x00, 0x00, 0x64, 0x65, 0x88, 0x84, 0x00]);
      expect(() => AvcSampleAdapter.prepareSample(corrupt, 4)).toThrowError(VmeError);
    });
  });

  // =========================================================================
  // C. Real H.264 MP4 Demux Integration Tests
  // =========================================================================
  describe('C. Real H.264 MP4 Integration', () => {
    // 14. Real H.264 MP4 Parsing, SampleIndex, and Byte Verification
    it('14. parses real H.264 MP4 metadata, builds real SampleIndex, and extracts exact encoded NALU bytes', async () => {
      // Build a realistic H.264 MP4 container containing real avcC and real sample payloads
      const realMp4Bytes = createRealH264Mp4Fixture({
        width: 1280,
        height: 720,
        sampleCount: 5,
        sampleSizes: [64, 32, 32, 48, 32],
      });

      const blob = new Blob([realMp4Bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
      const payload = new BrowserBlobPayload(blob);

      // 1. Parse Container Metadata
      const metadata = await IsobmffParser.parse(payload as OutputPayload, dummyContext);
      expect(metadata.videoTrack).toBeDefined();

      const vTrack = metadata.videoTrack!;
      expect(vTrack.width).toBe(1280);
      expect(vTrack.height).toBe(720);
      expect(vTrack.sampleTable.codec).toBe('avc1');
      expect(vTrack.sampleTable.codecString).toBe('avc1.42e01e');
      expect(vTrack.sampleTable.description).toBeDefined();
      expect(vTrack.sampleTable.description!.byteLength).toBeGreaterThan(0);

      // 2. Build Real SampleIndex
      const sampleIndex = SampleIndexBuilder.build(vTrack.sampleTable.rawTables, {
        sourceSize: payload.sizeBytes,
      });
      expect(sampleIndex.totalSamples).toBe(5);
      expect(sampleIndex.totalSizeBytes).toBe(64 + 32 + 32 + 48 + 32);

      // 3. Read Exact Sample Bytes via VideoSampleReader
      const sampleReader = new VideoSampleReader({ payload, sampleIndex });

      // Sample 0 (IDR keyframe, 64 bytes)
      const sample0 = await sampleReader.readSample(0);
      expect(sample0.byteLength).toBe(64);
      // Verify NAL unit header is IDR (0x65) with 4-byte length prefix (60 = 0x3c)
      expect(sample0[0]).toBe(0x00);
      expect(sample0[1]).toBe(0x00);
      expect(sample0[2]).toBe(0x00);
      expect(sample0[3]).toBe(60);
      expect(sample0[4]).toBe(0x65); // NAL type 5: IDR slice

      // Sample 1 (non-IDR delta, 32 bytes)
      const sample1 = await sampleReader.readSample(1);
      expect(sample1.byteLength).toBe(32);
      expect(sample1[0]).toBe(0x00);
      expect(sample1[1]).toBe(0x00);
      expect(sample1[2]).toBe(0x00);
      expect(sample1[3]).toBe(28);
      expect(sample1[4]).toBe(0x41); // NAL type 1: non-IDR slice

      // 4. Verify byte consistency with raw fixture offsets
      const entry0 = sampleIndex.entries[0]!;
      const expectedSlice0 = realMp4Bytes.subarray(entry0.offset, entry0.offset + entry0.size);
      expect(sample0).toEqual(expectedSlice0);

      const entry1 = sampleIndex.entries[1]!;
      const expectedSlice1 = realMp4Bytes.subarray(entry1.offset, entry1.offset + entry1.size);
      expect(sample1).toEqual(expectedSlice1);
    });

    // 15. Mp4Demuxer End-to-End Real Extraction
    it('15. Mp4Demuxer parses real MP4 header and yields real DemuxedSample stream without fake 4096-byte chunking', async () => {
      const sampleSizes = [128, 64, 64, 96, 64];
      const realMp4Bytes = createRealH264Mp4Fixture({
        width: 1920,
        height: 1080,
        sampleCount: 5,
        sampleSizes,
      });

      const blob = new Blob([realMp4Bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
      const demuxer = new Mp4Demuxer();

      // 1. parseHeader returns real metadata and description
      const trackInfo = await demuxer.parseHeader(blob);
      expect(trackInfo.codec).toBe('avc1.42e01e');
      expect(trackInfo.codedWidth).toBe(1920);
      expect(trackInfo.codedHeight).toBe(1080);
      expect(trackInfo.description).toBeDefined();

      // 2. extractSamples yields real sample count and exact byte lengths
      const extractedSamples = [];
      for await (const sample of demuxer.extractSamples(blob)) {
        extractedSamples.push(sample);
      }

      expect(extractedSamples.length).toBe(5);

      // Verify each sample size matches the exact fixture sample size (not 4096)
      for (let i = 0; i < 5; i++) {
        expect(extractedSamples[i]!.data.byteLength).toBe(sampleSizes[i]);
      }

      // First sample is keyframe
      expect(extractedSamples[0]!.isKeyframe).toBe(true);
      expect(extractedSamples[0]!.ptsUs).toBe(0);
    });

    // 16. Unsupported Codec Rejection in Mp4Demuxer
    it('16. throws ERR_CODEC_UNSUPPORTED when parsing container with non-AVC video track', async () => {
      const nonAvcMp4 = createSyntheticMp4WithCodec('hvc1'); // HEVC
      const blob = new Blob([nonAvcMp4.buffer as ArrayBuffer], { type: 'video/mp4' });
      const demuxer = new Mp4Demuxer();

      await expect(demuxer.parseHeader(blob)).rejects.toThrowError(VmeError);
      try {
        await demuxer.parseHeader(blob);
      } catch (err: unknown) {
        expect((err as VmeError).code).toBe('ERR_CODEC_UNSUPPORTED');
        expect((err as VmeError).hasFallback).toBe(true);
      }
    });
  });
});

/**
 * Creates a real, byte-accurate H.264 MP4 buffer with genuine ISO-BMFF box structures:
 * ftyp, moov (mvhd, trak: tkhd, mdia: mdhd, hdlr, minf, stbl: stsd(avc1 + avcC), stts, stss, stsc, stsz, stco), mdat.
 */
function createRealH264Mp4Fixture(options: {
  width: number;
  height: number;
  sampleCount: number;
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
  view.setUint32(ptr + 12, 512); // minor_version
  view.setUint8(ptr + 16, 0x69);
  view.setUint8(ptr + 17, 0x73);
  view.setUint8(ptr + 18, 0x6f);
  view.setUint8(ptr + 19, 0x6d);
  view.setUint8(ptr + 20, 0x6d);
  view.setUint8(ptr + 21, 0x70);
  view.setUint8(ptr + 22, 0x34);
  view.setUint8(ptr + 23, 0x32);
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
  view.setUint32(ptr + 20, 1000); // timescale
  view.setUint32(ptr + 24, options.sampleCount * 33); // duration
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
  view.setUint32(ptr + 20, 1); // trackId
  view.setUint32(ptr + 28, options.sampleCount * 33);
  view.setUint16(ptr + 84, options.width);
  view.setUint16(ptr + 88, options.height);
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
  view.setUint32(ptr + 20, 1000); // timescale
  view.setUint32(ptr + 24, options.sampleCount * 33);
  ptr += 32;

  // hdlr box (32 bytes)
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x68);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x6c);
  view.setUint8(ptr + 7, 0x72); // 'hdlr'
  view.setUint8(ptr + 16, 0x76);
  view.setUint8(ptr + 17, 0x69);
  view.setUint8(ptr + 18, 0x64);
  view.setUint8(ptr + 19, 0x65); // 'vide'
  ptr += 32;

  // minf box
  const minfStart = ptr;
  ptr += 8;

  // stbl box
  const stblStart = ptr;
  ptr += 8;

  // stsd box containing avc1 VisualSampleEntry + avcC child box
  const stsdStart = ptr;
  view.setUint32(ptr, 0); // Placeholder for stsd size
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x64); // 'stsd'
  view.setUint32(ptr + 8, 0); // version & flags
  view.setUint32(ptr + 12, 1); // entry count = 1
  ptr += 16;

  // VisualSampleEntry 'avc1'
  const avc1Start = ptr;
  view.setUint32(ptr, 0); // Placeholder for avc1 entry size
  view.setUint8(ptr + 4, 0x61);
  view.setUint8(ptr + 5, 0x76);
  view.setUint8(ptr + 6, 0x63);
  view.setUint8(ptr + 7, 0x31); // 'avc1'
  view.setUint16(ptr + 14, 1); // data reference index
  view.setUint16(ptr + 32, options.width); // width
  view.setUint16(ptr + 34, options.height); // height
  view.setUint32(ptr + 36, 0x00480000); // 72 dpi horiz
  view.setUint32(ptr + 40, 0x00480000); // 72 dpi vert
  view.setUint16(ptr + 48, 1); // frame count
  view.setUint16(ptr + 82, 24); // depth
  view.setInt16(ptr + 84, -1); // pre_defined
  ptr += 86;

  // avcC child box
  view.setUint32(ptr, 27); // 8 + 19 bytes
  view.setUint8(ptr + 4, 0x61);
  view.setUint8(ptr + 5, 0x76);
  view.setUint8(ptr + 6, 0x63);
  view.setUint8(ptr + 7, 0x43); // 'avcC'
  // AVCDecoderConfigurationRecord:
  view.setUint8(ptr + 8, 1); // configurationVersion = 1
  view.setUint8(ptr + 9, 0x42); // AVCProfileIndication (Baseline)
  view.setUint8(ptr + 10, 0xe0); // profile_compatibility
  view.setUint8(ptr + 11, 0x1e); // AVCLevelIndication (3.0)
  view.setUint8(ptr + 12, 0xff); // 6 bits reserved (111111) + lengthSizeMinusOne (3 => 4 bytes NAL length)
  view.setUint8(ptr + 13, 0xe1); // 3 bits reserved (111) + numOfSequenceParameterSets (1)
  // SPS: length = 4, data = [0x27, 0x42, 0xe0, 0x1e]
  view.setUint16(ptr + 14, 4);
  view.setUint8(ptr + 16, 0x27);
  view.setUint8(ptr + 17, 0x42);
  view.setUint8(ptr + 18, 0xe0);
  view.setUint8(ptr + 19, 0x1e);
  // numOfPictureParameterSets = 1
  view.setUint8(ptr + 20, 1);
  // PPS: length = 2, data = [0x28, 0xce]
  view.setUint16(ptr + 21, 2);
  view.setUint8(ptr + 23, 0x28);
  view.setUint8(ptr + 24, 0xce);
  ptr += 27;

  // Close avc1 & stsd
  view.setUint32(avc1Start, ptr - avc1Start);
  view.setUint32(stsdStart, ptr - stsdStart);

  // stts box
  view.setUint32(ptr, 24);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x74);
  view.setUint8(ptr + 7, 0x73); // 'stts'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, options.sampleCount);
  view.setUint32(ptr + 20, 33);
  ptr += 24;

  // stss (sync samples / keyframes) - Sample 1 is keyframe
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x73); // 'stss'
  view.setUint32(ptr + 12, 1); // 1 keyframe entry
  view.setUint32(ptr + 16, 1); // sample 1 is keyframe
  ptr += 20;

  // stsc (sample to chunk) - 1 chunk containing all samples
  view.setUint32(ptr, 28);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x63); // 'stsc'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1); // first_chunk = 1
  view.setUint32(ptr + 20, options.sampleCount); // samples_per_chunk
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

  ptr += 8; // mdat header placeholder

  // Populate sample bytes in mdat
  for (let s = 0; s < options.sampleSizes.length; s++) {
    const size = options.sampleSizes[s]!;
    const nalSize = size - 4;

    // 4-byte length prefix
    view.setUint32(ptr, nalSize);

    // Sample payload: sample 0 is IDR (0x65), others are non-IDR (0x41)
    view.setUint8(ptr + 4, s === 0 ? 0x65 : 0x41);

    for (let b = 5; b < size; b++) {
      view.setUint8(ptr + b, (s * 17 + b) & 0xff);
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

/** Helper for creating an MP4 container with a specific video codec */
function createSyntheticMp4WithCodec(codecFourCC: string): Uint8Array {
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
  view.setUint32(ptr + 20, 1000);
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
  view.setUint32(ptr + 20, 1);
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
  view.setUint32(ptr + 20, 1000);
  view.setUint32(ptr + 24, 1000);
  ptr += 32;

  // hdlr (vide)
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x68);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x6c);
  view.setUint8(ptr + 7, 0x72);
  view.setUint8(ptr + 16, 0x76);
  view.setUint8(ptr + 17, 0x69);
  view.setUint8(ptr + 18, 0x64);
  view.setUint8(ptr + 19, 0x65);
  ptr += 32;

  // minf
  const minfStart = ptr;
  ptr += 8;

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
  view.setUint32(ptr + 20, 33);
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
