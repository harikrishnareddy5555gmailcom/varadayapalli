/**
 * Universal Media Engine (VME) - Audio Sample Reader
 * Executes bounded, byte-accurate reads for audio samples using the authoritative SampleIndex.
 * Guarantees O(1) memory per sample read without materializing full container buffers.
 */

import { VmeError } from '../../../errors.js';
import type { ByteReadablePayload } from '../../../source.js';
import type { SampleIndex, SampleIndexEntry } from '../../../validation/isobmff/sample-index-builder.js';

export interface AudioSampleReaderOptions {
  readonly payload: ByteReadablePayload;
  readonly sampleIndex: SampleIndex;
  readonly batchWindowBytes?: number;
}

export class AudioSampleReader {
  private readonly payload: ByteReadablePayload;
  private readonly sampleIndex: SampleIndex;
  private readonly batchWindowBytes: number;
  private windowBuffer: Uint8Array | null = null;
  private windowStartOffset = -1;
  private windowEndOffset = -1;

  constructor(options: AudioSampleReaderOptions) {
    if (!options.payload || typeof options.payload.readRange !== 'function') {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_MEDIA_SOURCE',
        message: 'AudioSampleReader requires a valid ByteReadablePayload source',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (!options.sampleIndex || !Array.isArray(options.sampleIndex.entries)) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_CONTAINER_PARSE_FAILED',
        message: 'AudioSampleReader requires a valid SampleIndex',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this.payload = options.payload;
    this.sampleIndex = options.sampleIndex;
    this.batchWindowBytes = options.batchWindowBytes ?? 0;
  }

  get totalSamples(): number {
    return this.sampleIndex.totalSamples;
  }

  get totalSizeBytes(): number {
    return this.sampleIndex.totalSizeBytes;
  }

  get entries(): readonly SampleIndexEntry[] {
    return this.sampleIndex.entries;
  }

  /**
   * Reads the exact encoded audio sample bytes for the specified 0-based sample index.
   */
  async readSample(sampleIndexNumber: number): Promise<Uint8Array> {
    if (
      !Number.isInteger(sampleIndexNumber) ||
      sampleIndexNumber < 0 ||
      sampleIndexNumber >= this.sampleIndex.entries.length
    ) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_SAMPLE_INDEX',
        message: `Requested audio sample index ${sampleIndexNumber} is out of bounds (total samples: ${this.sampleIndex.entries.length})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const entry = this.sampleIndex.entries[sampleIndexNumber]!;
    return this.readSampleEntry(entry);
  }

  /**
   * Reads the exact byte slice corresponding to a SampleIndexEntry.
   * If batchWindowBytes > 0, reads are serviced from a bounded sliding memory window (e.g. 512 KB),
   * minimizing async readRange calls while preserving O(1) bounded memory and exact byte boundaries.
   */
  async readSampleEntry(entry: SampleIndexEntry): Promise<Uint8Array> {
    const { offset, size, sampleIndex } = entry;

    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_SAMPLE_OFFSET',
        message: `Invalid audio sample offset ${offset} for sample index ${sampleIndex}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (!Number.isSafeInteger(size) || size <= 0) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_SAMPLE_SIZE',
        message: `Invalid audio sample size ${size} for sample index ${sampleIndex}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const end = offset + size;
    if (!Number.isSafeInteger(end)) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_SAMPLE_RANGE_OVERFLOW',
        message: `Audio sample range [${offset}, ${end}) exceeds safe integer limits for sample ${sampleIndex}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    // Direct unbatched read when batchWindowBytes <= 0
    if (this.batchWindowBytes <= 0) {
      const sampleBuffer = await this.payload.readRange(offset, end);
      if (sampleBuffer.byteLength < size) {
        throw new VmeError({
          category: 'SOURCE',
          code: 'ERR_SAMPLE_TRUNCATED',
          message: `Audio sample ${sampleIndex} was truncated: expected ${size} bytes but received ${sampleBuffer.byteLength} bytes from source`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
      return sampleBuffer.byteLength === size ? sampleBuffer : sampleBuffer.subarray(0, size);
    }

    // Check if the requested range is already present in the active bounded window
    if (
      this.windowBuffer !== null &&
      offset >= this.windowStartOffset &&
      end <= this.windowEndOffset
    ) {
      const localStart = offset - this.windowStartOffset;
      const localEnd = localStart + size;
      if (localEnd <= this.windowBuffer.byteLength) {
        return this.windowBuffer.subarray(localStart, localEnd);
      }
    }

    // Window cache miss: fetch a new bounded window starting at offset
    let maxKnownBound = Number.MAX_SAFE_INTEGER;
    const payloadSize = (this.payload as any).sizeBytes;
    if (typeof payloadSize === 'number' && Number.isSafeInteger(payloadSize) && payloadSize > 0) {
      maxKnownBound = payloadSize;
    } else if (this.sampleIndex?.entries?.length > 0) {
      for (const e of this.sampleIndex.entries) {
        const eEnd = e.offset + e.size;
        if (eEnd > maxKnownBound || maxKnownBound === Number.MAX_SAFE_INTEGER) {
          maxKnownBound = Math.max(maxKnownBound === Number.MAX_SAFE_INTEGER ? 0 : maxKnownBound, eEnd);
        }
      }
    }

    const targetEnd = offset + this.batchWindowBytes;
    const windowEnd = Math.max(end, Math.min(maxKnownBound, targetEnd));
    const windowBuffer = await this.payload.readRange(offset, windowEnd);

    if (windowBuffer.byteLength < size) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_SAMPLE_TRUNCATED',
        message: `Audio sample ${sampleIndex} was truncated: expected ${size} bytes but received ${windowBuffer.byteLength} bytes from source`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this.windowBuffer = windowBuffer;
    this.windowStartOffset = offset;
    this.windowEndOffset = offset + windowBuffer.byteLength;

    return windowBuffer.byteLength === size ? windowBuffer : windowBuffer.subarray(0, size);
  }
}
