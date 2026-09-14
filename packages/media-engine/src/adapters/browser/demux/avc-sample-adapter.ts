/**
 * Universal Media Engine (VME) - AVC Sample & Codec Adapter
 * Validates, formats, and prepares H.264/AVC encoded video samples and decoder configurations
 * for WebCodecs VideoDecoder.
 */

import { VmeError } from '../../../errors.js';
import type { VideoTrackInfo } from './video-demuxer.js';

export interface AvcDecoderConfiguration {
  readonly codec: string;
  readonly codedWidth: number;
  readonly codedHeight: number;
  readonly description?: Uint8Array;
  readonly hardwareAcceleration?: 'prefer-hardware' | 'prefer-software' | 'no-preference';
}

export class AvcSampleAdapter {
  /**
   * Checks whether the given codec string represents an H.264/AVC format.
   */
  static isAvcCodec(codec: string): boolean {
    if (!codec) return false;
    const lower = codec.toLowerCase();
    return (
      lower.startsWith('avc1') ||
      lower.startsWith('avc3') ||
      lower === 'h264' ||
      lower === 'video/h264'
    );
  }

  /**
   * Normalizes codec string to standard WebCodecs AVC format (e.g. avc1.42E01E).
   */
  static normalizeCodecString(codec: string, description?: Uint8Array): string {
    if (!codec) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_CODEC_UNSUPPORTED',
        message: 'Missing or empty video codec',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    if (!this.isAvcCodec(codec)) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_CODEC_UNSUPPORTED',
        message: `Unsupported video codec: ${codec}. VME-1E.2 requires H.264/AVC.`,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    // If description (avcC record) is available and codec is generic, derive RFC 6381 string
    if (description && description.byteLength >= 4) {
      const profile = description[1]!;
      const compat = description[2]!;
      const level = description[3]!;
      const pStr = profile.toString(16).padStart(2, '0');
      const cStr = compat.toString(16).padStart(2, '0');
      const lStr = level.toString(16).padStart(2, '0');
      return `avc1.${pStr}${cStr}${lStr}`;
    }

    if (codec.toLowerCase() === 'h264') {
      return 'avc1.42E01E';
    }

    return codec;
  }

  /**
   * Creates a WebCodecs-compatible VideoDecoderConfig object from parsed VideoTrackInfo.
   */
  static createDecoderConfig(trackInfo: VideoTrackInfo): AvcDecoderConfiguration {
    if (!trackInfo) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_DECODER_INIT_FAILED',
        message: 'VideoTrackInfo is required to build VideoDecoderConfig',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (!this.isAvcCodec(trackInfo.codec)) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_CODEC_UNSUPPORTED',
        message: `Codec ${trackInfo.codec} is not a supported AVC codec`,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    if (trackInfo.codedWidth <= 0 || trackInfo.codedHeight <= 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_DECODER_INIT_FAILED',
        message: `Invalid video dimensions: ${trackInfo.codedWidth}x${trackInfo.codedHeight}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const codec = this.normalizeCodecString(trackInfo.codec, trackInfo.description);

    return {
      codec,
      codedWidth: trackInfo.codedWidth,
      codedHeight: trackInfo.codedHeight,
      hardwareAcceleration: 'prefer-hardware',
      ...(trackInfo.description ? { description: trackInfo.description } : {}),
    };
  }

  /**
   * Validates and prepares an encoded AVC sample for WebCodecs VideoDecoder.
   * If sample is in Annex B format (start codes), converts to AVCC (length-prefixed).
   * If sample is already in AVCC format, verifies NAL unit boundaries.
   */
  static prepareSample(sampleData: Uint8Array, nalLengthSize: number = 4): Uint8Array {
    if (!sampleData || sampleData.byteLength === 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_SAMPLE_SIZE',
        message: 'Cannot prepare empty or undefined AVC sample',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (nalLengthSize < 1 || nalLengthSize > 4) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_SAMPLE_FORMAT',
        message: `Invalid NAL length size: ${nalLengthSize} (must be 1, 2, or 4)`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    // 1. If sample is already valid AVCC format (length-prefixed NALUs), return directly
    if (this.isAvccValid(sampleData, nalLengthSize)) {
      return sampleData;
    }

    // 2. Check if sample starts with Annex B start code (0x00 0x00 0x00 0x01 or 0x00 0x00 0x01)
    const isAnnexB = this.isAnnexB(sampleData);

    if (isAnnexB) {
      return this.convertAnnexBToAvcc(sampleData, nalLengthSize);
    }

    // 3. Neither valid AVCC nor Annex B: perform strict AVCC validation to throw detailed error
    this.validateAvccSample(sampleData, nalLengthSize);
    return sampleData;
  }

  private static isAvccValid(bytes: Uint8Array, nalLengthSize: number): boolean {
    if (bytes.length < nalLengthSize) return false;
    let offset = 0;
    const len = bytes.length;
    while (offset < len) {
      if (offset + nalLengthSize > len) return false;
      let nalSize = 0;
      for (let i = 0; i < nalLengthSize; i++) {
        nalSize = (nalSize << 8) | bytes[offset + i]!;
      }
      if (nalSize <= 0 || offset + nalLengthSize + nalSize > len) return false;
      offset += nalLengthSize + nalSize;
    }
    return offset === len;
  }

  private static isAnnexB(bytes: Uint8Array): boolean {
    if (bytes.length < 4) return false;
    if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1) return true;
    if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 1) return true;
    return false;
  }

  private static validateAvccSample(bytes: Uint8Array, nalLengthSize: number): void {
    let offset = 0;
    const len = bytes.length;

    while (offset < len) {
      if (offset + nalLengthSize > len) {
        throw new VmeError({
          category: 'PROCESSING',
          code: 'ERR_INVALID_SAMPLE_FORMAT',
          message: `AVCC sample truncated: offset ${offset} + header ${nalLengthSize} exceeds sample size ${len}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      let nalSize = 0;
      for (let i = 0; i < nalLengthSize; i++) {
        nalSize = (nalSize << 8) | bytes[offset + i]!;
      }

      offset += nalLengthSize;

      if (nalSize < 0 || offset + nalSize > len) {
        throw new VmeError({
          category: 'PROCESSING',
          code: 'ERR_INVALID_SAMPLE_FORMAT',
          message: `AVCC NAL size ${nalSize} at offset ${offset} exceeds sample size ${len}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      offset += nalSize;
    }
  }

  private static convertAnnexBToAvcc(bytes: Uint8Array, nalLengthSize: number): Uint8Array {
    // Find all start code positions
    const nalUnits: { start: number; end: number }[] = [];
    let i = 0;

    while (i < bytes.length) {
      let startCodeLen = 0;
      if (i + 3 <= bytes.length && bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) {
        startCodeLen = 3;
      } else if (
        i + 4 <= bytes.length &&
        bytes[i] === 0 &&
        bytes[i + 1] === 0 &&
        bytes[i + 2] === 0 &&
        bytes[i + 3] === 1
      ) {
        startCodeLen = 4;
      }

      if (startCodeLen > 0) {
        const nalStart = i + startCodeLen;
        if (nalUnits.length > 0) {
          nalUnits[nalUnits.length - 1]!.end = i;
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

    // Calculate total AVCC size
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

      // Write big-endian length prefix
      if (nalLengthSize === 4) {
        result[outOffset] = (unitSize >>> 24) & 0xff;
        result[outOffset + 1] = (unitSize >>> 16) & 0xff;
        result[outOffset + 2] = (unitSize >>> 8) & 0xff;
        result[outOffset + 3] = unitSize & 0xff;
      } else if (nalLengthSize === 2) {
        result[outOffset] = (unitSize >>> 8) & 0xff;
        result[outOffset + 1] = unitSize & 0xff;
      } else if (nalLengthSize === 1) {
        result[outOffset] = unitSize & 0xff;
      }

      outOffset += nalLengthSize;
      result.set(bytes.subarray(unit.start, unit.end), outOffset);
      outOffset += unitSize;
    }

    return result;
  }
}
