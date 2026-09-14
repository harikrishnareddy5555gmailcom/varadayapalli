/**
 * Universal Media Engine (VME) - ISOBMFF Sample Index Builder
 * Converts parsed stsc, stco/co64, and stsz sample tables into deterministic,
 * byte-accurate SampleIndex entries.
 */

import { VmeError } from '../../errors.js';
import type { ParsedSampleTables } from './sample-table-parser.js';

export interface SampleIndexEntry {
  readonly sampleIndex: number; // 0-based sequential sample index
  readonly chunkIndex: number;  // 0-based chunk index
  readonly offset: number;      // Exact absolute byte offset in payload
  readonly size: number;        // Exact sample size in bytes
}

export interface SampleIndex {
  readonly entries: readonly SampleIndexEntry[];
  readonly totalSamples: number;
  readonly totalSizeBytes: number;
}

export interface BuildSampleIndexOptions {
  readonly sourceSize?: number;
}

export class SampleIndexBuilder {
  static build(
    tables?: ParsedSampleTables,
    options?: BuildSampleIndexOptions,
  ): SampleIndex {
    if (!tables) {
      throw new VmeError({
        category: 'VALIDATION',
        code: 'ERR_MISSING_SAMPLE_TABLE',
        message: 'Sample table metadata is missing',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (!tables.stsc || tables.stsc.length === 0) {
      if (tables.sampleCount > 0 || (tables.chunkOffsets && tables.chunkOffsets.length > 0)) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_MISSING_SAMPLE_TABLE',
          message: 'stsc (sample-to-chunk) table is missing or empty',
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
    }

    if (!tables.chunkOffsets || (tables.sampleCount > 0 && tables.chunkOffsets.length === 0)) {
      throw new VmeError({
        category: 'VALIDATION',
        code: 'ERR_MISSING_SAMPLE_TABLE',
        message: 'stco/co64 (chunk offset) table is missing or empty',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const totalChunks = tables.chunkOffsets ? tables.chunkOffsets.length : 0;
    const expectedSampleCount = tables.sampleCount;

    // Handle empty sample table case
    if (expectedSampleCount === 0 && totalChunks === 0) {
      return {
        entries: [],
        totalSamples: 0,
        totalSizeBytes: 0,
      };
    }

    // Validate stsc entries semantics
    const stsc = tables.stsc;
    if (!stsc || stsc.length === 0) {
      throw new VmeError({
        category: 'VALIDATION',
        code: 'ERR_MISSING_SAMPLE_TABLE',
        message: 'stsc table missing for non-empty sample set',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (stsc[0]!.firstChunk !== 1) {
      throw new VmeError({
        category: 'VALIDATION',
        code: 'ERR_INVALID_SAMPLE_TABLE',
        message: `Invalid stsc: first entry must start at first_chunk = 1, got ${stsc[0]!.firstChunk}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    for (let i = 0; i < stsc.length; i++) {
      const entry = stsc[i]!;
      if (entry.firstChunk < 1) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_INVALID_SAMPLE_TABLE',
          message: `Invalid stsc: first_chunk must be >= 1, got ${entry.firstChunk} at entry ${i}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      if (entry.samplesPerChunk < 0) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_INVALID_SAMPLE_TABLE',
          message: `Invalid stsc: samples_per_chunk must be >= 0, got ${entry.samplesPerChunk} at entry ${i}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      if (i > 0) {
        const prev = stsc[i - 1]!;
        if (entry.firstChunk <= prev.firstChunk) {
          throw new VmeError({
            category: 'VALIDATION',
            code: 'ERR_INVALID_SAMPLE_TABLE',
            message: `Invalid stsc: first_chunk must be strictly increasing. Entry ${i} first_chunk (${entry.firstChunk}) <= Entry ${i - 1} first_chunk (${prev.firstChunk})`,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });
        }
      }

      if (entry.firstChunk > totalChunks + 1) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_INVALID_SAMPLE_TABLE',
          message: `Invalid stsc: first_chunk (${entry.firstChunk}) exceeds total chunk count (${totalChunks})`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Validate stsz form 2 (per-sample sizes)
    if (tables.sampleSizeConstant === 0) {
      if (!tables.sampleSizes || tables.sampleSizes.length !== expectedSampleCount) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_INVALID_SAMPLE_TABLE',
          message: `Invalid stsz: per-sample sizes count (${tables.sampleSizes?.length ?? 0}) does not match expected sample count (${expectedSampleCount})`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Map samples per chunk for each chunk 1..totalChunks
    let stscIndex = 0;
    let calculatedSampleCount = 0;
    const samplesPerChunk: number[] = new Array(totalChunks);

    for (let chunkIdx = 1; chunkIdx <= totalChunks; chunkIdx++) {
      while (
        stscIndex + 1 < stsc.length &&
        stsc[stscIndex + 1]!.firstChunk <= chunkIdx
      ) {
        stscIndex++;
      }
      const countInChunk = stsc[stscIndex]!.samplesPerChunk;
      samplesPerChunk[chunkIdx - 1] = countInChunk;
      calculatedSampleCount += countInChunk;
    }

    if (calculatedSampleCount !== expectedSampleCount) {
      throw new VmeError({
        category: 'VALIDATION',
        code: 'ERR_INVALID_SAMPLE_TABLE',
        message: `Sample count mismatch: stsc/chunk mapping produces ${calculatedSampleCount} samples, but stsz specifies ${expectedSampleCount} samples`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    // Calculate sample index entries
    const entries: SampleIndexEntry[] = [];
    let currentSampleIndex = 0;
    let totalSizeBytes = 0;

    for (let c = 0; c < totalChunks; c++) {
      const chunkOffset = tables.chunkOffsets[c]!;
      if (chunkOffset < 0 || !Number.isFinite(chunkOffset)) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_INVALID_SAMPLE_OFFSET',
          message: `Invalid chunk offset at chunk index ${c}: ${chunkOffset}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      if (chunkOffset > Number.MAX_SAFE_INTEGER) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_INVALID_SAMPLE_OFFSET',
          message: `Chunk offset at chunk index ${c} (${chunkOffset}) exceeds Number.MAX_SAFE_INTEGER`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      if (options?.sourceSize !== undefined && chunkOffset > options.sourceSize) {
        throw new VmeError({
          category: 'VALIDATION',
          code: 'ERR_INVALID_SAMPLE_OFFSET',
          message: `Chunk offset at chunk ${c} (${chunkOffset}) exceeds source size (${options.sourceSize})`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      const numSamplesInChunk = samplesPerChunk[c]!;
      let currentSampleOffset = chunkOffset;

      for (let s = 0; s < numSamplesInChunk; s++) {
        const sampleIdx = currentSampleIndex;
        const sampleSize =
          tables.sampleSizeConstant > 0
            ? tables.sampleSizeConstant
            : tables.sampleSizes![sampleIdx]!;

        if (sampleSize < 0 || !Number.isFinite(sampleSize)) {
          throw new VmeError({
            category: 'VALIDATION',
            code: 'ERR_INVALID_SAMPLE_SIZE',
            message: `Invalid sample size at sample index ${sampleIdx}: ${sampleSize}`,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });
        }

        if (sampleSize > Number.MAX_SAFE_INTEGER) {
          throw new VmeError({
            category: 'VALIDATION',
            code: 'ERR_INVALID_SAMPLE_SIZE',
            message: `Sample size at sample index ${sampleIdx} (${sampleSize}) exceeds Number.MAX_SAFE_INTEGER`,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });
        }

        // Validate numeric safety of currentSampleOffset + sampleSize
        if (currentSampleOffset + sampleSize > Number.MAX_SAFE_INTEGER) {
          throw new VmeError({
            category: 'VALIDATION',
            code: 'ERR_INVALID_SAMPLE_OFFSET',
            message: `Sample ${sampleIdx} end boundary exceeds Number.MAX_SAFE_INTEGER`,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });
        }

        if (options?.sourceSize !== undefined) {
          if (currentSampleOffset < 0 || currentSampleOffset > options.sourceSize) {
            throw new VmeError({
              category: 'VALIDATION',
              code: 'ERR_INVALID_SAMPLE_OFFSET',
              message: `Sample ${sampleIdx} offset (${currentSampleOffset}) out of source bounds (sourceSize: ${options.sourceSize})`,
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            });
          }

          if (currentSampleOffset + sampleSize > options.sourceSize) {
            throw new VmeError({
              category: 'VALIDATION',
              code: 'ERR_INVALID_SAMPLE_SIZE',
              message: `Sample ${sampleIdx} end boundary (${currentSampleOffset + sampleSize}) exceeds source size (${options.sourceSize})`,
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            });
          }
        }

        entries.push({
          sampleIndex: sampleIdx,
          chunkIndex: c,
          offset: currentSampleOffset,
          size: sampleSize,
        });

        currentSampleOffset += sampleSize;
        totalSizeBytes += sampleSize;
        currentSampleIndex++;
      }
    }

    return {
      entries,
      totalSamples: entries.length,
      totalSizeBytes,
    };
  }
}
