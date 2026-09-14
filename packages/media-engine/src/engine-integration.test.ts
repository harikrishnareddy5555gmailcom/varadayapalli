/**
 * Universal Media Engine (VME) - VME-1D.7 Engine Integration Unit & Integration Tests
 * Complete end-to-end tests for the MediaEngine public SDK facade composing queue,
 * scheduler, progress, events, persistence, recovery, and execution controller.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  BrowserSourceAdapter,
  InMemoryPersistenceAdapter,
  MediaEngine,
  VmeError,
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createProcessingPlanId,
  type MediaAnalysis,
  type MediaEngineConfig,
  type OperationLifecycleEvent,
  type ProcessingPlan,
  type ProcessingResult,
  type ValidationResult,
} from './index.js';

describe('VME-1D.7: Public SDK & Engine Orchestration Integration', () => {
  const BASE_TIME = 1700000000000;

  function createMockConfig(overrides?: Partial<MediaEngineConfig>): MediaEngineConfig {
    const mockAnalysis: MediaAnalysis = {
      mediaType: 'video',
      mimeType: 'video/mp4',
      sizeBytes: 10485760,
      durationSeconds: 60,
      resolution: { width: 1920, height: 1080 },
      analyzedAt: new Date().toISOString(),
    };

    const mockPlan: ProcessingPlan = {
      id: createProcessingPlanId('plan_mock_01'),
      assetId: createMediaAssetId('asset_mock_01'),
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
      isImmutable: true as const,
    };

    const mockResult: ProcessingResult = {
      operationId: createMediaOperationId('op_mock_01'),
      planId: mockPlan.id,
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_mock_01'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: 5000,
          provenance: {
            assetId: mockPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: {
        executionTimeMs: 100,
      },
      warnings: [],
    };

    const mockValidation: ValidationResult = {
      status: 'VALID',
      checks: [{ category: 'readability', name: 'format', passed: true }],
      validatedAt: new Date().toISOString(),
    };

    return {
      analyzer: { analyze: vi.fn().mockResolvedValue(mockAnalysis) },
      planner: { createPlan: vi.fn().mockResolvedValue(mockPlan) },
      processor: { process: vi.fn().mockResolvedValue(mockResult) },
      validator: { validate: vi.fn().mockResolvedValue(mockValidation) },
      clock: () => BASE_TIME,
      ...overrides,
    };
  }

  it('1-3. verifies engine creation, ready state, and recovery scan without error', async () => {
    const persistence = new InMemoryPersistenceAdapter();
    const config = createMockConfig({ persistence });
    const engine = new MediaEngine(config);

    expect(engine.getState()).toBe('ready');

    const scanResult = await engine.recover();
    expect(scanResult.recoverable).toHaveLength(0);
    expect(scanResult.recoveryBlocked).toHaveLength(0);
    expect(scanResult.corrupt).toHaveLength(0);
    expect(engine.getState()).toBe('ready');
  });

  it('4-6. verifies submit operation generates ID, queues operation, and persists state', async () => {
    const persistence = new InMemoryPersistenceAdapter();
    const config = createMockConfig({ persistence, maxConcurrentProcessing: 0 });
    const engine = new MediaEngine(config);

    const source = BrowserSourceAdapter.fromUrl('https://cdn.example.com/video.mp4', 'video/mp4', 1000);
    const assetId = createMediaAssetId('asset_submit_1');

    const handle = await engine.submit({
      assetId,
      source,
      priority: 'HIGH',
    });

    expect(handle.operationId).toBeDefined();
    expect(handle.assetId).toBe(assetId);

    // Initial status snapshot check
    const status = await engine.getStatus(handle.operationId);
    expect(status).toBeDefined();
    expect(status?.assetId).toBe(assetId);
    expect(status?.declaredPriority).toBe('HIGH');

    // Persisted state exists
    const persisted = await persistence.getOperation(handle.operationId);
    expect(persisted).toBeDefined();
    expect(persisted?.operationId).toBe(handle.operationId);
  });

  it('7-9. verifies asynchronous orchestrator execution, state transitions, and completed result', async () => {
    const persistence = new InMemoryPersistenceAdapter();
    const config = createMockConfig({ persistence });
    const engine = new MediaEngine(config);

    const source = BrowserSourceAdapter.fromUrl('https://cdn.example.com/video.mp4', 'video/mp4', 1000);
    const handle = await engine.submit({
      assetId: createMediaAssetId('asset_e2e'),
      source,
    });

    // Wait for async execution tick to finish
    await new Promise((resolve) => setTimeout(resolve, 80));

    const status = await engine.getStatus(handle.operationId);
    expect(status?.state).toBe('completed');
    expect(status?.overallProgress).toBe(1.0);

    const result = await engine.getResult(handle.operationId);
    expect(result).toBeDefined();
    expect(result?.validationResult.status).toBe('VALID');

    const persisted = await persistence.getOperation(handle.operationId);
    expect(persisted?.state).toBe('completed');
    expect(persisted?.overallProgress).toBe(1.0);
  });

  it('10-11. verifies event subscription and filtering', async () => {
    const config = createMockConfig();
    const engine = new MediaEngine(config);

    const events: OperationLifecycleEvent[] = [];
    const unsub = engine.subscribe(
      (e: OperationLifecycleEvent) => events.push(e),
      { type: 'queued' },
    );

    const source = BrowserSourceAdapter.fromUrl('https://cdn.example.com/video.mp4', 'video/mp4', 1000);
    await engine.submit({
      assetId: createMediaAssetId('asset_filter'),
      source,
    });

    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events.every((e) => e.type === 'queued' || e.type === 'completed')).toBe(true);

    unsub();
  });

  it('12-14. verifies pause, resume, and cancel delegation from public engine API', async () => {
    const persistence = new InMemoryPersistenceAdapter();
    // Configure engine with 0 concurrency so items remain queued for manual control
    const config = createMockConfig({ persistence, maxConcurrentProcessing: 0 });
    const engine = new MediaEngine(config);

    const source = BrowserSourceAdapter.fromUrl('https://cdn.example.com/video.mp4', 'video/mp4', 1000);
    const handle = await engine.submit({
      assetId: createMediaAssetId('asset_control'),
      source,
    });

    let status = await engine.getStatus(handle.operationId);
    expect(status?.state).toBe('queued');

    // 1. Pause
    const pauseRes = await engine.pause(handle.operationId);
    expect(pauseRes.success).toBe(true);
    expect(pauseRes.state).toBe('paused');

    status = await engine.getStatus(handle.operationId);
    expect(status?.state).toBe('paused');
    expect(status?.canResume).toBe(true);

    // 2. Resume
    const resumeRes = await engine.resume(handle.operationId);
    expect(resumeRes.success).toBe(true);
    expect(resumeRes.state).toBe('queued');

    status = await engine.getStatus(handle.operationId);
    expect(status?.state).toBe('queued');

    // 3. Cancel
    const cancelRes = await engine.cancel(handle.operationId, 'User cancelled');
    expect(cancelRes.success).toBe(true);
    expect(cancelRes.state).toBe('cancelled');

    status = await engine.getStatus(handle.operationId);
    expect(status?.state).toBe('cancelled');
    expect(status?.canCancel).toBe(false);
  });

  it('17-20. verifies recovery of persisted operations and source reattachment for blocked source', async () => {
    const persistence = new InMemoryPersistenceAdapter();
    const opId = createMediaOperationId('op_persisted_rec');

    // Seed blocked operation in persistence
    await persistence.saveOperation({
      operationId: opId,
      assetId: createMediaAssetId('asset_blocked'),
      state: 'queued',
      declaredPriority: 'NORMAL',
      queuedAt: new Date(BASE_TIME).toISOString(),
      createdAt: new Date(BASE_TIME).toISOString(),
      updatedAt: new Date(BASE_TIME).toISOString(),
      overallProgress: 0.0,
      attempt: 1,
      sourceReference: { referenceType: 'ephemeral_browser_file', identifier: 'file.mp4' },
      sourceRecoveryStatus: 'RECOVERY_BLOCKED',
    });

    const config = createMockConfig({ persistence, maxConcurrentProcessing: 0 });
    const engine = new MediaEngine(config);

    const scan = await engine.recover();
    expect(scan.recoveryBlocked).toHaveLength(1);
    expect(scan.recoveryBlocked[0]!.record.operationId).toBe(opId);

    // Reattach source
    await engine.reattachSource(
      opId,
      { referenceType: 'durable_storage', identifier: 'durable_key' },
      BrowserSourceAdapter.fromUrl('https://cdn.example.com/video.mp4', 'video/mp4', 1000),
    );

    const scanAfter = await engine.recover();
    expect(scanAfter.recoverable).toHaveLength(1);
  });

  it('24-25. verifies dispose prevents new submissions but preserves persisted state', async () => {
    const persistence = new InMemoryPersistenceAdapter();
    const config = createMockConfig({ persistence });
    const engine = new MediaEngine(config);

    const source = BrowserSourceAdapter.fromUrl('https://cdn.example.com/video.mp4', 'video/mp4', 1000);
    const handle = await engine.submit({
      assetId: createMediaAssetId('asset_disp'),
      source,
    });

    await engine.dispose();
    expect(engine.getState()).toBe('disposed');

    // New submissions must fail
    await expect(
      engine.submit({
        assetId: createMediaAssetId('asset_after_disp'),
        source,
      }),
    ).rejects.toThrowError(VmeError);

    // Persisted records remain intact
    const persisted = await persistence.getOperation(handle.operationId);
    expect(persisted).toBeDefined();
  });

  it('29. verifies duplicate operation ID is rejected with ERR_DUPLICATE_OPERATION', async () => {
    const config = createMockConfig();
    const engine = new MediaEngine(config);
    const opId = createMediaOperationId('op_duplicate_test');
    const source = BrowserSourceAdapter.fromUrl('https://cdn.example.com/video.mp4', 'video/mp4', 1000);

    await engine.submit({
      operationId: opId,
      assetId: createMediaAssetId('asset_dup_1'),
      source,
    });

    await expect(
      engine.submit({
        operationId: opId,
        assetId: createMediaAssetId('asset_dup_2'),
        source,
      }),
    ).rejects.toThrowError(VmeError);
  });
});
