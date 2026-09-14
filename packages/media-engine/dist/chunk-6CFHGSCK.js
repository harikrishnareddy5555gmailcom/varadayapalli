// src/errors.ts
var VmeError = class extends Error {
  category;
  code;
  operationId;
  isRetryable;
  hasFallback;
  cause;
  context;
  timestamp;
  constructor(details) {
    super(details.message);
    this.name = "VmeError";
    this.category = details.category;
    this.code = details.code;
    this.isRetryable = details.isRetryable;
    this.hasFallback = details.hasFallback;
    this.timestamp = details.timestamp;
    if (details.operationId !== void 0) {
      this.operationId = details.operationId;
    }
    if (details.cause !== void 0) {
      this.cause = details.cause;
    }
    if (details.context !== void 0) {
      this.context = details.context;
    }
  }
  toJSON() {
    const base = {
      category: this.category,
      code: this.code,
      message: this.message,
      isRetryable: this.isRetryable,
      hasFallback: this.hasFallback,
      timestamp: this.timestamp
    };
    return {
      ...base,
      ...this.operationId !== void 0 ? { operationId: this.operationId } : {},
      ...this.cause !== void 0 ? { cause: this.cause } : {},
      ...this.context !== void 0 ? { context: this.context } : {}
    };
  }
};

// src/validation/isobmff/box-reader.ts
var BoxReader = class _BoxReader {
  static readUint8(bytes, offset) {
    if (offset < 0 || offset >= bytes.length) {
      throw new Error(`BoxReader: offset ${offset} out of bounds (length: ${bytes.length})`);
    }
    return bytes[offset];
  }
  static readUint16(bytes, offset) {
    if (offset < 0 || offset + 2 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 2 out of bounds (length: ${bytes.length})`);
    }
    return bytes[offset] << 8 | bytes[offset + 1];
  }
  static readUint32(bytes, offset) {
    if (offset < 0 || offset + 4 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 4 out of bounds (length: ${bytes.length})`);
    }
    return (bytes[offset] << 24 >>> 0) + (bytes[offset + 1] << 16 | bytes[offset + 2] << 8 | bytes[offset + 3]);
  }
  static readUint64(bytes, offset) {
    if (offset < 0 || offset + 8 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 8 out of bounds (length: ${bytes.length})`);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
    return view.getBigUint64(0, false);
  }
  static readFourCC(bytes, offset) {
    if (offset < 0 || offset + 4 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 4 out of bounds (length: ${bytes.length})`);
    }
    return String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
  }
  static isValidFourCC(fourCC) {
    if (fourCC.length !== 4) return false;
    for (let i = 0; i < 4; i++) {
      const code = fourCC.charCodeAt(i);
      if (code < 32 || code > 126) {
        return false;
      }
    }
    return true;
  }
  static parseBoxHeader(bytes, offset, totalPayloadSize) {
    if (offset + 8 > bytes.length) {
      return {
        error: {
          code: "ERR_TRUNCATED_BOX",
          message: `Truncated box header at offset ${offset}: need at least 8 bytes, available ${bytes.length - offset}`
        }
      };
    }
    const size32 = _BoxReader.readUint32(bytes, offset);
    const type = _BoxReader.readFourCC(bytes, offset + 4);
    if (!_BoxReader.isValidFourCC(type)) {
      return {
        error: {
          code: "ERR_CONTAINER_CORRUPT",
          message: `Invalid or non-ASCII box type "${type}" at offset ${offset}`
        }
      };
    }
    let headerSize = 8;
    let totalSize = size32;
    let isExtendedSize = false;
    let isEofSize = false;
    if (size32 === 1) {
      if (offset + 16 > bytes.length) {
        return {
          error: {
            code: "ERR_TRUNCATED_BOX",
            message: `Truncated 64-bit box header for "${type}" at offset ${offset}: need 16 bytes`
          }
        };
      }
      headerSize = 16;
      const size64 = _BoxReader.readUint64(bytes, offset + 8);
      if (size64 > BigInt(Number.MAX_SAFE_INTEGER)) {
        return {
          error: {
            code: "ERR_CONTAINER_CORRUPT",
            message: `Box "${type}" 64-bit size exceeds Number.MAX_SAFE_INTEGER`
          }
        };
      }
      totalSize = Number(size64);
      isExtendedSize = true;
    } else if (size32 === 0) {
      headerSize = 8;
      totalSize = totalPayloadSize;
      isEofSize = true;
    }
    if (totalSize < headerSize && !isEofSize) {
      return {
        error: {
          code: "ERR_CONTAINER_CORRUPT",
          message: `Box "${type}" declared size (${totalSize}) is smaller than its header (${headerSize})`
        }
      };
    }
    if (totalSize > totalPayloadSize) {
      return {
        error: {
          code: "ERR_TRUNCATED_BOX",
          message: `Box "${type}" declared total size (${totalSize}) extends beyond remaining payload length (${totalPayloadSize})`
        }
      };
    }
    const payloadSize = totalSize - headerSize;
    return {
      header: {
        type,
        offset,
        headerSize,
        payloadSize,
        totalSize,
        isExtendedSize,
        isEofSize
      }
    };
  }
};

// src/validation/isobmff/sample-table-parser.ts
var SampleTableParser = class {
  static parseStbl(stblBytes, stblOffset, stblSize) {
    let codec;
    let codecString;
    let description;
    let nalLengthSize;
    let width;
    let height;
    let channelCount;
    let sampleRateHz;
    let totalSamples = 0;
    let totalDurationTicks = 0;
    let isDtsMonotonic = true;
    let hasNegativeDts = false;
    let hasCtts = false;
    let hasNegativePts = false;
    let isPtsMonotonic = true;
    let keyframeIndices = [];
    let hasStss = false;
    let sampleSizesCount = 0;
    let chunkOffsetsCount = 0;
    let isCo64Used = false;
    const stscEntries = [];
    const sttsEntries = [];
    const cttsEntries = [];
    const chunkOffsets = [];
    let sampleSizeConstant = 0;
    let sampleCountFromStsz = 0;
    let sampleSizes;
    let dtsTimeline = [];
    let cttsOffsets = [];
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
      if (boxType === "stsd" && contentSize >= 8) {
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        if (entryCount > 0 && contentSize >= 16) {
          const entryOffset = contentOffset + 8;
          const entrySize = BoxReader.readUint32(stblBytes, entryOffset);
          const entryFormat = BoxReader.readFourCC(stblBytes, entryOffset + 4);
          codec = entryFormat;
          if (["avc1", "avc3", "vp09", "vp08", "hvc1", "hev1", "mp4v", "encv"].includes(entryFormat) && entrySize >= 36) {
            const w32 = BoxReader.readUint16(stblBytes, entryOffset + 32);
            const h34 = BoxReader.readUint16(stblBytes, entryOffset + 34);
            if (w32 > 0 && h34 > 0) {
              width = w32;
              height = h34;
            } else {
              width = BoxReader.readUint16(stblBytes, entryOffset + 28);
              height = BoxReader.readUint16(stblBytes, entryOffset + 30);
            }
            const entryEnd = entryOffset + entrySize;
            let childPtr = entryOffset + 78;
            for (let p = entryOffset + 28; p + 8 <= entryEnd; p++) {
              if (stblBytes[p + 4] === 97 && stblBytes[p + 5] === 118 && stblBytes[p + 6] === 99 && stblBytes[p + 7] === 67) {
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
              if (childType === "avcC" && childSize >= 15) {
                const recordOffset = childPtr + 8;
                const recordSize = childSize - 8;
                description = stblBytes.slice(recordOffset, recordOffset + recordSize);
                const profileIndication = BoxReader.readUint8(stblBytes, recordOffset + 1);
                const profileCompat = BoxReader.readUint8(stblBytes, recordOffset + 2);
                const levelIndication = BoxReader.readUint8(stblBytes, recordOffset + 3);
                const lengthSizeMinusOne = BoxReader.readUint8(stblBytes, recordOffset + 4) & 3;
                nalLengthSize = lengthSizeMinusOne + 1;
                const pStr = profileIndication.toString(16).padStart(2, "0");
                const cStr = profileCompat.toString(16).padStart(2, "0");
                const lStr = levelIndication.toString(16).padStart(2, "0");
                codecString = `avc1.${pStr}${cStr}${lStr}`;
              }
              childPtr += childSize;
            }
          } else if (["mp4a", "aac ", "ac-3", "ec-3", "opus", "enca"].includes(entryFormat) && entrySize >= 28) {
            const c24 = BoxReader.readUint16(stblBytes, entryOffset + 24);
            const sr32 = BoxReader.readUint32(stblBytes, entryOffset + 32) >>> 16;
            if (c24 > 0 && sr32 > 0) {
              channelCount = c24;
              sampleRateHz = sr32;
            } else {
              channelCount = BoxReader.readUint16(stblBytes, entryOffset + 16);
              sampleRateHz = BoxReader.readUint32(stblBytes, entryOffset + 24) >>> 16 || BoxReader.readUint16(stblBytes, entryOffset + 24);
            }
            let childPtr = entryOffset + (entrySize >= 36 ? 36 : 28);
            const entryEnd = entryOffset + entrySize;
            while (childPtr + 8 <= entryEnd && childPtr + 8 <= stblBytes.length) {
              const childSize = BoxReader.readUint32(stblBytes, childPtr);
              const childType = BoxReader.readFourCC(stblBytes, childPtr + 4);
              if (childSize < 8 || childPtr + childSize > entryEnd) {
                break;
              }
              if (childType === "esds" && childSize >= 12) {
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
      } else if (boxType === "stts" && contentSize >= 8) {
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
          if (dtsTimeline.length < 5e4) {
            for (let c = 0; c < count && dtsTimeline.length < 5e4; c++) {
              dtsTimeline.push(currentDts);
              currentDts += delta;
            }
          } else {
            currentDts += count * delta;
          }
        }
      } else if (boxType === "ctts" && contentSize >= 8) {
        hasCtts = true;
        const version = BoxReader.readUint8(stblBytes, contentOffset);
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 8 <= currentOffset + boxSize; i++) {
          const count = BoxReader.readUint32(stblBytes, entryPtr);
          let offsetVal = 0;
          if (version === 0) {
            offsetVal = BoxReader.readUint32(stblBytes, entryPtr + 4);
          } else {
            const view = new DataView(
              stblBytes.buffer,
              stblBytes.byteOffset + entryPtr + 4,
              4
            );
            offsetVal = view.getInt32(0, false);
          }
          entryPtr += 8;
          cttsEntries.push({ sampleCount: count, sampleOffset: offsetVal });
          if (cttsOffsets.length < 5e4) {
            for (let c = 0; c < count && cttsOffsets.length < 5e4; c++) {
              cttsOffsets.push(offsetVal);
            }
          }
        }
      } else if (boxType === "stss" && contentSize >= 8) {
        hasStss = true;
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 4 <= currentOffset + boxSize; i++) {
          const sampleNumber = BoxReader.readUint32(stblBytes, entryPtr);
          keyframeIndices.push(sampleNumber);
          entryPtr += 4;
        }
      } else if (boxType === "stsc" && contentSize >= 8) {
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 12 <= currentOffset + boxSize; i++) {
          const firstChunk = BoxReader.readUint32(stblBytes, entryPtr);
          const samplesPerChunk = BoxReader.readUint32(stblBytes, entryPtr + 4);
          const sampleDescriptionIndex = BoxReader.readUint32(stblBytes, entryPtr + 8);
          stscEntries.push({ firstChunk, samplesPerChunk, sampleDescriptionIndex });
          entryPtr += 12;
        }
      } else if (boxType === "stsz" && contentSize >= 12) {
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
      } else if (boxType === "stco" && contentSize >= 8) {
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        chunkOffsetsCount = entryCount;
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 4 <= currentOffset + boxSize; i++) {
          const offsetVal = BoxReader.readUint32(stblBytes, entryPtr);
          chunkOffsets.push(offsetVal);
          entryPtr += 4;
        }
      } else if (boxType === "co64" && contentSize >= 8) {
        isCo64Used = true;
        const entryCount = BoxReader.readUint32(stblBytes, contentOffset + 4);
        chunkOffsetsCount = entryCount;
        let entryPtr = contentOffset + 8;
        for (let i = 0; i < entryCount && entryPtr + 8 <= currentOffset + boxSize; i++) {
          const offset64 = BoxReader.readUint64(stblBytes, entryPtr);
          if (offset64 > BigInt(Number.MAX_SAFE_INTEGER)) {
            throw new VmeError({
              category: "VALIDATION",
              code: "ERR_UNSUPPORTED_MP4_FEATURE",
              message: `co64 offset ${offset64.toString()} exceeds Number.MAX_SAFE_INTEGER`,
              isRetryable: false,
              hasFallback: false,
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            });
          }
          chunkOffsets.push(Number(offset64));
          entryPtr += 8;
        }
      }
      currentOffset += boxSize;
    }
    if (hasCtts && dtsTimeline.length > 0 && cttsOffsets.length > 0) {
      for (let i = 0; i < dtsTimeline.length && i < cttsOffsets.length; i++) {
        const pts = dtsTimeline[i] + cttsOffsets[i];
        if (pts < 0) {
          hasNegativePts = true;
        }
      }
    }
    const firstSampleIsKeyframe = hasStss ? keyframeIndices.includes(1) : true;
    const rawTables = {
      stsc: stscEntries,
      chunkOffsets,
      isCo64: isCo64Used,
      sampleSizeConstant,
      sampleCount: sampleCountFromStsz,
      ...sampleSizes !== void 0 ? { sampleSizes } : {},
      ...sttsEntries.length > 0 ? { stts: sttsEntries } : {},
      ...cttsEntries.length > 0 ? { ctts: cttsEntries } : {}
    };
    return {
      ...codec !== void 0 ? { codec } : {},
      ...codecString !== void 0 ? { codecString } : {},
      ...description !== void 0 ? { description } : {},
      ...nalLengthSize !== void 0 ? { nalLengthSize } : {},
      ...width !== void 0 ? { width } : {},
      ...height !== void 0 ? { height } : {},
      ...channelCount !== void 0 ? { channelCount } : {},
      ...sampleRateHz !== void 0 ? { sampleRateHz } : {},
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
      ...sttsEntries.length > 0 ? { stts: sttsEntries } : {},
      ...cttsEntries.length > 0 ? { ctts: cttsEntries } : {}
    };
  }
};
function parseEsdsDescriptor(data) {
  let p = 4;
  let description;
  let objectTypeIndication;
  let audioObjectType;
  function readTagAndLength(offset) {
    if (offset >= data.length) return null;
    const tag = data[offset];
    let len = 0;
    let idx = offset + 1;
    let bytesRead = 0;
    while (idx < data.length && bytesRead < 4) {
      const b = data[idx];
      idx++;
      bytesRead++;
      len = len << 7 | b & 127;
      if ((b & 128) === 0) break;
    }
    return { tag, length: len, headerSize: 1 + bytesRead };
  }
  const esDescr = readTagAndLength(p);
  if (esDescr && esDescr.tag === 3) {
    p += esDescr.headerSize;
    p += 2;
    if (p < data.length) {
      const flags = data[p];
      p += 1;
      if (flags & 128) p += 2;
      if (flags & 64) {
        const urlLen = data[p] ?? 0;
        p += 1 + urlLen;
      }
      if (flags & 32) p += 2;
    }
    const decConfig = readTagAndLength(p);
    if (decConfig && decConfig.tag === 4) {
      p += decConfig.headerSize;
      if (p < data.length) {
        objectTypeIndication = data[p];
        p += 13;
      }
      const decSpecific = readTagAndLength(p);
      if (decSpecific && decSpecific.tag === 5) {
        const specOffset = p + decSpecific.headerSize;
        if (specOffset + decSpecific.length <= data.length) {
          description = data.slice(specOffset, specOffset + decSpecific.length);
          if (description.length >= 2) {
            audioObjectType = description[0] >> 3 & 31;
          }
        }
      }
    }
  }
  let codecString;
  if (objectTypeIndication !== void 0) {
    const otiStr = objectTypeIndication.toString(16).padStart(2, "0");
    const aot = audioObjectType ?? 2;
    codecString = `mp4a.${otiStr}.${aot}`;
  } else if (description && description.length >= 2) {
    const aot = description[0] >> 3 & 31;
    codecString = `mp4a.40.${aot > 0 ? aot : 2}`;
  }
  return {
    ...codecString !== void 0 ? { codecString } : {},
    ...description !== void 0 ? { description } : {}
  };
}

// src/validation/isobmff/transformation-matrix.ts
var TransformationMatrix = class {
  /**
   * Derives rotation in degrees (0, 90, 180, 270) from a 9-element 3x3 matrix.
   */
  static deriveRotation(matrix) {
    if (!matrix || matrix.length < 9) return 0;
    const a = (matrix[0] ?? 0) / 65536;
    const b = (matrix[1] ?? 0) / 65536;
    const c = (matrix[3] ?? 0) / 65536;
    const d = (matrix[4] ?? 0) / 65536;
    if (Math.round(a) === 0 && Math.round(b) === 1 && Math.round(c) === -1 && Math.round(d) === 0) {
      return 90;
    }
    if (Math.round(a) === -1 && Math.round(b) === 0 && Math.round(c) === 0 && Math.round(d) === -1) {
      return 180;
    }
    if (Math.round(a) === 0 && Math.round(b) === -1 && Math.round(c) === 1 && Math.round(d) === 0) {
      return 270;
    }
    if (Math.round(a) === 1 && Math.round(b) === 0 && Math.round(c) === 0 && Math.round(d) === 1) {
      return 0;
    }
    const rot = Math.round(Math.atan2(b, a) * (180 / Math.PI));
    return (rot % 360 + 360) % 360;
  }
  /**
   * Generates a canonical 9-element transformation matrix for MP4/QuickTime tkhd atom,
   * including the required translations (tx, ty) to map rotated coordinates into positive screen space.
   *
   * @param rotation - Rotation angle in degrees (0, 90, 180, 270)
   * @param width - Encoded video width (W)
   * @param height - Encoded video height (H)
   */
  static getCanonicalMatrix(rotation, width, height) {
    const normalizedRot = (Math.round(rotation) % 360 + 360) % 360;
    const W = Math.round(width);
    const H = Math.round(height);
    switch (normalizedRot) {
      case 90:
        return [
          0,
          65536,
          0,
          -65536,
          0,
          0,
          H * 65536,
          0,
          1073741824
        ];
      case 180:
        return [
          -65536,
          0,
          0,
          0,
          -65536,
          0,
          W * 65536,
          H * 65536,
          1073741824
        ];
      case 270:
        return [
          0,
          -65536,
          0,
          65536,
          0,
          0,
          0,
          W * 65536,
          1073741824
        ];
      case 0:
      default:
        return [
          65536,
          0,
          0,
          0,
          65536,
          0,
          0,
          0,
          1073741824
        ];
    }
  }
  /**
   * Validates whether a matrix has the canonical rotation and origin translation for a given width and height.
   */
  static isCanonicalMatrix(matrix, expectedRotation, width, height) {
    if (!matrix || matrix.length !== 9) return false;
    const canonical = this.getCanonicalMatrix(expectedRotation, width, height);
    for (let i = 0; i < 9; i++) {
      if (matrix[i] !== canonical[i]) {
        return false;
      }
    }
    return true;
  }
};

// src/validation/isobmff/isobmff-parser.ts
var IsobmffParser = class {
  static INITIAL_WINDOW_BYTES = 1024 * 1024;
  // 1 MB initial header slice
  static async parse(payload, context) {
    context.throwIfCancelled();
    const totalPayloadSize = payload.sizeBytes;
    const initialReadSize = Math.min(this.INITIAL_WINDOW_BYTES, totalPayloadSize);
    let buffer = await payload.readRange(0, initialReadSize);
    let bufferStartOffset = 0;
    const parseErrors = [];
    const rootBoxes = [];
    let majorBrand;
    let minorVersion;
    const compatibleBrands = [];
    let moovHeader;
    let mdatOffset;
    let offset = 0;
    while (offset < totalPayloadSize) {
      context.throwIfCancelled();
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
        totalPayloadSize - offset
      );
      if (error) {
        parseErrors.push(error);
        break;
      }
      if (!header) break;
      rootBoxes.push(header.type);
      if (header.type === "ftyp") {
        const ftypBytes = buffer.subarray(
          currentRelOffset + header.headerSize,
          currentRelOffset + header.totalSize
        );
        if (ftypBytes.length >= 8) {
          majorBrand = BoxReader.readFourCC(ftypBytes, 0);
          minorVersion = BoxReader.readUint32(ftypBytes, 4);
          for (let b = 8; b + 4 <= ftypBytes.length; b += 4) {
            compatibleBrands.push(BoxReader.readFourCC(ftypBytes, b));
          }
        }
      } else if (header.type === "moov") {
        moovHeader = {
          ...header,
          offset
          // absolute offset in file
        };
      } else if (header.type === "mdat" && mdatOffset === void 0) {
        mdatOffset = offset;
      }
      offset += header.totalSize;
      if (moovHeader && mdatOffset !== void 0) {
        break;
      }
    }
    let moovBytes;
    if (moovHeader) {
      if (moovHeader.totalSize > buffer.length) {
        moovBytes = await payload.readRange(
          moovHeader.offset,
          moovHeader.offset + moovHeader.totalSize
        );
      } else {
        moovBytes = await payload.readRange(
          moovHeader.offset,
          moovHeader.offset + moovHeader.totalSize
        );
      }
    } else {
      const tailSize = Math.min(512 * 1024, totalPayloadSize);
      const tailOffset = totalPayloadSize - tailSize;
      const tailBuffer = await payload.readRange(tailOffset, totalPayloadSize);
      let tailPtr = 0;
      while (tailPtr + 8 <= tailBuffer.length) {
        const { header } = BoxReader.parseBoxHeader(
          tailBuffer,
          tailPtr,
          tailSize - tailPtr
        );
        if (header && header.type === "moov") {
          moovHeader = { ...header, offset: tailOffset + tailPtr };
          moovBytes = await payload.readRange(
            moovHeader.offset,
            moovHeader.offset + moovHeader.totalSize
          );
          rootBoxes.push("moov");
          break;
        }
        tailPtr += header ? header.totalSize : 4;
      }
    }
    if (!moovBytes || !moovHeader) {
      return {
        ...majorBrand !== void 0 ? { majorBrand } : {},
        ...minorVersion !== void 0 ? { minorVersion } : {},
        compatibleBrands,
        timescale: 1e3,
        durationTicks: 0,
        durationSeconds: 0,
        isFastStartStreamable: false,
        headerSizeBytes: offset,
        rootBoxes,
        tracks: [],
        parseErrors: [
          ...parseErrors,
          { code: "ERR_CONTAINER_CORRUPT", message: "Missing moov box in ISOBMFF media" }
        ]
      };
    }
    context.throwIfCancelled();
    let timescale = 1e3;
    let durationTicks = 0;
    const tracks = [];
    let moovPtr = moovHeader.headerSize;
    const moovEnd = moovBytes.length;
    while (moovPtr + 8 <= moovEnd) {
      const boxSize = BoxReader.readUint32(moovBytes, moovPtr);
      const boxType = BoxReader.readFourCC(moovBytes, moovPtr + 4);
      if (boxSize < 8 || moovPtr + boxSize > moovEnd) {
        break;
      }
      if (boxType === "mvhd") {
        const mvhdVersion = BoxReader.readUint8(moovBytes, moovPtr + 8);
        if (mvhdVersion === 1) {
          timescale = BoxReader.readUint32(moovBytes, moovPtr + 8 + 20);
          const dur64 = BoxReader.readUint64(moovBytes, moovPtr + 8 + 24);
          durationTicks = Number(dur64);
        } else {
          timescale = BoxReader.readUint32(moovBytes, moovPtr + 8 + 12);
          durationTicks = BoxReader.readUint32(moovBytes, moovPtr + 8 + 16);
        }
      } else if (boxType === "trak") {
        const trackInfo = this.parseTrak(moovBytes, moovPtr, boxSize);
        if (trackInfo) {
          tracks.push(trackInfo);
        }
      }
      moovPtr += boxSize;
    }
    const durationSeconds = timescale > 0 ? durationTicks / timescale : 0;
    const isFastStartStreamable = moovHeader !== void 0 && mdatOffset !== void 0 && moovHeader.offset < mdatOffset;
    const videoTrack = tracks.find((t) => t.handlerType === "vide");
    const audioTrack = tracks.find((t) => t.handlerType === "soun");
    return {
      ...majorBrand !== void 0 ? { majorBrand } : {},
      ...minorVersion !== void 0 ? { minorVersion } : {},
      compatibleBrands,
      timescale,
      durationTicks,
      durationSeconds,
      isFastStartStreamable,
      headerSizeBytes: moovHeader.offset + moovHeader.totalSize,
      rootBoxes,
      ...videoTrack !== void 0 ? { videoTrack } : {},
      ...audioTrack !== void 0 ? { audioTrack } : {},
      tracks,
      parseErrors
    };
  }
  static parseTrak(bytes, trakOffset, trakSize) {
    let trackId = 1;
    let handlerType = "vide";
    let timescale = 1e3;
    let durationTicks = 0;
    let width;
    let height;
    let sampleTable;
    let hasEditList = false;
    let editListInitialOffsetSeconds;
    const editListEntries = [];
    let matrix;
    let rotation;
    let ptr = trakOffset + 8;
    const end = trakOffset + trakSize;
    while (ptr + 8 <= end) {
      const boxSize = BoxReader.readUint32(bytes, ptr);
      const boxType = BoxReader.readFourCC(bytes, ptr + 4);
      if (boxSize < 8 || ptr + boxSize > end) break;
      if (boxType === "tkhd") {
        const tkhdVersion = BoxReader.readUint8(bytes, ptr + 8);
        const matrixOffset = tkhdVersion === 1 ? ptr + 8 + 52 : ptr + 8 + 40;
        if (tkhdVersion === 1) {
          trackId = BoxReader.readUint32(bytes, ptr + 8 + 20);
        } else {
          trackId = BoxReader.readUint32(bytes, ptr + 8 + 12);
        }
        if (matrixOffset + 36 <= ptr + boxSize && matrixOffset + 36 <= bytes.length) {
          const rawMatrix = [];
          for (let i = 0; i < 9; i++) {
            rawMatrix.push(new DataView(bytes.buffer, bytes.byteOffset + matrixOffset + i * 4, 4).getInt32(0, false));
          }
          matrix = rawMatrix;
          rotation = TransformationMatrix.deriveRotation(rawMatrix);
        }
      } else if (boxType === "edts") {
        hasEditList = true;
        let edtsPtr = ptr + 8;
        const edtsEnd = ptr + boxSize;
        while (edtsPtr + 8 <= edtsEnd) {
          const subSize = BoxReader.readUint32(bytes, edtsPtr);
          const subType = BoxReader.readFourCC(bytes, edtsPtr + 4);
          if (subType === "elst" && subSize >= 16) {
            const elstVersion = BoxReader.readUint8(bytes, edtsPtr + 8);
            const entryCount = BoxReader.readUint32(bytes, edtsPtr + 12);
            let elstEntryPtr = edtsPtr + 16;
            for (let i = 0; i < entryCount && elstEntryPtr + (elstVersion === 1 ? 20 : 12) <= edtsPtr + subSize; i++) {
              let segmentDuration = 0;
              let mediaTime = 0;
              let mediaRate = 1;
              if (elstVersion === 1) {
                segmentDuration = Number(BoxReader.readUint64(bytes, elstEntryPtr));
                const mt64 = new DataView(bytes.buffer, bytes.byteOffset + elstEntryPtr + 8, 8).getBigInt64(
                  0,
                  false
                );
                mediaTime = Number(mt64);
                const rateInt = BoxReader.readUint16(bytes, elstEntryPtr + 16);
                mediaRate = rateInt;
                elstEntryPtr += 20;
              } else {
                segmentDuration = BoxReader.readUint32(bytes, elstEntryPtr);
                const mt32 = new DataView(bytes.buffer, bytes.byteOffset + elstEntryPtr + 4, 4).getInt32(
                  0,
                  false
                );
                mediaTime = mt32;
                const rateInt = BoxReader.readUint16(bytes, elstEntryPtr + 8);
                mediaRate = rateInt;
                elstEntryPtr += 12;
              }
              editListEntries.push({ segmentDuration, mediaTime, mediaRate });
            }
            if (editListEntries.length > 0) {
              const firstEntry = editListEntries[0];
              if (firstEntry.mediaTime > 0) {
                editListInitialOffsetSeconds = firstEntry.mediaTime / 1e3;
              }
            }
          }
          if (subSize < 8) break;
          edtsPtr += subSize;
        }
      } else if (boxType === "mdia") {
        let mdiaPtr = ptr + 8;
        const mdiaEnd = ptr + boxSize;
        while (mdiaPtr + 8 <= mdiaEnd) {
          const mdiaSubSize = BoxReader.readUint32(bytes, mdiaPtr);
          const mdiaSubType = BoxReader.readFourCC(bytes, mdiaPtr + 4);
          if (mdiaSubSize < 8 || mdiaPtr + mdiaSubSize > mdiaEnd) break;
          if (mdiaSubType === "mdhd") {
            const mdhdVersion = BoxReader.readUint8(bytes, mdiaPtr + 8);
            if (mdhdVersion === 1) {
              timescale = BoxReader.readUint32(bytes, mdiaPtr + 8 + 20);
              const dur64 = BoxReader.readUint64(bytes, mdiaPtr + 8 + 24);
              durationTicks = Number(dur64);
            } else {
              timescale = BoxReader.readUint32(bytes, mdiaPtr + 8 + 12);
              durationTicks = BoxReader.readUint32(bytes, mdiaPtr + 8 + 16);
            }
          } else if (mdiaSubType === "hdlr") {
            handlerType = BoxReader.readFourCC(bytes, mdiaPtr + 8 + 8);
          } else if (mdiaSubType === "minf") {
            let minfPtr = mdiaPtr + 8;
            const minfEnd = mdiaPtr + mdiaSubSize;
            while (minfPtr + 8 <= minfEnd) {
              const minfSubSize = BoxReader.readUint32(bytes, minfPtr);
              const minfSubType = BoxReader.readFourCC(bytes, minfPtr + 4);
              if (minfSubSize < 8 || minfPtr + minfSubSize > minfEnd) break;
              if (minfSubType === "stbl") {
                sampleTable = SampleTableParser.parseStbl(
                  bytes,
                  minfPtr + 8,
                  minfSubSize - 8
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
    if (!sampleTable) return void 0;
    const durationSeconds = timescale > 0 ? durationTicks / timescale : 0;
    return {
      trackId,
      handlerType,
      timescale,
      durationTicks,
      durationSeconds,
      ...width !== void 0 ? { width } : {},
      ...height !== void 0 ? { height } : {},
      ...sampleTable.codecString !== void 0 ? { codecString: sampleTable.codecString } : {},
      ...sampleTable.description !== void 0 ? { description: sampleTable.description } : {},
      ...sampleTable.nalLengthSize !== void 0 ? { nalLengthSize: sampleTable.nalLengthSize } : {},
      sampleTable,
      ...hasEditList !== void 0 ? { hasEditList } : {},
      ...editListInitialOffsetSeconds !== void 0 ? { editListInitialOffsetSeconds } : {},
      ...editListEntries.length > 0 ? { editList: editListEntries } : {},
      ...matrix !== void 0 ? { matrix } : {},
      ...rotation !== void 0 ? { rotation } : {}
    };
  }
};

// src/adapters/browser-source.adapter.ts
var BrowserBlobPayload = class {
  kind = "blob";
  sizeBytes;
  mimeType;
  blob;
  constructor(blob) {
    this.blob = blob;
    this.sizeBytes = blob.size;
    if (blob.type) {
      this.mimeType = blob.type;
    }
  }
  async readRange(start, end) {
    if (start < 0 || end <= start || start >= this.sizeBytes) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_BYTE_RANGE",
        message: `Invalid byte range [${start}, ${end}) for payload size ${this.sizeBytes}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const clampedEnd = Math.min(end, this.sizeBytes);
    const slice = this.blob.slice(start, clampedEnd);
    const buffer = await slice.arrayBuffer();
    return new Uint8Array(buffer);
  }
};
var BrowserSourceAdapter = class {
  static fromFile(file) {
    return {
      sourceType: "browser_file",
      filename: file.name,
      ...file.type ? { mimeType: file.type } : {},
      sizeBytes: file.size,
      metadata: {
        lastModified: file.lastModified
      },
      payload: new BrowserBlobPayload(file)
    };
  }
  static fromBlob(blob, filename) {
    return {
      sourceType: "blob",
      ...filename !== void 0 ? { filename } : {},
      ...blob.type ? { mimeType: blob.type } : {},
      sizeBytes: blob.size,
      payload: new BrowserBlobPayload(blob)
    };
  }
  static fromUrl(url, mimeType, sizeBytes) {
    return {
      sourceType: "url",
      uri: url,
      ...mimeType !== void 0 ? { mimeType } : {},
      ...sizeBytes !== void 0 ? { sizeBytes } : {}
    };
  }
  static extractBlob(payload) {
    if (!payload) return void 0;
    if (payload instanceof BrowserBlobPayload) {
      return payload.blob;
    }
    if ("blob" in payload && payload.blob instanceof Blob) {
      return payload.blob;
    }
    return void 0;
  }
};

// src/validation/isobmff/sample-index-builder.ts
var SampleIndexBuilder = class {
  static build(tables, options) {
    if (!tables) {
      throw new VmeError({
        category: "VALIDATION",
        code: "ERR_MISSING_SAMPLE_TABLE",
        message: "Sample table metadata is missing",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (!tables.stsc || tables.stsc.length === 0) {
      if (tables.sampleCount > 0 || tables.chunkOffsets && tables.chunkOffsets.length > 0) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_MISSING_SAMPLE_TABLE",
          message: "stsc (sample-to-chunk) table is missing or empty",
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
    if (!tables.chunkOffsets || tables.sampleCount > 0 && tables.chunkOffsets.length === 0) {
      throw new VmeError({
        category: "VALIDATION",
        code: "ERR_MISSING_SAMPLE_TABLE",
        message: "stco/co64 (chunk offset) table is missing or empty",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const totalChunks = tables.chunkOffsets ? tables.chunkOffsets.length : 0;
    const expectedSampleCount = tables.sampleCount;
    if (expectedSampleCount === 0 && totalChunks === 0) {
      return {
        entries: [],
        totalSamples: 0,
        totalSizeBytes: 0
      };
    }
    const stsc = tables.stsc;
    if (!stsc || stsc.length === 0) {
      throw new VmeError({
        category: "VALIDATION",
        code: "ERR_MISSING_SAMPLE_TABLE",
        message: "stsc table missing for non-empty sample set",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (stsc[0].firstChunk !== 1) {
      throw new VmeError({
        category: "VALIDATION",
        code: "ERR_INVALID_SAMPLE_TABLE",
        message: `Invalid stsc: first entry must start at first_chunk = 1, got ${stsc[0].firstChunk}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    for (let i = 0; i < stsc.length; i++) {
      const entry = stsc[i];
      if (entry.firstChunk < 1) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_INVALID_SAMPLE_TABLE",
          message: `Invalid stsc: first_chunk must be >= 1, got ${entry.firstChunk} at entry ${i}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (entry.samplesPerChunk < 0) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_INVALID_SAMPLE_TABLE",
          message: `Invalid stsc: samples_per_chunk must be >= 0, got ${entry.samplesPerChunk} at entry ${i}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (i > 0) {
        const prev = stsc[i - 1];
        if (entry.firstChunk <= prev.firstChunk) {
          throw new VmeError({
            category: "VALIDATION",
            code: "ERR_INVALID_SAMPLE_TABLE",
            message: `Invalid stsc: first_chunk must be strictly increasing. Entry ${i} first_chunk (${entry.firstChunk}) <= Entry ${i - 1} first_chunk (${prev.firstChunk})`,
            isRetryable: false,
            hasFallback: false,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
      }
      if (entry.firstChunk > totalChunks + 1) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_INVALID_SAMPLE_TABLE",
          message: `Invalid stsc: first_chunk (${entry.firstChunk}) exceeds total chunk count (${totalChunks})`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
    if (tables.sampleSizeConstant === 0) {
      if (!tables.sampleSizes || tables.sampleSizes.length !== expectedSampleCount) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_INVALID_SAMPLE_TABLE",
          message: `Invalid stsz: per-sample sizes count (${tables.sampleSizes?.length ?? 0}) does not match expected sample count (${expectedSampleCount})`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
    let stscIndex = 0;
    let calculatedSampleCount = 0;
    const samplesPerChunk = new Array(totalChunks);
    for (let chunkIdx = 1; chunkIdx <= totalChunks; chunkIdx++) {
      while (stscIndex + 1 < stsc.length && stsc[stscIndex + 1].firstChunk <= chunkIdx) {
        stscIndex++;
      }
      const countInChunk = stsc[stscIndex].samplesPerChunk;
      samplesPerChunk[chunkIdx - 1] = countInChunk;
      calculatedSampleCount += countInChunk;
    }
    if (calculatedSampleCount !== expectedSampleCount) {
      throw new VmeError({
        category: "VALIDATION",
        code: "ERR_INVALID_SAMPLE_TABLE",
        message: `Sample count mismatch: stsc/chunk mapping produces ${calculatedSampleCount} samples, but stsz specifies ${expectedSampleCount} samples`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const entries = [];
    let currentSampleIndex = 0;
    let totalSizeBytes = 0;
    for (let c = 0; c < totalChunks; c++) {
      const chunkOffset = tables.chunkOffsets[c];
      if (chunkOffset < 0 || !Number.isFinite(chunkOffset)) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_INVALID_SAMPLE_OFFSET",
          message: `Invalid chunk offset at chunk index ${c}: ${chunkOffset}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (chunkOffset > Number.MAX_SAFE_INTEGER) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_INVALID_SAMPLE_OFFSET",
          message: `Chunk offset at chunk index ${c} (${chunkOffset}) exceeds Number.MAX_SAFE_INTEGER`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (options?.sourceSize !== void 0 && chunkOffset > options.sourceSize) {
        throw new VmeError({
          category: "VALIDATION",
          code: "ERR_INVALID_SAMPLE_OFFSET",
          message: `Chunk offset at chunk ${c} (${chunkOffset}) exceeds source size (${options.sourceSize})`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const numSamplesInChunk = samplesPerChunk[c];
      let currentSampleOffset = chunkOffset;
      for (let s = 0; s < numSamplesInChunk; s++) {
        const sampleIdx = currentSampleIndex;
        const sampleSize = tables.sampleSizeConstant > 0 ? tables.sampleSizeConstant : tables.sampleSizes[sampleIdx];
        if (sampleSize < 0 || !Number.isFinite(sampleSize)) {
          throw new VmeError({
            category: "VALIDATION",
            code: "ERR_INVALID_SAMPLE_SIZE",
            message: `Invalid sample size at sample index ${sampleIdx}: ${sampleSize}`,
            isRetryable: false,
            hasFallback: false,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
        if (sampleSize > Number.MAX_SAFE_INTEGER) {
          throw new VmeError({
            category: "VALIDATION",
            code: "ERR_INVALID_SAMPLE_SIZE",
            message: `Sample size at sample index ${sampleIdx} (${sampleSize}) exceeds Number.MAX_SAFE_INTEGER`,
            isRetryable: false,
            hasFallback: false,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
        if (currentSampleOffset + sampleSize > Number.MAX_SAFE_INTEGER) {
          throw new VmeError({
            category: "VALIDATION",
            code: "ERR_INVALID_SAMPLE_OFFSET",
            message: `Sample ${sampleIdx} end boundary exceeds Number.MAX_SAFE_INTEGER`,
            isRetryable: false,
            hasFallback: false,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
        if (options?.sourceSize !== void 0) {
          if (currentSampleOffset < 0 || currentSampleOffset > options.sourceSize) {
            throw new VmeError({
              category: "VALIDATION",
              code: "ERR_INVALID_SAMPLE_OFFSET",
              message: `Sample ${sampleIdx} offset (${currentSampleOffset}) out of source bounds (sourceSize: ${options.sourceSize})`,
              isRetryable: false,
              hasFallback: false,
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            });
          }
          if (currentSampleOffset + sampleSize > options.sourceSize) {
            throw new VmeError({
              category: "VALIDATION",
              code: "ERR_INVALID_SAMPLE_SIZE",
              message: `Sample ${sampleIdx} end boundary (${currentSampleOffset + sampleSize}) exceeds source size (${options.sourceSize})`,
              isRetryable: false,
              hasFallback: false,
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            });
          }
        }
        entries.push({
          sampleIndex: sampleIdx,
          chunkIndex: c,
          offset: currentSampleOffset,
          size: sampleSize
        });
        currentSampleOffset += sampleSize;
        totalSizeBytes += sampleSize;
        currentSampleIndex++;
      }
    }
    return {
      entries,
      totalSamples: entries.length,
      totalSizeBytes
    };
  }
};

// src/adapters/browser/demux/aac-sample-adapter.ts
var AacSampleAdapter = class {
  static AAC_CODEC_PREFIXES = ["mp4a.40.", "mp4a.66", "mp4a.67", "mp4a.68", "mp4a"];
  /**
   * Checks whether the codec identifier corresponds to an AAC audio format.
   */
  static isAacCodec(codec) {
    if (!codec || typeof codec !== "string") return false;
    const lower = codec.toLowerCase().trim();
    if (lower === "mp4a" || lower === "aac" || lower === "audio/aac" || lower === "audio/mp4") {
      return true;
    }
    return this.AAC_CODEC_PREFIXES.some((prefix) => lower.startsWith(prefix));
  }
  /**
   * Normalizes an AAC codec identifier into standard RFC 6381 format (e.g. mp4a.40.2).
   */
  static normalizeCodecString(rawCodec, description) {
    if (description && description.length >= 2) {
      const audioObjectType = description[0] >> 3 & 31;
      const aot = audioObjectType > 0 ? audioObjectType : 2;
      return `mp4a.40.${aot}`;
    }
    if (rawCodec && rawCodec.toLowerCase().startsWith("mp4a.40.")) {
      return rawCodec.toLowerCase();
    }
    return "mp4a.40.2";
  }
  /**
   * Builds an AudioDecoderConfig conforming to WebCodecs specifications.
   */
  static createDecoderConfig(options) {
    const rawCodec = options.codec ?? "mp4a.40.2";
    if (!this.isAacCodec(rawCodec)) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_CODEC_UNSUPPORTED",
        message: `Unsupported audio codec: '${rawCodec}'. Only AAC audio is supported in VME-1E.3.`,
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const codec = this.normalizeCodecString(rawCodec, options.description);
    const sampleRate = options.sampleRate !== void 0 && options.sampleRate > 0 ? options.sampleRate : 44100;
    const numberOfChannels = options.numberOfChannels !== void 0 && options.numberOfChannels > 0 ? options.numberOfChannels : 2;
    return {
      codec,
      sampleRate,
      numberOfChannels,
      ...options.description && options.description.length > 0 ? { description: options.description } : {}
    };
  }
  /**
   * Synthesizes an AudioSpecificConfig (2 bytes) for standard AAC-LC from sample rate and channel count.
   */
  static synthesizeAudioSpecificConfig(sampleRate, channelCount) {
    const samplingFreqMap = {
      96e3: 0,
      88200: 1,
      64e3: 2,
      48e3: 3,
      44100: 4,
      32e3: 5,
      24e3: 6,
      22050: 7,
      16e3: 8,
      12e3: 9,
      11025: 10,
      8e3: 11,
      7350: 12
    };
    const audioObjectType = 2;
    const samplingFreqIndex = samplingFreqMap[sampleRate] ?? 4;
    const channels = Math.min(Math.max(channelCount, 1), 7);
    const byte0 = audioObjectType << 3 | samplingFreqIndex >> 1 & 7;
    const byte1 = (samplingFreqIndex & 1) << 7 | channels << 3;
    return new Uint8Array([byte0, byte1]);
  }
};

// src/adapters/browser/demux/audio-sample-reader.ts
var AudioSampleReader = class {
  payload;
  sampleIndex;
  constructor(options) {
    if (!options.payload || typeof options.payload.readRange !== "function") {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_MEDIA_SOURCE",
        message: "AudioSampleReader requires a valid ByteReadablePayload source",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (!options.sampleIndex || !Array.isArray(options.sampleIndex.entries)) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_CONTAINER_PARSE_FAILED",
        message: "AudioSampleReader requires a valid SampleIndex",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    this.payload = options.payload;
    this.sampleIndex = options.sampleIndex;
  }
  get totalSamples() {
    return this.sampleIndex.totalSamples;
  }
  get totalSizeBytes() {
    return this.sampleIndex.totalSizeBytes;
  }
  get entries() {
    return this.sampleIndex.entries;
  }
  /**
   * Reads the exact encoded audio sample bytes for the specified 0-based sample index.
   */
  async readSample(sampleIndexNumber) {
    if (!Number.isInteger(sampleIndexNumber) || sampleIndexNumber < 0 || sampleIndexNumber >= this.sampleIndex.entries.length) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_SAMPLE_INDEX",
        message: `Requested audio sample index ${sampleIndexNumber} is out of bounds (total samples: ${this.sampleIndex.entries.length})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const entry = this.sampleIndex.entries[sampleIndexNumber];
    return this.readSampleEntry(entry);
  }
  /**
   * Reads the exact byte slice corresponding to a SampleIndexEntry.
   */
  async readSampleEntry(entry) {
    const { offset, size, sampleIndex } = entry;
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_SAMPLE_OFFSET",
        message: `Invalid audio sample offset ${offset} for sample index ${sampleIndex}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (!Number.isSafeInteger(size) || size <= 0) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_SAMPLE_SIZE",
        message: `Invalid audio sample size ${size} for sample index ${sampleIndex}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const end = offset + size;
    if (!Number.isSafeInteger(end)) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_SAMPLE_RANGE_OVERFLOW",
        message: `Audio sample range [${offset}, ${end}) exceeds safe integer limits for sample ${sampleIndex}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const sampleBuffer = await this.payload.readRange(offset, end);
    if (sampleBuffer.byteLength < size) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_SAMPLE_TRUNCATED",
        message: `Audio sample ${sampleIndex} was truncated: expected ${size} bytes but received ${sampleBuffer.byteLength} bytes from source`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    return sampleBuffer.byteLength === size ? sampleBuffer : sampleBuffer.subarray(0, size);
  }
};

// src/adapters/browser/demux/avc-sample-adapter.ts
var AvcSampleAdapter = class {
  /**
   * Checks whether the given codec string represents an H.264/AVC format.
   */
  static isAvcCodec(codec) {
    if (!codec) return false;
    const lower = codec.toLowerCase();
    return lower.startsWith("avc1") || lower.startsWith("avc3") || lower === "h264" || lower === "video/h264";
  }
  /**
   * Normalizes codec string to standard WebCodecs AVC format (e.g. avc1.42E01E).
   */
  static normalizeCodecString(codec, description) {
    if (!codec) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_CODEC_UNSUPPORTED",
        message: "Missing or empty video codec",
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (!this.isAvcCodec(codec)) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_CODEC_UNSUPPORTED",
        message: `Unsupported video codec: ${codec}. VME-1E.2 requires H.264/AVC.`,
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (description && description.byteLength >= 4) {
      const profile = description[1];
      const compat = description[2];
      const level = description[3];
      const pStr = profile.toString(16).padStart(2, "0");
      const cStr = compat.toString(16).padStart(2, "0");
      const lStr = level.toString(16).padStart(2, "0");
      return `avc1.${pStr}${cStr}${lStr}`;
    }
    if (codec.toLowerCase() === "h264") {
      return "avc1.42E01E";
    }
    return codec;
  }
  /**
   * Creates a WebCodecs-compatible VideoDecoderConfig object from parsed VideoTrackInfo.
   */
  static createDecoderConfig(trackInfo) {
    if (!trackInfo) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_DECODER_INIT_FAILED",
        message: "VideoTrackInfo is required to build VideoDecoderConfig",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (!this.isAvcCodec(trackInfo.codec)) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_CODEC_UNSUPPORTED",
        message: `Codec ${trackInfo.codec} is not a supported AVC codec`,
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (trackInfo.codedWidth <= 0 || trackInfo.codedHeight <= 0) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_DECODER_INIT_FAILED",
        message: `Invalid video dimensions: ${trackInfo.codedWidth}x${trackInfo.codedHeight}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const codec = this.normalizeCodecString(trackInfo.codec, trackInfo.description);
    return {
      codec,
      codedWidth: trackInfo.codedWidth,
      codedHeight: trackInfo.codedHeight,
      hardwareAcceleration: "prefer-hardware",
      ...trackInfo.description ? { description: trackInfo.description } : {}
    };
  }
  /**
   * Validates and prepares an encoded AVC sample for WebCodecs VideoDecoder.
   * If sample is in Annex B format (start codes), converts to AVCC (length-prefixed).
   * If sample is already in AVCC format, verifies NAL unit boundaries.
   */
  static prepareSample(sampleData, nalLengthSize = 4) {
    if (!sampleData || sampleData.byteLength === 0) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_SAMPLE_SIZE",
        message: "Cannot prepare empty or undefined AVC sample",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (nalLengthSize < 1 || nalLengthSize > 4) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_SAMPLE_FORMAT",
        message: `Invalid NAL length size: ${nalLengthSize} (must be 1, 2, or 4)`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (this.isAvccValid(sampleData, nalLengthSize)) {
      return sampleData;
    }
    const isAnnexB = this.isAnnexB(sampleData);
    if (isAnnexB) {
      return this.convertAnnexBToAvcc(sampleData, nalLengthSize);
    }
    this.validateAvccSample(sampleData, nalLengthSize);
    return sampleData;
  }
  static isAvccValid(bytes, nalLengthSize) {
    if (bytes.length < nalLengthSize) return false;
    let offset = 0;
    const len = bytes.length;
    while (offset < len) {
      if (offset + nalLengthSize > len) return false;
      let nalSize = 0;
      for (let i = 0; i < nalLengthSize; i++) {
        nalSize = nalSize << 8 | bytes[offset + i];
      }
      if (nalSize <= 0 || offset + nalLengthSize + nalSize > len) return false;
      offset += nalLengthSize + nalSize;
    }
    return offset === len;
  }
  static isAnnexB(bytes) {
    if (bytes.length < 4) return false;
    if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1) return true;
    if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 1) return true;
    return false;
  }
  static validateAvccSample(bytes, nalLengthSize) {
    let offset = 0;
    const len = bytes.length;
    while (offset < len) {
      if (offset + nalLengthSize > len) {
        throw new VmeError({
          category: "PROCESSING",
          code: "ERR_INVALID_SAMPLE_FORMAT",
          message: `AVCC sample truncated: offset ${offset} + header ${nalLengthSize} exceeds sample size ${len}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      let nalSize = 0;
      for (let i = 0; i < nalLengthSize; i++) {
        nalSize = nalSize << 8 | bytes[offset + i];
      }
      offset += nalLengthSize;
      if (nalSize < 0 || offset + nalSize > len) {
        throw new VmeError({
          category: "PROCESSING",
          code: "ERR_INVALID_SAMPLE_FORMAT",
          message: `AVCC NAL size ${nalSize} at offset ${offset} exceeds sample size ${len}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      offset += nalSize;
    }
  }
  static convertAnnexBToAvcc(bytes, nalLengthSize) {
    const nalUnits = [];
    let i = 0;
    while (i < bytes.length) {
      let startCodeLen = 0;
      if (i + 3 <= bytes.length && bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) {
        startCodeLen = 3;
      } else if (i + 4 <= bytes.length && bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 0 && bytes[i + 3] === 1) {
        startCodeLen = 4;
      }
      if (startCodeLen > 0) {
        const nalStart = i + startCodeLen;
        if (nalUnits.length > 0) {
          nalUnits[nalUnits.length - 1].end = i;
        }
        nalUnits.push({ start: nalStart, end: bytes.length });
        i += startCodeLen;
      } else {
        i++;
      }
    }
    if (nalUnits.length === 0) {
      return bytes;
    }
    let totalAvccSize = 0;
    for (const unit of nalUnits) {
      const unitSize = unit.end - unit.start;
      if (unitSize > 0) {
        totalAvccSize += nalLengthSize + unitSize;
      }
    }
    const result = new Uint8Array(totalAvccSize);
    let outOffset = 0;
    for (const unit of nalUnits) {
      const unitSize = unit.end - unit.start;
      if (unitSize <= 0) continue;
      if (nalLengthSize === 4) {
        result[outOffset] = unitSize >>> 24 & 255;
        result[outOffset + 1] = unitSize >>> 16 & 255;
        result[outOffset + 2] = unitSize >>> 8 & 255;
        result[outOffset + 3] = unitSize & 255;
      } else if (nalLengthSize === 2) {
        result[outOffset] = unitSize >>> 8 & 255;
        result[outOffset + 1] = unitSize & 255;
      } else if (nalLengthSize === 1) {
        result[outOffset] = unitSize & 255;
      }
      outOffset += nalLengthSize;
      result.set(bytes.subarray(unit.start, unit.end), outOffset);
      outOffset += unitSize;
    }
    return result;
  }
};

// src/adapters/browser/demux/track-timing-resolver.ts
var TrackTimingResolver = class _TrackTimingResolver {
  timescale;
  totalSamples;
  movieTimescale;
  sttsRuns;
  sttsPrefixCount;
  sttsPrefixTicks;
  cttsRuns;
  cttsPrefixCount;
  elstRuns;
  keyframeSet;
  editListDelayTicks;
  editListMediaStartTicks;
  constructor(options) {
    if (!Number.isSafeInteger(options.timescale) || options.timescale <= 0) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_TIMESCALE",
        message: `Invalid track timescale: ${options.timescale}. Timescale must be a positive integer.`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    this.timescale = options.timescale;
    this.totalSamples = Math.max(0, options.totalSamples);
    this.movieTimescale = options.movieTimescale !== void 0 && options.movieTimescale > 0 ? options.movieTimescale : 1e3;
    this.sttsRuns = options.stts ?? [];
    this.cttsRuns = options.ctts ?? [];
    this.elstRuns = options.elst ?? [];
    if (options.keyframeIndices && options.keyframeIndices.length > 0) {
      this.keyframeSet = new Set(options.keyframeIndices);
    }
    this.sttsPrefixCount = [0];
    this.sttsPrefixTicks = [0];
    let totalSttsSamples = 0;
    let accumulatedDts = 0;
    for (const run of this.sttsRuns) {
      if (run.sampleCount <= 0 || run.sampleDelta < 0) {
        throw new VmeError({
          category: "PROCESSING",
          code: "ERR_INVALID_STTS_TABLE",
          message: `Invalid stts entry: sampleCount=${run.sampleCount}, sampleDelta=${run.sampleDelta}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      totalSttsSamples += run.sampleCount;
      accumulatedDts += run.sampleCount * run.sampleDelta;
      this.sttsPrefixCount.push(totalSttsSamples);
      this.sttsPrefixTicks.push(accumulatedDts);
    }
    this.cttsPrefixCount = [0];
    let totalCttsSamples = 0;
    for (const run of this.cttsRuns) {
      totalCttsSamples += run.sampleCount;
      this.cttsPrefixCount.push(totalCttsSamples);
    }
    let delayTicks = 0;
    let startTicks = 0;
    if (this.elstRuns.length > 0) {
      const firstEdit = this.elstRuns[0];
      if (firstEdit.mediaTime === -1) {
        delayTicks = Math.round(
          firstEdit.segmentDuration / this.movieTimescale * this.timescale
        );
        if (this.elstRuns.length > 1) {
          const secondEdit = this.elstRuns[1];
          if (secondEdit.mediaTime > 0) {
            startTicks = secondEdit.mediaTime;
          }
        }
      } else if (firstEdit.mediaTime > 0) {
        startTicks = firstEdit.mediaTime;
      }
    }
    this.editListDelayTicks = delayTicks;
    this.editListMediaStartTicks = startTicks;
  }
  /**
   * Resolves exact timing for sample index (0-based).
   */
  resolveSampleTiming(sampleIndex) {
    if (!Number.isInteger(sampleIndex) || sampleIndex < 0 || sampleIndex >= this.totalSamples) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_SAMPLE_INDEX",
        message: `Sample index ${sampleIndex} is out of bounds [0, ${this.totalSamples})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    let dtsTicks = 0;
    let durationTicks = 1;
    if (this.sttsRuns.length > 0) {
      const runIdx = this.findRunIndex(sampleIndex, this.sttsPrefixCount);
      const run = this.sttsRuns[runIdx];
      const baseSample = this.sttsPrefixCount[runIdx];
      const baseTicks = this.sttsPrefixTicks[runIdx];
      const offsetInRun = sampleIndex - baseSample;
      dtsTicks = baseTicks + offsetInRun * run.sampleDelta;
      durationTicks = run.sampleDelta;
    } else {
      durationTicks = Math.round(this.timescale / 30);
      dtsTicks = sampleIndex * durationTicks;
    }
    let ptsTicks = dtsTicks;
    if (this.cttsRuns.length > 0) {
      const runIdx = this.findRunIndex(sampleIndex, this.cttsPrefixCount);
      if (runIdx < this.cttsRuns.length) {
        const run = this.cttsRuns[runIdx];
        ptsTicks = dtsTicks + run.sampleOffset;
      }
    }
    ptsTicks = ptsTicks - this.editListMediaStartTicks + this.editListDelayTicks;
    const dtsUs = _TrackTimingResolver.ticksToMicroseconds(dtsTicks, this.timescale);
    const ptsUs = _TrackTimingResolver.ticksToMicroseconds(ptsTicks, this.timescale);
    const durationUs = _TrackTimingResolver.ticksToMicroseconds(durationTicks, this.timescale);
    const sampleNumber = sampleIndex + 1;
    const isKeyframe = this.keyframeSet ? this.keyframeSet.has(sampleNumber) : true;
    return {
      sampleIndex,
      dtsTicks,
      ptsTicks,
      durationTicks,
      dtsUs,
      ptsUs,
      durationUs,
      isKeyframe
    };
  }
  /**
   * Converts timescale ticks to integer microseconds without cumulative drift.
   */
  static ticksToMicroseconds(ticks, timescale) {
    if (timescale <= 0) return 0;
    return Math.round(ticks * 1e6 / timescale);
  }
  /**
   * Converts microseconds to timescale ticks.
   */
  static microsecondsToTicks(microseconds, timescale) {
    if (timescale <= 0) return 0;
    return Math.round(microseconds * timescale / 1e6);
  }
  /**
   * Finds the run index corresponding to a sample index via binary search.
   */
  findRunIndex(sampleIndex, prefixCount) {
    let low = 0;
    let high = prefixCount.length - 2;
    while (low <= high) {
      const mid = low + high >> 1;
      const start = prefixCount[mid];
      const end = prefixCount[mid + 1];
      if (sampleIndex >= start && sampleIndex < end) {
        return mid;
      }
      if (sampleIndex < start) {
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
    return Math.max(0, prefixCount.length - 2);
  }
};
var MediaTimeline = class {
  /**
   * Normalizes video and audio track presentation timing against a common presentation timeline.
   */
  static calculatePresentationAlignment(videoResolver, audioResolver) {
    const videoStartUs = videoResolver.totalSamples > 0 ? videoResolver.resolveSampleTiming(0).ptsUs : 0;
    const audioStartUs = audioResolver && audioResolver.totalSamples > 0 ? audioResolver.resolveSampleTiming(0).ptsUs : videoStartUs;
    const trackLeadUs = audioStartUs - videoStartUs;
    return {
      videoStartUs,
      audioStartUs,
      trackLeadUs
    };
  }
};

// src/adapters/browser/demux/video-sample-reader.ts
var VideoSampleReader = class {
  payload;
  sampleIndex;
  constructor(options) {
    if (!options.payload) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_MEDIA_SOURCE",
        message: "VideoSampleReader requires a valid ByteReadablePayload",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (!options.sampleIndex) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_MISSING_SAMPLE_TABLE",
        message: "VideoSampleReader requires a valid SampleIndex",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    this.payload = options.payload;
    this.sampleIndex = options.sampleIndex;
  }
  get totalSamples() {
    return this.sampleIndex.totalSamples;
  }
  get totalSizeBytes() {
    return this.sampleIndex.totalSizeBytes;
  }
  get entries() {
    return this.sampleIndex.entries;
  }
  getEntry(sampleIdx) {
    if (!Number.isInteger(sampleIdx) || sampleIdx < 0 || sampleIdx >= this.sampleIndex.entries.length) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_SAMPLE_INDEX",
        message: `Sample index ${sampleIdx} is out of bounds [0, ${this.sampleIndex.entries.length})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    return this.sampleIndex.entries[sampleIdx];
  }
  async readSample(sampleIdx) {
    const entry = this.getEntry(sampleIdx);
    return this.readSampleEntry(entry);
  }
  async readSampleEntry(entry) {
    if (!entry) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_SAMPLE_INDEX",
        message: "SampleIndexEntry is undefined",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (entry.offset < 0 || !Number.isFinite(entry.offset) || entry.offset > Number.MAX_SAFE_INTEGER) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_SAMPLE_OFFSET",
        message: `Invalid sample offset: ${entry.offset}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (entry.size <= 0 || !Number.isFinite(entry.size) || entry.size > Number.MAX_SAFE_INTEGER) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_SAMPLE_SIZE",
        message: `Invalid sample size: ${entry.size}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const endOffset = entry.offset + entry.size;
    if (endOffset > Number.MAX_SAFE_INTEGER) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_SAMPLE_OFFSET",
        message: `Sample range [${entry.offset}, ${endOffset}) exceeds Number.MAX_SAFE_INTEGER`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    let bytes;
    try {
      bytes = await this.payload.readRange(entry.offset, endOffset);
    } catch (err) {
      if (err instanceof VmeError) throw err;
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_SAMPLE_RANGE",
        message: `Failed to read sample range [${entry.offset}, ${endOffset}): ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        cause: err instanceof Error ? err.stack ?? err.message : String(err),
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (bytes.byteLength !== entry.size) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_SAMPLE_TRUNCATED",
        message: `Sample ${entry.sampleIndex} truncated: expected ${entry.size} bytes, got ${bytes.byteLength} bytes from range [${entry.offset}, ${endOffset})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    return bytes;
  }
};

// src/adapters/browser/webcodecs/frame-lifecycle.ts
var VideoFrameLifecycleManager = class {
  trackedFrames = /* @__PURE__ */ new Set();
  track(frame) {
    this.trackedFrames.add(frame);
    return frame;
  }
  release(frame) {
    if (this.trackedFrames.has(frame)) {
      this.trackedFrames.delete(frame);
      try {
        frame.close();
      } catch {
      }
    }
  }
  untrack(frame) {
    this.trackedFrames.delete(frame);
  }
  transfer(frame) {
    this.trackedFrames.delete(frame);
    return frame;
  }
  closeAll() {
    for (const frame of this.trackedFrames) {
      try {
        frame.close();
      } catch {
      }
    }
    this.trackedFrames.clear();
  }
  get activeFrameCount() {
    return Math.max(0, this.trackedFrames.size);
  }
};

// src/orientation/video-orientation.ts
var VideoOrientationAuthority = class {
  /**
   * Safely normalizes arbitrary numeric angle inputs into canonical VideoOrientation (0, 90, 180, 270).
   * Handles negative degrees, angles >= 360, undefined, or floating point rounding.
   */
  static normalize(degrees) {
    if (degrees === void 0 || degrees === null || Number.isNaN(degrees)) {
      return 0;
    }
    const rounded = Math.round(degrees);
    const normalized = (rounded % 360 + 360) % 360;
    if (normalized >= 45 && normalized < 135) {
      return 90;
    }
    if (normalized >= 135 && normalized < 225) {
      return 180;
    }
    if (normalized >= 225 && normalized < 315) {
      return 270;
    }
    return 0;
  }
  /**
   * Determines whether the given orientation rotates coordinates by 90° or 270°,
   * requiring width and height to swap between coded and display coordinate systems.
   */
  static requiresGeometrySwap(orientation) {
    return orientation === 90 || orientation === 270;
  }
  /**
   * Converts coded dimensions (raw bitstream storage geometry) into visual display dimensions
   * by applying the source orientation.
   */
  static getDisplayDimensions(codedWidth, codedHeight, orientation) {
    const W = Math.round(codedWidth);
    const H = Math.round(codedHeight);
    if (this.requiresGeometrySwap(orientation)) {
      return { width: H, height: W };
    }
    return { width: W, height: H };
  }
  /**
   * Converts visual display dimensions back into coded dimensions for a given orientation.
   */
  static getCodedDimensions(displayWidth, displayHeight, orientation) {
    const W = Math.round(displayWidth);
    const H = Math.round(displayHeight);
    if (this.requiresGeometrySwap(orientation)) {
      return { width: H, height: W };
    }
    return { width: W, height: H };
  }
  /**
   * Applies the exact 2D canvas coordinate transformation (translate + rotate) to physically rotate
   * decoded raw landscape/portrait video pixels into the upright visual display coordinate system.
   *
   * Coordinate mapping:
   * - 0°: Identity (no transform)
   * - 90° CW: Translate right by targetWidth, rotate +90° CW.
   * - 180°: Translate right by targetWidth and down by targetHeight, rotate +180°.
   * - 270° CW (90° CCW): Translate down by targetHeight, rotate +270° CW (-90° CCW).
   *
   * @param ctx - Canvas 2D or OffscreenCanvas 2D context
   * @param targetWidth - Upright target canvas width (W_target)
   * @param targetHeight - Upright target canvas height (H_target)
   * @param orientation - Source orientation angle (0, 90, 180, 270)
   */
  static applyCanvasTransform(ctx, targetWidth, targetHeight, orientation) {
    const W = Math.round(targetWidth);
    const H = Math.round(targetHeight);
    switch (orientation) {
      case 90:
        ctx.translate(W, 0);
        ctx.rotate(90 * Math.PI / 180);
        break;
      case 180:
        ctx.translate(W, H);
        ctx.rotate(180 * Math.PI / 180);
        break;
      case 270:
        ctx.translate(0, H);
        ctx.rotate(270 * Math.PI / 180);
        break;
    }
  }
  /**
   * Computes the 2D point transformation for automated testing / coordinate verification.
   * Maps a point (x, y) on a source image of size (sourceWidth, sourceHeight) to the resulting
   * coordinates on a target canvas of size (targetWidth, targetHeight).
   */
  static transformPoint(x, y, sourceWidth, sourceHeight, targetWidth, targetHeight, orientation) {
    const scaleX = this.requiresGeometrySwap(orientation) ? targetHeight / sourceWidth : targetWidth / sourceWidth;
    const scaleY = this.requiresGeometrySwap(orientation) ? targetWidth / sourceHeight : targetHeight / sourceHeight;
    const sx = x * scaleX;
    const sy = y * scaleY;
    switch (orientation) {
      case 90:
        return {
          x: Math.round(targetWidth - sy),
          y: Math.round(sx)
        };
      case 180:
        return {
          x: Math.round(targetWidth - sx),
          y: Math.round(targetHeight - sy)
        };
      case 270:
        return {
          x: Math.round(sy),
          y: Math.round(targetHeight - sx)
        };
      case 0:
      default:
        return {
          x: Math.round(sx),
          y: Math.round(sy)
        };
    }
  }
};

// src/adapters/browser/frame/video-frame-processor.ts
var VideoFrameProcessor = class {
  frameManager = new VideoFrameLifecycleManager();
  lastKeptPtsUs = -1;
  cachedCanvas = null;
  cachedCtx = null;
  processFrame(frame, options) {
    const ptsUs = frame.timestamp ?? 0;
    if (options.fpsAction === "reduce" && options.targetFps && options.targetFps > 0) {
      const frameIntervalUs = Math.round(1e6 / options.targetFps);
      if (this.lastKeptPtsUs >= 0 && ptsUs - this.lastKeptPtsUs < frameIntervalUs * 0.9) {
        this.frameManager.release(frame);
        return { frame, ptsUs, isKept: false };
      }
    }
    this.lastKeptPtsUs = ptsUs;
    const orientation = VideoOrientationAuthority.normalize(options.orientation);
    const sourceWidth = frame.displayWidth ?? frame.codedWidth ?? 1920;
    const sourceHeight = frame.displayHeight ?? frame.codedHeight ?? 1080;
    const displayDims = VideoOrientationAuthority.getDisplayDimensions(
      sourceWidth,
      sourceHeight,
      orientation
    );
    const { width: targetWidth, height: targetHeight } = this.calculateOutputDimensions(
      displayDims.width,
      displayDims.height,
      options.targetResolution,
      options.allowUpscaling ?? false
    );
    if (orientation === 0 && displayDims.width === targetWidth && displayDims.height === targetHeight) {
      return { frame, ptsUs, isKept: true };
    }
    const VideoFrameRef = globalThis.VideoFrame;
    if (VideoFrameRef && typeof OffscreenCanvas !== "undefined") {
      try {
        if (!this.cachedCanvas) {
          this.cachedCanvas = new OffscreenCanvas(targetWidth, targetHeight);
          this.cachedCtx = this.cachedCanvas.getContext("2d");
        } else {
          if (this.cachedCanvas.width !== targetWidth || this.cachedCanvas.height !== targetHeight) {
            this.cachedCanvas.width = targetWidth;
            this.cachedCanvas.height = targetHeight;
          }
        }
        const ctx = this.cachedCtx;
        if (ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          VideoOrientationAuthority.applyCanvasTransform(ctx, targetWidth, targetHeight, orientation);
          const drawWidth = VideoOrientationAuthority.requiresGeometrySwap(orientation) ? targetHeight : targetWidth;
          const drawHeight = VideoOrientationAuthority.requiresGeometrySwap(orientation) ? targetWidth : targetHeight;
          ctx.drawImage(frame, 0, 0, drawWidth, drawHeight);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          const processed = new VideoFrameRef(this.cachedCanvas, { timestamp: ptsUs });
          try {
            frame.close();
          } catch {
          }
          return { frame: processed, ptsUs, isKept: true };
        }
      } catch (err) {
        throw new VmeError({
          category: "PROCESSING",
          code: "ERR_RESOLUTION_PROCESSING_FAILED",
          message: `Resolution scaling failed: ${err instanceof Error ? err.message : String(err)}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
    return { frame, ptsUs, isKept: true };
  }
  calculateOutputDimensions(sourceWidth, sourceHeight, targetRes, allowUpscaling = false) {
    if (!targetRes) {
      const width2 = Math.round(sourceWidth / 2) * 2;
      const height2 = Math.round(sourceHeight / 2) * 2;
      return { width: width2, height: height2 };
    }
    const { width: reqWidth, height: reqHeight } = targetRes;
    if (!allowUpscaling && sourceWidth <= reqWidth && sourceHeight <= reqHeight) {
      const width2 = Math.round(sourceWidth / 2) * 2;
      const height2 = Math.round(sourceHeight / 2) * 2;
      return { width: width2, height: height2 };
    }
    const scale = Math.min(reqWidth / sourceWidth, reqHeight / sourceHeight);
    const width = Math.round(sourceWidth * scale / 2) * 2;
    const height = Math.round(sourceHeight * scale / 2) * 2;
    return { width: Math.max(2, width), height: Math.max(2, height) };
  }
  close() {
    this.frameManager.closeAll();
    this.cachedCanvas = null;
    this.cachedCtx = null;
    this.lastKeptPtsUs = -1;
  }
};

// src/adapters/browser/mux/mp4-muxer.ts
var Mp4Muxer = class {
  trackConfig = null;
  audioTrackConfig = null;
  samples = [];
  audioSamples = [];
  isFinalized = false;
  addVideoTrack(config) {
    if (this.trackConfig) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Video track is already configured on this Mp4Muxer",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const description = this.normalizeDescription(config.description);
    this.trackConfig = { ...config, ...description ? { description } : {} };
  }
  addAudioTrack(config) {
    if (this.audioTrackConfig) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Audio track is already configured on this Mp4Muxer",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const description = this.normalizeDescription(config.description);
    this.audioTrackConfig = { ...config, ...description ? { description } : {} };
  }
  normalizeDescription(desc) {
    if (!desc) return void 0;
    if (desc instanceof Uint8Array) return desc;
    if (desc instanceof ArrayBuffer) return new Uint8Array(desc);
    if (ArrayBuffer.isView(desc)) {
      return new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength);
    }
    return void 0;
  }
  addVideoSample(chunk) {
    if (this.isFinalized) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Cannot add samples to a finalized Mp4Muxer instance",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const payload = this.extractChunkPayload(chunk);
    this.samples.push({
      data: payload,
      isKeyframe: chunk.type === "key",
      timestampUs: chunk.timestamp,
      durationUs: chunk.duration ?? 33333
    });
  }
  addAudioSample(chunk) {
    if (this.isFinalized) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Cannot add audio samples to a finalized Mp4Muxer instance",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const payload = this.extractChunkPayload(chunk);
    this.audioSamples.push({
      data: payload,
      isKeyframe: true,
      timestampUs: chunk.timestamp,
      durationUs: chunk.duration ?? 23219
    });
  }
  async finalize() {
    if (this.isFinalized) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Mp4Muxer is already finalized",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    this.isFinalized = true;
    if (!this.trackConfig) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Cannot finalize MP4 muxer without configuring video track",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const width = this.trackConfig.width;
    const height = this.trackConfig.height;
    this.normalizeSampleDurations(this.samples, 33333);
    if (this.audioTrackConfig) {
      const nominalAudioDurationUs = Math.round(1024 / (this.audioTrackConfig.sampleRate || 48e3) * 1e6);
      this.normalizeSampleDurations(this.audioSamples, nominalAudioDurationUs);
    }
    const ftyp = this.createFtypBox();
    const initialLayout = this.buildInterleavedLayout(this.samples, this.audioSamples, 0);
    const initialMoov = this.createMoovBox(
      width,
      height,
      this.samples,
      this.audioSamples,
      initialLayout.videoTrackChunks,
      initialLayout.audioTrackChunks
    );
    const baseOffset = ftyp.byteLength + initialMoov.byteLength + 8;
    const layout = this.buildInterleavedLayout(this.samples, this.audioSamples, baseOffset);
    const moovBox = this.createMoovBox(
      width,
      height,
      this.samples,
      this.audioSamples,
      layout.videoTrackChunks,
      layout.audioTrackChunks
    );
    const mdatBox = this.createBox(
      "mdat",
      this.concatBuffers(layout.interleavedMdatPayloadParts, layout.totalMdatBytes)
    );
    const mp4Bytes = this.concatBuffers([ftyp, moovBox, mdatBox]);
    return new Blob([mp4Bytes.buffer], { type: "video/mp4" });
  }
  close() {
    this.samples.length = 0;
    this.audioSamples.length = 0;
    this.trackConfig = null;
    this.audioTrackConfig = null;
    this.isFinalized = true;
  }
  buildInterleavedLayout(videoSamples, audioSamples, baseOffset) {
    if (audioSamples.length === 0) {
      const videoChunkOffsets2 = [];
      const videoSamplesPerChunk2 = [];
      const mdatParts = [];
      let currentOffset2 = baseOffset;
      let totalMdatBytes2 = 0;
      for (const sample of videoSamples) {
        videoChunkOffsets2.push(currentOffset2);
        videoSamplesPerChunk2.push(1);
        mdatParts.push(sample.data);
        currentOffset2 += sample.data.byteLength;
        totalMdatBytes2 += sample.data.byteLength;
      }
      return {
        interleavedMdatPayloadParts: mdatParts,
        totalMdatBytes: totalMdatBytes2,
        videoTrackChunks: {
          chunkOffsets: videoChunkOffsets2,
          samplesPerChunk: videoSamplesPerChunk2
        },
        audioTrackChunks: {
          chunkOffsets: [],
          samplesPerChunk: []
        }
      };
    }
    const TARGET_CHUNK_DURATION_US = 5e5;
    const videoRawChunks = [];
    let vIdx = 0;
    while (vIdx < videoSamples.length) {
      const chunkSamples = [];
      const startPts = videoSamples[vIdx].timestampUs;
      let chunkBytes = 0;
      while (vIdx < videoSamples.length) {
        const s = videoSamples[vIdx];
        if (chunkSamples.length > 0 && (s.timestampUs - startPts >= TARGET_CHUNK_DURATION_US || chunkSamples.length >= 60)) {
          break;
        }
        chunkSamples.push(s);
        chunkBytes += s.data.byteLength;
        vIdx++;
      }
      videoRawChunks.push({
        trackType: "video",
        samples: chunkSamples,
        startPtsUs: startPts,
        byteLength: chunkBytes
      });
    }
    const audioRawChunks = [];
    let aIdx = 0;
    while (aIdx < audioSamples.length) {
      const chunkSamples = [];
      const startPts = audioSamples[aIdx].timestampUs;
      let chunkBytes = 0;
      while (aIdx < audioSamples.length) {
        const s = audioSamples[aIdx];
        if (chunkSamples.length > 0 && (s.timestampUs - startPts >= TARGET_CHUNK_DURATION_US || chunkSamples.length >= 100)) {
          break;
        }
        chunkSamples.push(s);
        chunkBytes += s.data.byteLength;
        aIdx++;
      }
      audioRawChunks.push({
        trackType: "audio",
        samples: chunkSamples,
        startPtsUs: startPts,
        byteLength: chunkBytes
      });
    }
    const allChunks = [];
    let vPtr = 0;
    let aPtr = 0;
    while (vPtr < videoRawChunks.length || aPtr < audioRawChunks.length) {
      if (vPtr >= videoRawChunks.length) {
        allChunks.push(audioRawChunks[aPtr++]);
      } else if (aPtr >= audioRawChunks.length) {
        allChunks.push(videoRawChunks[vPtr++]);
      } else {
        const vChunk = videoRawChunks[vPtr];
        const aChunk = audioRawChunks[aPtr];
        if (vChunk.startPtsUs <= aChunk.startPtsUs) {
          allChunks.push(vChunk);
          vPtr++;
        } else {
          allChunks.push(aChunk);
          aPtr++;
        }
      }
    }
    const interleavedMdatPayloadParts = [];
    let totalMdatBytes = 0;
    for (const chunk of allChunks) {
      for (const sample of chunk.samples) {
        interleavedMdatPayloadParts.push(sample.data);
      }
      totalMdatBytes += chunk.byteLength;
    }
    let currentOffset = baseOffset;
    const videoChunkOffsets = [];
    const videoSamplesPerChunk = [];
    const audioChunkOffsets = [];
    const audioSamplesPerChunk = [];
    for (const chunk of allChunks) {
      if (chunk.trackType === "video") {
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
        samplesPerChunk: videoSamplesPerChunk
      },
      audioTrackChunks: {
        chunkOffsets: audioChunkOffsets,
        samplesPerChunk: audioSamplesPerChunk
      }
    };
  }
  normalizeSampleDurations(samples, defaultDurationUs) {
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
        const prev = i > 0 ? samples[i - 1] : void 0;
        const fallback = prev && prev.durationUs > 1 ? prev.durationUs : defaultDurationUs;
        samples[i] = { ...cur, durationUs: fallback };
      }
    }
    const lastIdx = samples.length - 1;
    const last = samples[lastIdx];
    if (last && (!Number.isFinite(last.durationUs) || last.durationUs <= 1)) {
      const prev = samples[lastIdx - 1];
      const finalDuration = prev && Number.isFinite(prev.durationUs) && prev.durationUs > 1 ? prev.durationUs : defaultDurationUs;
      samples[lastIdx] = { ...last, durationUs: finalDuration };
    }
  }
  extractChunkPayload(chunk) {
    if (chunk.data) return chunk.data;
    if (typeof chunk.copyTo === "function") {
      const payload = new Uint8Array(chunk.byteLength);
      chunk.copyTo(payload);
      return payload;
    }
    return new Uint8Array(chunk.byteLength);
  }
  createFtypBox() {
    const data = new Uint8Array(24);
    const view = new DataView(data.buffer);
    data.set([105, 115, 111, 109], 0);
    view.setUint32(4, 512);
    data.set([105, 115, 111, 109], 8);
    data.set([105, 115, 111, 50], 12);
    data.set([97, 118, 99, 49], 16);
    data.set([109, 112, 52, 49], 20);
    return this.createBox("ftyp", data);
  }
  createMoovBox(width, height, videoSamples, audioSamples, videoTrackChunks, audioTrackChunks) {
    const mvhd = this.createMvhdBox(videoSamples);
    const videoTrak = this.createTrakBox(width, height, videoSamples, videoTrackChunks, 1);
    if (this.audioTrackConfig && audioSamples.length > 0) {
      const audioTrak = this.createAudioTrakBox(
        this.audioTrackConfig,
        audioSamples,
        audioTrackChunks,
        2
      );
      return this.createBox("moov", this.concatBuffers([mvhd, videoTrak, audioTrak]));
    }
    return this.createBox("moov", this.concatBuffers([mvhd, videoTrak]));
  }
  createMvhdBox(samples) {
    const data = new Uint8Array(100);
    const view = new DataView(data.buffer);
    view.setUint32(12, 1e6);
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(16, totalDurationUs);
    view.setUint32(20, 65536);
    view.setUint16(24, 256);
    view.setUint32(96, this.audioTrackConfig ? 3 : 2);
    return this.createBox("mvhd", data);
  }
  createTrakBox(width, height, samples, videoTrackChunks, trackId) {
    const tkhd = this.createTkhdBox(width, height, samples, trackId);
    const mdia = this.createMdiaBox(width, height, samples, videoTrackChunks);
    return this.createBox("trak", this.concatBuffers([tkhd, mdia]));
  }
  createTkhdBox(width, height, samples, trackId) {
    const data = new Uint8Array(84);
    const view = new DataView(data.buffer);
    data[3] = 3;
    view.setUint32(12, trackId);
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(20, totalDurationUs);
    const rotation = this.trackConfig?.rotation ?? (this.trackConfig?.matrix ? TransformationMatrix.deriveRotation(this.trackConfig.matrix) : 0);
    const matrix = TransformationMatrix.getCanonicalMatrix(rotation, width, height);
    for (let i = 0; i < 9; i++) {
      view.setInt32(40 + i * 4, matrix[i]);
    }
    view.setUint32(76, width << 16);
    view.setUint32(80, height << 16);
    return this.createBox("tkhd", data);
  }
  createMdiaBox(width, height, samples, videoTrackChunks) {
    const mdhd = this.createMdhdBox(samples);
    const hdlr = this.createHdlrBox("vide");
    const minf = this.createMinfBox(width, height, samples, videoTrackChunks);
    return this.createBox("mdia", this.concatBuffers([mdhd, hdlr, minf]));
  }
  createAudioTrakBox(config, samples, audioTrackChunks, trackId) {
    const tkhd = this.createAudioTkhdBox(samples, trackId);
    const mdia = this.createAudioMdiaBox(config, samples, audioTrackChunks);
    return this.createBox("trak", this.concatBuffers([tkhd, mdia]));
  }
  createAudioTkhdBox(samples, trackId) {
    const data = new Uint8Array(84);
    const view = new DataView(data.buffer);
    data[3] = 3;
    view.setUint32(12, trackId);
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(20, totalDurationUs);
    view.setUint16(36, 256);
    view.setInt32(40, 65536);
    view.setInt32(56, 65536);
    view.setInt32(72, 1073741824);
    return this.createBox("tkhd", data);
  }
  createAudioMdiaBox(config, samples, audioTrackChunks) {
    const mdhd = this.createMdhdBox(samples);
    const hdlr = this.createHdlrBox("soun");
    const minf = this.createAudioMinfBox(config, samples, audioTrackChunks);
    return this.createBox("mdia", this.concatBuffers([mdhd, hdlr, minf]));
  }
  createAudioMinfBox(config, samples, audioTrackChunks) {
    const smhd = this.createSmhdBox();
    const dinf = this.createDinfBox();
    const stbl = this.createAudioStblBox(config, samples, audioTrackChunks);
    return this.createBox("minf", this.concatBuffers([smhd, dinf, stbl]));
  }
  createSmhdBox() {
    const data = new Uint8Array(8);
    return this.createBox("smhd", data);
  }
  createMdhdBox(samples) {
    const data = new Uint8Array(24);
    const view = new DataView(data.buffer);
    view.setUint32(12, 1e6);
    const totalDurationUs = samples.reduce((acc, s) => acc + s.durationUs, 0);
    view.setUint32(16, totalDurationUs);
    return this.createBox("mdhd", data);
  }
  createHdlrBox(type) {
    const data = new Uint8Array(25);
    const code = type === "vide" ? [118, 105, 100, 101] : [115, 111, 117, 110];
    data.set(code, 8);
    return this.createBox("hdlr", data);
  }
  createMinfBox(width, height, samples, videoTrackChunks) {
    const vmhd = this.createVmhdBox();
    const dinf = this.createDinfBox();
    const stbl = this.createStblBox(width, height, samples, videoTrackChunks);
    return this.createBox("minf", this.concatBuffers([vmhd, dinf, stbl]));
  }
  createVmhdBox() {
    const data = new Uint8Array(12);
    data[3] = 1;
    return this.createBox("vmhd", data);
  }
  createDinfBox() {
    const drefData = new Uint8Array(20);
    const view = new DataView(drefData.buffer);
    view.setUint32(4, 1);
    view.setUint32(8, 12);
    drefData.set([117, 114, 108, 32], 12);
    drefData[19] = 1;
    const dref = this.createBox("dref", drefData);
    return this.createBox("dinf", dref);
  }
  createStblBox(width, height, samples, videoTrackChunks) {
    const stsd = this.createStsdBox(width, height);
    const stts = this.createSttsBox(samples);
    const stss = this.createStssBox(samples);
    const stsc = this.createStscBox(videoTrackChunks.samplesPerChunk);
    const stsz = this.createStszBox(samples);
    const stcoOrCo64 = this.createChunkOffsetBox(videoTrackChunks.chunkOffsets);
    return this.createBox("stbl", this.concatBuffers([stsd, stts, stss, stsc, stsz, stcoOrCo64]));
  }
  createAudioStblBox(config, samples, audioTrackChunks) {
    const stsd = this.createAudioStsdBox(config);
    const stts = this.createSttsBox(samples);
    const stsc = this.createStscBox(audioTrackChunks.samplesPerChunk);
    const stsz = this.createStszBox(samples);
    const stcoOrCo64 = this.createChunkOffsetBox(audioTrackChunks.chunkOffsets);
    return this.createBox("stbl", this.concatBuffers([stsd, stts, stsc, stsz, stcoOrCo64]));
  }
  createStsdBox(width, height) {
    if (!this.trackConfig?.description || this.trackConfig.description.byteLength === 0) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Missing required AVC description/extradata for MP4 container muxing",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const avc1Data = new Uint8Array(78);
    const view = new DataView(avc1Data.buffer);
    view.setUint16(6, 1);
    view.setUint16(24, width);
    view.setUint16(26, height);
    view.setUint32(28, 4718592);
    view.setUint32(32, 4718592);
    view.setUint16(40, 1);
    view.setUint16(74, 24);
    view.setInt16(76, -1);
    const avcC = this.createBox("avcC", this.trackConfig.description);
    const avc1 = this.createBox("avc1", this.concatBuffers([avc1Data, avcC]));
    const stsdData = new Uint8Array(8);
    new DataView(stsdData.buffer).setUint32(4, 1);
    return this.createBox("stsd", this.concatBuffers([stsdData, avc1]));
  }
  createAudioStsdBox(config) {
    const mp4aData = new Uint8Array(28);
    const view = new DataView(mp4aData.buffer);
    view.setUint16(6, 1);
    view.setUint16(16, config.numberOfChannels);
    view.setUint16(18, 16);
    view.setUint32(24, config.sampleRate << 16);
    if (!config.description || config.description.byteLength === 0) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Missing required AAC description/extradata (AudioSpecificConfig) for MP4 container muxing",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const asc = config.description;
    const decSpecificInfo = this.createDescriptor(5, asc);
    const slConfig = this.createDescriptor(6, new Uint8Array([2]));
    const decConfigHeader = new Uint8Array(13);
    const decView = new DataView(decConfigHeader.buffer);
    decConfigHeader[0] = 64;
    decConfigHeader[1] = 21;
    decView.setUint32(5, 128e3);
    decView.setUint32(9, 128e3);
    const decConfigDescriptor = this.createDescriptor(
      4,
      this.concatBuffers([decConfigHeader, decSpecificInfo])
    );
    const esHeader = new Uint8Array([0, 1, 0]);
    const esDescriptor = this.createDescriptor(
      3,
      this.concatBuffers([esHeader, decConfigDescriptor, slConfig])
    );
    const esdsPayload = this.concatBuffers([new Uint8Array(4), esDescriptor]);
    const esds = this.createBox("esds", esdsPayload);
    const mp4a = this.createBox("mp4a", this.concatBuffers([mp4aData, esds]));
    const stsdData = new Uint8Array(8);
    new DataView(stsdData.buffer).setUint32(4, 1);
    return this.createBox("stsd", this.concatBuffers([stsdData, mp4a]));
  }
  createDescriptor(tag, data) {
    const header = [tag];
    const size = data.byteLength;
    if (size <= 127) {
      header.push(size);
    } else {
      const bytes = [];
      let temp = size;
      while (temp > 0) {
        bytes.unshift(temp & 127);
        temp >>= 7;
      }
      for (let i = 0; i < bytes.length - 1; i++) {
        const b = bytes[i];
        if (b !== void 0) {
          bytes[i] = b | 128;
        }
      }
      header.push(...bytes);
    }
    return this.concatBuffers([new Uint8Array(header), data]);
  }
  createSttsBox(samples) {
    if (samples.length === 0) {
      const data2 = new Uint8Array(16);
      new DataView(data2.buffer).setUint32(4, 1);
      new DataView(data2.buffer).setUint32(8, 1);
      new DataView(data2.buffer).setUint32(12, 33333);
      return this.createBox("stts", data2);
    }
    const entries = [];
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
    return this.createBox("stts", data);
  }
  createStssBox(samples) {
    const syncSampleIndices = [];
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
      if (idx !== void 0) {
        view.setUint32(8 + i * 4, idx);
      }
    }
    return this.createBox("stss", data);
  }
  createStscBox(samplesPerChunk) {
    if (samplesPerChunk.length === 0) {
      const data2 = new Uint8Array(8);
      new DataView(data2.buffer).setUint32(4, 0);
      return this.createBox("stsc", data2);
    }
    const entries = [];
    let prevCount = -1;
    for (let i = 0; i < samplesPerChunk.length; i++) {
      const count = samplesPerChunk[i];
      if (count !== prevCount) {
        entries.push({
          firstChunk: i + 1,
          // 1-based chunk index
          samplesPerChunk: count,
          sampleDescriptionIndex: 1
        });
        prevCount = count;
      }
    }
    const data = new Uint8Array(8 + entries.length * 12);
    const view = new DataView(data.buffer);
    view.setUint32(4, entries.length);
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      view.setUint32(8 + i * 12, entry.firstChunk);
      view.setUint32(12 + i * 12, entry.samplesPerChunk);
      view.setUint32(16 + i * 12, entry.sampleDescriptionIndex);
    }
    return this.createBox("stsc", data);
  }
  createStszBox(samples) {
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
    return this.createBox("stsz", data);
  }
  createChunkOffsetBox(chunkOffsets) {
    const maxOffset = chunkOffsets.length > 0 ? chunkOffsets[chunkOffsets.length - 1] ?? 0 : 0;
    if (maxOffset > 4294967295) {
      const data2 = new Uint8Array(8 + chunkOffsets.length * 8);
      const view2 = new DataView(data2.buffer);
      view2.setUint32(4, chunkOffsets.length);
      for (let i = 0; i < chunkOffsets.length; i++) {
        const offset = BigInt(chunkOffsets[i] ?? 0);
        view2.setBigUint64(8 + i * 8, offset);
      }
      return this.createBox("co64", data2);
    }
    const data = new Uint8Array(8 + chunkOffsets.length * 4);
    const view = new DataView(data.buffer);
    view.setUint32(4, chunkOffsets.length);
    for (let i = 0; i < chunkOffsets.length; i++) {
      view.setUint32(8 + i * 4, chunkOffsets[i] ?? 0);
    }
    return this.createBox("stco", data);
  }
  createBox(type, data) {
    const uint8 = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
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
  concatBuffers(buffers, totalLength) {
    const len = totalLength ?? buffers.reduce((acc, curr) => acc + curr.byteLength, 0);
    const result = new Uint8Array(len);
    let offset = 0;
    for (const b of buffers) {
      result.set(b, offset);
      offset += b.byteLength;
    }
    return result;
  }
};

// src/adapters/browser/webcodecs/audio-decoder-lifecycle.ts
var AudioDecoderLifecycle = class {
  constructor(options) {
    this.options = options;
    if (options.signal) {
      options.signal.addEventListener("abort", () => {
        this.close();
      });
    }
  }
  options;
  decoder = null;
  isClosed = false;
  configure(config) {
    if (this.isClosed) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_DECODER_INIT_FAILED",
        message: "Cannot configure a closed AudioDecoder instance",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const AudioDecoderRef = globalThis.AudioDecoder;
    if (!AudioDecoderRef) {
      throw new VmeError({
        category: "CAPABILITY",
        code: "ERR_WEBCODECS_UNAVAILABLE",
        message: "AudioDecoder is not available in global scope",
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      this.decoder = new AudioDecoderRef({
        output: (data) => {
          if (this.isClosed || this.options.signal?.aborted) {
            data.close();
            return;
          }
          this.options.onAudioData(data);
        },
        error: (err) => {
          const vmeErr = new VmeError({
            category: "PROCESSING",
            code: "ERR_FRAME_PROCESSING_FAILED",
            message: `AudioDecoder runtime error: ${err.message}`,
            isRetryable: false,
            hasFallback: true,
            cause: err.stack ?? err.message,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
          this.close();
          this.options.onError(vmeErr);
        }
      });
      this.decoder.configure(config);
    } catch (err) {
      this.close();
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_DECODER_INIT_FAILED",
        message: `Failed to initialize AudioDecoder: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  decode(chunk) {
    if (this.isClosed || !this.decoder) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Cannot decode audio chunk: AudioDecoder is closed or uninitialized",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      const EncodedAudioChunkRef = globalThis.EncodedAudioChunk;
      const chunkToDecode = EncodedAudioChunkRef && !(chunk instanceof EncodedAudioChunkRef) && "data" in chunk ? new EncodedAudioChunkRef(
        chunk
      ) : chunk;
      this.decoder.decode(chunkToDecode);
    } catch (err) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `Audio chunk decode call failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  async flush() {
    if (this.isClosed || !this.decoder) return;
    try {
      await this.decoder.flush();
    } catch (err) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `AudioDecoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
      }
      this.decoder = null;
    }
  }
};

// src/adapters/browser/webcodecs/audio-encoder-lifecycle.ts
var AudioEncoderLifecycle = class {
  constructor(options) {
    this.options = options;
    if (options.signal) {
      options.signal.addEventListener("abort", () => {
        this.close();
      });
    }
  }
  options;
  encoder = null;
  isClosed = false;
  configure(config) {
    if (this.isClosed) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_ENCODER_INIT_FAILED",
        message: "Cannot configure a closed AudioEncoder instance",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const AudioEncoderRef = globalThis.AudioEncoder;
    if (!AudioEncoderRef) {
      throw new VmeError({
        category: "CAPABILITY",
        code: "ERR_WEBCODECS_UNAVAILABLE",
        message: "AudioEncoder is not available in global scope",
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      this.encoder = new AudioEncoderRef({
        output: (chunk, metadata) => {
          if (this.isClosed || this.options.signal?.aborted) return;
          this.options.onChunk(chunk, metadata);
        },
        error: (err) => {
          const vmeErr = new VmeError({
            category: "ENCODING",
            code: "ERR_FRAME_PROCESSING_FAILED",
            message: `AudioEncoder runtime error: ${err.message}`,
            isRetryable: false,
            hasFallback: true,
            cause: err.stack ?? err.message,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
          this.close();
          this.options.onError(vmeErr);
        }
      });
      this.encoder.configure(config);
    } catch (err) {
      this.close();
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_ENCODER_INIT_FAILED",
        message: `Failed to initialize AudioEncoder: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  encode(data) {
    if (this.isClosed || !this.encoder) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Cannot encode audio data: AudioEncoder is closed or uninitialized",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      this.encoder.encode(data);
    } catch (err) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `AudioData encode call failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  async flush() {
    if (this.isClosed || !this.encoder) return;
    try {
      await this.encoder.flush();
    } catch (err) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `AudioEncoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    if (this.encoder) {
      try {
        this.encoder.close();
      } catch {
      }
      this.encoder = null;
    }
  }
};

// src/adapters/browser/webcodecs/decoder-lifecycle.ts
var VideoDecoderLifecycle = class {
  constructor(options) {
    this.options = options;
    if (options.signal) {
      options.signal.addEventListener("abort", () => {
        this.handleCancellation();
      });
    }
  }
  options;
  decoder = null;
  frameManager = new VideoFrameLifecycleManager();
  isClosed = false;
  configure(config) {
    if (this.isClosed) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_DECODER_INIT_FAILED",
        message: "Cannot configure a closed VideoDecoder instance",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const VideoDecoderRef = globalThis.VideoDecoder;
    if (!VideoDecoderRef) {
      throw new VmeError({
        category: "CAPABILITY",
        code: "ERR_WEBCODECS_UNAVAILABLE",
        message: "VideoDecoder is not available in global scope",
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      this.decoder = new VideoDecoderRef({
        output: (frame) => {
          if (this.isClosed || this.options.signal?.aborted) {
            frame.close();
            return;
          }
          const originalClose = typeof frame.close === "function" ? frame.close.bind(frame) : void 0;
          this.frameManager.track(frame);
          let isFrameClosed = false;
          frame.close = () => {
            if (!isFrameClosed) {
              isFrameClosed = true;
              this.frameManager.untrack(frame);
              if (originalClose) {
                try {
                  originalClose();
                } catch {
                }
              }
            }
          };
          this.options.onFrame(frame);
        },
        error: (err) => {
          const vmeErr = new VmeError({
            category: "PROCESSING",
            code: "ERR_FRAME_PROCESSING_FAILED",
            message: `VideoDecoder runtime error: ${err.message}`,
            isRetryable: false,
            hasFallback: true,
            cause: err.stack ?? err.message,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
          this.close();
          this.options.onError(vmeErr);
        }
      });
      this.decoder.configure(config);
    } catch (err) {
      this.close();
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_DECODER_INIT_FAILED",
        message: `Failed to initialize VideoDecoder: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  decode(chunk) {
    if (this.isClosed || !this.decoder) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Cannot decode chunk: VideoDecoder is closed or uninitialized",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      const EncodedVideoChunkRef = globalThis.EncodedVideoChunk;
      const chunkToDecode = EncodedVideoChunkRef && !(chunk instanceof EncodedVideoChunkRef) && "data" in chunk ? new EncodedVideoChunkRef(
        chunk
      ) : chunk;
      this.decoder.decode(chunkToDecode);
    } catch (err) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `Chunk decode call failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  async flush() {
    if (this.isClosed || !this.decoder) return;
    try {
      await this.decoder.flush();
    } catch (err) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `Decoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
      }
      this.decoder = null;
    }
    this.frameManager.closeAll();
  }
  release(frame) {
    this.frameManager.release(frame);
  }
  untrack(frame) {
    this.frameManager.untrack(frame);
  }
  handleCancellation() {
    this.close();
  }
  get activeFrameCount() {
    return this.frameManager.activeFrameCount;
  }
  get decodeQueueSize() {
    return this.decoder?.decodeQueueSize ?? 0;
  }
  get state() {
    return this.decoder?.state ?? (this.isClosed ? "closed" : "unconfigured");
  }
};

// src/adapters/browser/webcodecs/encoder-lifecycle.ts
var VideoEncoderLifecycle = class {
  constructor(options) {
    this.options = options;
    if (options.signal) {
      options.signal.addEventListener("abort", () => {
        this.handleCancellation();
      });
    }
  }
  options;
  encoder = null;
  isClosed = false;
  configure(config) {
    if (this.isClosed) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_ENCODER_INIT_FAILED",
        message: "Cannot configure a closed VideoEncoder instance",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const VideoEncoderRef = globalThis.VideoEncoder;
    if (!VideoEncoderRef) {
      throw new VmeError({
        category: "CAPABILITY",
        code: "ERR_WEBCODECS_UNAVAILABLE",
        message: "VideoEncoder is not available in global scope",
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      this.encoder = new VideoEncoderRef({
        output: (chunk, metadata) => {
          if (this.isClosed || this.options.signal?.aborted) return;
          this.options.onChunk(chunk, metadata);
        },
        error: (err) => {
          const vmeErr = new VmeError({
            category: "ENCODING",
            code: "ERR_FRAME_PROCESSING_FAILED",
            message: `VideoEncoder runtime error: ${err.message}`,
            isRetryable: false,
            hasFallback: true,
            cause: err.stack ?? err.message,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
          console.error("[VME][ENCODE][ERROR]", JSON.stringify({
            errorName: err.name,
            errorMessage: err.message,
            encoderState: this.state,
            encodeQueueSize: this.encodeQueueSize
          }, null, 2));
          this.close();
          this.options.onError(vmeErr);
        }
      });
      this.encoder.configure(config);
    } catch (err) {
      this.close();
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_ENCODER_INIT_FAILED",
        message: `Failed to initialize VideoEncoder: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  encode(frame, options) {
    if (this.isClosed || !this.encoder) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: "Cannot encode frame: VideoEncoder is closed or uninitialized",
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      this.encoder.encode(frame, options);
    } catch (err) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `Frame encode call failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  async flush() {
    if (this.isClosed || !this.encoder) return;
    try {
      await this.encoder.flush();
    } catch (err) {
      throw new VmeError({
        category: "ENCODING",
        code: "ERR_FRAME_PROCESSING_FAILED",
        message: `Encoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    if (this.encoder) {
      try {
        this.encoder.close();
      } catch {
      }
      this.encoder = null;
    }
  }
  handleCancellation() {
    this.close();
  }
  get encodeQueueSize() {
    return this.encoder?.encodeQueueSize ?? 0;
  }
  get state() {
    return this.encoder?.state ?? (this.isClosed ? "closed" : "unconfigured");
  }
};

// src/adapters/browser/webcodecs/webcodecs-probe.ts
var WebCodecsProbe = class {
  static isWebCodecsAvailable() {
    return typeof globalThis !== "undefined" && "VideoDecoder" in globalThis && "VideoEncoder" in globalThis;
  }
  static async probeEncoderSupport(config) {
    if (typeof globalThis === "undefined") {
      return { supported: false };
    }
    const isAudio = typeof config.codec === "string" && (config.codec.startsWith("mp4a") || config.codec.startsWith("opus") || config.codec.startsWith("aac") || config.codec.startsWith("vorbis") || config.codec.startsWith("flac") || "sampleRate" in config || "numberOfChannels" in config);
    const targetRef = isAudio ? globalThis.AudioEncoder : globalThis.VideoEncoder;
    if (!targetRef || typeof targetRef.isConfigSupported !== "function") {
      return { supported: false };
    }
    try {
      const res = await targetRef.isConfigSupported(config);
      return {
        supported: res.supported,
        ...res.config ? { config: res.config } : {}
      };
    } catch {
      return { supported: false };
    }
  }
  static async probeDecoderSupport(config) {
    if (typeof globalThis === "undefined") {
      return { supported: false };
    }
    const isAudio = typeof config.codec === "string" && (config.codec.startsWith("mp4a") || config.codec.startsWith("opus") || config.codec.startsWith("aac") || config.codec.startsWith("vorbis") || config.codec.startsWith("flac") || "sampleRate" in config || "numberOfChannels" in config);
    const targetRef = isAudio ? globalThis.AudioDecoder : globalThis.VideoDecoder;
    if (!targetRef || typeof targetRef.isConfigSupported !== "function") {
      return { supported: false };
    }
    try {
      const res = await targetRef.isConfigSupported(config);
      return {
        supported: res.supported,
        ...res.config ? { config: res.config } : {}
      };
    } catch {
      return { supported: false };
    }
  }
  static assertWebCodecsAvailable() {
    if (!this.isWebCodecsAvailable()) {
      throw new VmeError({
        category: "CAPABILITY",
        code: "ERR_WEBCODECS_UNAVAILABLE",
        message: "WebCodecs API (VideoDecoder / VideoEncoder) is not available in this environment",
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
};

// src/adapters/browser/codecs/avc-codec-selector.ts
var H264_LEVELS = [
  { levelNumber: "3.0", hexSuffix: "1E", maxFS: 1620, maxMBPS: 40500, maxBRKbps: 1e4 },
  { levelNumber: "3.1", hexSuffix: "1F", maxFS: 3600, maxMBPS: 108e3, maxBRKbps: 14e3 },
  { levelNumber: "3.2", hexSuffix: "20", maxFS: 5120, maxMBPS: 216e3, maxBRKbps: 2e4 },
  { levelNumber: "4.0", hexSuffix: "28", maxFS: 8192, maxMBPS: 245760, maxBRKbps: 2e4 },
  { levelNumber: "4.1", hexSuffix: "29", maxFS: 8192, maxMBPS: 245760, maxBRKbps: 5e4 },
  { levelNumber: "4.2", hexSuffix: "2A", maxFS: 8704, maxMBPS: 522240, maxBRKbps: 5e4 },
  { levelNumber: "5.0", hexSuffix: "32", maxFS: 22080, maxMBPS: 552960, maxBRKbps: 135e3 },
  { levelNumber: "5.1", hexSuffix: "33", maxFS: 36864, maxMBPS: 983040, maxBRKbps: 24e4 },
  { levelNumber: "5.2", hexSuffix: "34", maxFS: 36864, maxMBPS: 2073600, maxBRKbps: 24e4 }
];
var AvcCodecSelector = class {
  /**
   * Calculates minimum required H.264 level based on dimensions, framerate, and bitrate.
   */
  static deriveMinimumLevel(width, height, framerate = 30, bitrateBps = 2e6) {
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new VmeError({
        category: "VALIDATION",
        code: "ERR_INVALID_CONFIGURATION",
        message: `Invalid dimensions for H.264 level calculation: ${width}x${height}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const safeFps = Math.max(1, framerate);
    const safeBitrateKbps = Math.max(1, Math.round(bitrateBps / 1e3));
    const mbWidth = Math.ceil(width / 16);
    const mbHeight = Math.ceil(height / 16);
    const frameMBs = mbWidth * mbHeight;
    const mbps = frameMBs * safeFps;
    for (const level of H264_LEVELS) {
      if (frameMBs <= level.maxFS && mbps <= level.maxMBPS && safeBitrateKbps <= level.maxBRKbps) {
        return level;
      }
    }
    return H264_LEVELS[H264_LEVELS.length - 1];
  }
  /**
   * Generates deterministic candidate codec strings in priority order:
   * 1. Constrained Baseline (avc1.42E0LL) from minimum level upwards
   * 2. Main Profile (avc1.4D00LL) from minimum level upwards
   * 3. High Profile (avc1.6400LL) from minimum level upwards
   */
  static generateCandidates(options) {
    const { width, height, framerate = 30, bitrateBps = 2e6, preferredProfile = "baseline" } = options;
    const minLevel = this.deriveMinimumLevel(width, height, framerate, bitrateBps);
    const minLevelIdx = H264_LEVELS.findIndex((l) => l.levelNumber === minLevel.levelNumber);
    const startIndex = minLevelIdx >= 0 ? minLevelIdx : 0;
    const profileOrder = preferredProfile === "high" ? ["high", "main", "baseline"] : preferredProfile === "main" ? ["main", "baseline", "high"] : ["baseline", "main", "high"];
    const candidates = [];
    for (const prof of profileOrder) {
      const prefix = prof === "baseline" ? "avc1.42E0" : prof === "main" ? "avc1.4D00" : "avc1.6400";
      for (let i = startIndex; i < H264_LEVELS.length; i++) {
        const lvl = H264_LEVELS[i];
        candidates.push({
          codec: `${prefix}${lvl.hexSuffix}`,
          profile: prof,
          level: lvl.levelNumber
        });
      }
    }
    return candidates;
  }
  /**
   * Probes browser WebCodecs support for candidate codecs and returns the first supported config.
   * If all candidates are rejected, throws ERR_CODEC_UNSUPPORTED with hasFallback = true.
   */
  static async selectSupportedConfig(options) {
    const { width, height, framerate = 30, bitrateBps = 2e6 } = options;
    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      throw new VmeError({
        category: "CAPABILITY",
        code: "ERR_WEBCODECS_UNAVAILABLE",
        message: "WebCodecs is not available in current environment",
        isRetryable: false,
        hasFallback: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const candidates = this.generateCandidates(options);
    for (const candidate of candidates) {
      const probeResult = await WebCodecsProbe.probeEncoderSupport({
        codec: candidate.codec,
        width,
        height,
        bitrate: bitrateBps,
        framerate
      });
      if (probeResult.supported) {
        return {
          codec: candidate.codec,
          profile: candidate.profile,
          level: candidate.level,
          width,
          height,
          bitrate: bitrateBps,
          framerate
        };
      }
    }
    const minLevel = this.deriveMinimumLevel(width, height, framerate, bitrateBps);
    throw new VmeError({
      category: "CAPABILITY",
      code: "ERR_CODEC_UNSUPPORTED",
      message: `No browser-supported H.264 encoder configuration found for ${width}x${height} @ ${framerate}fps (minimum required level: ${minLevel.levelNumber})`,
      isRetryable: false,
      hasFallback: true,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
};

// src/backends/frame/forensic-accounting.ts
var TransformationInvariant = class _TransformationInvariant {
  category;
  isTemporalCardinalityPreserved;
  expectedSourceVideoSamples;
  expectedOutputVideoSamples;
  expectedSourceAudioSamples;
  expectedOutputAudioSamples;
  description;
  constructor(init) {
    this.category = init.category;
    this.isTemporalCardinalityPreserved = init.isTemporalCardinalityPreserved;
    this.expectedSourceVideoSamples = init.expectedSourceVideoSamples;
    this.expectedOutputVideoSamples = init.expectedOutputVideoSamples;
    this.expectedSourceAudioSamples = init.expectedSourceAudioSamples ?? 0;
    this.expectedOutputAudioSamples = init.expectedOutputAudioSamples ?? 0;
    this.description = init.description ?? `Transformation ${init.category} (Video: ${this.expectedSourceVideoSamples} -> ${this.expectedOutputVideoSamples}, Audio: ${this.expectedSourceAudioSamples} -> ${this.expectedOutputAudioSamples})`;
  }
  static createNoOpTranscode(totalSourceVideoSamples, totalSourceAudioSamples = 0) {
    return new _TransformationInvariant({
      category: "NO_OP_TRANSCODE",
      isTemporalCardinalityPreserved: true,
      expectedSourceVideoSamples: totalSourceVideoSamples,
      expectedOutputVideoSamples: totalSourceVideoSamples,
      expectedSourceAudioSamples: totalSourceAudioSamples,
      expectedOutputAudioSamples: totalSourceAudioSamples,
      description: `No-op / quality compression transcode preserving exact 1:1 frame cardinality (${totalSourceVideoSamples} frames)`
    });
  }
  static createSpatialRescale(totalSourceVideoSamples, totalSourceAudioSamples = 0, dimensions) {
    const dimDesc = dimensions ? ` from ${dimensions.from.width}x${dimensions.from.height} to ${dimensions.to.width}x${dimensions.to.height}` : "";
    return new _TransformationInvariant({
      category: "SPATIAL_RESCALE",
      isTemporalCardinalityPreserved: true,
      expectedSourceVideoSamples: totalSourceVideoSamples,
      expectedOutputVideoSamples: totalSourceVideoSamples,
      expectedSourceAudioSamples: totalSourceAudioSamples,
      expectedOutputAudioSamples: totalSourceAudioSamples,
      description: `Spatial rescaling${dimDesc} preserving temporal cardinality (${totalSourceVideoSamples} frames)`
    });
  }
  static createTrim(sourceVideoSamples, expectedSegmentVideoSamples, sourceAudioSamples = 0, expectedSegmentAudioSamples = 0) {
    return new _TransformationInvariant({
      category: "TRIM",
      isTemporalCardinalityPreserved: false,
      expectedSourceVideoSamples: sourceVideoSamples,
      expectedOutputVideoSamples: expectedSegmentVideoSamples,
      expectedSourceAudioSamples: sourceAudioSamples,
      expectedOutputAudioSamples: expectedSegmentAudioSamples,
      description: `Segment trim selecting ${expectedSegmentVideoSamples}/${sourceVideoSamples} video frames and ${expectedSegmentAudioSamples}/${sourceAudioSamples} audio samples`
    });
  }
  static createFrameRateConversion(sourceVideoSamples, expectedTargetVideoSamples, sourceAudioSamples = 0) {
    return new _TransformationInvariant({
      category: "FRAME_RATE_CONVERSION",
      isTemporalCardinalityPreserved: false,
      expectedSourceVideoSamples: sourceVideoSamples,
      expectedOutputVideoSamples: expectedTargetVideoSamples,
      expectedSourceAudioSamples: sourceAudioSamples,
      expectedOutputAudioSamples: sourceAudioSamples,
      description: `Frame rate conversion targeting ${expectedTargetVideoSamples} output frames from ${sourceVideoSamples} source frames`
    });
  }
  static createCustom(category, sourceVideoSamples, expectedOutputVideoSamples, sourceAudioSamples = 0, expectedOutputAudioSamples = 0, description) {
    return new _TransformationInvariant({
      category,
      isTemporalCardinalityPreserved: sourceVideoSamples === expectedOutputVideoSamples,
      expectedSourceVideoSamples: sourceVideoSamples,
      expectedOutputVideoSamples,
      expectedSourceAudioSamples: sourceAudioSamples,
      expectedOutputAudioSamples,
      ...description !== void 0 ? { description } : {}
    });
  }
  evaluate(video, audio) {
    const issues = [];
    if (this.isTemporalCardinalityPreserved) {
      if (video.sourceSamples !== this.expectedSourceVideoSamples) {
        issues.push(`Video source sample count (${video.sourceSamples}) does not match expected invariant (${this.expectedSourceVideoSamples})`);
      }
      if (video.muxedSamples !== this.expectedOutputVideoSamples) {
        issues.push(`Video muxed sample count (${video.muxedSamples}) does not match expected output invariant (${this.expectedOutputVideoSamples})`);
      }
      if (video.decodedFrames !== video.sourceSamples) {
        issues.push(`Video decoded frame count (${video.decodedFrames}) does not match source samples (${video.sourceSamples})`);
      }
      if (video.processedFrames !== video.decodedFrames) {
        issues.push(`Video processed frame count (${video.processedFrames}) does not match decoded frames (${video.decodedFrames})`);
      }
      if (video.encodedSamples !== video.processedFrames) {
        issues.push(`Video encoded sample count (${video.encodedSamples}) does not match processed frames (${video.processedFrames})`);
      }
    } else {
      if (video.muxedSamples !== this.expectedOutputVideoSamples) {
        issues.push(`Transformed video muxed sample count (${video.muxedSamples}) deviates from expected output (${this.expectedOutputVideoSamples})`);
      }
    }
    if (video.unexplainedLoss > 0) {
      issues.push(`Video accounting detected ${video.unexplainedLoss} unexplained lost frame(s)`);
    }
    if (video.unexplainedDuplication > 0) {
      issues.push(`Video accounting detected ${video.unexplainedDuplication} unexplained duplicate frame(s)`);
    }
    if (video.unexplainedReordering > 0) {
      issues.push(`Video accounting detected ${video.unexplainedReordering} unexplained frame reordering anomaly(ies)`);
    }
    if (this.expectedSourceAudioSamples > 0) {
      if (audio.sourceSamples !== this.expectedSourceAudioSamples) {
        issues.push(`Audio source sample count (${audio.sourceSamples}) does not match expected invariant (${this.expectedSourceAudioSamples})`);
      }
      if (this.isTemporalCardinalityPreserved && audio.muxedSamples !== this.expectedOutputAudioSamples) {
        issues.push(`Audio muxed sample count (${audio.muxedSamples}) does not match expected output invariant (${this.expectedOutputAudioSamples})`);
      }
      if (audio.unexplainedLoss > 0) {
        issues.push(`Audio accounting detected ${audio.unexplainedLoss} unexplained lost audio sample(s)`);
      }
      if (audio.unexplainedDuplication > 0) {
        issues.push(`Audio accounting detected ${audio.unexplainedDuplication} unexplained duplicate audio sample(s)`);
      }
      if (audio.unexplainedReordering > 0) {
        issues.push(`Audio accounting detected ${audio.unexplainedReordering} unexplained audio sample reordering anomaly(ies)`);
      }
    }
    return {
      isReconciled: issues.length === 0,
      issues
    };
  }
};
var ForensicFrameTracker = class {
  _operationId;
  // Video Stage Counters
  _sourceVideoSamples = 0;
  _decodedVideoFrames = 0;
  _queuedVideoFrames = 0;
  _dequeuedVideoFrames = 0;
  _processedVideoFrames = 0;
  _encodedVideoSamples = 0;
  _muxedVideoSamples = 0;
  // Audio Stage Counters
  _sourceAudioSamples = 0;
  _decodedAudioUnits = 0;
  _processedAudioUnits = 0;
  _encodedAudioSamples = 0;
  _muxedAudioSamples = 0;
  // Anomaly Registers
  _unexplainedVideoLoss = 0;
  _unexplainedVideoDuplication = 0;
  _unexplainedVideoReordering = 0;
  _unexplainedAudioLoss = 0;
  _unexplainedAudioDuplication = 0;
  _unexplainedAudioReordering = 0;
  // Sequence and Monotonicity Tracking
  _seenVideoFrameIds = /* @__PURE__ */ new Set();
  _seenVideoPts = /* @__PURE__ */ new Set();
  _lastVideoDtsUs = -1;
  _lastVideoPtsUs = -1;
  _seenAudioPts = /* @__PURE__ */ new Set();
  _lastAudioPtsUs = -1;
  // Operational State
  _lastSuccessfulStage = "INIT";
  _isCompleted = false;
  _isCancelled = false;
  constructor(operationId = "op_forensic_accounting") {
    this._operationId = operationId;
  }
  // --- Video Lifecycle Events ---
  onSourceVideoSample(_index, _ptsUs, dtsUs) {
    this._sourceVideoSamples += 1;
    this._lastSuccessfulStage = "SOURCE_DEMUX";
    if (dtsUs !== void 0) {
      if (this._lastVideoDtsUs >= 0 && dtsUs < this._lastVideoDtsUs) {
        this._unexplainedVideoReordering += 1;
      }
      this._lastVideoDtsUs = dtsUs;
    }
  }
  onDecodedVideoFrame(id, ptsUs, _dtsUs) {
    this._decodedVideoFrames += 1;
    this._lastSuccessfulStage = "VIDEO_DECODE";
    if (this._seenVideoFrameIds.has(id)) {
      this._unexplainedVideoDuplication += 1;
    } else {
      this._seenVideoFrameIds.add(id);
    }
    if (this._seenVideoPts.has(ptsUs)) {
      this._unexplainedVideoDuplication += 1;
    } else {
      this._seenVideoPts.add(ptsUs);
    }
    this._lastVideoPtsUs = ptsUs;
  }
  onQueuedVideoFrame(_id) {
    this._queuedVideoFrames += 1;
    this._lastSuccessfulStage = "FRAME_QUEUE";
  }
  onDequeuedVideoFrame(_id) {
    this._dequeuedVideoFrames += 1;
    this._lastSuccessfulStage = "FRAME_DEQUEUE";
  }
  onProcessedVideoFrame(_id) {
    this._processedVideoFrames += 1;
    this._lastSuccessfulStage = "FRAME_PROCESS";
  }
  onEncodedVideoSample(_id, _ptsUs) {
    this._encodedVideoSamples += 1;
    this._lastSuccessfulStage = "VIDEO_ENCODE";
  }
  onMuxedVideoSample(ptsUs) {
    this._muxedVideoSamples += 1;
    this._lastSuccessfulStage = "MUXING";
    if (this._lastVideoPtsUs >= 0 && ptsUs < this._lastVideoPtsUs && this._encodedVideoSamples > this._muxedVideoSamples) ;
  }
  // --- Audio Lifecycle Events ---
  onSourceAudioSample(_index, ptsUs) {
    this._sourceAudioSamples += 1;
    this._lastSuccessfulStage = "AUDIO_DEMUX";
    if (this._lastAudioPtsUs >= 0 && ptsUs < this._lastAudioPtsUs) {
      this._unexplainedAudioReordering += 1;
    }
    this._lastAudioPtsUs = ptsUs;
  }
  onDecodedAudioUnit(ptsUs) {
    this._decodedAudioUnits += 1;
    this._lastSuccessfulStage = "AUDIO_DECODE";
    if (this._seenAudioPts.has(ptsUs)) {
      this._unexplainedAudioDuplication += 1;
    } else {
      this._seenAudioPts.add(ptsUs);
    }
  }
  onProcessedAudioUnit(_ptsUs) {
    this._processedAudioUnits += 1;
    this._lastSuccessfulStage = "AUDIO_PROCESS";
  }
  onEncodedAudioSample(_ptsUs) {
    this._encodedAudioSamples += 1;
    this._lastSuccessfulStage = "AUDIO_ENCODE";
  }
  onMuxedAudioSample(_ptsUs) {
    this._muxedAudioSamples += 1;
    this._lastSuccessfulStage = "MUXING";
  }
  // --- Operational State Events ---
  onCancelled(lastStage = this._lastSuccessfulStage) {
    this._isCancelled = true;
    this._lastSuccessfulStage = lastStage;
  }
  onError(lastStage, _error) {
    this._lastSuccessfulStage = lastStage;
    this._isCompleted = false;
  }
  markCompleted() {
    this._isCompleted = true;
    this._lastSuccessfulStage = "COMPLETED";
  }
  // --- Reconciliation & Report Generation ---
  generateReport(invariant) {
    if (invariant.isTemporalCardinalityPreserved) {
      const stageDeltas = [
        Math.max(0, this._sourceVideoSamples - this._decodedVideoFrames),
        Math.max(0, this._decodedVideoFrames - this._processedVideoFrames),
        Math.max(0, this._processedVideoFrames - this._encodedVideoSamples),
        Math.max(0, this._encodedVideoSamples - this._muxedVideoSamples)
      ];
      this._unexplainedVideoLoss = stageDeltas.reduce((a, b) => a + b, 0);
      const audioStageDeltas = [
        Math.max(0, this._sourceAudioSamples - this._decodedAudioUnits),
        Math.max(0, this._decodedAudioUnits - this._processedAudioUnits),
        Math.max(0, this._processedAudioUnits - this._encodedAudioSamples),
        Math.max(0, this._encodedAudioSamples - this._muxedAudioSamples)
      ];
      this._unexplainedAudioLoss = audioStageDeltas.reduce((a, b) => a + b, 0);
    }
    const videoAccounting = {
      sourceSamples: this._sourceVideoSamples,
      decodedFrames: this._decodedVideoFrames,
      queuedFrames: this._queuedVideoFrames,
      dequeuedFrames: this._dequeuedVideoFrames,
      processedFrames: this._processedVideoFrames,
      encodedSamples: this._encodedVideoSamples,
      muxedSamples: this._muxedVideoSamples,
      unexplainedLoss: this._unexplainedVideoLoss,
      unexplainedDuplication: this._unexplainedVideoDuplication,
      unexplainedReordering: this._unexplainedVideoReordering
    };
    const audioAccounting = {
      sourceSamples: this._sourceAudioSamples,
      decodedUnits: this._decodedAudioUnits,
      processedUnits: this._processedAudioUnits,
      encodedSamples: this._encodedAudioSamples,
      muxedSamples: this._muxedAudioSamples,
      unexplainedLoss: this._unexplainedAudioLoss,
      unexplainedDuplication: this._unexplainedAudioDuplication,
      unexplainedReordering: this._unexplainedAudioReordering
    };
    const evaluation = invariant.evaluate(videoAccounting, audioAccounting);
    return {
      operationId: this._operationId,
      transformation: invariant.category,
      video: videoAccounting,
      audio: audioAccounting,
      isReconciled: evaluation.isReconciled && !this._isCancelled && this._isCompleted,
      reconciliationDetails: evaluation.issues,
      lastSuccessfulStage: this._lastSuccessfulStage,
      isCompleted: this._isCompleted,
      isCancelled: this._isCancelled,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
};

// src/id.ts
function createMediaAssetId(id) {
  return id;
}
function createMediaArtifactId(id) {
  return id;
}
function createMediaOperationId(id) {
  return id;
}
function createProcessingPlanId(id) {
  return id;
}
function createUploadJobId(id) {
  return id;
}
function createQueueJobId(id) {
  return id;
}
function createStorageReferenceId(id) {
  return id;
}
function createRepresentationSetId(id) {
  return id;
}
function createRepresentationId(id) {
  return id;
}
function createEventId(id) {
  return id;
}

// src/backends/webcodecs/worker-protocol.ts
var WORKER_PROTOCOL_VERSION = "1.0.0";
function createMessageId(prefix = "msg") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}
function serializeVmeError(error, fallbackOperationId) {
  if (error instanceof VmeError) {
    return {
      category: error.category,
      code: error.code,
      message: error.message,
      ...error.operationId ? { operationId: error.operationId } : fallbackOperationId ? { operationId: fallbackOperationId } : {},
      isRetryable: error.isRetryable,
      hasFallback: error.hasFallback,
      timestamp: error.timestamp,
      ...error.cause ? { cause: error.cause } : {},
      ...error.context ? { context: error.context } : {}
    };
  }
  const err = error instanceof Error ? error : new Error(String(error));
  return {
    category: "INTERNAL",
    code: "ERR_WORKER_EXECUTION_FAILED",
    message: err.message || "Worker execution encountered an unexpected error",
    ...fallbackOperationId ? { operationId: fallbackOperationId } : {},
    isRetryable: false,
    hasFallback: false,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function deserializeVmeError(serialized) {
  const validCategories = /* @__PURE__ */ new Set([
    "SOURCE",
    "ANALYSIS",
    "CAPABILITY",
    "PLANNING",
    "PROCESSING",
    "ENCODING",
    "VALIDATION",
    "THUMBNAIL",
    "STORAGE",
    "UPLOAD",
    "QUEUE",
    "RESOURCE",
    "CANCELLATION",
    "CONFIGURATION",
    "INTERNAL"
  ]);
  const category = validCategories.has(serialized.category) ? serialized.category : "INTERNAL";
  return new VmeError({
    category,
    code: serialized.code,
    message: serialized.message,
    ...serialized.operationId ? { operationId: createMediaOperationId(serialized.operationId) } : {},
    isRetryable: serialized.isRetryable,
    hasFallback: serialized.hasFallback,
    timestamp: serialized.timestamp,
    ...serialized.cause ? { cause: serialized.cause } : {},
    ...serialized.context ? { context: serialized.context } : {}
  });
}
var VALID_MESSAGE_TYPES = /* @__PURE__ */ new Set([
  "INIT",
  "TRANSCODE_START",
  "TRANSCODE_CANCEL",
  "DISPOSE",
  "INIT_ACK",
  "TRANSCODE_PROGRESS",
  "TRANSCODE_SUCCESS",
  "TRANSCODE_ERROR",
  "CANCEL_ACK",
  "DISPOSE_ACK"
]);
function isWorkerMessage(value) {
  if (!value || typeof value !== "object") return false;
  const msg = value;
  return typeof msg.protocolVersion === "string" && typeof msg.messageId === "string" && typeof msg.operationId === "string" && typeof msg.type === "string" && typeof msg.protocolTime === "number" && VALID_MESSAGE_TYPES.has(msg.type);
}
function validateWorkerMessage(value) {
  if (!value || typeof value !== "object") {
    throw new VmeError({
      category: "PROCESSING",
      code: "ERR_PROTOCOL_MALFORMED_MESSAGE",
      message: "Incoming worker message must be a non-null object",
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  const msg = value;
  if (typeof msg.protocolVersion !== "string" || msg.protocolVersion !== WORKER_PROTOCOL_VERSION) {
    throw new VmeError({
      category: "PROCESSING",
      code: "ERR_PROTOCOL_UNSUPPORTED_VERSION",
      message: `Unsupported worker protocol version '${String(msg.protocolVersion)}'. Expected '${WORKER_PROTOCOL_VERSION}'`,
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  if (typeof msg.messageId !== "string" || msg.messageId.trim().length === 0) {
    throw new VmeError({
      category: "PROCESSING",
      code: "ERR_PROTOCOL_INVALID_MESSAGE_ID",
      message: "Worker message missing valid messageId",
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  if (typeof msg.operationId !== "string" || msg.operationId.trim().length === 0) {
    throw new VmeError({
      category: "PROCESSING",
      code: "ERR_PROTOCOL_INVALID_OPERATION_ID",
      message: "Worker message missing valid operationId",
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  if (typeof msg.type !== "string" || !VALID_MESSAGE_TYPES.has(msg.type)) {
    throw new VmeError({
      category: "PROCESSING",
      code: "ERR_PROTOCOL_UNKNOWN_MESSAGE_TYPE",
      message: `Unknown worker message type '${String(msg.type)}'`,
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  if (typeof msg.protocolTime !== "number" || !Number.isFinite(msg.protocolTime)) {
    throw new VmeError({
      category: "PROCESSING",
      code: "ERR_PROTOCOL_INVALID_TIMESTAMP",
      message: "Worker message missing valid protocolTime number",
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  return msg;
}

// src/orchestration/context.ts
function createOperationContext(options) {
  return {
    ...options,
    get isCancelled() {
      return options.signal?.aborted ?? false;
    },
    throwIfCancelled() {
      if (options.signal?.aborted) {
        throw new VmeError({
          category: "CANCELLATION",
          code: "ERR_OPERATION_CANCELLED",
          message: "Operation was cancelled",
          operationId: options.operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
  };
}

// src/backends/frame/frame-errors.ts
var FrameLifecycleError = class extends VmeError {
  constructor(message, code, operationId) {
    super({
      category: "INTERNAL",
      code,
      message,
      ...operationId !== void 0 ? { operationId } : {},
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    this.name = "FrameLifecycleError";
  }
};
var QueueClosedError = class extends VmeError {
  constructor(message = "Queue has been closed", operationId) {
    super({
      category: "QUEUE",
      code: "ERR_QUEUE_CLOSED",
      message,
      ...operationId !== void 0 ? { operationId } : {},
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    this.name = "QueueClosedError";
  }
};
var QueueCancelledError = class extends VmeError {
  constructor(message = "Queue operation was cancelled", operationId) {
    super({
      category: "CANCELLATION",
      code: "ERR_QUEUE_CANCELLED",
      message,
      ...operationId !== void 0 ? { operationId } : {},
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    this.name = "QueueCancelledError";
  }
};
var MemoryBudgetExceededError = class extends VmeError {
  constructor(message, operationId) {
    super({
      category: "RESOURCE",
      code: "ERR_MEMORY_BUDGET_EXCEEDED",
      message,
      ...operationId !== void 0 ? { operationId } : {},
      isRetryable: false,
      hasFallback: true,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    this.name = "MemoryBudgetExceededError";
  }
};

// src/backends/frame/vme-frame.ts
var VmeFrame = class {
  id;
  timestampUs;
  durationUs;
  codedWidth;
  codedHeight;
  displayWidth;
  displayHeight;
  format;
  colorSpace;
  rotationDegrees;
  estimatedSizeBytes;
  _handle;
  _onClose;
  _state = "CREATED";
  _refCount = 1;
  constructor(init) {
    this.id = init.id;
    this.timestampUs = init.timestampUs;
    this.durationUs = init.durationUs;
    this.codedWidth = init.codedWidth;
    this.codedHeight = init.codedHeight;
    this.displayWidth = init.displayWidth ?? init.codedWidth;
    this.displayHeight = init.displayHeight ?? init.codedHeight;
    this.format = init.format ?? "RGBA";
    this.colorSpace = init.colorSpace;
    this.rotationDegrees = init.rotationDegrees ?? 0;
    this.estimatedSizeBytes = init.estimatedSizeBytes ?? this.codedWidth * this.codedHeight * 4;
    this._handle = init.handle;
    this._onClose = init.onClose;
    this._state = "OWNED";
  }
  get state() {
    return this._state;
  }
  get refCount() {
    return this._refCount;
  }
  isReleased() {
    return this._state === "RELEASED";
  }
  assertNotReleased(operation) {
    if (this._state === "RELEASED") {
      throw new FrameLifecycleError(
        `Cannot perform '${operation}' on frame '${this.id}': frame has already been released (use-after-release)`,
        "ERR_FRAME_USE_AFTER_RELEASE"
      );
    }
  }
  getHandle() {
    this.assertNotReleased("getHandle");
    return this._handle;
  }
  setState(newState) {
    this.assertNotReleased(`transition to ${newState}`);
    if (newState === "RELEASED") {
      this.release();
      return;
    }
    this._state = newState;
  }
  retain() {
    this.assertNotReleased("retain");
    this._refCount += 1;
    return this;
  }
  release() {
    if (this._state === "RELEASED") {
      throw new FrameLifecycleError(
        `Frame '${this.id}' has already been released (double-release detected)`,
        "ERR_FRAME_DOUBLE_RELEASE"
      );
    }
    this._refCount -= 1;
    if (this._refCount <= 0) {
      this._state = "RELEASED";
      if (this._onClose) {
        try {
          this._onClose();
        } catch {
        }
      }
    }
  }
};

// src/backends/frame/memory-estimator.ts
var FrameMemoryEstimator = class {
  /**
   * Returns conservative estimated frame memory size in bytes.
   */
  static estimateBytes(options) {
    return this.calculateDetailed(options).totalSizeBytes;
  }
  /**
   * Returns detailed plane-by-plane memory breakdown.
   */
  static calculateDetailed(options) {
    const rawWidth = Math.max(1, Math.floor(options.width));
    const rawHeight = Math.max(1, Math.floor(options.height));
    const bitDepth = options.bitDepth && options.bitDepth > 8 ? options.bitDepth : 8;
    const strideAlign = options.rowStrideAlignment && options.rowStrideAlignment > 0 ? options.rowStrideAlignment : 1;
    const bitDepthMultiplier = bitDepth > 8 ? 2 : 1;
    const format = (options.format ?? "RGBA").toUpperCase();
    let planes = [];
    let bytesPerPixel = 4;
    switch (format) {
      case "I420":
      case "YUV420P": {
        bytesPerPixel = 1.5 * bitDepthMultiplier;
        const yStride = Math.ceil(rawWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        const uvWidth = Math.ceil(rawWidth / 2);
        const uvHeight = Math.ceil(rawHeight / 2);
        const uvStride = Math.ceil(uvWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        const ySize = yStride * rawHeight;
        const uSize = uvStride * uvHeight;
        const vSize = uvStride * uvHeight;
        planes = [
          { planeIndex: 0, name: "Y", width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: ySize },
          { planeIndex: 1, name: "U", width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uSize },
          { planeIndex: 2, name: "V", width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: vSize }
        ];
        break;
      }
      case "NV12":
      case "YUV420SP": {
        bytesPerPixel = 1.5 * bitDepthMultiplier;
        const yStride = Math.ceil(rawWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        const uvHeight = Math.ceil(rawHeight / 2);
        const uvStride = Math.ceil(rawWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        const ySize = yStride * rawHeight;
        const uvSize = uvStride * uvHeight;
        planes = [
          { planeIndex: 0, name: "Y", width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: ySize },
          { planeIndex: 1, name: "UV", width: rawWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uvSize }
        ];
        break;
      }
      case "I420A": {
        bytesPerPixel = 2.5 * bitDepthMultiplier;
        const yStride = Math.ceil(rawWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        const uvWidth = Math.ceil(rawWidth / 2);
        const uvHeight = Math.ceil(rawHeight / 2);
        const uvStride = Math.ceil(uvWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        const aStride = yStride;
        const ySize = yStride * rawHeight;
        const uSize = uvStride * uvHeight;
        const vSize = uvStride * uvHeight;
        const aSize = aStride * rawHeight;
        planes = [
          { planeIndex: 0, name: "Y", width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: ySize },
          { planeIndex: 1, name: "U", width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uSize },
          { planeIndex: 2, name: "V", width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: vSize },
          { planeIndex: 3, name: "A", width: rawWidth, height: rawHeight, strideBytes: aStride, sizeBytes: aSize }
        ];
        break;
      }
      case "I422": {
        bytesPerPixel = 2 * bitDepthMultiplier;
        const yStride = Math.ceil(rawWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        const uvWidth = Math.ceil(rawWidth / 2);
        const uvHeight = rawHeight;
        const uvStride = Math.ceil(uvWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        planes = [
          { planeIndex: 0, name: "Y", width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight },
          { planeIndex: 1, name: "U", width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uvStride * uvHeight },
          { planeIndex: 2, name: "V", width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uvStride * uvHeight }
        ];
        break;
      }
      case "I444": {
        bytesPerPixel = 3 * bitDepthMultiplier;
        const yStride = Math.ceil(rawWidth * bitDepthMultiplier / strideAlign) * strideAlign;
        planes = [
          { planeIndex: 0, name: "Y", width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight },
          { planeIndex: 1, name: "U", width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight },
          { planeIndex: 2, name: "V", width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight }
        ];
        break;
      }
      case "RGBA":
      case "BGRA":
      case "NATIVE_SURFACE":
      default: {
        bytesPerPixel = 4 * (bitDepth > 8 ? bitDepth / 8 : 1);
        const bpp = Math.ceil(bytesPerPixel);
        const stride = Math.ceil(rawWidth * bpp / strideAlign) * strideAlign;
        const size = stride * rawHeight;
        planes = [
          { planeIndex: 0, name: "Packed_RGBA", width: rawWidth, height: rawHeight, strideBytes: stride, sizeBytes: size }
        ];
        break;
      }
    }
    const totalSizeBytes = planes.reduce((acc, p) => acc + p.sizeBytes, 0);
    const safeTotal = Number.isFinite(totalSizeBytes) && totalSizeBytes > 0 ? Math.min(totalSizeBytes, Number.MAX_SAFE_INTEGER) : Math.max(1, rawWidth * rawHeight * 4);
    return {
      totalSizeBytes: safeTotal,
      bytesPerPixel,
      planeCount: planes.length,
      planes,
      isAligned: strideAlign > 1
    };
  }
};

// src/backends/frame/memory-budget-policy.ts
var MemoryBudgetPolicy = class {
  // Conservative baseline defaults
  static DEFAULT_DESKTOP_BUDGET_BYTES = 256 * 1024 * 1024;
  // 256MB
  static DEFAULT_MOBILE_BUDGET_BYTES = 96 * 1024 * 1024;
  // 96MB
  static DEFAULT_WORKER_BUDGET_BYTES = 192 * 1024 * 1024;
  // 192MB
  static MIN_QUEUE_FRAMES = 2;
  static MAX_QUEUE_FRAMES = 32;
  /**
   * Computes dynamic memory budget limits based on runtime characteristics.
   */
  static computeLimits(params) {
    const rawWidth = Math.max(2, Math.floor(params.width));
    const rawHeight = Math.max(2, Math.floor(params.height));
    const estimatedFrameBytes = FrameMemoryEstimator.estimateBytes({
      width: rawWidth,
      height: rawHeight,
      format: params.format,
      bitDepth: params.bitDepth
    });
    const isWorker = params.metrics?.platform.includes("worker") ?? false;
    const isMobile = params.metrics?.platform.includes("native") ?? false;
    let poolBudgetBytes;
    if (params.maxMemoryBudgetOverrideBytes && params.maxMemoryBudgetOverrideBytes > 0) {
      poolBudgetBytes = params.maxMemoryBudgetOverrideBytes;
    } else if (params.metrics?.availableMemoryBytes && params.metrics.availableMemoryBytes > 0) {
      poolBudgetBytes = Math.min(
        Math.max(params.metrics.availableMemoryBytes * 0.25, 32 * 1024 * 1024),
        512 * 1024 * 1024
      );
    } else if (isMobile) {
      poolBudgetBytes = this.DEFAULT_MOBILE_BUDGET_BYTES;
    } else if (isWorker) {
      poolBudgetBytes = this.DEFAULT_WORKER_BUDGET_BYTES;
    } else {
      poolBudgetBytes = this.DEFAULT_DESKTOP_BUDGET_BYTES;
    }
    const reservedOverheadBytes = Math.floor(poolBudgetBytes * 0.2);
    const usableQueueBytes = Math.max(estimatedFrameBytes * 2, poolBudgetBytes - reservedOverheadBytes);
    const rawCapacity = Math.floor(usableQueueBytes / estimatedFrameBytes);
    const maxInFlightFrames = Math.max(
      this.MIN_QUEUE_FRAMES,
      Math.min(this.MAX_QUEUE_FRAMES, rawCapacity)
    );
    const maxUncompressedQueueBytes = maxInFlightFrames * estimatedFrameBytes;
    const highWatermarkFrames = maxInFlightFrames;
    const lowWatermarkFrames = Math.max(1, Math.floor(highWatermarkFrames / 2));
    const maxDecoderQueueSize = Math.max(2, Math.floor(maxInFlightFrames / 2));
    const maxEncoderQueueSize = Math.max(2, Math.floor(maxInFlightFrames / 2));
    return {
      maxUncompressedQueueBytes,
      maxInFlightFrames,
      maxDecoderQueueSize,
      maxEncoderQueueSize,
      estimatedFrameBytes,
      reservedOverheadBytes,
      highWatermarkFrames,
      lowWatermarkFrames
    };
  }
};

// src/backends/frame/frame-accountant.ts
var FrameAccountant = class {
  _knownFrameIds = /* @__PURE__ */ new Set();
  _activeFrames = /* @__PURE__ */ new Map();
  _violations = [];
  _createdCount = 0;
  _enqueuedCount = 0;
  _dequeuedCount = 0;
  _processedCount = 0;
  _releasedCount = 0;
  _lastTimestampUs = -1;
  onCreated(frame) {
    this._createdCount += 1;
    if (this._knownFrameIds.has(frame.id)) {
      this._recordViolation({
        frameId: frame.id,
        type: "DUPLICATE_ID",
        message: `Frame with ID '${frame.id}' was created more than once`,
        timestampUs: frame.timestampUs
      });
    } else {
      this._knownFrameIds.add(frame.id);
    }
    if (this._lastTimestampUs >= 0 && frame.timestampUs < this._lastTimestampUs) {
      this._recordViolation({
        frameId: frame.id,
        type: "NON_MONOTONIC_TIMESTAMP",
        message: `Frame '${frame.id}' has timestamp ${frame.timestampUs}us < previous ${this._lastTimestampUs}us`,
        timestampUs: frame.timestampUs
      });
    }
    this._lastTimestampUs = frame.timestampUs;
    this._activeFrames.set(frame.id, frame);
  }
  onEnqueued(_frame) {
    this._enqueuedCount += 1;
  }
  onDequeued(_frame) {
    this._dequeuedCount += 1;
  }
  onProcessed(_frame) {
    this._processedCount += 1;
  }
  onReleased(frame) {
    this._releasedCount += 1;
    this._activeFrames.delete(frame.id);
  }
  _recordViolation(violation) {
    this._violations.push(violation);
  }
  assertNoLeaks() {
    if (this._activeFrames.size > 0) {
      const leakedIds = Array.from(this._activeFrames.keys()).slice(0, 5).join(", ");
      throw new FrameLifecycleError(
        `Memory leak detected: ${this._activeFrames.size} frame(s) remain unreleased (${leakedIds})`,
        "ERR_FRAME_LEAK_DETECTED"
      );
    }
  }
  getSummary() {
    return {
      totalCreated: this._createdCount,
      totalEnqueued: this._enqueuedCount,
      totalDequeued: this._dequeuedCount,
      totalProcessed: this._processedCount,
      totalReleased: this._releasedCount,
      activeCount: this._activeFrames.size,
      leakCount: this._activeFrames.size,
      violations: [...this._violations]
    };
  }
  reset() {
    this._knownFrameIds.clear();
    this._activeFrames.clear();
    this._violations.length = 0;
    this._createdCount = 0;
    this._enqueuedCount = 0;
    this._dequeuedCount = 0;
    this._processedCount = 0;
    this._releasedCount = 0;
    this._lastTimestampUs = -1;
  }
};

// src/backends/frame/bounded-frame-queue.ts
var BoundedFrameQueue = class {
  _maxCapacity;
  _maxMemoryBytes;
  _queue = [];
  _waitingProducers = [];
  _waitingConsumers = [];
  _currentMemoryBytes = 0;
  _peakFrames = 0;
  _peakMemoryBytes = 0;
  _totalEnqueued = 0;
  _totalDequeued = 0;
  _backpressureEventCount = 0;
  _totalWaitDurationMs = 0;
  _isClosed = false;
  _isCancelled = false;
  _cancelReason;
  constructor(options) {
    this._maxCapacity = Math.max(1, options?.maxCapacity ?? 8);
    this._maxMemoryBytes = Math.max(1024, options?.maxMemoryBytes ?? 128 * 1024 * 1024);
    if (options?.signal) {
      if (options.signal.aborted) {
        this.cancel("AbortSignal already triggered");
      } else {
        options.signal.addEventListener("abort", () => {
          this.cancel("AbortSignal triggered on queue");
        });
      }
    }
  }
  get capacity() {
    return this._maxCapacity;
  }
  get maxMemoryBytes() {
    return this._maxMemoryBytes;
  }
  size() {
    return this._queue.length;
  }
  currentMemoryBytes() {
    return this._currentMemoryBytes;
  }
  isClosed() {
    return this._isClosed;
  }
  isCancelled() {
    return this._isCancelled;
  }
  async enqueue(frame, signal) {
    if (this._isCancelled || signal?.aborted) {
      frame.release();
      throw new QueueCancelledError(this._cancelReason ?? "Queue operation was cancelled");
    }
    if (this._isClosed) {
      frame.release();
      throw new QueueClosedError("Cannot enqueue to closed queue");
    }
    if (this._waitingConsumers.length > 0) {
      const consumer = this._waitingConsumers.shift();
      if (consumer) {
        this._totalEnqueued += 1;
        this._totalDequeued += 1;
        consumer.resolve(frame);
        return;
      }
    }
    const frameBytes = frame.estimatedSizeBytes;
    if (this._queue.length < this._maxCapacity && (this._queue.length === 0 || this._currentMemoryBytes + frameBytes <= this._maxMemoryBytes)) {
      this._pushFrame(frame, frameBytes);
      return;
    }
    this._backpressureEventCount += 1;
    const startTime = Date.now();
    return new Promise((resolve, reject) => {
      let abortHandler;
      const producerRecord = {
        frame,
        bytes: frameBytes,
        startTime,
        signal,
        resolve: () => {
          if (signal && abortHandler) {
            signal.removeEventListener("abort", abortHandler);
          }
          this._totalWaitDurationMs += Date.now() - startTime;
          resolve();
        },
        reject: (err) => {
          if (signal && abortHandler) {
            signal.removeEventListener("abort", abortHandler);
          }
          reject(err);
        }
      };
      if (signal) {
        abortHandler = () => {
          const idx = this._waitingProducers.indexOf(producerRecord);
          if (idx !== -1) {
            this._waitingProducers.splice(idx, 1);
            frame.release();
            producerRecord.reject(new QueueCancelledError("Enqueue operation aborted by signal"));
          }
        };
        signal.addEventListener("abort", abortHandler);
      }
      this._waitingProducers.push(producerRecord);
    });
  }
  async dequeue(signal) {
    if (this._isCancelled || signal?.aborted) {
      throw new QueueCancelledError(this._cancelReason ?? "Queue operation was cancelled");
    }
    if (this._queue.length > 0) {
      const frame = this._popFrame();
      this._drainWaitingProducers();
      return frame;
    }
    if (this._isClosed) {
      return void 0;
    }
    const startTime = Date.now();
    return new Promise((resolve, reject) => {
      let abortHandler;
      const consumerRecord = {
        startTime,
        signal,
        resolve: (frame) => {
          if (signal && abortHandler) {
            signal.removeEventListener("abort", abortHandler);
          }
          this._totalWaitDurationMs += Date.now() - startTime;
          resolve(frame);
        },
        reject: (err) => {
          if (signal && abortHandler) {
            signal.removeEventListener("abort", abortHandler);
          }
          reject(err);
        }
      };
      if (signal) {
        abortHandler = () => {
          const idx = this._waitingConsumers.indexOf(consumerRecord);
          if (idx !== -1) {
            this._waitingConsumers.splice(idx, 1);
            consumerRecord.reject(new QueueCancelledError("Dequeue operation aborted by signal"));
          }
        };
        signal.addEventListener("abort", abortHandler);
      }
      this._waitingConsumers.push(consumerRecord);
    });
  }
  _pushFrame(frame, bytes) {
    this._queue.push(frame);
    this._currentMemoryBytes += bytes;
    this._totalEnqueued += 1;
    if (this._queue.length > this._peakFrames) {
      this._peakFrames = this._queue.length;
    }
    if (this._currentMemoryBytes > this._peakMemoryBytes) {
      this._peakMemoryBytes = this._currentMemoryBytes;
    }
  }
  _popFrame() {
    const frame = this._queue.shift();
    if (frame) {
      this._currentMemoryBytes = Math.max(0, this._currentMemoryBytes - frame.estimatedSizeBytes);
      this._totalDequeued += 1;
    }
    return frame;
  }
  _drainWaitingProducers() {
    while (this._waitingProducers.length > 0) {
      const firstProducer = this._waitingProducers[0];
      if (!firstProducer) break;
      const hasCapacity = this._queue.length < this._maxCapacity && (this._queue.length === 0 || this._currentMemoryBytes + firstProducer.bytes <= this._maxMemoryBytes);
      if (!hasCapacity) break;
      const producer = this._waitingProducers.shift();
      if (producer) {
        this._pushFrame(producer.frame, producer.bytes);
        producer.resolve();
      }
    }
  }
  close() {
    if (this._isClosed) return;
    this._isClosed = true;
    while (this._waitingConsumers.length > 0) {
      const consumer = this._waitingConsumers.shift();
      if (consumer) {
        consumer.resolve(void 0);
      }
    }
    while (this._waitingProducers.length > 0) {
      const producer = this._waitingProducers.shift();
      if (producer) {
        producer.frame.release();
        producer.reject(new QueueClosedError("Queue closed while producer was waiting"));
      }
    }
  }
  cancel(reason = "Operation was cancelled") {
    if (this._isCancelled) return;
    this._isCancelled = true;
    this._isClosed = true;
    this._cancelReason = reason;
    while (this._queue.length > 0) {
      const frame = this._queue.shift();
      if (frame && !frame.isReleased()) {
        frame.release();
      }
    }
    this._currentMemoryBytes = 0;
    while (this._waitingConsumers.length > 0) {
      const consumer = this._waitingConsumers.shift();
      if (consumer) {
        consumer.reject(new QueueCancelledError(reason));
      }
    }
    while (this._waitingProducers.length > 0) {
      const producer = this._waitingProducers.shift();
      if (producer) {
        if (!producer.frame.isReleased()) {
          producer.frame.release();
        }
        producer.reject(new QueueCancelledError(reason));
      }
    }
  }
  getTelemetry() {
    return {
      currentFrames: this._queue.length,
      currentMemoryBytes: this._currentMemoryBytes,
      peakFrames: this._peakFrames,
      peakMemoryBytes: this._peakMemoryBytes,
      totalEnqueued: this._totalEnqueued,
      totalDequeued: this._totalDequeued,
      backpressureEventCount: this._backpressureEventCount,
      totalWaitDurationMs: this._totalWaitDurationMs,
      isClosed: this._isClosed,
      isCancelled: this._isCancelled
    };
  }
};

// src/backends/webcodecs/worker-pipeline-executor.ts
var InMemoryBytePayload = class {
  kind = "byte_readable";
  sizeBytes;
  mimeType;
  _buffer;
  constructor(buffer, mimeType = "video/mp4") {
    this._buffer = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    this.sizeBytes = this._buffer.byteLength;
    this.mimeType = mimeType;
  }
  async readRange(start, end) {
    if (start < 0 || end <= start || start >= this.sizeBytes) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_INVALID_BYTE_RANGE",
        message: `Invalid byte range [${start}, ${end}) for input size ${this.sizeBytes}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const clampedEnd = Math.min(end, this.sizeBytes);
    return this._buffer.subarray(start, clampedEnd);
  }
};
function normalizeExtradata(desc) {
  if (!desc) return void 0;
  if (desc instanceof Uint8Array) return desc;
  if (desc instanceof ArrayBuffer) return new Uint8Array(desc);
  if (ArrayBuffer.isView(desc)) {
    return new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength);
  }
  return void 0;
}
var WorkerPipelineExecutor = class {
  frameProcessor = new VideoFrameProcessor();
  accountant = new FrameAccountant();
  abortController = null;
  isProcessing = false;
  activeVideoEncoder = null;
  activeVideoDecoder = null;
  activeAudioEncoder = null;
  activeAudioDecoder = null;
  activeFrameQueue = null;
  async execute(command, onProgress) {
    if (this.isProcessing) {
      throw new VmeError({
        category: "INTERNAL",
        code: "ERR_WORKER_BUSY",
        message: "Worker is currently executing another transcode operation",
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    this.isProcessing = true;
    this.abortController = new AbortController();
    this.accountant.reset();
    const startTime = performance.now();
    const plan = command.plan;
    const activeSegment = command.segment ?? plan.decisionMetadata?.selectedSegment;
    const startUs = activeSegment ? Math.round(activeSegment.startTimeSeconds * 1e6) : 0;
    const endUs = activeSegment ? Math.round(activeSegment.endTimeSeconds * 1e6) : Infinity;
    const target = plan.targetOutputs[0];
    const width = target?.resolution?.width ?? 1280;
    const height = target?.resolution?.height ?? 720;
    const bitrate = target?.bitrateBps ?? 2e6;
    const fps = 30;
    const isAudioPreserved = plan.decisionMetadata?.audioPreserved !== false;
    let payload;
    if (command.source.blob) {
      payload = new BrowserBlobPayload(command.source.blob);
    } else if (command.source.buffer) {
      payload = new InMemoryBytePayload(command.source.buffer, command.source.mimeType);
    } else {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_INVALID_MEDIA_SOURCE",
        message: "Worker received empty or invalid source payload",
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    let codec;
    const rawCodec = plan.decisionMetadata?.codec || target?.codec || "h264";
    if (rawCodec === "vp9") {
      codec = "vp09.00.10.08";
    } else if (rawCodec.startsWith("avc1.") && rawCodec.length >= 11) {
      codec = rawCodec;
    } else {
      const resolved = await AvcCodecSelector.selectSupportedConfig({
        width,
        height,
        framerate: fps,
        bitrateBps: bitrate
      });
      codec = resolved.codec;
    }
    const mockContext = createOperationContext({
      operationId: createMediaOperationId(command.operationId),
      assetId: plan.assetId ?? createMediaAssetId("asset_worker"),
      signal: this.abortController.signal
    });
    const isobmff = await IsobmffParser.parse(payload, mockContext);
    mockContext.throwIfCancelled();
    if (isobmff.parseErrors.length > 0 && !isobmff.videoTrack) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_PARSE_FAILED",
        message: `ISO-BMFF parsing failed: ${isobmff.parseErrors[0]?.message ?? "Unknown error"}`,
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const vTrack = isobmff.videoTrack;
    if (!vTrack) {
      throw new VmeError({
        category: "PROCESSING",
        code: "ERR_VIDEO_STREAM_MISSING",
        message: "No video track found in source container for transcoding",
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const sourceSize = "sizeBytes" in payload && typeof payload.sizeBytes === "number" ? payload.sizeBytes : void 0;
    const videoSampleIndex = SampleIndexBuilder.build(
      vTrack.sampleTable.rawTables,
      sourceSize !== void 0 ? { sourceSize } : void 0
    );
    const videoReader = new VideoSampleReader({ payload, sampleIndex: videoSampleIndex });
    const videoResolver = new TrackTimingResolver({
      timescale: vTrack.timescale > 0 ? vTrack.timescale : 1e3,
      totalSamples: videoSampleIndex.totalSamples,
      ...vTrack.sampleTable.stts !== void 0 ? { stts: vTrack.sampleTable.stts } : {},
      ...vTrack.sampleTable.ctts !== void 0 ? { ctts: vTrack.sampleTable.ctts } : {},
      ...vTrack.editList !== void 0 ? { elst: vTrack.editList } : {},
      ...vTrack.sampleTable.keyframeIndices.length > 0 ? { keyframeIndices: vTrack.sampleTable.keyframeIndices } : {}
    });
    const avcConfig = AvcSampleAdapter.createDecoderConfig({
      codec: vTrack.codecString ?? vTrack.sampleTable.codec ?? "avc1.42E01E",
      codedWidth: vTrack.width ?? width,
      codedHeight: vTrack.height ?? height,
      ...vTrack.description ? { description: vTrack.description } : {}
    });
    const aTrack = isobmff.audioTrack;
    const hasAudio = Boolean(isAudioPreserved && aTrack && aTrack.sampleTable.totalSamples > 0);
    let audioSampleIndex;
    let audioReader;
    let audioResolver;
    let audioConfig;
    if (hasAudio && aTrack) {
      audioSampleIndex = SampleIndexBuilder.build(
        aTrack.sampleTable.rawTables,
        sourceSize !== void 0 ? { sourceSize } : void 0
      );
      audioReader = new AudioSampleReader({ payload, sampleIndex: audioSampleIndex });
      audioResolver = new TrackTimingResolver({
        timescale: aTrack.timescale > 0 ? aTrack.timescale : 44100,
        totalSamples: audioSampleIndex.totalSamples,
        ...aTrack.sampleTable.stts !== void 0 ? { stts: aTrack.sampleTable.stts } : {},
        ...aTrack.editList !== void 0 ? { elst: aTrack.editList } : {}
      });
      audioConfig = AacSampleAdapter.createDecoderConfig({
        codec: aTrack.codecString ?? aTrack.sampleTable.codec ?? "mp4a.40.2",
        sampleRate: aTrack.sampleTable.sampleRateHz ?? 44100,
        numberOfChannels: aTrack.sampleTable.channelCount ?? 2,
        ...aTrack.description ? { description: aTrack.description } : {}
      });
    }
    const memoryLimits = MemoryBudgetPolicy.computeLimits({
      width,
      height,
      format: "RGBA",
      maxMemoryBudgetOverrideBytes: command.options?.maxMemoryBudgetOverrideBytes
    });
    const frameQueue = new BoundedFrameQueue({
      maxCapacity: memoryLimits.maxInFlightFrames,
      maxMemoryBytes: memoryLimits.maxUncompressedQueueBytes,
      signal: this.abortController.signal
    });
    this.activeFrameQueue = frameQueue;
    const muxer = new Mp4Muxer();
    let videoTrackConfigured = false;
    let audioTrackConfigured = false;
    let runtimeError = null;
    let totalFramesProcessed = 0;
    let decodedFrameCount = 0;
    let encodedFrameCount = 0;
    let droppedFrameCount = 0;
    const tracker = new ForensicFrameTracker(command.operationId);
    const audioEncoderLifecycle = new AudioEncoderLifecycle({
      onChunk: (chunk, metadata) => {
        tracker.onMuxedAudioSample(chunk.timestamp);
        if (!audioTrackConfigured && muxer.addAudioTrack) {
          const desc = normalizeExtradata(
            chunk.description ?? metadata?.decoderConfig?.description ?? audioConfig?.description
          );
          if (!desc || desc.byteLength === 0) {
            runtimeError = new VmeError({
              category: "PROCESSING",
              code: "ERR_FRAME_PROCESSING_FAILED",
              message: "Missing required dynamic AudioSpecificConfig description from AudioEncoder output metadata",
              isRetryable: false,
              hasFallback: false,
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            });
            return;
          }
          muxer.addAudioTrack({
            codec: "mp4a.40.2",
            sampleRate: audioConfig?.sampleRate ?? 44100,
            numberOfChannels: audioConfig?.numberOfChannels ?? 2,
            description: desc
          });
          audioTrackConfigured = true;
        }
        if (muxer.addAudioSample) {
          const normalizedChunk = startUs > 0 ? { ...chunk, timestamp: Math.max(0, chunk.timestamp - startUs) } : chunk;
          muxer.addAudioSample(normalizedChunk);
        }
      },
      onError: (err) => {
        runtimeError = err;
      },
      signal: this.abortController.signal
    });
    this.activeAudioEncoder = audioEncoderLifecycle;
    const audioDecoderLifecycle = new AudioDecoderLifecycle({
      onAudioData: (audioData) => {
        mockContext.throwIfCancelled();
        try {
          if (activeSegment && audioData.timestamp < startUs) {
            return;
          }
          tracker.onDecodedAudioUnit(audioData.timestamp);
          tracker.onProcessedAudioUnit(audioData.timestamp);
          tracker.onEncodedAudioSample(audioData.timestamp);
          audioEncoderLifecycle.encode(audioData);
        } finally {
          audioData.close();
        }
      },
      onError: (err) => {
        runtimeError = err;
      },
      signal: this.abortController.signal
    });
    this.activeAudioDecoder = audioDecoderLifecycle;
    let chunkIndex = 0;
    let maxEncodeGapMs = 0;
    let lastEncodeTimestamp = startTime;
    let closedFrameCount = 0;
    const videoEncoderLifecycle = new VideoEncoderLifecycle({
      onChunk: (chunk, metadata) => {
        const cIdx = chunkIndex++;
        if (cIdx < 5 || cIdx % 100 === 0 || cIdx >= videoSampleIndex.totalSamples - 5) {
          console.log(
            `[VME][ENCODE][CHUNK] chunkIndex=${cIdx}/${videoSampleIndex.totalSamples} timestamp=${chunk.timestamp} duration=${chunk.duration ?? 0} byteLength=${chunk.byteLength}`
          );
        }
        tracker.onMuxedVideoSample(chunk.timestamp);
        if (!videoTrackConfigured) {
          const description = normalizeExtradata(
            chunk.description ?? metadata?.decoderConfig?.description ?? avcConfig.description
          );
          if (!description || description.byteLength === 0) {
            runtimeError = new VmeError({
              category: "PROCESSING",
              code: "ERR_FRAME_PROCESSING_FAILED",
              message: "Missing required AVC description from VideoEncoder output metadata",
              isRetryable: false,
              hasFallback: false,
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            });
            return;
          }
          muxer.addVideoTrack({
            codec,
            width,
            height,
            description,
            rotation: 0
          });
          videoTrackConfigured = true;
        }
        const normalizedChunk = startUs > 0 ? { ...chunk, timestamp: Math.max(0, chunk.timestamp - startUs) } : chunk;
        muxer.addVideoSample(normalizedChunk);
      },
      onError: (err) => {
        runtimeError = err;
      },
      signal: this.abortController.signal
    });
    this.activeVideoEncoder = videoEncoderLifecycle;
    let lastSuccessfulTimestampUs = 0;
    let lastSampleIndex = 0;
    let lastTiming = null;
    const videoDecoderLifecycle = new VideoDecoderLifecycle({
      onFrame: (frame) => {
        mockContext.throwIfCancelled();
        const frameIndex = decodedFrameCount++;
        const framePts = frame.timestamp ?? 0;
        lastSuccessfulTimestampUs = framePts;
        if (frameIndex < 5 || frameIndex % 100 === 0 || frameIndex >= videoSampleIndex.totalSamples - 5) {
          console.log(
            `[VME][DECODE][FRAME] frameIndex=${frameIndex}/${videoSampleIndex.totalSamples} ptsUs=${framePts} activeFrames=${videoDecoderLifecycle.activeFrameCount} queueSize=${frameQueue.size()}`
          );
        }
        const vmeFrame = new VmeFrame({
          id: `f_${frameIndex}`,
          timestampUs: framePts,
          codedWidth: frame.codedWidth ?? width,
          codedHeight: frame.codedHeight ?? height,
          handle: {
            kind: "webcodecs",
            internalRef: frame
          },
          onClose: () => {
            if (typeof frame.close === "function") {
              frame.close();
            }
          }
        });
        this.accountant.onCreated(vmeFrame);
        this.accountant.onEnqueued(vmeFrame);
        tracker.onDecodedVideoFrame(vmeFrame.id, framePts);
        tracker.onQueuedVideoFrame(vmeFrame.id);
        frameQueue.enqueue(vmeFrame, this.abortController?.signal).catch((err) => {
          if (!this.abortController?.signal.aborted && !runtimeError) {
            runtimeError = err instanceof VmeError ? err : new VmeError({
              category: "PROCESSING",
              code: "ERR_FRAME_QUEUE_FAILURE",
              message: err instanceof Error ? err.message : String(err),
              isRetryable: false,
              hasFallback: false,
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            });
          }
        });
      },
      onError: (err) => {
        console.error("[VME][DECODE][ERROR]", JSON.stringify({
          sampleIndex: lastSampleIndex,
          timestampUs: lastTiming?.ptsUs ?? 0,
          durationUs: lastTiming?.durationUs ?? 0,
          keyFrame: lastTiming?.isKeyframe ?? false,
          decodedFrameCount,
          lastSuccessfulTimestampUs,
          expectedDurationUs: vTrack.durationSeconds ? Math.round(vTrack.durationSeconds * 1e6) : 0,
          queueState: {
            size: frameQueue.size(),
            capacity: frameQueue.capacity,
            memoryBytes: frameQueue.currentMemoryBytes()
          },
          decoderState: videoDecoderLifecycle.state,
          errorMessage: err.message
        }, null, 2));
        runtimeError = err;
      },
      signal: this.abortController.signal
    });
    this.activeVideoDecoder = videoDecoderLifecycle;
    const consumerLoopPromise = (async () => {
      while (true) {
        if (this.abortController?.signal.aborted) break;
        const vmeFrame = await frameQueue.dequeue(this.abortController?.signal);
        if (!vmeFrame) {
          break;
        }
        this.accountant.onDequeued(vmeFrame);
        tracker.onDequeuedVideoFrame(vmeFrame.id);
        try {
          const framePts = vmeFrame.timestampUs;
          if (activeSegment && framePts < startUs) {
            continue;
          }
          const handle = vmeFrame.getHandle();
          const rawFrame = handle.internalRef;
          const orientation = VideoOrientationAuthority.normalize(
            vTrack.rotation ?? plan.decisionMetadata?.sourceOrientationDegrees
          );
          const processed = this.frameProcessor.processFrame(
            rawFrame,
            {
              targetResolution: { width, height },
              fpsAction: "preserve",
              orientation
            }
          );
          if (processed.isKept) {
            const isFirstRetained = activeSegment !== void 0 && totalFramesProcessed === 0;
            const keyFrameNeeded = isFirstRetained || totalFramesProcessed % 30 === 0;
            tracker.onProcessedVideoFrame(vmeFrame.id);
            tracker.onEncodedVideoSample(vmeFrame.id, framePts);
            const now = performance.now();
            const elapsedSinceLastEncode = now - lastEncodeTimestamp;
            lastEncodeTimestamp = now;
            if (elapsedSinceLastEncode > maxEncodeGapMs && totalFramesProcessed > 0) {
              maxEncodeGapMs = elapsedSinceLastEncode;
            }
            if (totalFramesProcessed < 5 || totalFramesProcessed % 100 === 0 || totalFramesProcessed >= videoSampleIndex.totalSamples - 5) {
              console.log(
                `[VME][ENCODE][FRAME] frameIndex=${totalFramesProcessed}/${videoSampleIndex.totalSamples} ptsUs=${framePts} encodeQueueSize=${videoEncoderLifecycle.encodeQueueSize} activeFrameCount=${videoDecoderLifecycle.activeFrameCount} frameQueueSize=${frameQueue.size()} elapsedMs=${elapsedSinceLastEncode.toFixed(1)}`
              );
            }
            videoEncoderLifecycle.encode(processed.frame, {
              keyFrame: keyFrameNeeded
            });
            if (processed.frame !== rawFrame && typeof processed.frame.close === "function") {
              try {
                processed.frame.close();
              } catch {
              }
            }
            totalFramesProcessed++;
            encodedFrameCount++;
            if (onProgress && (totalFramesProcessed % 10 === 0 || totalFramesProcessed === 1 || totalFramesProcessed === videoSampleIndex.totalSamples)) {
              const elapsedSec = (performance.now() - startTime) / 1e3;
              const videoRatio = totalFramesProcessed / Math.max(1, videoSampleIndex.totalSamples);
              onProgress({
                stage: "processing",
                processedFrames: totalFramesProcessed,
                totalFrames: videoSampleIndex.totalSamples,
                progressRatio: Math.min(0.85, videoRatio * 0.85),
                throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
                currentMemoryBytes: frameQueue.currentMemoryBytes()
              });
            }
          } else {
            droppedFrameCount++;
          }
          this.accountant.onProcessed(vmeFrame);
        } finally {
          this.accountant.onReleased(vmeFrame);
          if (!vmeFrame.isReleased()) {
            vmeFrame.release();
          }
          const cCount = ++closedFrameCount;
          if (cCount < 5 || cCount % 100 === 0 || cCount >= videoSampleIndex.totalSamples - 5) {
            console.log(
              `[VME][ENCODE][FRAME_CLOSE] frameIndex=${vmeFrame.id} closedCount=${cCount} activeFrames=${videoDecoderLifecycle.activeFrameCount}`
            );
          }
        }
      }
    })();
    try {
      videoEncoderLifecycle.configure({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration: "prefer-hardware",
        bitrateMode: "variable",
        latencyMode: "quality",
        avc: { format: "avc" }
      });
      console.log(
        `[VME][ENCODE][START] VideoEncoder starting for ${videoSampleIndex.totalSamples} samples, target=${width}x${height}@${fps}fps, codec=${codec}`
      );
      console.log(
        `[VME][DECODE][START] VideoDecoder starting for ${videoSampleIndex.totalSamples} samples, target=${width}x${height}@${fps}fps, codec=${codec}`
      );
      console.log(
        `[VME][DECODE][CONFIG] ${JSON.stringify({
          codec: avcConfig.codec,
          codedWidth: avcConfig.codedWidth,
          codedHeight: avcConfig.codedHeight,
          descriptionBytes: avcConfig.description?.byteLength ?? 0
        })}`
      );
      videoDecoderLifecycle.configure({
        hardwareAcceleration: "prefer-hardware",
        ...avcConfig
      });
      if (hasAudio && audioConfig) {
        audioEncoderLifecycle.configure({
          codec: "mp4a.40.2",
          sampleRate: audioConfig.sampleRate,
          numberOfChannels: audioConfig.numberOfChannels,
          bitrate: 128e3
        });
        audioDecoderLifecycle.configure(audioConfig);
      }
      let waitCount = 0;
      for (let i = 0; i < videoSampleIndex.totalSamples; i++) {
        mockContext.throwIfCancelled();
        if (runtimeError) throw runtimeError;
        lastSampleIndex = i;
        const timing = videoResolver.resolveSampleTiming(i);
        lastTiming = timing;
        tracker.onSourceVideoSample(i, timing.ptsUs, timing.dtsUs);
        if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
          if (timing.ptsUs > endUs) break;
          if (timing.ptsUs < startUs && !timing.isKeyframe) continue;
        }
        while (videoDecoderLifecycle.decodeQueueSize > 24 || videoEncoderLifecycle.encodeQueueSize > 24 || frameQueue.size() >= frameQueue.capacity || videoDecoderLifecycle.activeFrameCount > 32) {
          mockContext.throwIfCancelled();
          if (runtimeError) throw runtimeError;
          waitCount++;
          if (waitCount === 1 || waitCount % 50 === 0) {
            const reason = videoDecoderLifecycle.decodeQueueSize > 24 ? "decodeQueueSize" : videoEncoderLifecycle.encodeQueueSize > 24 ? "encodeQueueSize" : frameQueue.size() >= frameQueue.capacity ? "frameQueueFull" : "activeFramesMax";
            console.log(
              `[VME][ENCODE][WAIT] reason=${reason} decodeQueueSize=${videoDecoderLifecycle.decodeQueueSize} encodeQueueSize=${videoEncoderLifecycle.encodeQueueSize} frameQueueSize=${frameQueue.size()} activeFrameCount=${videoDecoderLifecycle.activeFrameCount}`
            );
          }
          await new Promise((r) => setTimeout(r, 1));
        }
        if (i < 5 || i % 100 === 0 || i >= videoSampleIndex.totalSamples - 5) {
          console.log(
            `[VME][DECODE][SAMPLE] sampleIndex=${i}/${videoSampleIndex.totalSamples} ptsUs=${timing.ptsUs} durUs=${timing.durationUs} key=${timing.isKeyframe} decodeQueueSize=${videoDecoderLifecycle.decodeQueueSize} frameQueue=${frameQueue.size()}`
          );
        }
        const sampleBytes = await videoReader.readSample(i);
        const preparedBytes = AvcSampleAdapter.prepareSample(
          sampleBytes,
          vTrack.nalLengthSize ?? 4
        );
        videoDecoderLifecycle.decode({
          type: timing.isKeyframe ? "key" : "delta",
          timestamp: timing.ptsUs,
          duration: timing.durationUs,
          data: preparedBytes
        });
      }
      console.log(
        `[VME][DECODE][FLUSH] Starting VideoDecoder flush (decoded=${decodedFrameCount}, queueSize=${frameQueue.size()})...`
      );
      await videoDecoderLifecycle.flush();
      console.log(
        `[VME][DECODE][COMPLETE] VideoDecoder flush complete, totalDecoded=${decodedFrameCount}`
      );
      frameQueue.close();
      await consumerLoopPromise;
      console.log(`[VME][ENCODE][FLUSH_START] Starting VideoEncoder flush (encoded=${encodedFrameCount})...`);
      await videoEncoderLifecycle.flush();
      console.log(`[VME][ENCODE][FLUSH_COMPLETE] VideoEncoder flush complete`);
      console.log(
        `[VME][ENCODE][COMPLETE] totalDecoded=${decodedFrameCount}, totalProcessed=${totalFramesProcessed}, totalEncoded=${encodedFrameCount}, totalClosed=${closedFrameCount}, maxEncodeGapMs=${maxEncodeGapMs.toFixed(1)}`
      );
      try {
        videoEncoderLifecycle.close();
      } catch {
      }
      this.activeVideoEncoder = null;
      try {
        videoDecoderLifecycle.close();
      } catch {
      }
      this.activeVideoDecoder = null;
      if (hasAudio && audioReader && audioResolver) {
        const isSourceAac = Boolean(
          aTrack && AacSampleAdapter.isAacCodec(aTrack.codecString ?? aTrack.sampleTable.codec ?? "mp4a.40.2")
        );
        const totalAudioSamples = audioSampleIndex?.totalSamples ?? 0;
        if (isSourceAac) {
          console.log(`[VME][AUDIO] Direct AAC passthrough remuxing (${totalAudioSamples} samples)...`);
          if (!audioTrackConfigured && muxer.addAudioTrack) {
            const aacDescription = audioConfig?.description ?? (aTrack?.description && aTrack.description.byteLength > 0 ? aTrack.description : AacSampleAdapter.synthesizeAudioSpecificConfig(
              aTrack?.sampleTable.sampleRateHz ?? 44100,
              aTrack?.sampleTable.channelCount ?? 2
            ));
            muxer.addAudioTrack({
              codec: audioConfig?.codec ?? "mp4a.40.2",
              sampleRate: audioConfig?.sampleRate ?? 44100,
              numberOfChannels: audioConfig?.numberOfChannels ?? 2,
              description: aacDescription
            });
            audioTrackConfigured = true;
          }
          for (let i = 0; i < totalAudioSamples; i++) {
            mockContext.throwIfCancelled();
            if (runtimeError) throw runtimeError;
            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);
            if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
              if (timing.ptsUs > endUs) break;
              if (timing.ptsUs < startUs) continue;
            }
            const sampleBytes = await audioReader.readSample(i);
            const samplePtsUs = startUs > 0 ? Math.max(0, timing.ptsUs - startUs) : timing.ptsUs;
            tracker.onDecodedAudioUnit(timing.ptsUs);
            tracker.onProcessedAudioUnit(timing.ptsUs);
            tracker.onEncodedAudioSample(timing.ptsUs);
            tracker.onMuxedAudioSample(samplePtsUs);
            if (muxer.addAudioSample) {
              muxer.addAudioSample({
                type: "key",
                timestamp: samplePtsUs,
                duration: timing.durationUs,
                byteLength: sampleBytes.byteLength,
                copyTo: (dest) => dest.set(sampleBytes)
              });
            }
            if (onProgress && (i % 200 === 0 || i === totalAudioSamples - 1)) {
              const elapsedSec = (performance.now() - startTime) / 1e3;
              const audioProgress = 0.85 + 0.1 * (i + 1) / Math.max(1, totalAudioSamples);
              onProgress({
                stage: "processing",
                processedFrames: totalFramesProcessed,
                totalFrames: videoSampleIndex.totalSamples,
                progressRatio: Math.min(0.95, audioProgress),
                throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
                currentMemoryBytes: frameQueue.currentMemoryBytes()
              });
            }
          }
        } else {
          for (let i = 0; i < totalAudioSamples; i++) {
            mockContext.throwIfCancelled();
            if (runtimeError) throw runtimeError;
            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);
            if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
              if (timing.ptsUs > endUs) break;
              if (timing.ptsUs < startUs) continue;
            }
            const audioBytes = await audioReader.readSample(i);
            audioDecoderLifecycle.decode({
              type: "key",
              timestamp: timing.ptsUs,
              duration: timing.durationUs,
              data: audioBytes
            });
            if (onProgress && (i % 200 === 0 || i === totalAudioSamples - 1)) {
              const elapsedSec = (performance.now() - startTime) / 1e3;
              const audioProgress = 0.85 + 0.1 * (i + 1) / Math.max(1, totalAudioSamples);
              onProgress({
                stage: "processing",
                processedFrames: totalFramesProcessed,
                totalFrames: videoSampleIndex.totalSamples,
                progressRatio: Math.min(0.95, audioProgress),
                throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
                currentMemoryBytes: frameQueue.currentMemoryBytes()
              });
            }
          }
          await audioDecoderLifecycle.flush();
          await audioEncoderLifecycle.flush();
        }
        try {
          audioDecoderLifecycle.close();
        } catch {
        }
        this.activeAudioDecoder = null;
        try {
          audioEncoderLifecycle.close();
        } catch {
        }
        this.activeAudioEncoder = null;
      }
      this.accountant.assertNoLeaks();
      if (!videoTrackConfigured) {
        if (!avcConfig.description || avcConfig.description.byteLength === 0) {
          throw new VmeError({
            category: "PROCESSING",
            code: "ERR_FRAME_PROCESSING_FAILED",
            message: "No video frames were encoded or missing AVC description",
            isRetryable: false,
            hasFallback: false,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
        muxer.addVideoTrack({
          codec,
          width,
          height,
          description: avcConfig.description,
          rotation: 0
        });
      }
      if (onProgress) {
        const elapsedSec = (performance.now() - startTime) / 1e3;
        onProgress({
          stage: "processing",
          processedFrames: totalFramesProcessed,
          totalFrames: videoSampleIndex.totalSamples,
          progressRatio: 0.96,
          throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
          currentMemoryBytes: 0
        });
      }
      const resultBlob = await muxer.finalize();
      if (onProgress) {
        const elapsedSec = (performance.now() - startTime) / 1e3;
        onProgress({
          stage: "processing",
          processedFrames: totalFramesProcessed,
          totalFrames: videoSampleIndex.totalSamples,
          progressRatio: 1,
          throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
          currentMemoryBytes: 0
        });
      }
      const outputBuffer = await resultBlob.arrayBuffer();
      const outputDurationSeconds = activeSegment ? activeSegment.endTimeSeconds - activeSegment.startTimeSeconds : vTrack.durationSeconds ?? 0;
      const processingDurationMs = Math.max(1, performance.now() - startTime);
      const inputSizeBytes = command.source.sizeBytes ?? resultBlob.size;
      const outputSizeBytes = resultBlob.size;
      const compressionRatio = inputSizeBytes > 0 ? outputSizeBytes / inputSizeBytes : 1;
      const compressionPercentage = inputSizeBytes > 0 ? (1 - compressionRatio) * 100 : 0;
      const inputDurationSeconds = vTrack.durationSeconds ?? outputDurationSeconds;
      const durationDeltaSeconds = Math.abs(inputDurationSeconds - outputDurationSeconds);
      const actualBitrateBps = outputDurationSeconds > 0 ? Math.round(outputSizeBytes * 8 / outputDurationSeconds) : bitrate;
      const throughputFps = processingDurationMs > 0 ? totalFramesProcessed / (processingDurationMs / 1e3) : 0;
      const realtimeFactor = inputDurationSeconds > 0 ? processingDurationMs / 1e3 / inputDurationSeconds : 0;
      const unexplainedFrameDelta = Math.abs(
        decodedFrameCount - (encodedFrameCount + droppedFrameCount)
      );
      const observedSourceBitrate = typeof plan.decisionMetadata?.observedSourceBitrateBps === "number" ? plan.decisionMetadata.observedSourceBitrateBps : void 0;
      const bitrateReductionPercentage = observedSourceBitrate && observedSourceBitrate > 0 ? (observedSourceBitrate - actualBitrateBps) / observedSourceBitrate * 100 : void 0;
      const invariant = activeSegment ? TransformationInvariant.createTrim(
        videoSampleIndex.totalSamples,
        totalFramesProcessed,
        audioSampleIndex?.totalSamples ?? 0,
        hasAudio ? totalFramesProcessed : 0
      ) : vTrack.width !== width || vTrack.height !== height ? TransformationInvariant.createSpatialRescale(
        videoSampleIndex.totalSamples,
        audioSampleIndex?.totalSamples ?? 0,
        {
          from: { width: vTrack.width ?? width, height: vTrack.height ?? height },
          to: { width, height }
        }
      ) : TransformationInvariant.createNoOpTranscode(
        videoSampleIndex.totalSamples,
        audioSampleIndex?.totalSamples ?? 0
      );
      tracker.markCompleted();
      const forensics = tracker.generateReport(invariant);
      const metrics = {
        inputSizeBytes,
        outputSizeBytes,
        compressionRatio,
        compressionPercentage,
        ...bitrateReductionPercentage !== void 0 ? { bitrateReductionPercentage } : {},
        inputDurationSeconds,
        outputDurationSeconds,
        durationDeltaSeconds,
        ...vTrack.width && vTrack.height ? { inputResolution: { width: vTrack.width, height: vTrack.height } } : {},
        outputResolution: { width, height },
        ...observedSourceBitrate !== void 0 ? { sourceBitrateBps: observedSourceBitrate } : {},
        actualBitrateBps,
        processingDurationMs,
        throughputFps,
        realtimeFactor,
        decodedFrameCount,
        encodedFrameCount,
        droppedFrameCount,
        outputSampleCount: totalFramesProcessed,
        unexplainedFrameDelta,
        avSyncOffsetMs: 0,
        peakEstimatedWorkingSetBytes: Math.round(outputSizeBytes * 2.5 + 5e6),
        forensics
      };
      this.cleanup();
      return {
        outputBuffer,
        outputSizeBytes,
        durationSeconds: outputDurationSeconds,
        totalFramesProcessed,
        hasAudioTrack: Boolean(hasAudio && audioTrackConfigured),
        mimeType: "video/mp4",
        metrics
      };
    } catch (err) {
      frameQueue.cancel("Pipeline failed with error");
      this.cleanup();
      if (err instanceof VmeError) throw err;
      throw new VmeError({
        category: "PROCESSING",
        code: this.abortController?.signal.aborted ? "ERR_PROCESSOR_CANCELLED" : "ERR_FRAME_PROCESSING_FAILED",
        message: `Worker transcode execution failed: ${err instanceof Error ? err.message : String(err)}`,
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  cancel(reason = "Cancelled by user") {
    if (this.abortController && !this.abortController.signal.aborted) {
      this.abortController.abort(reason);
    }
    this.cleanup();
  }
  cleanup() {
    if (this.activeFrameQueue) {
      try {
        this.activeFrameQueue.cancel("Pipeline cleanup");
      } catch {
      }
      this.activeFrameQueue = null;
    }
    if (this.activeVideoDecoder) {
      try {
        this.activeVideoDecoder.close();
      } catch {
      }
      this.activeVideoDecoder = null;
    }
    if (this.activeVideoEncoder) {
      try {
        this.activeVideoEncoder.close();
      } catch {
      }
      this.activeVideoEncoder = null;
    }
    if (this.activeAudioDecoder) {
      try {
        this.activeAudioDecoder.close();
      } catch {
      }
      this.activeAudioDecoder = null;
    }
    if (this.activeAudioEncoder) {
      try {
        this.activeAudioEncoder.close();
      } catch {
      }
      this.activeAudioEncoder = null;
    }
    this.frameProcessor.close();
    this.isProcessing = false;
  }
};

export { AacSampleAdapter, AudioDecoderLifecycle, AudioEncoderLifecycle, AudioSampleReader, AvcCodecSelector, AvcSampleAdapter, BoundedFrameQueue, BrowserBlobPayload, BrowserSourceAdapter, ForensicFrameTracker, FrameAccountant, FrameLifecycleError, FrameMemoryEstimator, H264_LEVELS, InMemoryBytePayload, IsobmffParser, MediaTimeline, MemoryBudgetExceededError, MemoryBudgetPolicy, Mp4Muxer, QueueCancelledError, QueueClosedError, SampleIndexBuilder, SampleTableParser, TrackTimingResolver, TransformationInvariant, TransformationMatrix, VideoDecoderLifecycle, VideoEncoderLifecycle, VideoFrameLifecycleManager, VideoFrameProcessor, VideoOrientationAuthority, VideoSampleReader, VmeError, VmeFrame, WORKER_PROTOCOL_VERSION, WebCodecsProbe, WorkerPipelineExecutor, createEventId, createMediaArtifactId, createMediaAssetId, createMediaOperationId, createMessageId, createOperationContext, createProcessingPlanId, createQueueJobId, createRepresentationId, createRepresentationSetId, createStorageReferenceId, createUploadJobId, deserializeVmeError, isWorkerMessage, serializeVmeError, validateWorkerMessage };
//# sourceMappingURL=chunk-6CFHGSCK.js.map
//# sourceMappingURL=chunk-6CFHGSCK.js.map