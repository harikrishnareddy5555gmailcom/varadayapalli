/**
 * Universal Media Engine (VME) - Video Sample Reader
 * Performs bounded, byte-accurate retrieval of encoded video sample bytes
 * from a ByteReadablePayload using deterministic SampleIndex entries.
 */

import { VmeError } from '../../../errors.js';
import type { ByteReadablePayload } from '../../../source.js';
import type { SampleIndex, SampleIndexEntry } from '../../../validation/isobmff/sample-index-builder.js';

export interface VideoSampleReaderOptions {
  readonly payload: ByteReadablePayload;
  readonly sampleIndex: SampleIndex;
}

export class VideoSampleReader {
  private readonly payload: ByteReadablePayload;
  private readonly sampleIndex: SampleIndex;

  constructor(options: VideoSampleReaderOptions) {
    if (!options.payload) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_MEDIA_SOURCE',
        message: 'VideoSampleReader requires a valid ByteReadablePayload',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (!options.sampleIndex) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_MISSING_SAMPLE_TABLE',
        message: 'VideoSampleReader requires a valid SampleIndex',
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

  getEntry(sampleIdx: number): SampleIndexEntry {
    if (
      !Number.isInteger(sampleIdx) ||
      sampleIdx < 0 ||
      sampleIdx >= this.sampleIndex.entries.length
    ) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_SAMPLE_INDEX',
        message: `Sample index ${sampleIdx} is out of bounds [0, ${this.sampleIndex.entries.length})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
    return this.sampleIndex.entries[sampleIdx]!;
  }

  async readSample(sampleIdx: number): Promise<Uint8Array> {
    const entry = this.getEntry(sampleIdx);
    return this.readSampleEntry(entry);
  }

  async readSampleEntry(entry: SampleIndexEntry): Promise<Uint8Array> {
    if (!entry) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_SAMPLE_INDEX',
        message: 'SampleIndexEntry is undefined',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (
      entry.offset < 0 ||
      !Number.isFinite(entry.offset) ||
      entry.offset > Number.MAX_SAFE_INTEGER
    ) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_SAMPLE_OFFSET',
        message: `Invalid sample offset: ${entry.offset}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (
      entry.size <= 0 ||
      !Number.isFinite(entry.size) ||
      entry.size > Number.MAX_SAFE_INTEGER
    ) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_SAMPLE_SIZE',
        message: `Invalid sample size: ${entry.size}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const endOffset = entry.offset + entry.size;
    if (endOffset > Number.MAX_SAFE_INTEGER) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_SAMPLE_OFFSET',
        message: `Sample range [${entry.offset}, ${endOffset}) exceeds Number.MAX_SAFE_INTEGER`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    let bytes: Uint8Array;
    try {
      bytes = await this.payload.readRange(entry.offset, endOffset);
    } catch (err) {
      if (err instanceof VmeError) throw err;
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_SAMPLE_RANGE',
        message: `Failed to read sample range [${entry.offset}, ${endOffset}): ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        cause: err instanceof Error ? (err.stack ?? err.message) : String(err),
        timestamp: new Date().toISOString(),
      });
    }

    if (bytes.byteLength !== entry.size) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_SAMPLE_TRUNCATED',
        message: `Sample ${entry.sampleIndex} truncated: expected ${entry.size} bytes, got ${bytes.byteLength} bytes from range [${entry.offset}, ${endOffset})`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    return bytes;
  }
}
