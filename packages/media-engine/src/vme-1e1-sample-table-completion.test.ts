/**
 * Universal Media Engine (VME) - VME-1E.1 Sample Table Completion Unit & Integration Tests
 * Verifies deterministic sample index construction from parsed ISO-BMFF sample tables (stsc, stco, co64, stsz).
 */

import { describe, expect, it } from 'vitest';
import {
  SampleIndexBuilder,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  type OutputPayload,
} from './index.js';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
import type { ParsedSampleTables } from './validation/isobmff/sample-table-parser.js';

describe('VME-1E.1 — Sample Table Completion', () => {
  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_1e1_test'),
    assetId: createMediaAssetId('asset_1e1_test'),
  });

  // 1. One Chunk / One Sample
  it('1. builds correct sample index for 1 chunk with 1 sample', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 1, sampleDescriptionIndex: 1 }],
      chunkOffsets: [1000],
      isCo64: false,
      sampleSizeConstant: 500,
      sampleCount: 1,
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.totalSamples).toBe(1);
    expect(index.totalSizeBytes).toBe(500);
    expect(index.entries).toEqual([
      { sampleIndex: 0, chunkIndex: 0, offset: 1000, size: 500 },
    ]);
  });

  // 2. One Chunk / Multiple Samples
  it('2. builds correct sample index for 1 chunk with multiple samples', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 3, sampleDescriptionIndex: 1 }],
      chunkOffsets: [1000],
      isCo64: false,
      sampleSizeConstant: 0,
      sampleCount: 3,
      sampleSizes: [100, 200, 300],
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.totalSamples).toBe(3);
    expect(index.totalSizeBytes).toBe(600);
    expect(index.entries).toEqual([
      { sampleIndex: 0, chunkIndex: 0, offset: 1000, size: 100 },
      { sampleIndex: 1, chunkIndex: 0, offset: 1100, size: 200 },
      { sampleIndex: 2, chunkIndex: 0, offset: 1300, size: 300 },
    ]);
  });

  // 3. Multiple Chunks with Same samples_per_chunk
  it('3. handles multiple chunks with identical samples_per_chunk', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 2, sampleDescriptionIndex: 1 }],
      chunkOffsets: [1000, 5000],
      isCo64: false,
      sampleSizeConstant: 0,
      sampleCount: 4,
      sampleSizes: [100, 200, 300, 400],
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.totalSamples).toBe(4);
    expect(index.entries).toEqual([
      { sampleIndex: 0, chunkIndex: 0, offset: 1000, size: 100 },
      { sampleIndex: 1, chunkIndex: 0, offset: 1100, size: 200 },
      { sampleIndex: 2, chunkIndex: 1, offset: 5000, size: 300 },
      { sampleIndex: 3, chunkIndex: 1, offset: 5300, size: 400 },
    ]);
  });

  // 4. Multiple STSC Entries & 5. STSC Transition from One Mapping to Another
  it('4 & 5. correctly interprets stsc transitions across chunk ranges', () => {
    // entry 1: chunk 1 -> 3 samples
    // entry 2: chunk 4 -> 2 samples
    // chunks: 1, 2, 3, 4, 5 (total 5 chunks)
    // samples: 3+3+3+2+2 = 13 samples
    const tables: ParsedSampleTables = {
      stsc: [
        { firstChunk: 1, samplesPerChunk: 3, sampleDescriptionIndex: 1 },
        { firstChunk: 4, samplesPerChunk: 2, sampleDescriptionIndex: 1 },
      ],
      chunkOffsets: [1000, 2000, 3000, 4000, 5000],
      isCo64: false,
      sampleSizeConstant: 50,
      sampleCount: 13,
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.totalSamples).toBe(13);

    // Chunk 0 (chunk 1): 3 samples (indices 0, 1, 2)
    expect(index.entries[0]).toEqual({ sampleIndex: 0, chunkIndex: 0, offset: 1000, size: 50 });
    expect(index.entries[1]).toEqual({ sampleIndex: 1, chunkIndex: 0, offset: 1050, size: 50 });
    expect(index.entries[2]).toEqual({ sampleIndex: 2, chunkIndex: 0, offset: 1100, size: 50 });

    // Chunk 3 (chunk 4): 2 samples (indices 9, 10)
    expect(index.entries[9]).toEqual({ sampleIndex: 9, chunkIndex: 3, offset: 4000, size: 50 });
    expect(index.entries[10]).toEqual({ sampleIndex: 10, chunkIndex: 3, offset: 4050, size: 50 });

    // Chunk 4 (chunk 5): 2 samples (indices 11, 12)
    expect(index.entries[11]).toEqual({ sampleIndex: 11, chunkIndex: 4, offset: 5000, size: 50 });
    expect(index.entries[12]).toEqual({ sampleIndex: 12, chunkIndex: 4, offset: 5050, size: 50 });
  });

  // 6. Constant STSZ Sample Size
  it('6. applies constant sample size across all samples', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 2, sampleDescriptionIndex: 1 }],
      chunkOffsets: [100, 200],
      isCo64: false,
      sampleSizeConstant: 40,
      sampleCount: 4,
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.entries.every((e) => e.size === 40)).toBe(true);
    expect(index.totalSizeBytes).toBe(160);
  });

  // 7. Variable STSZ Sample Sizes
  it('7. applies variable per-sample sizes correctly', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 2, sampleDescriptionIndex: 1 }],
      chunkOffsets: [1000],
      isCo64: false,
      sampleSizeConstant: 0,
      sampleCount: 2,
      sampleSizes: [150, 250],
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.entries[0]!.size).toBe(150);
    expect(index.entries[1]!.size).toBe(250);
    expect(index.totalSizeBytes).toBe(400);
  });

  // 8. STCO Offsets & 9. CO64 Offsets & 17. Large Supported Offsets
  it('8, 9 & 17. supports 32-bit stco and large 64-bit co64 offsets safely', () => {
    const largeOffset = 5_000_000_000; // 5 GB > 2^32 - 1
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 1, sampleDescriptionIndex: 1 }],
      chunkOffsets: [largeOffset],
      isCo64: true,
      sampleSizeConstant: 1024,
      sampleCount: 1,
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.entries[0]!.offset).toBe(largeOffset);
    expect(index.entries[0]!.size).toBe(1024);
  });

  // 10. Sample Offset Accumulation
  it('10. calculates exact sample offset accumulation within chunk', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 4, sampleDescriptionIndex: 1 }],
      chunkOffsets: [8000],
      isCo64: false,
      sampleSizeConstant: 0,
      sampleCount: 4,
      sampleSizes: [10, 20, 30, 40],
    };

    const index = SampleIndexBuilder.build(tables);
    expect(index.entries[0]!.offset).toBe(8000);
    expect(index.entries[1]!.offset).toBe(8010);
    expect(index.entries[2]!.offset).toBe(8030);
    expect(index.entries[3]!.offset).toBe(8060);
  });

  // 11. Sample Count Consistency
  it('11. throws ERR_INVALID_SAMPLE_TABLE when stsc/chunk sample count mismatches stsz count', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 2, sampleDescriptionIndex: 1 }],
      chunkOffsets: [1000], // yields 2 samples
      isCo64: false,
      sampleSizeConstant: 100,
      sampleCount: 5, // declares 5 samples
    };

    expect(() => SampleIndexBuilder.build(tables)).toThrowError(VmeError);
    try {
      SampleIndexBuilder.build(tables);
    } catch (err: any) {
      expect(err.code).toBe('ERR_INVALID_SAMPLE_TABLE');
      expect(err.message).toContain('Sample count mismatch');
    }
  });

  // 12. Missing Sample Table
  it('12. throws ERR_MISSING_SAMPLE_TABLE when tables are undefined or missing required boxes', () => {
    expect(() => SampleIndexBuilder.build(undefined as any)).toThrowError(VmeError);
    try {
      SampleIndexBuilder.build(undefined as any);
    } catch (err: any) {
      expect(err.code).toBe('ERR_MISSING_SAMPLE_TABLE');
    }

    const missingStsc: ParsedSampleTables = {
      stsc: [],
      chunkOffsets: [1000],
      isCo64: false,
      sampleSizeConstant: 100,
      sampleCount: 1,
    };
    expect(() => SampleIndexBuilder.build(missingStsc)).toThrowError(VmeError);
  });

  // 13. Invalid STSC
  it('13. throws ERR_INVALID_SAMPLE_TABLE for invalid stsc entries', () => {
    // Non-1 first_chunk for entry 0
    const invalidFirstChunk: ParsedSampleTables = {
      stsc: [{ firstChunk: 2, samplesPerChunk: 1, sampleDescriptionIndex: 1 }],
      chunkOffsets: [1000, 2000],
      isCo64: false,
      sampleSizeConstant: 100,
      sampleCount: 2,
    };
    expect(() => SampleIndexBuilder.build(invalidFirstChunk)).toThrowError(VmeError);

    // Non-increasing first_chunk
    const nonIncreasing: ParsedSampleTables = {
      stsc: [
        { firstChunk: 1, samplesPerChunk: 1, sampleDescriptionIndex: 1 },
        { firstChunk: 1, samplesPerChunk: 2, sampleDescriptionIndex: 1 },
      ],
      chunkOffsets: [1000, 2000],
      isCo64: false,
      sampleSizeConstant: 100,
      sampleCount: 3,
    };
    expect(() => SampleIndexBuilder.build(nonIncreasing)).toThrowError(VmeError);
  });

  // 14. Invalid Chunk Offset
  it('14. throws ERR_INVALID_SAMPLE_OFFSET for negative or infinite chunk offsets', () => {
    const invalidOffset: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 1, sampleDescriptionIndex: 1 }],
      chunkOffsets: [-500],
      isCo64: false,
      sampleSizeConstant: 100,
      sampleCount: 1,
    };
    expect(() => SampleIndexBuilder.build(invalidOffset)).toThrowError(VmeError);
    try {
      SampleIndexBuilder.build(invalidOffset);
    } catch (err: any) {
      expect(err.code).toBe('ERR_INVALID_SAMPLE_OFFSET');
    }
  });

  // 15. Invalid Sample Size
  it('15. throws ERR_INVALID_SAMPLE_SIZE for invalid sample size values', () => {
    const invalidSize: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 1, sampleDescriptionIndex: 1 }],
      chunkOffsets: [1000],
      isCo64: false,
      sampleSizeConstant: 0,
      sampleCount: 1,
      sampleSizes: [-50],
    };
    expect(() => SampleIndexBuilder.build(invalidSize)).toThrowError(VmeError);
    try {
      SampleIndexBuilder.build(invalidSize);
    } catch (err: any) {
      expect(err.code).toBe('ERR_INVALID_SAMPLE_SIZE');
    }
  });

  // 16. Bounds Validation Beyond Source Size
  it('16. validates sample boundaries against sourceSize when provided', () => {
    const tables: ParsedSampleTables = {
      stsc: [{ firstChunk: 1, samplesPerChunk: 1, sampleDescriptionIndex: 1 }],
      chunkOffsets: [900],
      isCo64: false,
      sampleSizeConstant: 200,
      sampleCount: 1,
    };

    // 900 + 200 = 1100 > sourceSize 1000
    expect(() => SampleIndexBuilder.build(tables, { sourceSize: 1000 })).toThrowError(VmeError);
    try {
      SampleIndexBuilder.build(tables, { sourceSize: 1000 });
    } catch (err: any) {
      expect(err.code).toBe('ERR_INVALID_SAMPLE_SIZE');
    }

    // Within bounds should succeed
    const valid = SampleIndexBuilder.build(tables, { sourceSize: 1200 });
    expect(valid.totalSamples).toBe(1);
  });

  // 18. Deterministic Repeated Index Generation
  it('18. generates identical deterministic sample index on repeated invocations', () => {
    const tables: ParsedSampleTables = {
      stsc: [
        { firstChunk: 1, samplesPerChunk: 2, sampleDescriptionIndex: 1 },
        { firstChunk: 3, samplesPerChunk: 1, sampleDescriptionIndex: 1 },
      ],
      chunkOffsets: [100, 500, 900],
      isCo64: false,
      sampleSizeConstant: 0,
      sampleCount: 5,
      sampleSizes: [10, 20, 30, 40, 50],
    };

    const index1 = SampleIndexBuilder.build(tables);
    const index2 = SampleIndexBuilder.build(tables);

    expect(index1).toEqual(index2);
  });

  // 19. Integration Test: Synthetic Valid MP4 -> IsobmffParser -> SampleTableParser -> SampleIndexBuilder
  it('19. parses synthetic MP4 container and builds deterministic SampleIndex via full parser pipeline', async () => {
    const mp4Bytes = buildSyntheticMp4WithSampleTables({
      sampleCount: 10,
      sampleSize: 120,
      chunkOffset: 2000,
    });

    const payload: OutputPayload = {
      kind: 'buffer',
      sizeBytes: mp4Bytes.length,
      mimeType: 'video/mp4',
      readRange: async (start, end) => mp4Bytes.subarray(start, end),
    };

    const metadata = await IsobmffParser.parse(payload, dummyContext);
    expect(metadata.videoTrack).toBeDefined();

    const sampleTable = metadata.videoTrack!.sampleTable;
    expect(sampleTable.rawTables).toBeDefined();

    const index = SampleIndexBuilder.build(sampleTable.rawTables, {
      sourceSize: payload.sizeBytes,
    });

    expect(index.totalSamples).toBe(10);
    expect(index.totalSizeBytes).toBe(1200);
    expect(index.entries[0]).toEqual({
      sampleIndex: 0,
      chunkIndex: 0,
      offset: 2000,
      size: 120,
    });
    expect(index.entries[9]).toEqual({
      sampleIndex: 9,
      chunkIndex: 0,
      offset: 2000 + 9 * 120,
      size: 120,
    });
  });
});

/** Helper to construct a valid synthetic MP4 buffer containing stsc, stco, and stsz boxes */
function buildSyntheticMp4WithSampleTables(options: {
  sampleCount: number;
  sampleSize: number;
  chunkOffset: number;
}): Uint8Array {
  const buffer = new ArrayBuffer(4096);
  const view = new DataView(buffer);
  let ptr = 0;

  // ftyp box (32 bytes)
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x66); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x79); view.setUint8(ptr + 7, 0x70); // 'ftyp'
  view.setUint8(ptr + 8, 0x6d); view.setUint8(ptr + 9, 0x70); view.setUint8(ptr + 10, 0x34); view.setUint8(ptr + 11, 0x32); // 'mp42'
  view.setUint32(ptr + 12, 0);
  view.setUint8(ptr + 16, 0x69); view.setUint8(ptr + 17, 0x73); view.setUint8(ptr + 18, 0x6f); view.setUint8(ptr + 19, 0x6d); // 'isom'
  ptr += 32;

  // moov box
  const moovStart = ptr;
  ptr += 8; // moov header

  // mvhd box
  view.setUint32(ptr, 108);
  view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x76); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 1000);
  view.setUint32(ptr + 24, 10000);
  ptr += 108;

  // trak box
  const trakStart = ptr;
  ptr += 8;

  // tkhd box
  view.setUint32(ptr, 92);
  view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 1);
  ptr += 92;

  // mdia box
  const mdiaStart = ptr;
  ptr += 8;

  // mdhd box
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 1000);
  view.setUint32(ptr + 24, 10000);
  ptr += 32;

  // hdlr box (vide)
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72);
  view.setUint8(ptr + 16, 0x76); view.setUint8(ptr + 17, 0x69); view.setUint8(ptr + 18, 0x64); view.setUint8(ptr + 19, 0x65);
  ptr += 32;

  // minf box
  const minfStart = ptr;
  ptr += 8;

  // stbl box
  const stblStart = ptr;
  ptr += 8;

  // stsd (avc1)
  view.setUint32(ptr, 86);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 70);
  view.setUint8(ptr + 20, 0x61); view.setUint8(ptr + 21, 0x76); view.setUint8(ptr + 22, 0x63); view.setUint8(ptr + 23, 0x31);
  ptr += 86;

  // stts
  view.setUint32(ptr, 24);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, options.sampleCount);
  view.setUint32(ptr + 20, 33);
  ptr += 24;

  // stsc
  view.setUint32(ptr, 28);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x63); // 'stsc'
  view.setUint32(ptr + 12, 1); // 1 entry
  view.setUint32(ptr + 16, 1); // first_chunk = 1
  view.setUint32(ptr + 20, options.sampleCount); // samples_per_chunk
  view.setUint32(ptr + 24, 1); // sample_description_index
  ptr += 28;

  // stsz
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x7a); // 'stsz'
  view.setUint32(ptr + 12, options.sampleSize); // constant sample size
  view.setUint32(ptr + 16, options.sampleCount);
  ptr += 20;

  // stco
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x63); view.setUint8(ptr + 7, 0x6f); // 'stco'
  view.setUint32(ptr + 12, 1); // 1 chunk
  view.setUint32(ptr + 16, options.chunkOffset);
  ptr += 20;

  // Close containers
  view.setUint32(stblStart, ptr - stblStart);
  view.setUint8(stblStart + 4, 0x73); view.setUint8(stblStart + 5, 0x74); view.setUint8(stblStart + 6, 0x62); view.setUint8(stblStart + 7, 0x6c);

  view.setUint32(minfStart, ptr - minfStart);
  view.setUint8(minfStart + 4, 0x6d); view.setUint8(minfStart + 5, 0x69); view.setUint8(minfStart + 6, 0x6e); view.setUint8(minfStart + 7, 0x66);

  view.setUint32(mdiaStart, ptr - mdiaStart);
  view.setUint8(mdiaStart + 4, 0x6d); view.setUint8(mdiaStart + 5, 0x64); view.setUint8(mdiaStart + 6, 0x69); view.setUint8(mdiaStart + 7, 0x61);

  view.setUint32(trakStart, ptr - trakStart);
  view.setUint8(trakStart + 4, 0x74); view.setUint8(trakStart + 5, 0x72); view.setUint8(trakStart + 6, 0x61); view.setUint8(trakStart + 7, 0x6b);

  view.setUint32(moovStart, ptr - moovStart);
  view.setUint8(moovStart + 4, 0x6d); view.setUint8(moovStart + 5, 0x6f); view.setUint8(moovStart + 6, 0x6f); view.setUint8(moovStart + 7, 0x76);

  // Pad remaining buffer to sourceSize (4000 bytes)
  return new Uint8Array(buffer, 0, Math.max(ptr, 4000));
}
