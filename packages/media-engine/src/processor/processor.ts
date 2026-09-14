/**
 * Universal Media Engine (VME) - Concrete Media Processor
 * Implements MediaProcessorPort to execute a ProcessingPlan.
 */

import { VmeError } from '../errors.js';
import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan } from '../plan.js';
import type { MediaProcessorPort } from '../ports/processor.port.js';
import type { VideoTranscoderPort } from '../ports/video-transcoder.port.js';
import type { ProcessingResult } from '../result.js';
import { PlanExecutor } from './execution/executor.js';

export interface MediaProcessorOptions {
  readonly videoTranscoder?: VideoTranscoderPort;
}

export class MediaProcessor implements MediaProcessorPort {
  private readonly executor: PlanExecutor;

  constructor(options?: MediaProcessorOptions) {
    this.executor = new PlanExecutor(options);
  }

  async process(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult> {
    try {
      context.throwIfCancelled();
      return await this.executor.executePlan(plan, context);
    } catch (err) {
      if (err instanceof VmeError) {
        throw err;
      }

      const causeStr = err instanceof Error ? (err.stack ?? err.message) : String(err);

      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_PROCESSING_FAILED',
        message: err instanceof Error ? err.message : 'Media processing failed unexpectedly',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: true,
        ...(causeStr ? { cause: causeStr } : {}),
        timestamp: new Date().toISOString(),
      });
    }
  }
}
