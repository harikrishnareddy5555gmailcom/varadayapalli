/**
 * Universal Media Engine (VME) - Demux to Decoder Pipeline
 * Connects VideoDemuxer -> VideoDecoderLifecycle -> VideoFrameLifecycleManager
 * with explicit backpressure control and cancellation support.
 */

import { VmeError } from '../../../errors.js';
import type { OperationContext } from '../../../orchestration/context.js';
import type { VideoDemuxer } from '../demux/video-demuxer.js';
import { Mp4Demuxer } from '../demux/mp4-demuxer.js';
import { TimestampTracker } from '../timing/timestamp-tracker.js';
import { VideoDecoderLifecycle } from '../webcodecs/decoder-lifecycle.js';
import type { FrameLike } from '../webcodecs/frame-lifecycle.js';

export interface DemuxDecoderPipelineOptions {
  readonly demuxer?: VideoDemuxer;
  readonly maxPendingFrames?: number;
  readonly onFrame: (frame: FrameLike) => Promise<void> | void;
  readonly segment?: { startTimeSeconds: number; endTimeSeconds: number };
}

export class DemuxDecoderPipeline {
  private readonly demuxer: VideoDemuxer;
  private readonly maxPendingFrames: number;
  private readonly timestampTracker = new TimestampTracker();
  private pendingFramesCount = 0;
  private isProcessing = false;

  constructor(private readonly options: DemuxDecoderPipelineOptions) {
    this.demuxer = options.demuxer ?? new Mp4Demuxer();
    this.maxPendingFrames = options.maxPendingFrames ?? 4;
  }

  async run(
    source: Blob | ReadableStream<Uint8Array>,
    context: OperationContext,
  ): Promise<{ totalFramesDecoded: number; durationSeconds: number }> {
    if (this.isProcessing) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: 'DemuxDecoderPipeline is already running',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this.isProcessing = true;
    context.throwIfCancelled();

    let decoderLifecycle: VideoDecoderLifecycle | null = null;
    let decodedFrames = 0;

    try {
      // 1. Header parsing & Codec Extraction
      const trackInfo = await this.demuxer.parseHeader(source, context.signal);

      // 2. Initialize VideoDecoder Lifecycle
      decoderLifecycle = new VideoDecoderLifecycle({
        onFrame: async (frame) => {
          this.pendingFramesCount++;
          try {
            this.timestampTracker.registerTimestamp(decodedFrames * 33333);
            await this.options.onFrame(frame);
            decodedFrames++;
          } finally {
            this.pendingFramesCount--;
          }
        },
        onError: (err) => {
          throw err;
        },
        ...(context.signal ? { signal: context.signal } : {}),
      });

      // 3. Configure Decoder
      decoderLifecycle.configure({
        codec: trackInfo.codec,
        codedWidth: trackInfo.codedWidth,
        codedHeight: trackInfo.codedHeight,
        ...(trackInfo.description ? { description: trackInfo.description } : {}),
      });

      // 4. Sample Extraction & Backpressure Control Loop
      for await (const sample of this.demuxer.extractSamples(
        source,
        this.options.segment,
        context.signal,
      )) {
        context.throwIfCancelled();

        // Backpressure check: wait if pending frames threshold exceeded
        while (this.pendingFramesCount >= this.maxPendingFrames) {
          context.throwIfCancelled();
          await new Promise((resolve) => setTimeout(resolve, 10));
        }

        // Send sample to decoder if native EncodedVideoChunk exists
        const EncodedChunkRef = (globalThis as unknown as Record<string, unknown>)
          .EncodedVideoChunk as
          | (new (init: { type: string; timestamp: number; data: Uint8Array }) => unknown)
          | undefined;

        if (EncodedChunkRef && decoderLifecycle) {
          const chunk = new EncodedChunkRef({
            type: sample.isKeyframe ? 'key' : 'delta',
            timestamp: sample.ptsUs,
            data: sample.data,
          });
          (decoderLifecycle as unknown as { decode: (c: unknown) => void }).decode(chunk);
        }
      }

      if (decoderLifecycle) {
        await decoderLifecycle.flush();
      }

      return {
        totalFramesDecoded: decodedFrames,
        durationSeconds: this.timestampTracker.durationSeconds,
      };
    } catch (err) {
      if (context.signal?.aborted) {
        throw new VmeError({
          category: 'CANCELLATION',
          code: 'ERR_PROCESSOR_CANCELLED',
          message: 'DemuxDecoderPipeline cancelled during execution',
          operationId: context.operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      if (err instanceof VmeError) throw err;

      const causeStr = err instanceof Error ? (err.stack ?? err.message) : String(err);

      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: err instanceof Error ? err.message : 'Demux decoder pipeline failed',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: true,
        ...(causeStr ? { cause: causeStr } : {}),
        timestamp: new Date().toISOString(),
      });
    } finally {
      this.isProcessing = false;
      if (decoderLifecycle) {
        decoderLifecycle.close();
      }
      this.demuxer.close();
    }
  }
}
