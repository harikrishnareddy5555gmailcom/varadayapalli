/**
 * Universal Media Engine (VME) - ISOBMFF Sample Table Parser
 * Parses and verifies `stbl` child atoms: `stsd`, `stts`, `ctts`, `stss`, `stsz`, `stco`, `co64`.
 * Evaluates DTS monotonicity, PTS calculation, keyframe presence, and track properties.
 */

import { VmeError } from '../../errors.js';
import { BoxReader } from './box-reader.js';

export interface StscEntry {
  readonly firstChunk: number;
  readonly samplesPerChunk: number;
  readonly sampleDescriptionIndex: number;
}

export interface SttsEntry {
  readonly sampleCount: number;
  readonly sampleDelta: number;
}

export interface CttsEntry {
  readonly sampleCount: number;
  readonly sampleOffset: number;
}

export interface ParsedSampleTables {
  readonly stsc: readonly StscEntry[];
  readonly chunkOffsets: readonly number[];
  readonly isCo64: boolean;
  readonly sampleSizeConstant: number;
  readonly sampleCount: number;
  readonly sampleSizes?: readonly number[];
  readonly stts?: readonly SttsEntry[];
  readonly ctts?: readonly CttsEntry[];
}

export interface SampleTableInfo {
  readonly codec?: string;
  readonly codecString?: string;
  readonly description?: Uint8Array;
  readonly nalLengthSize?: number;
  readonly width?: number;
  readonly height?: number;
  readonly channelCount?: number;
  readonly sampleRateHz?: number;
  readonly totalSamples: number;
  readonly totalDurationTicks: number;
  readonly isDtsMonotonic: boolean;
  readonly hasNegativeDts: boolean;
  readonly hasCtts: boolean;
  readonly hasNegativePts: boolean;
  readonly isPtsMonotonic: boolean;
  readonly keyframeIndices: readonly number[]; // 1-based sample indices
  readonly firstSampleIsKeyframe: boolean;
  readonly sampleSizesCount: number;
  readonly chunkOffsetsCount: number;
  readonly isCo64Used: boolean;
  readonly rawTables?: ParsedSampleTables;
  readonly stts?: readonly SttsEntry[];
  readonly ctts?: readonly CttsEntry[];
}

export class SampleTableParser {
  static parseStbl(stblBytes: Uint8Array, stblOffset: number, stblSize: number): SampleTableInfo {
    let codec: string | undefined;
    let codecString: string | undefined;
    let description: Uint8Array | undefined;
    let nalLengthSize: number | undefined;
    let width: number | undefined;
    let height: number | undefined;
    let channelCount: number | undefined;
    let sampleRateHz: number | undefined;

    let totalSamples = 0;
    let totalDurationTicks = 0;
    let isDtsMonotonic = true;
    let hasNegativeDts = false;

    let hasCtts = false;
    let hasNegativePts = false;
    let isPtsMonotonic = true;

    let keyframeIndices: number[] = [];
    let hasStss = false;
    let sampleSizesCount = 0;
    let chunkOffsetsCount = 0;
    let isCo64Used = false;

    // Detailed table entries for SampleIndexBuilder and TrackTimingResolver
    const stscEntries: StscEntry[] = [];
    const sttsEntries: SttsEntry[] = [];
    const cttsEntries: CttsEntry[] = [];
    const chunkOffsets: number[] = [];
    let sampleSizeConstant = 0;
    let sampleCountFromStsz = 0;
    let sampleSizes: number[] | undefined;

    // Temporary storage for timeline calculation
    let dtsTimeline: number[] = [];
    let cttsOffsets: number[] = [];

    let currentOffset = stblOffset;
    const endOffset = stblOffset + stblSize;

    while (currentOffset + 8 <= endOffset && currentOffset + 8 <= stblBytes.length) {
      const boxSize = BoxReader.readUint32(stblBytes, currentOffset);
      const boxType = BoxReader.readFourCC(stblBytes, currentOffset + 4);

      if (boxSize < 8 || currentOffset + boxSize > endOffset) {
        break;
      }

      const contentOffset = currentOffset + 8;
      const contentSize = boxSize - 8;

      if (boxType === 'stsd' && contentSize >= 8) {
        // Sample Description Box: [version:1][flags:3][entry_count:4]
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        if (entryCount > 0 && contentSize >= 16) {
          const entryOffset = contentOffset + 8;
          const entrySize = BoxReader.readUint32(stblBytes, entryOffset);
          const entryFormat = BoxReader.readFourCC(stblBytes, entryOffset + 4);
          codec = entryFormat;

          // Video sample entry (e.g. avc1, avc3, vp09, vp08, hvc1, hev1, mp4v)
          if (
            ['avc1', 'avc3', 'vp09', 'vp08', 'hvc1', 'hev1', 'mp4v', 'encv'].includes(entryFormat) &&
            entrySize >= 36
          ) {
            // VisualSampleEntry: [reserved:6][data_ref_index:2][pre_defined:16][width:2][height:2]
            const w32 = BoxReader.readUint16(stblBytes, entryOffset + 32);
            const h34 = BoxReader.readUint16(stblBytes, entryOffset + 34);
            if (w32 > 0 && h34 > 0) {
              width = w32;
              height = h34;
            } else {
              width = BoxReader.readUint16(stblBytes, entryOffset + 28);
              height = BoxReader.readUint16(stblBytes, entryOffset + 30);
            }

            // Parse child boxes inside VisualSampleEntry (e.g. avcC)
            const entryEnd = entryOffset + entrySize;
            let childPtr = entryOffset + 78;

            for (let p = entryOffset + 28; p + 8 <= entryEnd; p++) {
              if (
                stblBytes[p + 4] === 0x61 &&
                stblBytes[p + 5] === 0x76 &&
                stblBytes[p + 6] === 0x63 &&
                stblBytes[p + 7] === 0x43
              ) {
                childPtr = p;
                break;
              }
            }

            while (childPtr + 8 <= entryEnd && childPtr + 8 <= stblBytes.length) {
              const childSize = BoxReader.readUint32(stblBytes, childPtr);
              const childType = BoxReader.readFourCC(stblBytes, childPtr + 4);

              if (childSize < 8 || childPtr + childSize > entryEnd) {
                break;
              }

              if (childType === 'avcC' && childSize >= 15) {
                const recordOffset = childPtr + 8;
                const recordSize = childSize - 8;
                description = stblBytes.slice(recordOffset, recordOffset + recordSize);

                const profileIndication = BoxReader.readUint8(stblBytes, recordOffset + 1);
                const profileCompat = BoxReader.readUint8(stblBytes, recordOffset + 2);
                const levelIndication = BoxReader.readUint8(stblBytes, recordOffset + 3);
                const lengthSizeMinusOne = BoxReader.readUint8(stblBytes, recordOffset + 4) & 0x03;
                nalLengthSize = lengthSizeMinusOne + 1;

                const pStr = profileIndication.toString(16).padStart(2, '0');
                const cStr = profileCompat.toString(16).padStart(2, '0');
                const lStr = levelIndication.toString(16).padStart(2, '0');
                codecString = `avc1.${pStr}${cStr}${lStr}`;
              }

              childPtr += childSize;
            }
          } else if (
            ['mp4a', 'aac ', 'ac-3', 'ec-3', 'opus', 'enca'].includes(entryFormat) &&
            entrySize >= 28
          ) {
            // AudioSampleEntry: [reserved:6][data_ref_index:2][reserved:8][channelcount:2][samplesize:2][pre_defined:2][reserved:2][samplerate:4]
            const c24 = BoxReader.readUint16(stblBytes, entryOffset + 24);
            const sr32 = BoxReader.readUint32(stblBytes, entryOffset + 32) >>> 16;
            if (c24 > 0 && sr32 > 0) {
              channelCount = c24;
              sampleRateHz = sr32;
            } else {
              channelCount = BoxReader.readUint16(stblBytes, entryOffset + 16);
              sampleRateHz =
                BoxReader.readUint32(stblBytes, entryOffset + 24) >>> 16 ||
                BoxReader.readUint16(stblBytes, entryOffset + 24);
            }

            // Parse child boxes inside AudioSampleEntry (e.g. esds, dac3, dec3)
            let childPtr = entryOffset + (entrySize >= 36 ? 36 : 28);
            const entryEnd = entryOffset + entrySize;

            while (childPtr + 8 <= entryEnd && childPtr + 8 <= stblBytes.length) {
              const childSize = BoxReader.readUint32(stblBytes, childPtr);
              const childType = BoxReader.readFourCC(stblBytes, childPtr + 4);

              if (childSize < 8 || childPtr + childSize > entryEnd) {
                break;
              }

              if (childType === 'esds' && childSize >= 12) {
                const esdsData = stblBytes.subarray(childPtr + 8, childPtr + childSize);
                const parsedEsds = parseEsdsDescriptor(esdsData);
                if (parsedEsds.description) {
                  description = parsedEsds.description;
                }
                if (parsedEsds.codecString) {
                  codecString = parsedEsds.codecString;
                }
              }

              childPtr += childSize;
            }
          }
        }
      } else if (boxType === 'stts' && contentSize >= 8) {
        // Time to Sample Box: [version:1][flags:3][entry_count:4]
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        let entryPtr = contentOffset + 8;
        let currentDts = 0;

        for (let i = 0; i < entryCount && entryPtr + 8 <= currentOffset + boxSize; i++) {
          const count = BoxReader.readUint32(stblBytes, entryPtr);
          const delta = BoxReader.readUint32(stblBytes, entryPtr + 4);
          entryPtr += 8;

          sttsEntries.push({ sampleCount: count, sampleDelta: delta });

          if (delta <= 0) {
            isDtsMonotonic = false;
            hasNegativeDts = true;
          }

          totalSamples += count;
          totalDurationTicks += count * delta;

          // Record a bounded timeline sample if needed for PTS calculations
          if (dtsTimeline.length < 50000) {
            for (let c = 0; c < count && dtsTimeline.length < 50000; c++) {
              dtsTimeline.push(currentDts);
              currentDts += delta;
            }
          } else {
            currentDts += count * delta;
          }
        }
      } else if (boxType === 'ctts' && contentSize >= 8) {
        // Composition Time to Sample Box: [version:1][flags:3][entry_count:4]
        hasCtts = true;
        const version = BoxReader.readUint8(stblBytes, contentOffset);
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        let entryPtr = contentOffset + 8;

        for (let i = 0; i < entryCount && entryPtr + 8 <= currentOffset + boxSize; i++) {
          const count = BoxReader.readUint32(stblBytes, entryPtr);
          let offsetVal = 0;
          if (version === 0) {
            // Unsigned composition offset
            offsetVal = BoxReader.readUint32(stblBytes, entryPtr + 4);
          } else {
            // Signed 32-bit composition offset
            const view = new DataView(
              stblBytes.buffer,
              stblBytes.byteOffset + entryPtr + 4,
              4,
            );
            offsetVal = view.getInt32(0, false);
          }
          entryPtr += 8;

          cttsEntries.push({ sampleCount: count, sampleOffset: offsetVal });

          if (cttsOffsets.length < 50000) {
            for (let c = 0; c < count && cttsOffsets.length < 50000; c++) {
              cttsOffsets.push(offsetVal);
            }
          }
        }
      } else if (boxType === 'stss' && contentSize >= 8) {
        // Sync Sample Box: [version:1][flags:3][entry_count:4]
        hasStss = true;
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 4 <= currentOffset + boxSize; i++) {
          const sampleNumber = BoxReader.readUint32(stblBytes, entryPtr);
          keyframeIndices.push(sampleNumber);
          entryPtr += 4;
        }
      } else if (boxType === 'stsc' && contentSize >= 8) {
        // Sample to Chunk Box: [version:1][flags:3][entry_count:4]
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 12 <= currentOffset + boxSize; i++) {
          const firstChunk = BoxReader.readUint32(stblBytes, entryPtr);
          const samplesPerChunk = BoxReader.readUint32(stblBytes, entryPtr + 4);
          const sampleDescriptionIndex = BoxReader.readUint32(stblBytes, entryPtr + 8);
          stscEntries.push({ firstChunk, samplesPerChunk, sampleDescriptionIndex });
          entryPtr += 12;
        }
      } else if (boxType === 'stsz' && contentSize >= 12) {
        // Sample Size Box: [version:1][flags:3][sample_size:4][sample_count:4]
        sampleSizeConstant = BoxReader.readUint32(stblBytes, contentOffset + 4);
        const sampleCount = BoxReader.readUint32(stblBytes, contentOffset + 8);
        sampleSizesCount = sampleCount;
        sampleCountFromStsz = sampleCount;

        if (sampleSizeConstant === 0) {
          sampleSizes = [];
          let entryPtr = contentOffset + 12;
          for (let i = 0; i < sampleCount && entryPtr + 4 <= currentOffset + boxSize; i++) {
            const sizeVal = BoxReader.readUint32(stblBytes, entryPtr);
            sampleSizes.push(sizeVal);
            entryPtr += 4;
          }
        }
      } else if (boxType === 'stco' && contentSize >= 8) {
        // Chunk Offset Box (32-bit): [version:1][flags:3][entry_count:4]
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        chunkOffsetsCount = entryCount;
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 4 <= currentOffset + boxSize; i++) {
          const offsetVal = BoxReader.readUint32(stblBytes, entryPtr);
          chunkOffsets.push(offsetVal);
          entryPtr += 4;
        }
      } else if (boxType === 'co64' && contentSize >= 8) {
        // Chunk Offset Box (64-bit): [version:1][flags:3][entry_count:4]
        isCo64Used = true;
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        chunkOffsetsCount = entryCount;
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 8 <= currentOffset + boxSize; i++) {
          const offset64 = BoxReader.readUint64(stblBytes, entryPtr);
          if (offset64 > BigInt(Number.MAX_SAFE_INTEGER)) {
            throw new VmeError({
              category: 'VALIDATION',
              code: 'ERR_UNSUPPORTED_MP4_FEATURE',
              message: `co64 offset ${offset64.toString()} exceeds Number.MAX_SAFE_INTEGER`,
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            });
          }
          chunkOffsets.push(Number(offset64));
          entryPtr += 8;
        }
      }

      currentOffset += boxSize;
    }

    // Evaluate PTS and presentation timeline
    if (hasCtts && dtsTimeline.length > 0 && cttsOffsets.length > 0) {
      for (let i = 0; i < dtsTimeline.length && i < cttsOffsets.length; i++) {
        const pts = dtsTimeline[i]! + cttsOffsets[i]!;
        if (pts < 0) {
          hasNegativePts = true;
        }
      }
    }

    const firstSampleIsKeyframe = hasStss ? keyframeIndices.includes(1) : true;

    const rawTables: ParsedSampleTables = {
      stsc: stscEntries,
      chunkOffsets,
      isCo64: isCo64Used,
      sampleSizeConstant,
      sampleCount: sampleCountFromStsz,
      ...(sampleSizes !== undefined ? { sampleSizes } : {}),
      ...(sttsEntries.length > 0 ? { stts: sttsEntries } : {}),
      ...(cttsEntries.length > 0 ? { ctts: cttsEntries } : {}),
    };

    return {
      ...(codec !== undefined ? { codec } : {}),
      ...(codecString !== undefined ? { codecString } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(nalLengthSize !== undefined ? { nalLengthSize } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(channelCount !== undefined ? { channelCount } : {}),
      ...(sampleRateHz !== undefined ? { sampleRateHz } : {}),
      totalSamples,
      totalDurationTicks,
      isDtsMonotonic,
      hasNegativeDts,
      hasCtts,
      hasNegativePts,
      isPtsMonotonic,
      keyframeIndices,
      firstSampleIsKeyframe,
      sampleSizesCount,
      chunkOffsetsCount,
      isCo64Used,
      rawTables,
      ...(sttsEntries.length > 0 ? { stts: sttsEntries } : {}),
      ...(cttsEntries.length > 0 ? { ctts: cttsEntries } : {}),
    };
  }
}

/**
 * Parses MPEG-4 ES_Descriptor in esds box to extract DecoderSpecificInfo (AudioSpecificConfig) and codec string.
 */
function parseEsdsDescriptor(data: Uint8Array): {
  codecString?: string;
  description?: Uint8Array;
} {
  let p = 4; // Skip version (1 byte) + flags (3 bytes)
  let description: Uint8Array | undefined;
  let objectTypeIndication: number | undefined;
  let audioObjectType: number | undefined;

  function readTagAndLength(offset: number): { tag: number; length: number; headerSize: number } | null {
    if (offset >= data.length) return null;
    const tag = data[offset]!;
    let len = 0;
    let idx = offset + 1;
    let bytesRead = 0;
    while (idx < data.length && bytesRead < 4) {
      const b = data[idx]!;
      idx++;
      bytesRead++;
      len = (len << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return { tag, length: len, headerSize: 1 + bytesRead };
  }

  // Parse ES_Descriptor (tag 0x03)
  const esDescr = readTagAndLength(p);
  if (esDescr && esDescr.tag === 0x03) {
    p += esDescr.headerSize;
    // Skip ES_ID (2 bytes)
    p += 2;
    if (p < data.length) {
      const flags = data[p]!;
      p += 1;
      if (flags & 0x80) p += 2; // streamDependenceFlag
      if (flags & 0x40) {
        // URL_Flag
        const urlLen = data[p] ?? 0;
        p += 1 + urlLen;
      }
      if (flags & 0x20) p += 2; // OCRstreamFlag
    }

    // Parse DecoderConfigDescriptor (tag 0x04)
    const decConfig = readTagAndLength(p);
    if (decConfig && decConfig.tag === 0x04) {
      p += decConfig.headerSize;
      if (p < data.length) {
        objectTypeIndication = data[p];
        p += 13; // objectTypeIndication(1) + streamType(1) + bufferSizeDB(3) + maxBitrate(4) + avgBitrate(4)
      }

      // Parse DecoderSpecificInfo (tag 0x05)
      const decSpecific = readTagAndLength(p);
      if (decSpecific && decSpecific.tag === 0x05) {
        const specOffset = p + decSpecific.headerSize;
        if (specOffset + decSpecific.length <= data.length) {
          description = data.slice(specOffset, specOffset + decSpecific.length);
          if (description.length >= 2) {
            audioObjectType = (description[0]! >> 3) & 0x1f;
          }
        }
      }
    }
  }

  let codecString: string | undefined;
  if (objectTypeIndication !== undefined) {
    const otiStr = objectTypeIndication.toString(16).padStart(2, '0');
    const aot = audioObjectType ?? 2;
    codecString = `mp4a.${otiStr}.${aot}`;
  } else if (description && description.length >= 2) {
    const aot = (description[0]! >> 3) & 0x1f;
    codecString = `mp4a.40.${aot > 0 ? aot : 2}`;
  }

  return {
    ...(codecString !== undefined ? { codecString } : {}),
    ...(description !== undefined ? { description } : {}),
  };
}
