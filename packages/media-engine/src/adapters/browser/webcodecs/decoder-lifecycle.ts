/**
 * Universal Media Engine (VME) - VideoDecoder Lifecycle Abstraction
 * Wraps VideoDecoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

import { VmeError } from '../../../errors.js';
import type { FrameLike } from './frame-lifecycle.js';
import { VideoFrameLifecycleManager } from './frame-lifecycle.js';

export interface DecoderOptions {
  readonly onFrame: (frame: FrameLike) => void;
  readonly onError: (error: VmeError) => void;
  readonly signal?: AbortSignal;
}

export class VideoDecoderLifecycle {
  private decoder: unknown = null;
  private readonly frameManager = new VideoFrameLifecycleManager();
  private isClosed = false;

  constructor(private readonly options: DecoderOptions) {
    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        this.handleCancellation();
      });
    }
  }

  configure(config: Record<string, unknown>): void {
    if (this.isClosed) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_DECODER_INIT_FAILED',
        message: 'Cannot configure a closed VideoDecoder instance',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const VideoDecoderRef = (globalThis as unknown as Record<string, unknown>).VideoDecoder as
      | (new (init: { output: (frame: FrameLike) => void; error: (err: Error) => void }) => {
          configure: (cfg: unknown) => void;
          decode: (chunk: unknown) => void;
          flush: () => Promise<void>;
          close: () => void;
        })
      | undefined;

    if (!VideoDecoderRef) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'VideoDecoder is not available in global scope',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      this.decoder = new VideoDecoderRef({
        output: (frame: FrameLike) => {
          if (this.isClosed || this.options.signal?.aborted) {
            frame.close();
            return;
          }
          const originalClose = typeof frame.close === 'function' ? frame.close.bind(frame) : undefined;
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
                  // Safe double-close guard
                }
              }
            }
          };
          this.options.onFrame(frame);
        },
        error: (err: Error) => {
          const vmeErr = new VmeError({
            category: 'PROCESSING',
            code: 'ERR_FRAME_PROCESSING_FAILED',
            message: `VideoDecoder runtime error: ${err.message}`,
            isRetryable: false,
            hasFallback: true,
            cause: err.stack ?? err.message,
            timestamp: new Date().toISOString(),
          });
          this.close();
          this.options.onError(vmeErr);
        },
      });

      (this.decoder as { configure: (cfg: unknown) => void }).configure(config);
    } catch (err) {
      this.close();
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_DECODER_INIT_FAILED',
        message: `Failed to initialize VideoDecoder: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }
  }

  decode(chunk: Record<string, unknown>): void {
    if (this.isClosed || !this.decoder) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Cannot decode chunk: VideoDecoder is closed or uninitialized',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      const EncodedVideoChunkRef = (globalThis as unknown as Record<string, unknown>).EncodedVideoChunk as
        | (new (init: { type: 'key' | 'delta'; timestamp: number; duration?: number; data: BufferSource }) => unknown)
        | undefined;

      const chunkToDecode =
        EncodedVideoChunkRef && !(chunk instanceof (EncodedVideoChunkRef as unknown as Function)) && 'data' in chunk
          ? new EncodedVideoChunkRef(
              chunk as { type: 'key' | 'delta'; timestamp: number; duration?: number; data: BufferSource },
            )
          : chunk;

      (this.decoder as { decode: (c: unknown) => void }).decode(chunkToDecode);
    } catch (err) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `Chunk decode call failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  async flush(): Promise<void> {
    if (this.isClosed || !this.decoder) return;
    try {
      await (this.decoder as { flush: () => Promise<void> }).flush();
    } catch (err) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `Decoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;

    if (this.decoder) {
      try {
        (this.decoder as { close: () => void }).close();
      } catch {
        // Safe double-close guard
      }
      this.decoder = null;
    }

    this.frameManager.closeAll();
  }

  release(frame: FrameLike): void {
    this.frameManager.release(frame);
  }

  untrack(frame: FrameLike): void {
    this.frameManager.untrack(frame);
  }

  private handleCancellation(): void {
    this.close();
  }

  get activeFrameCount(): number {
    return this.frameManager.activeFrameCount;
  }

  get decodeQueueSize(): number {
    return (this.decoder as { decodeQueueSize?: number } | null)?.decodeQueueSize ?? 0;
  }

  get state(): string {
    return (this.decoder as { state?: string } | null)?.state ?? (this.isClosed ? 'closed' : 'unconfigured');
  }
}
