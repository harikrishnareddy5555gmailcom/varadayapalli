/**
 * Universal Media Engine (VME) - Delivery Integrity Validator (V3.1)
 * Validates delivered physical segment payload against metadata, expected byte ranges, and bounds.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaSegment } from '../../streaming/segment-types.js';

export interface ValidateDeliveryIntegrityOptions {
  readonly segment: MediaSegment;
  readonly data: ArrayBuffer | Uint8Array;
  readonly byteLength?: number | undefined;
  readonly strictChecksum?: boolean | undefined;
}

export class DeliveryIntegrityValidator {
  static validate(options: ValidateDeliveryIntegrityOptions): void {
    const { segment, data, byteLength, strictChecksum = false } = options;

    if (!segment) {
      throw new Error('Segment metadata is required for integrity validation');
    }

    if (!data) {
      throw new Error(`Null payload delivered for segment ${segment.canonicalKey}`);
    }

    const actualByteLength =
      byteLength ?? (data instanceof Uint8Array ? data.byteLength : data.byteLength);

    // 1. Non-empty payload check
    if (actualByteLength <= 0) {
      throw new Error(
        `Integrity violation: delivered payload for segment ${segment.canonicalKey} is empty (0 bytes)`,
      );
    }

    // 2. Byte Range Validation if segment defines byteRange
    if (segment.byteRange) {
      const expectedLength = segment.byteRange.end - segment.byteRange.start + 1;
      if (actualByteLength !== expectedLength) {
        throw new Error(
          `Integrity violation: delivered byte length ${actualByteLength} does not match expected byte range length ${expectedLength} for segment ${segment.canonicalKey}`,
        );
      }
    }


    // 3. Expected Byte Size check if specified in metadata
    if (segment.byteLength !== undefined && segment.byteLength > 0) {
      if (actualByteLength !== segment.byteLength) {
        throw new Error(
          `Integrity violation: delivered byte length ${actualByteLength} does not match metadata byteLength ${segment.byteLength} for segment ${segment.canonicalKey}`,
        );
      }
    }

    // 4. Checksum verification if available and requested
    if (strictChecksum && segment.checksum) {
      // Calculate simple CRC32/FNV1a or inspect checksum string if provided
      const calculatedHash = this.computeFnv1a32(
        data instanceof Uint8Array ? data : new Uint8Array(data),
      );
      const expectedHash = segment.checksum;
      if (expectedHash.startsWith('fnv1a:') && expectedHash !== `fnv1a:${calculatedHash}`) {
        throw new Error(
          `Integrity violation: checksum mismatch for segment ${segment.canonicalKey}. Expected ${expectedHash}, got fnv1a:${calculatedHash}`,
        );
      }
    }
  }

  private static computeFnv1a32(data: Uint8Array): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < data.byteLength; i++) {
      hash ^= data[i]!;
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16);
  }
}
