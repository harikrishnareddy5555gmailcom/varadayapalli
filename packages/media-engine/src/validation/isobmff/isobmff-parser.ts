/**
 * Universal Media Engine (VME) - ISOBMFF Parser
 * Stream-oriented, range-based parser for MP4/ISOBMFF container metadata.
 * Traverses box hierarchies (ftyp, moov, mvhd, trak, mdhd, hdlr, minf, stbl, mdat),
 * dynamically fetches moov atom if larger than default window, and supports 64-bit box sizes.
 */

import type { OperationContext } from '../../orchestration/context.js';
import type { OutputPayload } from '../../source.js';
import { BoxReader, type ParsedBoxHeader } from './box-reader.js';
import { TransformationMatrix } from './transformation-matrix.js';
import { SampleTableParser, type SampleTableInfo } from './sample-table-parser.js';

export interface ElstEntry {
  readonly segmentDuration: number;
  readonly mediaTime: number;
  readonly mediaRate: number;
}

export interface ParsedTrackInfo {
  readonly trackId: number;
  readonly handlerType: string; // 'vide' | 'soun' | 'meta' | 'hint'
  readonly timescale: number;
  readonly durationTicks: number;
  readonly durationSeconds: number;
  readonly width?: number;
  readonly height?: number;
  readonly codecString?: string;
  readonly description?: Uint8Array;
  readonly nalLengthSize?: number;
  readonly sampleTable: SampleTableInfo;
  readonly hasEditList?: boolean;
  readonly editListInitialOffsetSeconds?: number;
  readonly editList?: readonly ElstEntry[];
  readonly matrix?: readonly number[];
  readonly rotation?: number;
}

export interface IsobmffMetadata {
  readonly majorBrand?: string;
  readonly minorVersion?: number;
  readonly compatibleBrands: readonly string[];
  readonly timescale: number;
  readonly durationTicks: number;
  readonly durationSeconds: number;
  readonly isFastStartStreamable: boolean; // moov located before mdat
  readonly headerSizeBytes: number;
  readonly rootBoxes: readonly string[];
  readonly videoTrack?: ParsedTrackInfo;
  readonly audioTrack?: ParsedTrackInfo;
  readonly tracks: readonly ParsedTrackInfo[];
  readonly parseErrors: readonly { readonly code: string; readonly message: string }[];
}

export class IsobmffParser {
  private static readonly INITIAL_WINDOW_BYTES = 1024 * 1024; // 1 MB initial header slice

  static async parse(
    payload: OutputPayload,
    context: OperationContext,
  ): Promise<IsobmffMetadata> {
    context.throwIfCancelled();

    const totalPayloadSize = payload.sizeBytes;
    const initialReadSize = Math.min(this.INITIAL_WINDOW_BYTES, totalPayloadSize);
    let buffer = await payload.readRange(0, initialReadSize);
    let bufferStartOffset = 0;

    const parseErrors: { code: string; message: string }[] = [];
    const rootBoxes: string[] = [];

    let majorBrand: string | undefined;
    let minorVersion: number | undefined;
    const compatibleBrands: string[] = [];

    let moovHeader: ParsedBoxHeader | undefined;
    let mdatOffset: number | undefined;

    let offset = 0;

    // 1. Scan Root Boxes
    while (offset < totalPayloadSize) {
      context.throwIfCancelled();

      // Ensure current offset is loaded in buffer
      const relativeOffset = offset - bufferStartOffset;
      if (relativeOffset < 0 || relativeOffset + 16 > buffer.length) {
        if (offset >= totalPayloadSize) break;
        const nextSliceSize = Math.min(this.INITIAL_WINDOW_BYTES, totalPayloadSize - offset);
        buffer = await payload.readRange(offset, offset + nextSliceSize);
        bufferStartOffset = offset;
      }

      const currentRelOffset = offset - bufferStartOffset;
      const { header, error } = BoxReader.parseBoxHeader(
        buffer,
        currentRelOffset,
        totalPayloadSize - offset,
      );

      if (error) {
        parseErrors.push(error);
        break;
      }

      if (!header) break;

      rootBoxes.push(header.type);

      if (header.type === 'ftyp') {
        const ftypBytes = buffer.subarray(
          currentRelOffset + header.headerSize,
          currentRelOffset + header.totalSize,
        );
        if (ftypBytes.length >= 8) {
          majorBrand = BoxReader.readFourCC(ftypBytes, 0);
          minorVersion = BoxReader.readUint32(ftypBytes, 4);
          for (let b = 8; b + 4 <= ftypBytes.length; b += 4) {
            compatibleBrands.push(BoxReader.readFourCC(ftypBytes, b));
          }
        }
      } else if (header.type === 'moov') {
        moovHeader = {
          ...header,
          offset: offset, // absolute offset in file
        };
      } else if (header.type === 'mdat' && mdatOffset === undefined) {
        mdatOffset = offset;
      }

      offset += header.totalSize;

      // If we already parsed ftyp and encountered moov or mdat, we can proceed to moov extraction
      if (moovHeader && mdatOffset !== undefined) {
        break;
      }
    }

    // 2. Fetch and parse moov box if not found in root scan (e.g. located at file tail)
    let moovBytes: Uint8Array | undefined;

    if (moovHeader) {
      // Dynamic range fetch for moov if it extends past current buffer
      if (moovHeader.totalSize > buffer.length) {
        moovBytes = await payload.readRange(
          moovHeader.offset,
          moovHeader.offset + moovHeader.totalSize,
        );
      } else {
        // Read directly from targeted range to ensure clean boundary
        moovBytes = await payload.readRange(
          moovHeader.offset,
          moovHeader.offset + moovHeader.totalSize,
        );
      }
    } else {
      // Moov not found in initial scan: check tail of file
      const tailSize = Math.min(512 * 1024, totalPayloadSize);
      const tailOffset = totalPayloadSize - tailSize;
      const tailBuffer = await payload.readRange(tailOffset, totalPayloadSize);

      let tailPtr = 0;
      while (tailPtr + 8 <= tailBuffer.length) {
        const { header } = BoxReader.parseBoxHeader(
          tailBuffer,
          tailPtr,
          tailSize - tailPtr,
        );
        if (header && header.type === 'moov') {
          moovHeader = { ...header, offset: tailOffset + tailPtr };
          moovBytes = await payload.readRange(
            moovHeader.offset,
            moovHeader.offset + moovHeader.totalSize,
          );
          rootBoxes.push('moov');
          break;
        }
        tailPtr += header ? header.totalSize : 4;
      }
    }

    if (!moovBytes || !moovHeader) {
      return {
        ...(majorBrand !== undefined ? { majorBrand } : {}),
        ...(minorVersion !== undefined ? { minorVersion } : {}),
        compatibleBrands,
        timescale: 1000,
        durationTicks: 0,
        durationSeconds: 0,
        isFastStartStreamable: false,
        headerSizeBytes: offset,
        rootBoxes,
        tracks: [],
        parseErrors: [
          ...parseErrors,
          { code: 'ERR_CONTAINER_CORRUPT', message: 'Missing moov box in ISOBMFF media' },
        ],
      };
    }

    // 3. Traverse moov box contents
    context.throwIfCancelled();

    let timescale = 1000;
    let durationTicks = 0;
    const tracks: ParsedTrackInfo[] = [];

    let moovPtr = moovHeader.headerSize;
    const moovEnd = moovBytes.length;

    while (moovPtr + 8 <= moovEnd) {
      const boxSize = BoxReader.readUint32(moovBytes, moovPtr);
      const boxType = BoxReader.readFourCC(moovBytes, moovPtr + 4);

      if (boxSize < 8 || moovPtr + boxSize > moovEnd) {
        break;
      }

      if (boxType === 'mvhd') {
        const mvhdVersion = BoxReader.readUint8(moovBytes, moovPtr + 8);
        if (mvhdVersion === 1) {
          // 64-bit creation, modification, timescale, duration
          timescale = BoxReader.readUint32(moovBytes, moovPtr + 8 + 20);
          const dur64 = BoxReader.readUint64(moovBytes, moovPtr + 8 + 24);
          durationTicks = Number(dur64);
        } else {
          // 32-bit version 0
          timescale = BoxReader.readUint32(moovBytes, moovPtr + 8 + 12);
          durationTicks = BoxReader.readUint32(moovBytes, moovPtr + 8 + 16);
        }
      } else if (boxType === 'trak') {
        const trackInfo = this.parseTrak(moovBytes, moovPtr, boxSize);
        if (trackInfo) {
          tracks.push(trackInfo);
        }
      }

      moovPtr += boxSize;
    }

    const durationSeconds = timescale > 0 ? durationTicks / timescale : 0;
    const isFastStartStreamable =
      moovHeader !== undefined && mdatOffset !== undefined && moovHeader.offset < mdatOffset;

    const videoTrack = tracks.find((t) => t.handlerType === 'vide');
    const audioTrack = tracks.find((t) => t.handlerType === 'soun');

    return {
      ...(majorBrand !== undefined ? { majorBrand } : {}),
      ...(minorVersion !== undefined ? { minorVersion } : {}),
      compatibleBrands,
      timescale,
      durationTicks,
      durationSeconds,
      isFastStartStreamable,
      headerSizeBytes: moovHeader.offset + moovHeader.totalSize,
      rootBoxes,
      ...(videoTrack !== undefined ? { videoTrack } : {}),
      ...(audioTrack !== undefined ? { audioTrack } : {}),
      tracks,
      parseErrors,
    };
  }

  private static parseTrak(
    bytes: Uint8Array,
    trakOffset: number,
    trakSize: number,
  ): ParsedTrackInfo | undefined {
    let trackId = 1;
    let handlerType = 'vide';
    let timescale = 1000;
    let durationTicks = 0;
    let width: number | undefined;
    let height: number | undefined;
    let sampleTable: SampleTableInfo | undefined;
    let hasEditList = false;
    let editListInitialOffsetSeconds: number | undefined;
    const editListEntries: ElstEntry[] = [];
    let matrix: number[] | undefined;
    let rotation: number | undefined;

    let ptr = trakOffset + 8;
    const end = trakOffset + trakSize;

    while (ptr + 8 <= end) {
      const boxSize = BoxReader.readUint32(bytes, ptr);
      const boxType = BoxReader.readFourCC(bytes, ptr + 4);

      if (boxSize < 8 || ptr + boxSize > end) break;

      if (boxType === 'tkhd') {
        const tkhdVersion = BoxReader.readUint8(bytes, ptr + 8);
        const matrixOffset = tkhdVersion === 1 ? ptr + 8 + 52 : ptr + 8 + 40;

        if (tkhdVersion === 1) {
          trackId = BoxReader.readUint32(bytes, ptr + 8 + 20);
        } else {
          trackId = BoxReader.readUint32(bytes, ptr + 8 + 12);
        }

        if (matrixOffset + 36 <= ptr + boxSize && matrixOffset + 36 <= bytes.length) {
          const rawMatrix: number[] = [];
          for (let i = 0; i < 9; i++) {
            rawMatrix.push(new DataView(bytes.buffer, bytes.byteOffset + matrixOffset + i * 4, 4).getInt32(0, false));
          }
          matrix = rawMatrix;
          rotation = TransformationMatrix.deriveRotation(rawMatrix);
        }
      } else if (boxType === 'edts') {
        hasEditList = true;
        // Check if elst child is present
        let edtsPtr = ptr + 8;
        const edtsEnd = ptr + boxSize;
        while (edtsPtr + 8 <= edtsEnd) {
          const subSize = BoxReader.readUint32(bytes, edtsPtr);
          const subType = BoxReader.readFourCC(bytes, edtsPtr + 4);
          if (subType === 'elst' && subSize >= 16) {
            const elstVersion = BoxReader.readUint8(bytes, edtsPtr + 8);
            const entryCount = BoxReader.readUint32(bytes, edtsPtr + 12);
            let elstEntryPtr = edtsPtr + 16;
            for (
              let i = 0;
              i < entryCount && elstEntryPtr + (elstVersion === 1 ? 20 : 12) <= edtsPtr + subSize;
              i++
            ) {
              let segmentDuration = 0;
              let mediaTime = 0;
              let mediaRate = 1.0;
              if (elstVersion === 1) {
                segmentDuration = Number(BoxReader.readUint64(bytes, elstEntryPtr));
                const mt64 = new DataView(bytes.buffer, bytes.byteOffset + elstEntryPtr + 8, 8).getBigInt64(
                  0,
                  false,
                );
                mediaTime = Number(mt64);
                const rateInt = BoxReader.readUint16(bytes, elstEntryPtr + 16);
                mediaRate = rateInt;
                elstEntryPtr += 20;
              } else {
                segmentDuration = BoxReader.readUint32(bytes, elstEntryPtr);
                const mt32 = new DataView(bytes.buffer, bytes.byteOffset + elstEntryPtr + 4, 4).getInt32(
                  0,
                  false,
                );
                mediaTime = mt32;
                const rateInt = BoxReader.readUint16(bytes, elstEntryPtr + 8);
                mediaRate = rateInt;
                elstEntryPtr += 12;
              }
              editListEntries.push({ segmentDuration, mediaTime, mediaRate });
            }
            if (editListEntries.length > 0) {
              const firstEntry = editListEntries[0]!;
              if (firstEntry.mediaTime > 0) {
                editListInitialOffsetSeconds = firstEntry.mediaTime / 1000;
              }
            }
          }
          if (subSize < 8) break;
          edtsPtr += subSize;
        }
      } else if (boxType === 'mdia') {
        let mdiaPtr = ptr + 8;
        const mdiaEnd = ptr + boxSize;

        while (mdiaPtr + 8 <= mdiaEnd) {
          const mdiaSubSize = BoxReader.readUint32(bytes, mdiaPtr);
          const mdiaSubType = BoxReader.readFourCC(bytes, mdiaPtr + 4);

          if (mdiaSubSize < 8 || mdiaPtr + mdiaSubSize > mdiaEnd) break;

          if (mdiaSubType === 'mdhd') {
            const mdhdVersion = BoxReader.readUint8(bytes, mdiaPtr + 8);
            if (mdhdVersion === 1) {
              timescale = BoxReader.readUint32(bytes, mdiaPtr + 8 + 20);
              const dur64 = BoxReader.readUint64(bytes, mdiaPtr + 8 + 24);
              durationTicks = Number(dur64);
            } else {
              timescale = BoxReader.readUint32(bytes, mdiaPtr + 8 + 12);
              durationTicks = BoxReader.readUint32(bytes, mdiaPtr + 8 + 16);
            }
          } else if (mdiaSubType === 'hdlr') {
            handlerType = BoxReader.readFourCC(bytes, mdiaPtr + 8 + 8);
          } else if (mdiaSubType === 'minf') {
            let minfPtr = mdiaPtr + 8;
            const minfEnd = mdiaPtr + mdiaSubSize;
            while (minfPtr + 8 <= minfEnd) {
              const minfSubSize = BoxReader.readUint32(bytes, minfPtr);
              const minfSubType = BoxReader.readFourCC(bytes, minfPtr + 4);
              if (minfSubSize < 8 || minfPtr + minfSubSize > minfEnd) break;

              if (minfSubType === 'stbl') {
                sampleTable = SampleTableParser.parseStbl(
                  bytes,
                  minfPtr + 8,
                  minfSubSize - 8,
                );
                if (sampleTable.width && sampleTable.height) {
                  width = sampleTable.width;
                  height = sampleTable.height;
                }
              }
              minfPtr += minfSubSize;
            }
          }

          mdiaPtr += mdiaSubSize;
        }
      }

      ptr += boxSize;
    }

    if (!sampleTable) return undefined;

    const durationSeconds = timescale > 0 ? durationTicks / timescale : 0;

    return {
      trackId,
      handlerType,
      timescale,
      durationTicks,
      durationSeconds,
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(sampleTable.codecString !== undefined ? { codecString: sampleTable.codecString } : {}),
      ...(sampleTable.description !== undefined ? { description: sampleTable.description } : {}),
      ...(sampleTable.nalLengthSize !== undefined ? { nalLengthSize: sampleTable.nalLengthSize } : {}),
      sampleTable,
      ...(hasEditList !== undefined ? { hasEditList } : {}),
      ...(editListInitialOffsetSeconds !== undefined ? { editListInitialOffsetSeconds } : {}),
      ...(editListEntries.length > 0 ? { editList: editListEntries } : {}),
      ...(matrix !== undefined ? { matrix } : {}),
      ...(rotation !== undefined ? { rotation } : {}),
    };
  }
}
