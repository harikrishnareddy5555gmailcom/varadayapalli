/**
 * Universal Media Engine (VME) - Plan Executor
 * Validates capabilities, enforces direct upload bypass, checks trimmed segments,
 * and delegates processing to specific media handlers.
 */

import { VmeError } from '../../errors.js';
import type { OperationContext } from '../../orchestration/context.js';
import type { ProcessingPlan } from '../../plan.js';
import type { VideoTranscoderPort } from '../../ports/video-transcoder.port.js';
import type { ProcessingResult } from '../../result.js';
import { AudioProcessor } from '../audio/audio-processor.js';
import { ImageProcessor } from '../image/image-processor.js';
import { ArtifactBuilder } from '../output/artifact-builder.js';
import { VideoProcessor } from '../video/video-processor.js';

export interface PlanExecutorOptions {
  readonly videoTranscoder?: VideoTranscoderPort;
}

export class PlanExecutor {
  private readonly videoProcessor: VideoProcessor;
  private readonly audioProcessor = new AudioProcessor();
  private readonly imageProcessor = new ImageProcessor();

  constructor(options?: PlanExecutorOptions) {
    this.videoProcessor = new VideoProcessor(options?.videoTranscoder);
  }

  async executePlan(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult> {
    const startTime = Date.now();
    context.throwIfCancelled();

    // 1. Direct Upload Bypass Check
    const isProcessingRequired = plan.decisionMetadata?.isProcessingRequired;
    if (isProcessingRequired === false || plan.strategy === 'direct_upload') {
      const executionTimeMs = Date.now() - startTime;
      return ArtifactBuilder.buildResult({
        plan,
        context,
        actualFormat: plan.targetOutputs[0]?.format ?? 'mp4',
        actualSizeBytes:
          (context.metadata?.sourceSizeBytes as number) ??
          context.sourcePayload?.sizeBytes ??
          1000000,
        executionTimeMs,
        role: 'original',
        warnings: ['Processing bypassed: direct upload strategy'],
      });
    }

    // 2. Trimmed Segment Validation
    const selectedSegment = plan.decisionMetadata?.selectedSegment as
      { startTimeSeconds: number; endTimeSeconds: number } | undefined;
    if (selectedSegment) {
      const { startTimeSeconds, endTimeSeconds } = selectedSegment;
      if (startTimeSeconds < 0 || endTimeSeconds <= startTimeSeconds) {
        throw new VmeError({
          category: 'PLANNING',
          code: 'ERR_INVALID_SELECTED_SEGMENT',
          message: `Invalid segment range: start ${startTimeSeconds}s, end ${endTimeSeconds}s`,
          operationId: context.operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // 3. Strict Capability & Codec Validation (No silent codec mutation!)
    const requestedCodec = plan.decisionMetadata?.codec as string | undefined;
    if (requestedCodec === 'vp9') {
      const encoders = context.capabilities?.supportedEncoders ?? [];
      const hasWebCodecs = context.capabilities?.hasWebCodecs ?? false;

      if (!hasWebCodecs || !encoders.includes('vp09.00.10.08')) {
        throw new VmeError({
          category: 'ENCODING',
          code: 'ERR_UNSUPPORTED_CODEC',
          message: 'Requested codec VP9 is not supported by current runtime capabilities',
          operationId: context.operationId,
          isRetryable: false,
          hasFallback: true,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // 4. Large Media Resource Constraints
    const resourceBudget = plan.decisionMetadata?.resourceBudget as
      Record<string, unknown> | undefined;
    const isLargeMedia = resourceBudget?.largeMediaMode === 'stream_oriented';

    // 5. Delegate to Media Handler
    const targetFormat = plan.targetOutputs[0]?.format ?? 'mp4';

    if (
      targetFormat.startsWith('image/') ||
      ['png', 'jpg', 'jpeg', 'webp', 'avif'].includes(targetFormat)
    ) {
      const result = await this.imageProcessor.executeImage(plan, context);
      const executionTimeMs = Date.now() - startTime;
      return ArtifactBuilder.buildResult({
        plan,
        context,
        actualFormat: result.actualFormat,
        actualSizeBytes: result.actualSizeBytes,
        ...(result.actualResolution ? { actualResolution: result.actualResolution } : {}),
        executionTimeMs,
        warnings: result.warnings,
      });
    }

    if (targetFormat.startsWith('audio/') || ['mp3', 'wav', 'aac', 'flac'].includes(targetFormat)) {
      const result = await this.audioProcessor.executeAudio(plan, context);
      const executionTimeMs = Date.now() - startTime;
      return ArtifactBuilder.buildResult({
        plan,
        context,
        actualFormat: result.actualFormat,
        actualSizeBytes: result.actualSizeBytes,
        ...(result.actualDurationSeconds !== undefined
          ? { actualDurationSeconds: result.actualDurationSeconds }
          : {}),
        executionTimeMs,
        warnings: result.warnings,
      });
    }

    // Video Handler
    const result = await this.videoProcessor.executeVideo(plan, context);
    const executionTimeMs = Date.now() - startTime;

    const warnings = [...result.warnings];
    if (isLargeMedia) {
      warnings.push('Processed using stream-oriented large-media budget');
    }

    return ArtifactBuilder.buildResult({
      plan,
      context,
      ...(result.payload !== undefined ? { payload: result.payload } : {}),
      actualFormat: result.actualFormat,
      actualSizeBytes: result.actualSizeBytes,
      ...(result.actualResolution ? { actualResolution: result.actualResolution } : {}),
      ...(result.actualBitrateBps !== undefined
        ? { actualBitrateBps: result.actualBitrateBps }
        : {}),
      ...(result.actualDurationSeconds !== undefined
        ? { actualDurationSeconds: result.actualDurationSeconds }
        : {}),
      executionTimeMs,
      warnings,
    });
  }
}
