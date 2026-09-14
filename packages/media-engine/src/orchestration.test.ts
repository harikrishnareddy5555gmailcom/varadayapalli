import { describe, expect, it, vi } from 'vitest';
import type {
  MediaAnalysis,
  MediaAnalyzerPort,
  MediaEngineConfig,
  MediaPlannerPort,
  MediaProcessorPort,
  MediaSource,
  MediaValidatorPort,
  ProcessingPlan,
  ProcessingResult,
  ValidationResult,
  VmeEvent,
  VmeEventSink,
} from './index.js';
import {
  MediaEngine,
  Pipeline,
  VmeError,
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  createProcessingPlanId,
} from './index.js';

describe('VME Core Orchestration & Pipeline Engine', () => {
  function createMockDependencies() {
    const mockAnalysis: MediaAnalysis = {
      mediaType: 'video',
      mimeType: 'video/mp4',
      sizeBytes: 10485760,
      durationSeconds: 60,
      resolution: { width: 1920, height: 1080 },
      analyzedAt: new Date().toISOString(),
    };

    const mockPlan: ProcessingPlan = {
      id: createProcessingPlanId('plan_test_01'),
      assetId: createMediaAssetId('asset_test_01'),
      planVersion: '1.0',
      targetOutputs: [{ role: 'processed', format: 'mp4' }],
      strategy: 'default',
      qualityPolicy: {
        qualityTarget: 'balanced',
        requireAudio: false,
        requireFrameIntegrity: true,
        requireTimestampIntegrity: true,
        requireAvSync: false,
      },
      resourcePolicy: {
        maxWorkers: 2,
        maxConcurrency: 1,
        cpuPreference: 'balanced',
        processingTimePreference: 'balanced',
        batteryPreference: 'ignore',
        thermalPreference: 'ignore',
        networkPreference: 'any',
      },
      retryPolicy: {
        maxAttempts: 3,
        backoffMs: 10,
        backoffFactor: 1.5,
        maxBackoffMs: 100,
        retryableErrorCategories: ['PROCESSING', 'RESOURCE'],
        enableResume: false,
        enableFallback: true,
        enableReplanning: true,
      },
      capabilitiesUsed: {},
      isImmutable: true,
    };

    const mockProcessingResult: ProcessingResult = {
      operationId: createMediaOperationId('op_test_01'),
      planId: mockPlan.id,
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_proc_01'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: 5242880,
          provenance: {
            assetId: createMediaAssetId('asset_test_01'),
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      actualResolution: { width: 1920, height: 1080 },
      processingMetrics: { executionTimeMs: 1500 },
      warnings: [],
    };

    const mockValidationResult: ValidationResult = {
      status: 'VALID',
      checks: [{ category: 'readability', passed: true }],
      validatedAt: new Date().toISOString(),
    };

    const analyzer: MediaAnalyzerPort = {
      analyze: vi.fn().mockResolvedValue(mockAnalysis),
    };

    const planner: MediaPlannerPort = {
      createPlan: vi.fn().mockResolvedValue(mockPlan),
    };

    const processor: MediaProcessorPort = {
      process: vi.fn().mockResolvedValue(mockProcessingResult),
    };

    const validator: MediaValidatorPort = {
      validate: vi.fn().mockResolvedValue(mockValidationResult),
    };

    const emittedEvents: VmeEvent[] = [];
    const eventSink: VmeEventSink = {
      emit: vi.fn().mockImplementation((evt: VmeEvent) => {
        emittedEvents.push(evt);
      }),
    };

    const config: MediaEngineConfig = {
      analyzer,
      planner,
      processor,
      validator,
      eventSink,
    };

    return {
      config,
      analyzer,
      planner,
      processor,
      validator,
      eventSink,
      emittedEvents,
      mockAnalysis,
      mockPlan,
      mockProcessingResult,
      mockValidationResult,
    };
  }

  const sampleSource: MediaSource = {
    sourceType: 'url',
    uri: 'https://example.com/test.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 10485760,
  };

  it('1. executes Analyze -> Plan -> Process -> Validate happy path', async () => {
    const { config, analyzer, planner, processor, validator } = createMockDependencies();
    const engine = new MediaEngine(config);

    const result = await engine.process(sampleSource);

    expect(analyzer.analyze).toHaveBeenCalledOnce();
    expect(planner.createPlan).toHaveBeenCalledOnce();
    expect(processor.process).toHaveBeenCalledOnce();
    expect(validator.validate).toHaveBeenCalledOnce();

    expect(result.operation.kind).toBe('process');
    expect(result.analysis.mediaType).toBe('video');
    expect(result.plan.isImmutable).toBe(true);
    expect(result.processingResult.actualFormat).toBe('mp4');
    expect(result.validationResult.status).toBe('VALID');
  });

  it('2. propagates Analyzer failure cleanly', async () => {
    const { config, analyzer } = createMockDependencies();
    vi.mocked(analyzer.analyze).mockRejectedValueOnce(
      new VmeError({
        category: 'ANALYSIS',
        code: 'ERR_CORRUPT_HEADER',
        message: 'Header corrupt',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      }),
    );

    const engine = new MediaEngine(config);
    await expect(engine.process(sampleSource)).rejects.toThrow('Header corrupt');
  });

  it('3. propagates Planner failure cleanly', async () => {
    const { config, planner } = createMockDependencies();
    vi.mocked(planner.createPlan).mockRejectedValueOnce(
      new VmeError({
        category: 'PLANNING',
        code: 'ERR_NO_VALID_PLAN',
        message: 'No feasible plan',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      }),
    );

    const engine = new MediaEngine(config);
    await expect(engine.process(sampleSource)).rejects.toThrow('No feasible plan');
  });

  it('4. propagates Processor failure cleanly', async () => {
    const { config, processor } = createMockDependencies();
    vi.mocked(processor.process).mockRejectedValueOnce(
      new VmeError({
        category: 'ENCODING',
        code: 'ERR_CODEC_FAILURE',
        message: 'Encoder crash',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      }),
    );

    const engine = new MediaEngine(config);
    await expect(engine.process(sampleSource)).rejects.toThrow('Encoder crash');
  });

  it('5. propagates Validator failure cleanly', async () => {
    const { config, validator } = createMockDependencies();
    vi.mocked(validator.validate).mockRejectedValueOnce(
      new VmeError({
        category: 'VALIDATION',
        code: 'ERR_VALIDATION_CRASH',
        message: 'Validation pass failed',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      }),
    );

    const engine = new MediaEngine(config);
    await expect(engine.process(sampleSource)).rejects.toThrow('Validation pass failed');
  });

  it('6. respects cancellation before analysis', async () => {
    const { config } = createMockDependencies();
    const controller = new AbortController();
    controller.abort();

    const engine = new MediaEngine(config);
    await expect(engine.process(sampleSource, { signal: controller.signal })).rejects.toThrow(
      'Operation was cancelled',
    );
  });

  it('7. respects cancellation during processing', async () => {
    const { config, processor } = createMockDependencies();
    const controller = new AbortController();

    vi.mocked(processor.process).mockImplementationOnce(async () => {
      controller.abort();
      throw new Error('Abort check in processing stage');
    });

    const engine = new MediaEngine(config);
    await expect(engine.process(sampleSource, { signal: controller.signal })).rejects.toThrow();
  });

  it('8. respects cancellation before validation', async () => {
    const { config, processor } = createMockDependencies();
    const controller = new AbortController();

    vi.mocked(processor.process).mockImplementationOnce(async () => {
      controller.abort();
      return {
        operationId: createMediaOperationId('op_canc'),
        planId: createProcessingPlanId('plan_canc'),
        producedArtifacts: [],
        actualFormat: 'mp4',
        processingMetrics: { executionTimeMs: 100 },
        warnings: [],
      };
    });

    const engine = new MediaEngine(config);
    await expect(engine.process(sampleSource, { signal: controller.signal })).rejects.toThrow(
      'Operation was cancelled',
    );
  });

  it('9. verifies monotonic event ordering and event sequence', async () => {
    const { config, emittedEvents } = createMockDependencies();
    const engine = new MediaEngine(config);

    await engine.process(sampleSource);

    expect(emittedEvents.length).toBeGreaterThan(0);
    let prevSeq = 0;
    for (const evt of emittedEvents) {
      expect(evt.sequenceNumber).toBeGreaterThan(prevSeq);
      prevSeq = evt.sequenceNumber;
    }

    const eventTypes = emittedEvents.map((e) => e.type);
    expect(eventTypes).toContain('asset.created');
    expect(eventTypes).toContain('analysis.started');
    expect(eventTypes).toContain('analysis.completed');
    expect(eventTypes).toContain('plan.created');
    expect(eventTypes).toContain('processing.started');
    expect(eventTypes).toContain('processing.completed');
    expect(eventTypes).toContain('validation.completed');
  });

  it('10. verifies unique operation and asset identity per execution', async () => {
    const { config } = createMockDependencies();
    const engine = new MediaEngine(config);

    const res1 = await engine.process(sampleSource);
    const res2 = await engine.process(sampleSource);

    expect(res1.operation.id).not.toBe(res2.operation.id);
    expect(res1.asset.id).not.toBe(res2.asset.id);
  });

  it('11. verifies structured error propagation with category and code', async () => {
    const { config, analyzer } = createMockDependencies();
    vi.mocked(analyzer.analyze).mockRejectedValueOnce(
      new VmeError({
        category: 'SOURCE',
        code: 'ERR_SOURCE_UNREADABLE',
        message: 'File not readable',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      }),
    );

    const engine = new MediaEngine(config);
    try {
      await engine.process(sampleSource);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      const vmeErr = err as VmeError;
      expect(vmeErr.category).toBe('SOURCE');
      expect(vmeErr.code).toBe('ERR_SOURCE_UNREADABLE');
    }
  });

  it('12. bounds retries to maxAttempts on retryable errors', async () => {
    const { config, processor } = createMockDependencies();
    let attempts = 0;

    vi.mocked(processor.process).mockImplementation(async () => {
      attempts += 1;
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_TRANSIENT_RESOURCE',
        message: 'Transient OOM',
        isRetryable: true,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    });

    const engine = new MediaEngine(config);
    await expect(
      engine.process(sampleSource, {
        retryPolicy: {
          maxAttempts: 3,
          backoffMs: 1,
          backoffFactor: 1,
          maxBackoffMs: 10,
          retryableErrorCategories: ['PROCESSING'],
          enableResume: false,
          enableFallback: false,
          enableReplanning: false,
        },
      }),
    ).rejects.toThrow('Transient OOM');

    expect(attempts).toBe(3);
  });

  it('13. terminates immediately on non-retryable permanent failure', async () => {
    const { config, processor } = createMockDependencies();
    let attempts = 0;

    vi.mocked(processor.process).mockImplementation(async () => {
      attempts += 1;
      throw new VmeError({
        category: 'CONFIGURATION',
        code: 'ERR_INVALID_PARAM',
        message: 'Invalid resolution parameter',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    });

    const engine = new MediaEngine(config);
    await expect(
      engine.process(sampleSource, {
        retryPolicy: {
          maxAttempts: 5,
          backoffMs: 1,
          backoffFactor: 1,
          maxBackoffMs: 10,
          retryableErrorCategories: ['PROCESSING'],
          enableResume: false,
          enableFallback: false,
          enableReplanning: false,
        },
      }),
    ).rejects.toThrow('Invalid resolution parameter');

    expect(attempts).toBe(1);
  });

  it('14. handles successful validation pass', async () => {
    const { config } = createMockDependencies();
    const engine = new MediaEngine(config);

    const result = await engine.process(sampleSource);
    expect(result.validationResult.status).toBe('VALID');
  });

  it('15. handles VALID_WITH_WARNINGS validation status', async () => {
    const { config, validator } = createMockDependencies();
    vi.mocked(validator.validate).mockResolvedValueOnce({
      status: 'VALID_WITH_WARNINGS',
      checks: [{ category: 'frame_pacing', passed: false, message: 'Non-standard frame rate' }],
      validatedAt: new Date().toISOString(),
    });

    const engine = new MediaEngine(config);
    const result = await engine.process(sampleSource);
    expect(result.validationResult.status).toBe('VALID_WITH_WARNINGS');
    expect(result.validationResult.checks[0]?.message).toBe('Non-standard frame rate');
  });

  it('16. handles INVALID validation result without throwing engine error', async () => {
    const { config, validator } = createMockDependencies();
    vi.mocked(validator.validate).mockResolvedValueOnce({
      status: 'INVALID',
      checks: [{ category: 'av_sync', passed: false, message: 'Audio desynced by >500ms' }],
      validatedAt: new Date().toISOString(),
    });

    const engine = new MediaEngine(config);
    const result = await engine.process(sampleSource);
    expect(result.validationResult.status).toBe('INVALID');
  });

  it('17. verifies dependency injection of custom ports', async () => {
    const customAnalyzer: MediaAnalyzerPort = {
      analyze: vi.fn().mockResolvedValue({
        mediaType: 'image',
        mimeType: 'image/png',
        sizeBytes: 500000,
        analyzedAt: new Date().toISOString(),
      }),
    };

    const { config } = createMockDependencies();
    const engine = new MediaEngine({
      ...config,
      analyzer: customAnalyzer,
    });

    const result = await engine.process(sampleSource);
    expect(customAnalyzer.analyze).toHaveBeenCalledOnce();
    expect(result.analysis.mediaType).toBe('image');
  });

  it('18. verifies absence of global mutable state across concurrent engine instances', async () => {
    const deps1 = createMockDependencies();
    const deps2 = createMockDependencies();

    const engine1 = new MediaEngine(deps1.config);
    const engine2 = new MediaEngine(deps2.config);

    const [res1, res2] = await Promise.all([
      engine1.process(sampleSource),
      engine2.process(sampleSource),
    ]);

    expect(res1.operation.id).not.toBe(res2.operation.id);
    expect(deps1.emittedEvents.length).toBeGreaterThan(0);
    expect(deps2.emittedEvents.length).toBeGreaterThan(0);
  });

  it('19. isolates operation context per execution', async () => {
    const { config } = createMockDependencies();
    const engine = new MediaEngine(config);

    const op1 = engine.process(sampleSource, { metadata: { tag: 'op1' } });
    const op2 = engine.process(sampleSource, { metadata: { tag: 'op2' } });

    const [res1, res2] = await Promise.all([op1, op2]);
    expect(res1.operation.metadata?.['tag']).toBe('op1');
    expect(res2.operation.metadata?.['tag']).toBe('op2');
  });

  it('20. verifies pipeline stage isolation via direct Pipeline runner execution', async () => {
    const {
      analyzer,
      planner,
      processor,
      validator,
      mockAnalysis,
      mockPlan,
      mockProcessingResult,
    } = createMockDependencies();

    const pipeline = new Pipeline({ analyzer, planner, processor, validator });
    const context = createOperationContext({
      operationId: createMediaOperationId('op_isolated'),
      assetId: createMediaAssetId('asset_isolated'),
    });

    const analysis = await pipeline.runAnalyze(sampleSource, context);
    expect(analysis).toEqual(mockAnalysis);

    const plan = await pipeline.runPlan(analysis, context);
    expect(plan).toEqual(mockPlan);

    const result = await pipeline.runProcess(plan, context);
    expect(result).toEqual(mockProcessingResult);

    const validation = await pipeline.runValidate(result, context);
    expect(validation.status).toBe('VALID');
  });
});
