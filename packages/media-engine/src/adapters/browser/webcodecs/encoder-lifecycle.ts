/**
 * Universal Media Engine (VME) - VideoEncoder Lifecycle Abstraction
 * Wraps VideoEncoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

import { VmeError } from '../../../errors.js';
import type { FrameLike } from './frame-lifecycle.js';

export interface ChunkLike {
  readonly type: string;
  readonly timestamp: number;
  readonly duration?: number;
  readonly byteLength: number;
  readonly description?: Uint8Array;
}

export interface EncoderOptions {
  readonly onChunk: (
    chunk: ChunkLike,
    metadata?: { decoderConfig?: { description?: Uint8Array } },
  ) => void;
  readonly onError: (error: VmeError) => void;
  readonly signal?: AbortSignal;
}

export class VideoEncoderLifecycle {
  private encoder: unknown = null;
  private isClosed = false;

  constructor(private readonly options: EncoderOptions) {
    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        this.handleCancellation();
      });
    }
  }

  configure(config: Record<string, unknown>): void {
    if (this.isClosed) {
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_ENCODER_INIT_FAILED',
        message: 'Cannot configure a closed VideoEncoder instance',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const VideoEncoderRef = (globalThis as unknown as Record<string, unknown>).VideoEncoder as
      | (new (init: { output: (chunk: ChunkLike) => void; error: (err: Error) => void }) => {
          configure: (cfg: unknown) => void;
          encode: (frame: FrameLike, options?: unknown) => void;
          flush: () => Promise<void>;
          close: () => void;
        })
      | undefined;

    if (!VideoEncoderRef) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'VideoEncoder is not available in global scope',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      this.encoder = new VideoEncoderRef({
        output: (chunk: ChunkLike, metadata?: { decoderConfig?: { description?: Uint8Array } }) => {
          if (this.isClosed || this.options.signal?.aborted) return;
          this.options.onChunk(chunk, metadata);
        },
        error: (err: Error) => {
          const vmeErr = new VmeError({
            category: 'ENCODING',
            code: 'ERR_FRAME_PROCESSING_FAILED',
            message: `VideoEncoder runtime error: ${err.message}`,
            isRetryable: false,
            hasFallback: true,
            cause: err.stack ?? err.message,
            timestamp: new Date().toISOString(),
          });
          console.error('[VME][ENCODE][ERROR]', JSON.stringify({
            errorName: err.name,
            errorMessage: err.message,
            encoderState: this.state,
            encodeQueueSize: this.encodeQueueSize,
          }, null, 2));
          this.close();
          this.options.onError(vmeErr);
        },
      });

      (this.encoder as { configure: (cfg: unknown) => void }).configure(config);
    } catch (err) {
      this.close();
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_ENCODER_INIT_FAILED',
        message: `Failed to initialize VideoEncoder: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }
  }

  encode(frame: FrameLike, options?: Record<string, unknown>): void {
    if (this.isClosed || !this.encoder) {
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Cannot encode frame: VideoEncoder is closed or uninitialized',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      (this.encoder as { encode: (f: FrameLike, opt?: unknown) => void }).encode(frame, options);
    } catch (err) {
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `Frame encode call failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  async flush(): Promise<void> {
    if (this.isClosed || !this.encoder) return;
    try {
      await (this.encoder as { flush: () => Promise<void> }).flush();
    } catch (err) {
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `Encoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;

    if (this.encoder) {
      try {
        (this.encoder as { close: () => void }).close();
      } catch {
        // Safe double-close guard
      }
      this.encoder = null;
    }
  }

  private handleCancellation(): void {
    this.close();
  }

  get encodeQueueSize(): number {
    return (this.encoder as { encodeQueueSize?: number } | null)?.encodeQueueSize ?? 0;
  }

  get state(): string {
    return (this.encoder as { state?: string } | null)?.state ?? (this.isClosed ? 'closed' : 'unconfigured');
  }
}
