/**
 * Universal Media Engine (VME) - AudioEncoder Lifecycle Abstraction
 * Wraps WebCodecs AudioEncoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

import { VmeError } from '../../../errors.js';
import type { AudioDataLike } from './audio-decoder-lifecycle.js';

export interface EncodedAudioChunkLike {
  readonly type: string;
  readonly timestamp: number;
  readonly duration?: number;
  readonly byteLength: number;
  readonly description?: Uint8Array;
}

export interface AudioEncoderOptions {
  readonly onChunk: (
    chunk: EncodedAudioChunkLike,
    metadata?: { decoderConfig?: { description?: Uint8Array } },
  ) => void;
  readonly onError: (error: VmeError) => void;
  readonly signal?: AbortSignal;
}

export class AudioEncoderLifecycle {
  private encoder: unknown = null;
  private isClosed = false;

  constructor(private readonly options: AudioEncoderOptions) {
    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        this.close();
      });
    }
  }

  configure(config: Record<string, unknown>): void {
    if (this.isClosed) {
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_ENCODER_INIT_FAILED',
        message: 'Cannot configure a closed AudioEncoder instance',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const AudioEncoderRef = (globalThis as unknown as Record<string, unknown>).AudioEncoder as
      | (new (init: {
          output: (
            chunk: EncodedAudioChunkLike,
            metadata?: { decoderConfig?: { description?: Uint8Array } },
          ) => void;
          error: (err: Error) => void;
        }) => {
          configure: (cfg: unknown) => void;
          encode: (data: AudioDataLike) => void;
          flush: () => Promise<void>;
          close: () => void;
        })
      | undefined;

    if (!AudioEncoderRef) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'AudioEncoder is not available in global scope',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      this.encoder = new AudioEncoderRef({
        output: (
          chunk: EncodedAudioChunkLike,
          metadata?: { decoderConfig?: { description?: Uint8Array } },
        ) => {
          if (this.isClosed || this.options.signal?.aborted) return;
          this.options.onChunk(chunk, metadata);
        },
        error: (err: Error) => {
          const vmeErr = new VmeError({
            category: 'ENCODING',
            code: 'ERR_FRAME_PROCESSING_FAILED',
            message: `AudioEncoder runtime error: ${err.message}`,
            isRetryable: false,
            hasFallback: true,
            cause: err.stack ?? err.message,
            timestamp: new Date().toISOString(),
          });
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
        message: `Failed to initialize AudioEncoder: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }
  }

  encode(data: AudioDataLike): void {
    if (this.isClosed || !this.encoder) {
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'Cannot encode audio data: AudioEncoder is closed or uninitialized',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      (this.encoder as { encode: (d: AudioDataLike) => void }).encode(data);
    } catch (err) {
      throw new VmeError({
        category: 'ENCODING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `AudioData encode call failed: ${err instanceof Error ? err.message : String(err)}`,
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
        message: `AudioEncoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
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
}
