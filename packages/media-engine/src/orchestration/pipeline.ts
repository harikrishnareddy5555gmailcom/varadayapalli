/**
 * Universal Media Engine (VME) - Pipeline Stage Runner
 * Modular stage execution wrapper isolating Analyze -> Plan -> Process -> Validate.
 */

import type { MediaAnalysis } from '../analysis.js';
import type { CapabilityProfile } from '../capabilities.js';
import type { ProcessingPlan } from '../plan.js';
import type { QualityPolicy, ResourcePolicy, RetryPolicy } from '../policies.js';
import type { MediaAnalyzerPort } from '../ports/analyzer.port.js';
import type { MediaPlannerPort } from '../ports/planner.port.js';
import type { MediaProcessorPort } from '../ports/processor.port.js';
import type { MediaValidatorPort } from '../ports/validator.port.js';
import type { ProcessingResult } from '../result.js';
import type { MediaSource } from '../source.js';
import type { ValidationResult } from '../validation.js';
import type { OperationContext } from './context.js';

export interface PipelineDependencies {
  readonly analyzer: MediaAnalyzerPort;
  readonly planner: MediaPlannerPort;
  readonly processor: MediaProcessorPort;
  readonly validator: MediaValidatorPort;
}

export class Pipeline {
  constructor(private readonly deps: PipelineDependencies) {}

  async runAnalyze(source: MediaSource, context: OperationContext): Promise<MediaAnalysis> {
    context.throwIfCancelled();
    return this.deps.analyzer.analyze(source, context);
  }

  async runPlan(analysis: MediaAnalysis, context: OperationContext): Promise<ProcessingPlan> {
    context.throwIfCancelled();
    const defaultCapabilities: CapabilityProfile = context.capabilities ?? {
      hasWebCodecs: false,
      hasWebWorkers: false,
      hasOffscreenCanvas: false,
      hasWasm: false,
      hardwareAcceleration: 'none',
      supportedEncoders: [],
      supportedDecoders: [],
    };

    const defaultQuality: QualityPolicy = context.qualityPolicy ?? {
      qualityTarget: 'balanced',
      requireAudio: false,
      requireFrameIntegrity: true,
      requireTimestampIntegrity: true,
      requireAvSync: false,
    };

    const defaultResource: ResourcePolicy = context.resourcePolicy ?? {
      maxWorkers: 1,
      maxConcurrency: 1,
      cpuPreference: 'balanced',
      processingTimePreference: 'balanced',
      batteryPreference: 'ignore',
      thermalPreference: 'ignore',
      networkPreference: 'any',
    };

    const defaultRetry: RetryPolicy = context.retryPolicy ?? {
      maxAttempts: 3,
      backoffMs: 1000,
      backoffFactor: 2,
      maxBackoffMs: 10000,
      retryableErrorCategories: ['RESOURCE', 'PROCESSING'],
      enableResume: false,
      enableFallback: true,
      enableReplanning: true,
    };

    return this.deps.planner.createPlan(
      {
        analysis,
        capabilities: defaultCapabilities,
        qualityPolicy: defaultQuality,
        resourcePolicy: defaultResource,
        retryPolicy: defaultRetry,
      },
      context,
    );
  }

  async runProcess(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult> {
    context.throwIfCancelled();
    return this.deps.processor.process(plan, context);
  }

  async runValidate(
    result: ProcessingResult,
    context: OperationContext,
  ): Promise<ValidationResult> {
    context.throwIfCancelled();
    return this.deps.validator.validate(result, context);
  }
}
