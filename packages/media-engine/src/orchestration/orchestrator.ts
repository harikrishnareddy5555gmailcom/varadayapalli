/**
 * Universal Media Engine (VME) - OperationOrchestrator
 * Coordinates media operation execution, event emission, cancellation, error propagation, and bounded retries.
 */

import type { MediaAnalysis } from '../analysis.js';
import type { MediaAsset } from '../asset.js';
import type { MediaEngineConfig, ProcessOptions } from '../config.js';

import { VmeError } from '../errors.js';
import type { VmeEvent, VmeEventType } from '../events.js';
import { createEventId, createMediaAssetId, createMediaOperationId } from '../id.js';
import type { MediaOperation } from '../operation.js';
import type { ProcessingPlan } from '../plan.js';
import type { ProcessingResult } from '../result.js';
import type { MediaSource } from '../source.js';
import type { ValidationResult } from '../validation.js';
import { createOperationContext } from './context.js';
import type { OperationContext, OperationContextOptions } from './context.js';
import { Pipeline } from './pipeline.js';

export interface OperationOrchestrationResult {
  readonly operation: MediaOperation;
  readonly asset: MediaAsset;
  readonly analysis: MediaAnalysis;
  readonly plan: ProcessingPlan;
  readonly processingResult: ProcessingResult;
  readonly validationResult: ValidationResult;
}

export class OperationOrchestrator {
  private readonly pipeline: Pipeline;
  private sequenceCounter = 0;

  constructor(private readonly config: MediaEngineConfig) {
    this.pipeline = new Pipeline({
      analyzer: config.analyzer,
      planner: config.planner,
      processor: config.processor,
      validator: config.validator,
    });
  }

  private async emitEvent(
    type: VmeEventType,
    context: OperationContext,
    payload: Record<string, unknown> = {},
  ): Promise<void> {
    const eventSink = context.eventSink ?? this.config.eventSink;
    if (!eventSink) return;

    this.sequenceCounter += 1;
    const event: VmeEvent = {
      id: createEventId(`evt_${Date.now()}_${this.sequenceCounter}`),
      type,
      version: '1.0',
      timestamp: new Date().toISOString(),
      sequenceNumber: this.sequenceCounter,
      assetId: context.assetId,
      operationId: context.operationId,
      payload,
    };

    await eventSink.emit(event);
  }

  private buildContextOptions(
    opId: ReturnType<typeof createMediaOperationId>,
    assetId: ReturnType<typeof createMediaAssetId>,
    options?: ProcessOptions,
    source?: MediaSource,
  ): OperationContextOptions {
    const metadata = {
      ...(options?.metadata ?? {}),
      ...(options?.selectedSegment !== undefined ? { selectedSegment: options.selectedSegment } : {}),
    };

    const qualityPolicy = options?.qualityPolicy ?? this.config.defaultQualityPolicy;
    const resourcePolicy = options?.resourcePolicy ?? this.config.defaultResourcePolicy;
    const retryPolicy = options?.retryPolicy ?? this.config.defaultRetryPolicy;
    let eventSink = this.config.eventSink;
    if (options?.onProgress) {
      const parentSink = this.config.eventSink;
      eventSink = {
        emit: async (event: import('../events.js').VmeEvent) => {
          if (parentSink) {
            await parentSink.emit(event);
          }
          if (event.type === 'processing.progress' && event.payload) {
            const ep = event.payload as Record<string, unknown>;
            if (typeof ep.percentage === 'number' || typeof ep.stage === 'string') {
              const rawStage = typeof ep.stage === 'string' ? ep.stage : 'processing';
              const stage =
                rawStage === 'analyzing' || rawStage === 'planning' || rawStage === 'validating'
                  ? rawStage
                  : 'processing';
              options.onProgress?.({
                stage,
                percentage: ep.percentage as number,
                processedFrames: (ep.processedItems ?? ep.processedFrames) as number,
                completedAmount: ep.processedItems as number,
                totalAmount: ep.totalItems as number,
                operationId: opId,
                timestamp: event.timestamp,
              });
            }
          }
        },
      };
    }

    const opts: OperationContextOptions = {
      operationId: opId,
      assetId,
      ...(options?.signal !== undefined ? { signal: options.signal } : {}),
      ...(this.config.defaultCapabilities !== undefined
        ? { capabilities: this.config.defaultCapabilities }
        : {}),
      ...(qualityPolicy !== undefined ? { qualityPolicy } : {}),
      ...(resourcePolicy !== undefined ? { resourcePolicy } : {}),
      ...(retryPolicy !== undefined ? { retryPolicy } : {}),
      ...(eventSink !== undefined ? { eventSink } : {}),
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      ...(source?.payload !== undefined ? { sourcePayload: source.payload } : {}),
    };
    return opts;
  }

  async analyzeSource(source: MediaSource, options?: ProcessOptions): Promise<MediaAnalysis> {
    const opId = createMediaOperationId(
      `op_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    );
    const assetId = createMediaAssetId(
      `asset_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    );

    const context = createOperationContext(this.buildContextOptions(opId, assetId, options, source));

    try {
      await this.emitEvent('analysis.started', context, { source });
      const analysis = await this.executeWithRetry(
        () => this.pipeline.runAnalyze(source, context),
        context,
      );
      await this.emitEvent('analysis.completed', context, { analysis });
      return analysis;
    } catch (err) {
      const vmeErr = this.toVmeError(err, context);
      await this.emitEvent('processing.failed', context, { error: vmeErr.toJSON() });
      throw vmeErr;
    }
  }

  async validateResult(
    result: ProcessingResult,
    options?: ProcessOptions,
  ): Promise<ValidationResult> {
    const opId = result.operationId;
    const assetId = createMediaAssetId('asset_val');

    const opts: OperationContextOptions = {
      operationId: opId,
      assetId,
      ...(options?.signal !== undefined ? { signal: options.signal } : {}),
      ...(this.config.eventSink !== undefined ? { eventSink: this.config.eventSink } : {}),
    };

    const context = createOperationContext(opts);

    try {
      const valResult = await this.executeWithRetry(
        () => this.pipeline.runValidate(result, context),
        context,
      );
      await this.emitEvent('validation.completed', context, { validationResult: valResult });
      return valResult;
    } catch (err) {
      const vmeErr = this.toVmeError(err, context);
      await this.emitEvent('processing.failed', context, { error: vmeErr.toJSON() });
      throw vmeErr;
    }
  }

  async executeOperation(
    source: MediaSource,
    options?: ProcessOptions,
  ): Promise<OperationOrchestrationResult> {
    const opId = createMediaOperationId(
      `op_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    );
    const assetId = createMediaAssetId(
      `asset_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    );

    const context = createOperationContext(this.buildContextOptions(opId, assetId, options, source));

    const now = new Date().toISOString();
    const asset: MediaAsset = {
      id: assetId,
      createdAt: now,
      updatedAt: now,
      source,
    };

    let operation: MediaOperation = {
      id: opId,
      assetId,
      kind: 'process',
      createdAt: now,
      startedAt: now,
      ...(options?.metadata !== undefined ? { metadata: options.metadata } : {}),
    };

    try {
      await this.emitEvent('asset.created', context, { asset });

      // Stage 1: Analyze
      options?.onProgress?.({
        stage: 'analyzing',
        operationId: opId,
        timestamp: new Date().toISOString(),
      });
      await this.emitEvent('analysis.started', context);
      const analysis = await this.executeWithRetry(
        () => this.pipeline.runAnalyze(source, context),
        context,
      );
      await this.emitEvent('analysis.completed', context, { analysis });

      // Stage 2: Plan
      options?.onProgress?.({
        stage: 'planning',
        operationId: opId,
        timestamp: new Date().toISOString(),
      });
      const plan = await this.executeWithRetry(
        () => this.pipeline.runPlan(analysis, context),
        context,
      );
      operation = { ...operation, planId: plan.id };
      await this.emitEvent('plan.created', context, { plan });

      // Stage 3: Process
      options?.onProgress?.({
        stage: 'processing',
        operationId: opId,
        timestamp: new Date().toISOString(),
      });
      await this.emitEvent('processing.started', context, { planId: plan.id });
      const processingResult = await this.executeWithRetry(
        () => this.pipeline.runProcess(plan, context),
        context,
      );
      await this.emitEvent('processing.completed', context, { processingResult });

      // Stage 4: Validate
      options?.onProgress?.({
        stage: 'validating',
        operationId: opId,
        timestamp: new Date().toISOString(),
      });
      const validationResult = await this.executeWithRetry(
        () => this.pipeline.runValidate(processingResult, context),
        context,
      );
      await this.emitEvent('validation.completed', context, { validationResult });

      operation = { ...operation, completedAt: new Date().toISOString() };

      return {
        operation,
        asset,
        analysis,
        plan,
        processingResult,
        validationResult,
      };
    } catch (err) {
      const vmeErr = this.toVmeError(err, context);
      await this.emitEvent('processing.failed', context, { error: vmeErr.toJSON() });
      throw vmeErr;
    }
  }

  private async executeWithRetry<T>(
    stageFn: () => Promise<T>,
    context: OperationContext,
  ): Promise<T> {
    const maxAttempts = context.retryPolicy?.maxAttempts ?? 1;
    const retryableCategories = context.retryPolicy?.retryableErrorCategories ?? [];

    let attempt = 0;

    while (attempt < maxAttempts) {
      attempt += 1;
      try {
        context.throwIfCancelled();
        return await stageFn();
      } catch (err) {
        context.throwIfCancelled();
        const vmeErr = this.toVmeError(err, context);

        const isRetryable = vmeErr.isRetryable || retryableCategories.includes(vmeErr.category);

        if (!isRetryable || attempt >= maxAttempts) {
          throw vmeErr;
        }
      }
    }

    throw new VmeError({
      category: 'PROCESSING',
      code: 'ERR_RETRY_LIMIT_EXCEEDED',
      message: `Stage execution failed after ${maxAttempts} attempts`,
      operationId: context.operationId,
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  private toVmeError(err: unknown, context: OperationContext): VmeError {
    if (err instanceof VmeError) {
      return err;
    }

    if (err instanceof Error && err.name === 'AbortError') {
      return new VmeError({
        category: 'CANCELLATION',
        code: 'ERR_OPERATION_CANCELLED',
        message: 'Operation was cancelled',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const message = err instanceof Error ? err.message : String(err);
    const causeStr = err instanceof Error ? err.stack : String(err);

    return new VmeError({
      category: 'INTERNAL',
      code: 'ERR_UNHANDLED_EXCEPTION',
      message,
      operationId: context.operationId,
      isRetryable: false,
      hasFallback: false,
      ...(causeStr !== undefined ? { cause: causeStr } : {}),
      timestamp: new Date().toISOString(),
    });
  }
}
