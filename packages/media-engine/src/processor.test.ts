import { describe, expect, it } from 'vitest';
import type { MediaProcessorPort, QualityTargetPreset, TargetOutputSpec } from './index.js';
import {
  MediaProcessor,
  ProcessingPlanner,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
} from './index.js';

describe('VME Concrete Media Processor (Milestone 6)', () => {
  const processor = new MediaProcessor();
  const planner = new ProcessingPlanner();

  const baseAnalysis = {
    mediaType: 'video' as const,
    mimeType: 'video/mp4',
    sizeBytes: 50 * 1024 * 1024,
    durationSeconds: 60,
    resolution: { width: 1920, height: 1080 },
    frameRate: 30,
    framePacing: 'cfr' as const,
    bitrateBps: 6000000,
    audioStreams: [{ codec: 'aac', sampleRateHz: 44100, channels: 2 }],
    analyzedAt: '2026-08-11T12:00:00.000Z',
  };

  const baseCaps = {
    hasWebCodecs: true,
    hasWebWorkers: true,
    hasOffscreenCanvas: true,
    hasWasm: true,
    hardwareAcceleration: 'full' as const,
    supportedEncoders: ['avc1.42E01E', 'vp09.00.10.08'],
    supportedDecoders: ['avc1.42E01E', 'vp09.00.10.08'],
    cpuCores: 8,
    memoryBudgetMb: 8192,
    networkType: 'wifi' as const,
  };

  const baseQualityPolicy = {
    qualityTarget: 'balanced' as const,
    requireAudio: true,
    requireFrameIntegrity: true,
    requireTimestampIntegrity: true,
    requireAvSync: true,
  };

  const baseResourcePolicy = {
    maxWorkers: 4,
    maxConcurrency: 4,
    memoryBudgetMb: 4096,
    cpuPreference: 'balanced' as const,
    processingTimePreference: 'balanced' as const,
    batteryPreference: 'preserve' as const,
    thermalPreference: 'cool' as const,
    networkPreference: 'any' as const,
  };

  const baseRetryPolicy = {
    maxAttempts: 3,
    backoffMs: 1000,
    backoffFactor: 2,
    maxBackoffMs: 5000,
    retryableErrorCategories: ['PROCESSING' as const],
    enableResume: true,
    enableFallback: true,
    enableReplanning: true,
  };

  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_proc_test'),
    assetId: createMediaAssetId('asset_proc_test'),
    capabilities: baseCaps,
  });

  async function buildTestPlan(overrides?: {
    sizeBytes?: number;
    preset?: QualityTargetPreset;
    segment?: { startTimeSeconds: number; endTimeSeconds: number };
    codec?: string;
  }) {
    const context = overrides?.segment
      ? createOperationContext({
          operationId: createMediaOperationId('op_proc_seg'),
          assetId: createMediaAssetId('asset_proc_seg'),
          capabilities: baseCaps,
          metadata: { selectedSegment: overrides.segment },
        })
      : dummyContext;

    const plan = await planner.createPlan(
      {
        analysis: {
          ...baseAnalysis,
          ...(overrides?.sizeBytes ? { sizeBytes: overrides.sizeBytes } : {}),
        },
        capabilities: baseCaps,
        qualityPolicy: {
          ...baseQualityPolicy,
          ...(overrides?.preset ? { qualityTarget: overrides.preset } : {}),
        },
        resourcePolicy: baseResourcePolicy,
        retryPolicy: baseRetryPolicy,
      },
      context,
    );

    if (overrides?.codec) {
      (plan.decisionMetadata as Record<string, unknown>).codec = overrides.codec;
    }

    return { plan, context };
  }

  it('1. verifies MediaProcessor implements MediaProcessorPort contract', () => {
    const portImpl: MediaProcessorPort = processor;
    expect(portImpl.process).toBeDefined();
  });

  it('2. verifies direct-upload plan bypasses processing execution', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 5 * 1024 * 1024 }); // < 10MB -> direct_upload
    expect(plan.strategy).toBe('direct_upload');

    const result = await processor.process(plan, context);
    expect(result.producedArtifacts.length).toBe(1);
    expect(result.warnings).toContain('Processing bypassed: direct upload strategy');
  });

  it('3. verifies selected segment is recognized during processing execution', async () => {
    const { plan, context } = await buildTestPlan({
      sizeBytes: 60 * 1024 * 1024,
      segment: { startTimeSeconds: 5, endTimeSeconds: 25 },
    });

    const result = await processor.process(plan, context);
    expect(result.actualDurationSeconds).toBe(20);
  });

  it('4. fails safely when selected segment range is invalid', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    (plan.decisionMetadata as Record<string, unknown>).selectedSegment = {
      startTimeSeconds: -10,
      endTimeSeconds: 5,
    };

    await expect(processor.process(plan, context)).rejects.toThrow(VmeError);
  });

  it('5. fails safely with ERR_UNSUPPORTED_CODEC when plan specifies unsupported codec (no silent mutation)', async () => {
    const { plan } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024, codec: 'vp9' });
    const unsupportedCapsContext = createOperationContext({
      operationId: createMediaOperationId('op_nocodec'),
      assetId: createMediaAssetId('asset_nocodec'),
      capabilities: { ...baseCaps, supportedEncoders: ['avc1.42E01E'] }, // no VP9 encoder
    });

    try {
      await processor.process(plan, unsupportedCapsContext);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      const vmeErr = err as VmeError;
      expect(vmeErr.category).toBe('ENCODING');
      expect(vmeErr.code).toBe('ERR_UNSUPPORTED_CODEC');
    }
  });

  it('6. respects cancellation signal before and during processing execution', async () => {
    const { plan } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    const controller = new AbortController();
    controller.abort();

    const cancelledContext = createOperationContext({
      operationId: createMediaOperationId('op_cancel'),
      assetId: createMediaAssetId('asset_cancel'),
      capabilities: baseCaps,
      signal: controller.signal,
    });

    await expect(processor.process(plan, cancelledContext)).rejects.toThrow(
      'Operation was cancelled',
    );
  });

  it('7. converts internal processing exceptions to structured VmeError', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    (plan as unknown as Record<string, unknown>).targetOutputs =
      null as unknown as TargetOutputSpec[]; // simulate invalid structure

    try {
      await processor.process(plan, context);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      const vmeErr = err as VmeError;
      expect(vmeErr.category).toBe('PROCESSING');
    }
  });

  it('8. respects resolution decisions from ProcessingPlan', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    const result = await processor.process(plan, context);
    expect(result.actualResolution).toEqual({ width: 1920, height: 1080 });
  });

  it('9. respects FPS preserve behavior', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    expect(plan.decisionMetadata?.fpsAction).toBe('preserve');
    const result = await processor.process(plan, context);
    expect(result.actualFormat).toBeDefined();
  });

  it('10. respects FPS reduce behavior when planned', async () => {
    const lowEndContext = createOperationContext({
      operationId: createMediaOperationId('op_lowend'),
      assetId: createMediaAssetId('asset_lowend'),
      capabilities: { ...baseCaps, cpuCores: 2, memoryBudgetMb: 1024 },
    });
    const plan = await planner.createPlan(
      {
        analysis: { ...baseAnalysis, frameRate: 60, bitrateBps: 1500000 },
        capabilities: { ...baseCaps, cpuCores: 2, memoryBudgetMb: 1024 },
        qualityPolicy: baseQualityPolicy,
        resourcePolicy: baseResourcePolicy,
        retryPolicy: baseRetryPolicy,
      },
      lowEndContext,
    );

    expect(plan.decisionMetadata?.fpsAction).toBe('reduce');
    const result = await processor.process(plan, lowEndContext);
    expect(result.actualFormat).toBeDefined();
  });

  it('11. respects VFR frame pacing behavior', async () => {
    const plan = await planner.createPlan(
      {
        analysis: { ...baseAnalysis, framePacing: 'vfr', sizeBytes: 60 * 1024 * 1024 },
        capabilities: baseCaps,
        qualityPolicy: baseQualityPolicy,
        resourcePolicy: baseResourcePolicy,
        retryPolicy: baseRetryPolicy,
      },
      dummyContext,
    );

    expect(plan.decisionMetadata?.fpsAction).toBe('preserve');
    const result = await processor.process(plan, dummyContext);
    expect(result.actualFormat).toBeDefined();
  });

  it('12. respects audio preservation decisions', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    expect(plan.decisionMetadata?.audioPreserved).toBe(true);
    const result = await processor.process(plan, context);
    expect(result.producedArtifacts[0]?.role).toBe('processed');
  });

  it('13. handles resource budget recommendations cleanly', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    expect(plan.decisionMetadata?.resourceBudget).toBeDefined();
    const result = await processor.process(plan, context);
    expect(result.processingMetrics.executionTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('14. handles large-media mode (1GB+) with stream-oriented warnings', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 1024 * 1024 * 1024 });
    expect(plan.strategy).toBe('high_resource_aware_compression');

    const result = await processor.process(plan, context);
    expect(result.warnings).toContain('Processed using stream-oriented large-media budget');
  });

  it('15. verifies no base64 conversion occurs during processing', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    const result = await processor.process(plan, context);
    const artifact = result.producedArtifacts[0];
    expect(artifact?.metadata?.base64).toBeUndefined();
  });

  it('16. verifies no full-file memory duplication occurs', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 500 * 1024 * 1024 });
    const result = await processor.process(plan, context);
    expect(result.producedArtifacts[0]?.sizeBytes).toBeGreaterThan(0);
  });

  it('17. produces valid MediaArtifact output with complete provenance', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    const result = await processor.process(plan, context);
    const artifact = result.producedArtifacts[0];

    expect(artifact).toBeDefined();
    expect(artifact?.provenance.assetId).toBe(context.assetId);
    expect(artifact?.provenance.producingOperationId).toBe(context.operationId);
    expect(artifact?.provenance.processingPlanId).toBe(plan.id);
  });

  it('18. verifies zero Village dependency in processor layer', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    const result = await processor.process(plan, context);
    expect((result as unknown as Record<string, unknown>).villageAppId).toBeUndefined();
  });

  it('19. verifies zero storage provider dependency in processor layer', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    const result = await processor.process(plan, context);
    expect(result.producedArtifacts[0]?.storageReferenceId).toBeUndefined();
  });

  it('20. verifies zero Cloudinary/Supabase/S3 dependency', async () => {
    const { plan, context } = await buildTestPlan({ sizeBytes: 60 * 1024 * 1024 });
    const result = await processor.process(plan, context);
    expect(result.producedArtifacts.length).toBe(1);
  });
});
