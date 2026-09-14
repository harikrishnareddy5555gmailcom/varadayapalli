/**
 * Universal Media Engine (VME) - Video Transcoder Port
 * Dependency inversion port interface for video transcoding execution.
 */

import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan } from '../plan.js';
import type { MediaPayload, OutputPayload } from '../source.js';

export interface VideoTranscoderExecutionResult {
  readonly payload?: OutputPayload;
  readonly outputSizeBytes: number;
  readonly durationSeconds: number;
  readonly totalFramesProcessed?: number;
  readonly hasAudioTrack?: boolean;
  readonly metrics?: import('../validation.js').TranscodePerformanceMetrics | undefined;
}

export interface VideoTranscoderPort {
  transcode(
    payload: MediaPayload,
    plan: ProcessingPlan,
    context: OperationContext,
    segment?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderExecutionResult>;
}
