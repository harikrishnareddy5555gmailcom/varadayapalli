/**
 * Universal Media Engine (VME) - Bounded Stream Reader
 * Incremental, memory-bounded stream reader for large media files/blobs without base64 or full RAM loading.
 */

import { VmeError } from '../../../errors.js';

export interface StreamReaderOptions {
  readonly chunkSizeByte?: number;
  readonly signal?: AbortSignal;
}

export class BoundedStreamReader {
  private readonly chunkSize: number;

  constructor(options?: StreamReaderOptions) {
    this.chunkSize = options?.chunkSizeByte ?? 1024 * 1024; // Default 1 MB chunks
  }

  async *readChunks(
    source: Blob | ReadableStream<Uint8Array>,
    signal?: AbortSignal,
  ): AsyncGenerator<Uint8Array, void, unknown> {
    if (signal?.aborted) {
      throw new VmeError({
        category: 'CANCELLATION',
        code: 'ERR_PROCESSOR_CANCELLED',
        message: 'Stream read operation was cancelled before starting',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (typeof Blob !== 'undefined' && source instanceof Blob) {
      let offset = 0;
      const totalSize = source.size;

      while (offset < totalSize) {
        if (signal?.aborted) {
          throw new VmeError({
            category: 'CANCELLATION',
            code: 'ERR_PROCESSOR_CANCELLED',
            message: 'Stream read operation cancelled during chunk processing',
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });
        }

        const nextOffset = Math.min(offset + this.chunkSize, totalSize);
        const slice = source.slice(offset, nextOffset);
        const buffer = await slice.arrayBuffer();
        yield new Uint8Array(buffer);

        offset = nextOffset;
      }

      return;
    }

    if (typeof ReadableStream !== 'undefined' && source instanceof ReadableStream) {
      const reader = source.getReader();
      try {
        while (true) {
          if (signal?.aborted) {
            await reader.cancel();
            throw new VmeError({
              category: 'CANCELLATION',
              code: 'ERR_PROCESSOR_CANCELLED',
              message: 'Stream read operation cancelled during stream reading',
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            });
          }

          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            yield value;
          }
        }
      } finally {
        reader.releaseLock();
      }
      return;
    }

    throw new VmeError({
      category: 'SOURCE',
      code: 'ERR_FRAME_PROCESSING_FAILED',
      message: 'Unsupported stream source type',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }
}
