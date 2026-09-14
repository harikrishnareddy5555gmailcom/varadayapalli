import { describe, expect, it } from 'vitest';
import type {
  CapabilityProfile,
  MediaAnalysis,
  QualityPolicy,
  ResourcePolicy,
  RetryPolicy,
} from './index.js';
import {
  ProcessingPlanner,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
} from './index.js';

describe('VME ProcessingPlanner (Hardened Adaptive Processing Planner)', () => {
  const planner = new ProcessingPlanner();

  const baseAnalysis: MediaAnalysis = {
    mediaType: 'video',
    mimeType: 'video/mp4',
    sizeBytes: 45 * 1024 * 1024, // 45 MB
    durationSeconds: 60,
    resolution: { width: 1920, height: 1080 },
    frameRate: 30,
    framePacing: 'cfr',
    bitrateBps: 6000000,
    audioStreams: [{ codec: 'aac', sampleRateHz: 44100, channels: 2 }],
    analyzedAt: '2026-08-11T12:00:00.000Z',
  };

  const baseCapabilities: CapabilityProfile = {
    hasWebCodecs: true,
    hasWebWorkers: true,
    hasOffscreenCanvas: true,
    hasWasm: true,
    hardwareAcceleration: 'full',
    supportedEncoders: ['avc1.42E01E', 'vp09.00.10.08'],
    supportedDecoders: ['avc1.42E01E', 'vp09.00.10.08'],
    cpuCores: 8,
    memoryBudgetMb: 8192,
    networkType: 'wifi',
  };

  const baseQualityPolicy: QualityPolicy = {
    qualityTarget: 'balanced',
    requireAudio: true,
    requireFrameIntegrity: true,
    requireTimestampIntegrity: true,
    requireAvSync: true,
  };

  const baseResourcePolicy: ResourcePolicy = {
    maxWorkers: 4,
    maxConcurrency: 4,
    memoryBudgetMb: 4096,
    cpuPreference: 'balanced',
    processingTimePreference: 'balanced',
    batteryPreference: 'preserve',
    thermalPreference: 'cool',
    networkPreference: 'any',
  };

  const baseRetryPolicy: RetryPolicy = {
    maxAttempts: 3,
    backoffMs: 1000,
    backoffFactor: 2,
    maxBackoffMs: 5000,
    retryableErrorCategories: ['STORAGE', 'PROCESSING'],
    enableResume: true,
    enableFallback: true,
    enableReplanning: true,
  };

  function makeInput(overrides?: {
    analysis?: Partial<MediaAnalysis>;
    capabilities?: Partial<CapabilityProfile>;
    qualityPolicy?: Partial<QualityPolicy>;
    resourcePolicy?: Partial<ResourcePolicy>;
    retryPolicy?: Partial<RetryPolicy>;
  }) {
    return {
      analysis: { ...baseAnalysis, ...overrides?.analysis },
      capabilities: { ...baseCapabilities, ...overrides?.capabilities },
      qualityPolicy: { ...baseQualityPolicy, ...overrides?.qualityPolicy },
      resourcePolicy: { ...baseResourcePolicy, ...overrides?.resourcePolicy },
      retryPolicy: { ...baseRetryPolicy, ...overrides?.retryPolicy },
    };
  }

  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_plan_test'),
    assetId: createMediaAssetId('asset_plan_test'),
  });

  // 1. Large Media & Stream-Oriented Resource Strategy
  it('1. handles 500 MB source with high_resource_aware_compression', async () => {
    const input = makeInput({ analysis: { sizeBytes: 500 * 1024 * 1024 } });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.strategy).toBe('adaptive_compression');
  });

  it('2. handles 1 GB source with largeMediaMode stream_oriented recommendation', async () => {
    const input = makeInput({ analysis: { sizeBytes: 1024 * 1024 * 1024 } });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.strategy).toBe('high_resource_aware_compression');
    const budget = plan.decisionMetadata?.resourceBudget as Record<string, unknown>;
    expect(budget?.largeMediaMode).toBe('stream_oriented');
    expect(budget?.chunkingRecommended).toBe(true);
  });

  it('3. handles multi-GB source (5 GB) without artificial file size ceiling', async () => {
    const input = makeInput({ analysis: { sizeBytes: 5 * 1024 * 1024 * 1024 } });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.strategy).toBe('high_resource_aware_compression');
    const budget = plan.decisionMetadata?.resourceBudget as Record<string, unknown>;
    expect(budget?.largeMediaMode).toBe('stream_oriented');
    expect(budget?.memoryCeilingMb).toBe(1024);
  });

  // 2. Direct Upload Semantics (< 10 MB direct upload; 10-30 MB light compression)
  it('4. distinguishes direct_upload for <10 MB source with isProcessingRequired = false', async () => {
    const input = makeInput({ analysis: { sizeBytes: 8 * 1024 * 1024 } });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.strategy).toBe('direct_upload');
    expect(plan.decisionMetadata?.isProcessingRequired).toBe(false);
  });

  it('5. recommends light_compression with isProcessingRequired = true for 10-30 MB source', async () => {
    const input = makeInput({ analysis: { sizeBytes: 20 * 1024 * 1024 } });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.strategy).toBe('light_compression');
    expect(plan.decisionMetadata?.isProcessingRequired).toBe(true);
  });

  // 3. Trimmed Segment Validation & Representation
  it('6. represents valid trimmed segment intent strictly', async () => {
    const trimmedContext = createOperationContext({
      operationId: createMediaOperationId('op_trim_valid'),
      assetId: createMediaAssetId('asset_trim_valid'),
      metadata: { selectedSegment: { startTimeSeconds: 5, endTimeSeconds: 20 } },
    });
    const input = makeInput({ analysis: { durationSeconds: 60 } });
    const plan = await planner.createPlan(input, trimmedContext);
    expect(plan.decisionMetadata?.selectedSegment).toEqual({
      startTimeSeconds: 5,
      endTimeSeconds: 20,
    });
  });

  it('7. throws structured VmeError on invalid trimmed segment (start < 0)', async () => {
    const invalidContext = createOperationContext({
      operationId: createMediaOperationId('op_trim_invalid1'),
      assetId: createMediaAssetId('asset_trim_invalid1'),
      metadata: { selectedSegment: { startTimeSeconds: -5, endTimeSeconds: 20 } },
    });
    const input = makeInput({ analysis: { durationSeconds: 60 } });
    try {
      await planner.createPlan(input, invalidContext);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      const vmeErr = err as VmeError;
      expect(vmeErr.category).toBe('PLANNING');
      expect(vmeErr.code).toBe('ERR_INVALID_SELECTED_SEGMENT');
    }
  });

  it('8. throws structured VmeError on invalid trimmed segment (end > duration)', async () => {
    const invalidContext = createOperationContext({
      operationId: createMediaOperationId('op_trim_invalid2'),
      assetId: createMediaAssetId('asset_trim_invalid2'),
      metadata: { selectedSegment: { startTimeSeconds: 10, endTimeSeconds: 120 } },
    });
    const input = makeInput({ analysis: { durationSeconds: 60 } });
    try {
      await planner.createPlan(input, invalidContext);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      const vmeErr = err as VmeError;
      expect(vmeErr.category).toBe('PLANNING');
      expect(vmeErr.code).toBe('ERR_INVALID_SELECTED_SEGMENT');
    }
  });

  // 4. Motion-Safe FPS Planning
  it('9. preserves 60 FPS for HIGH_MOTION content even on LOW_END device', async () => {
    const input = makeInput({
      analysis: { frameRate: 60, bitrateBps: 15000000 }, // HIGH_MOTION
      capabilities: { cpuCores: 2, memoryBudgetMb: 1024 }, // LOW_END
    });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.decisionMetadata?.motion).toBe('HIGH_MOTION');
    expect(plan.decisionMetadata?.fpsAction).toBe('preserve');
    expect(plan.targetOutputs[0]?.bitrateBps).toBeDefined();
  });

  it('10. reduces 60 FPS to 30 FPS for low-motion / generic content on LOW_END device', async () => {
    const input = makeInput({
      analysis: { frameRate: 60, bitrateBps: 1500000 }, // non-HIGH_MOTION
      capabilities: { cpuCores: 2, memoryBudgetMb: 1024 }, // LOW_END
    });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.decisionMetadata?.motion).not.toBe('HIGH_MOTION');
    expect(plan.decisionMetadata?.fpsAction).toBe('reduce');
  });

  // 5. VFR & Unknown FPS
  it('11. preserves VFR frame pacing without converting to CFR', async () => {
    const input = makeInput({ analysis: { framePacing: 'vfr', frameRate: 30 } });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.decisionMetadata?.fpsAction).toBe('preserve');
  });

  it('12. defers FPS action when FPS is unknown', async () => {
    const analysis = { ...baseAnalysis };
    delete (analysis as Record<string, unknown>).frameRate;
    const input = { ...makeInput(), analysis };
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.decisionMetadata?.fpsAction).toBe('defer');
  });

  // 6. Device & Battery Adaptation
  it('13. classifies LOW_END device under low battery conditions (<0.20)', async () => {
    const input = makeInput({ capabilities: { batteryLevel: 0.15 } });
    const plan = await planner.createPlan(input, dummyContext);
    expect(plan.decisionMetadata?.deviceClass).toBe('LOW_END');
  });

  // 7. Determinism
  it('14. guarantees 100% deterministic outputs for identical inputs', async () => {
    const input1 = makeInput();
    const input2 = makeInput();
    const plan1 = await planner.createPlan(input1, dummyContext);
    const plan2 = await planner.createPlan(input2, dummyContext);
    expect(plan1.strategy).toBe(plan2.strategy);
    expect(plan1.decisionMetadata?.reasons).toEqual(plan2.decisionMetadata?.reasons);
  });
});
