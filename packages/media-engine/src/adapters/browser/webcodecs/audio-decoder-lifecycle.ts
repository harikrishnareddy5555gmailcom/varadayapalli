/**
 * Universal Media Engine (VME) - AudioDecoder Lifecycle Abstraction
 * Wraps WebCodecs AudioDecoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

import { VmeError } from '../../../errors.js';

export interface AudioDataLike {
  readonly timestamp: number;
  readonly numberOfChannels: number;
  readonly numberOfFrames: number;
  readonly sampleRate: number;
  close(): void;
}

export interface AudioDecoderOptions {
  readonly onAudioData: (data: AudioDataLike) => void;
  readonly onError: (error: VmeError) => void;
  readonly signal?: AbortSignal;
}

export class AudioDecoderLifecycle {
  private decoder: unknown = null;
  private isClosed = false;

  constructor(private readonly options: AudioDecoderOptions) {
    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        this.close();
      });
    }
  }

  configure(config: Record<string, unknown>): void {
    if (this.isClosed) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_DECODER_INIT_FAILED',
        message: 'Cannot configure a closed AudioDecoder instance',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const AudioDecoderRef = (globalThis as unknown as Record<string, unknown>).AudioDecoder as
      | (new (init: { output: (data: AudioDataLike) => void; error: (err: Error) => void }) => {
          configure: (cfg: unknown) => void;
          decode: (chunk: unknown) => void;
          flush: () => Promise<void>;
          close: () => void;
        })
      | undefined;

    if (!AudioDecoderRef) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'AudioDecoder is not available in global scope',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      this.decoder = new AudioDecoderRef({
        output: (data: AudioDataLike) => {
          if (this.isClosed || this.options.signal?.aborted) {
            data.close();
            return;
          }
          this.options.onAudioData(data);
        },
        error: (err: Error) => {
          const vmeErr = new VmeError({
            category: 'PROCESSING',
            code: 'ERR_FRAME_PROCESSING_FAILED',
            message: `AudioDecoder runtime error: ${err.message}`,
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
        message: `Failed to initialize AudioDecoder: ${err instanceof Error ? err.message : String(err)}`,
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
        message: 'Cannot decode audio chunk: AudioDecoder is closed or uninitialized',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      const EncodedAudioChunkRef = (globalThis as unknown as Record<string, unknown>).EncodedAudioChunk as
        | (new (init: { type: 'key' | 'delta'; timestamp: number; duration?: number; data: BufferSource }) => unknown)
        | undefined;

      const chunkToDecode =
        EncodedAudioChunkRef && !(chunk instanceof (EncodedAudioChunkRef as unknown as Function)) && 'data' in chunk
          ? new EncodedAudioChunkRef(
              chunk as { type: 'key' | 'delta'; timestamp: number; duration?: number; data: BufferSource },
            )
          : chunk;

      (this.decoder as { decode: (c: unknown) => void }).decode(chunkToDecode);
    } catch (err) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `Audio chunk decode call failed: ${err instanceof Error ? err.message : String(err)}`,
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
        message: `AudioDecoder flush failed: ${err instanceof Error ? err.message : String(err)}`,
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
  }
}
