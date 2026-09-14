/**
 * Universal Media Engine (VME) - ISOBMFF Box Reader
 * Low-level binary utility for safe, bounded parsing of MP4 / ISOBMFF box headers and fields.
 * Supports 32-bit sizes, 64-bit extended sizes, EOF size semantics, bounds checking, and unknown-box skipping.
 */

export interface ParsedBoxHeader {
  readonly type: string;
  readonly offset: number;
  readonly headerSize: number;
  readonly payloadSize: number;
  readonly totalSize: number;
  readonly isExtendedSize: boolean;
  readonly isEofSize: boolean;
}

export class BoxReader {
  static readUint8(bytes: Uint8Array, offset: number): number {
    if (offset < 0 || offset >= bytes.length) {
      throw new Error(`BoxReader: offset ${offset} out of bounds (length: ${bytes.length})`);
    }
    return bytes[offset]!;
  }

  static readUint16(bytes: Uint8Array, offset: number): number {
    if (offset < 0 || offset + 2 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 2 out of bounds (length: ${bytes.length})`);
    }
    return (bytes[offset]! << 8) | bytes[offset + 1]!;
  }

  static readUint32(bytes: Uint8Array, offset: number): number {
    if (offset < 0 || offset + 4 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 4 out of bounds (length: ${bytes.length})`);
    }
    return (
      ((bytes[offset]! << 24) >>> 0) +
      ((bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!)
    );
  }

  static readUint64(bytes: Uint8Array, offset: number): bigint {
    if (offset < 0 || offset + 8 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 8 out of bounds (length: ${bytes.length})`);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
    return view.getBigUint64(0, false);
  }

  static readFourCC(bytes: Uint8Array, offset: number): string {
    if (offset < 0 || offset + 4 > bytes.length) {
      throw new Error(`BoxReader: offset ${offset} + 4 out of bounds (length: ${bytes.length})`);
    }
    return String.fromCharCode(
      bytes[offset]!,
      bytes[offset + 1]!,
      bytes[offset + 2]!,
      bytes[offset + 3]!,
    );
  }

  static isValidFourCC(fourCC: string): boolean {
    if (fourCC.length !== 4) return false;
    for (let i = 0; i < 4; i++) {
      const code = fourCC.charCodeAt(i);
      // Printable ASCII range (32 to 126)
      if (code < 32 || code > 126) {
        return false;
      }
    }
    return true;
  }

  static parseBoxHeader(
    bytes: Uint8Array,
    offset: number,
    totalPayloadSize: number,
  ): { header?: ParsedBoxHeader; error?: { code: string; message: string } } {
    if (offset + 8 > bytes.length) {
      return {
        error: {
          code: 'ERR_TRUNCATED_BOX',
          message: `Truncated box header at offset ${offset}: need at least 8 bytes, available ${bytes.length - offset}`,
        },
      };
    }

    const size32 = BoxReader.readUint32(bytes, offset);
    const type = BoxReader.readFourCC(bytes, offset + 4);

    if (!BoxReader.isValidFourCC(type)) {
      return {
        error: {
          code: 'ERR_CONTAINER_CORRUPT',
          message: `Invalid or non-ASCII box type "${type}" at offset ${offset}`,
        },
      };
    }

    let headerSize = 8;
    let totalSize = size32;
    let isExtendedSize = false;
    let isEofSize = false;

    if (size32 === 1) {
      // 64-bit extended box size
      if (offset + 16 > bytes.length) {
        return {
          error: {
            code: 'ERR_TRUNCATED_BOX',
            message: `Truncated 64-bit box header for "${type}" at offset ${offset}: need 16 bytes`,
          },
        };
      }
      headerSize = 16;
      const size64 = BoxReader.readUint64(bytes, offset + 8);
      if (size64 > BigInt(Number.MAX_SAFE_INTEGER)) {
        return {
          error: {
            code: 'ERR_CONTAINER_CORRUPT',
            message: `Box "${type}" 64-bit size exceeds Number.MAX_SAFE_INTEGER`,
          },
        };
      }
      totalSize = Number(size64);
      isExtendedSize = true;
    } else if (size32 === 0) {
      // Box extends to end of file
      headerSize = 8;
      totalSize = totalPayloadSize;
      isEofSize = true;
    }

    if (totalSize < headerSize && !isEofSize) {
      return {
        error: {
          code: 'ERR_CONTAINER_CORRUPT',
          message: `Box "${type}" declared size (${totalSize}) is smaller than its header (${headerSize})`,
        },
      };
    }

    if (totalSize > totalPayloadSize) {
      return {
        error: {
          code: 'ERR_TRUNCATED_BOX',
          message: `Box "${type}" declared total size (${totalSize}) extends beyond remaining payload length (${totalPayloadSize})`,
        },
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
        isEofSize,
      },
    };
  }
}
