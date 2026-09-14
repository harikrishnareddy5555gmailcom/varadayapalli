/**
 * Universal Media Engine (VME) - Browser Video Transcoder Adapter
 * Implements VideoTranscoderPort by bridging MediaPayload to browser VideoTranscoderPipeline.
 */

import { VmeError } from '../../errors.js';
import type { OperationContext } from '../../orchestration/context.js';
import type { ProcessingPlan } from '../../plan.js';
import type {
  VideoTranscoderExecutionResult,
  VideoTranscoderPort,
} from '../../ports/video-transcoder.port.js';
import type { MediaPayload, OutputPayload } from '../../source.js';
import { BrowserSourceAdapter } from '../browser-source.adapter.js';
import { VideoTranscoderPipeline } from './pipeline/video-transcoder-pipeline.js';
import { WebCodecsProbe } from './webcodecs/webcodecs-probe.js';

export class BrowserBlobOutputPayload implements OutputPayload {
  readonly kind = 'blob' as const;
  readonly sizeBytes: number;
  readonly mimeType: string;
  readonly blob: Blob;

  constructor(blob: Blob, mimeType = 'video/mp4') {
    this.blob = blob;
    this.sizeBytes = blob.size;
    this.mimeType = blob.type || mimeType;
  }

  async readRange(start: number, end: number): Promise<Uint8Array> {
    if (start < 0 || end <= start || start >= this.sizeBytes) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_BYTE_RANGE',
        message: `Invalid byte range [${start}, ${end}) for output size ${this.sizeBytes}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const slice = this.blob.slice(start, Math.min(end, this.sizeBytes));
    const buffer = await slice.arrayBuffer();
    return new Uint8Array(buffer);
  }

  getStream(): ReadableStream<Uint8Array> {
    return this.blob.stream();
  }
}

export class BrowserVideoTranscoderAdapter implements VideoTranscoderPort {
  async transcode(
    payload: MediaPayload,
    plan: ProcessingPlan,
    context: OperationContext,
    segment?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderExecutionResult> {
    context.throwIfCancelled();

    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'WebCodecs is not supported in current environment',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    const sourceBlob = BrowserSourceAdapter.extractBlob(payload);
    if (!sourceBlob) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_MEDIA_SOURCE',
        message: 'Browser video transcoder requires a Blob-backed MediaPayload',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const pipeline = new VideoTranscoderPipeline();
    const result = await pipeline.run(sourceBlob, plan, context, segment);
    const targetFormat = plan.targetOutputs[0]?.format ?? 'video/mp4';
    const declaredMime = targetFormat.includes('/') ? targetFormat : `video/${targetFormat}`;
    const outputPayload = new BrowserBlobOutputPayload(result.blob, declaredMime);

    return {
      payload: outputPayload,
      outputSizeBytes: result.outputSizeBytes,
      durationSeconds: result.durationSeconds,
      totalFramesProcessed: result.totalFramesProcessed,
      hasAudioTrack: result.hasAudioTrack,
      ...(result.metrics ? { metrics: result.metrics } : {}),
    };
  }
}
