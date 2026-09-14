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
}

export class AudioSampleReader {
  private readonly payload: ByteReadablePayload;
  private readonly sampleIndex: SampleIndex;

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

    // Return exact slice if readRange returned a larger buffer
    return sampleBuffer.byteLength === size ? sampleBuffer : sampleBuffer.subarray(0, size);
  }
}
