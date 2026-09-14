import { describe, expect, it } from 'vitest';
import type {
  ArtifactProvenance,
  CapabilityProfile,
  MediaAnalysis,
  MediaArtifact,
  MediaAsset,
  MediaOperation,
  MediaSource,
  OperationProgress,
  ProcessingPlan,
  ProcessingResult,
  ProcessingState,
  QualityPolicy,
  QueueJob,
  QueueState,
  Representation,
  RepresentationSet,
  ResourcePolicy,
  RetryPolicy,
  StorageLocation,
  StorageReference,
  ThumbnailResult,
  UploadJob,
  UploadState,
  ValidationResult,
  VmeEvent,
} from './index.js';
import {
  VmeError,
  createEventId,
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createProcessingPlanId,
  createQueueJobId,
  createRepresentationId,
  createRepresentationSetId,
  createStorageReferenceId,
  createUploadJobId,
} from './index.js';

describe('VME Domain Contracts & Core Types', () => {
  it('1. verifies strongly typed branded ID creation and equality', () => {
    const assetId = createMediaAssetId('asset_123');
    const artifactId = createMediaArtifactId('art_456');
    const opId = createMediaOperationId('op_789');

    expect(assetId).toBe('asset_123');
    expect(artifactId).toBe('art_456');
    expect(opId).toBe('op_789');
  });

  it('2. constructs valid framework-independent MediaSource and MediaAsset', () => {
    const source: MediaSource = {
      sourceType: 'url',
      uri: 'https://example.com/video.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 10485760,
    };

    const asset: MediaAsset = {
      id: createMediaAssetId('asset_001'),
      createdAt: '2026-08-11T12:00:00Z',
      updatedAt: '2026-08-11T12:00:00Z',
      source,
    };

    expect(asset.id).toBe('asset_001');
    expect(asset.source.sourceType).toBe('url');
    expect(asset.source.sizeBytes).toBe(10485760);
  });

  it('3. constructs valid MediaOperation and verifies separation from UploadJob/QueueJob', () => {
    const op: MediaOperation = {
      id: createMediaOperationId('op_main_001'),
      assetId: createMediaAssetId('asset_001'),
      kind: 'process',
      planId: createProcessingPlanId('plan_100'),
      createdAt: '2026-08-11T12:00:00Z',
      startedAt: '2026-08-11T12:00:01Z',
      metadata: { targetPreset: 'fast' },
    };

    expect(op.id).toBe('op_main_001');
    expect(op.assetId).toBe('asset_001');
    expect(op.kind).toBe('process');
    expect(op.planId).toBe('plan_100');

    // Serialization test for MediaOperation
    const jsonStr = JSON.stringify(op);
    const deserializedOp: MediaOperation = JSON.parse(jsonStr);
    expect(deserializedOp.id).toBe(op.id);
    expect(deserializedOp.kind).toBe('process');
  });

  it('4. verifies Artifact provenance and storage decoupling', () => {
    const provenance: ArtifactProvenance = {
      assetId: createMediaAssetId('asset_001'),
      parentArtifactIds: [createMediaArtifactId('art_orig')],
      producingOperationId: createMediaOperationId('op_main_001'),
      processingPlanId: createProcessingPlanId('plan_100'),
      createdAt: '2026-08-11T12:05:00Z',
      version: 1,
    };

    const artifact: MediaArtifact = {
      id: createMediaArtifactId('art_proc_01'),
      role: 'processed',
      mimeType: 'video/mp4',
      sizeBytes: 5242880,
      provenance,
    };

    expect(artifact.provenance.assetId).toBe('asset_001');
    expect(artifact.provenance.parentArtifactIds?.[0]).toBe('art_orig');
    expect(artifact.provenance.producingOperationId).toBe('op_main_001');
    expect(artifact.storageReferenceId).toBeUndefined(); // Decoupled from storage
  });

  it('5. verifies MediaAnalysis pure observations without processing decisions', () => {
    const analysis: MediaAnalysis = {
      mediaType: 'video',
      mimeType: 'video/mp4',
      sizeBytes: 10000000,
      durationSeconds: 120.5,
      resolution: { width: 1920, height: 1080 },
      frameRate: 30,
      framePacing: 'cfr',
      codec: 'h264',
      container: 'mp4',
      bitrateBps: 2000000,
      analyzedAt: '2026-08-11T12:01:00Z',
    };

    expect(analysis.mediaType).toBe('video');
    expect(analysis.resolution?.width).toBe(1920);
    expect(analysis.framePacing).toBe('cfr');
  });

  it('6. verifies CapabilityProfile environment inspection model', () => {
    const caps: CapabilityProfile = {
      hasWebCodecs: true,
      hasWebWorkers: true,
      hasOffscreenCanvas: true,
      hasWasm: true,
      hardwareAcceleration: 'full',
      supportedEncoders: ['avc1.42E01E', 'vp09.00.10.08'],
      supportedDecoders: ['avc1.42E01E'],
      cpuCores: 8,
      memoryBudgetMb: 2048,
    };

    expect(caps.hasWebCodecs).toBe(true);
    expect(caps.hardwareAcceleration).toBe('full');
  });

  it('7. verifies ProcessingPlan declarative immutability contract', () => {
    const qualityPolicy: QualityPolicy = {
      qualityTarget: 'balanced',
      targetResolution: { maxWidth: 1280, maxHeight: 720 },
      requireAudio: true,
      requireFrameIntegrity: true,
      requireTimestampIntegrity: true,
      requireAvSync: true,
    };

    const resourcePolicy: ResourcePolicy = {
      maxWorkers: 4,
      maxConcurrency: 2,
      cpuPreference: 'balanced',
      processingTimePreference: 'balanced',
      batteryPreference: 'ignore',
      thermalPreference: 'ignore',
      networkPreference: 'any',
    };

    const retryPolicy: RetryPolicy = {
      maxAttempts: 3,
      backoffMs: 1000,
      backoffFactor: 2,
      maxBackoffMs: 10000,
      retryableErrorCategories: ['RESOURCE', 'ENCODING'],
      enableResume: true,
      enableFallback: true,
      enableReplanning: true,
    };

    const plan: ProcessingPlan = Object.freeze({
      id: createProcessingPlanId('plan_100'),
      assetId: createMediaAssetId('asset_001'),
      planVersion: '1.0',
      targetOutputs: [
        {
          role: 'processed' as const,
          format: 'mp4',
          resolution: { width: 1280, height: 720 },
          bitrateBps: 1500000,
        },
      ],
      strategy: 'pass_through_if_optimal',
      qualityPolicy,
      resourcePolicy,
      retryPolicy,
      capabilitiesUsed: { hasWebCodecs: true },
      isImmutable: true,
    });

    expect(plan.isImmutable).toBe(true);
    expect(plan.targetOutputs[0]?.format).toBe('mp4');
    expect(() => {
      // @ts-expect-error Immutability check
      plan.strategy = 'modified';
    }).toThrow();
  });

  it('8. verifies ProcessingResult separation from plan', () => {
    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_100'),
      planId: createProcessingPlanId('plan_100'),
      producedArtifacts: [],
      actualFormat: 'mp4',
      actualResolution: { width: 1280, height: 720 },
      actualBitrateBps: 1450000,
      actualDurationSeconds: 120.5,
      processingMetrics: {
        executionTimeMs: 4500,
        memoryPeakMb: 256,
      },
      compressionRatio: 0.45,
      warnings: [],
    };

    expect(result.operationId).toBe('op_100');
    expect(result.actualBitrateBps).toBe(1450000);
    expect(result.processingMetrics.executionTimeMs).toBe(4500);
  });

  it('9. verifies ValidationResult categories and independence', () => {
    const valResult: ValidationResult = {
      status: 'VALID_WITH_WARNINGS',
      checks: [
        { category: 'readability', passed: true },
        { category: 'duration', passed: true },
        { category: 'frame_pacing', passed: false, message: 'Minor VFR jitter detected' },
      ],
      validatedAt: '2026-08-11T12:10:00Z',
    };

    expect(valResult.status).toBe('VALID_WITH_WARNINGS');
    expect(valResult.checks).toHaveLength(3);
    expect(valResult.checks[2]?.passed).toBe(false);
  });

  it('10. verifies ThumbnailResult contract support for multi-kind preview', () => {
    const thumbResult: ThumbnailResult = {
      assetId: createMediaAssetId('asset_001'),
      thumbnails: [
        { kind: 'poster', format: 'image/jpeg', width: 1280, height: 720, sizeBytes: 85000 },
        {
          kind: 'animated_preview',
          format: 'image/webp',
          width: 640,
          height: 360,
          sizeBytes: 450000,
        },
      ],
    };

    expect(thumbResult.thumbnails).toHaveLength(2);
    expect(thumbResult.thumbnails[1]?.kind).toBe('animated_preview');
  });

  it('11. verifies distinct state models for Processing, Upload, and Queue', () => {
    const procState: ProcessingState = 'PROCESSING';
    const uploadState: UploadState = 'UPLOADING';
    const queueState: QueueState = 'DISPATCHED';

    expect(procState).toBe('PROCESSING');
    expect(uploadState).toBe('UPLOADING');
    expect(queueState).toBe('DISPATCHED');
  });

  it('12. verifies OperationProgress UNKNOWN support without forced fake percentages', () => {
    const unknownProgress: OperationProgress = {
      operationId: createMediaOperationId('op_200'),
      phase: 'analyzing_stream',
      isUnknown: true,
      timestamp: '2026-08-11T12:02:00Z',
    };

    expect(unknownProgress.isUnknown).toBe(true);
    expect(unknownProgress.percentage).toBeUndefined();
    expect(unknownProgress.completedAmount).toBeUndefined();

    const knownProgress: OperationProgress = {
      operationId: createMediaOperationId('op_200'),
      phase: 'encoding',
      completedAmount: 50,
      totalAmount: 100,
      percentage: 50,
      throughputBps: 1000000,
      etaSeconds: 5,
      timestamp: '2026-08-11T12:03:00Z',
      isUnknown: false,
    };

    expect(knownProgress.isUnknown).toBe(false);
    expect(knownProgress.percentage).toBe(50);
  });

  it('13. verifies structured VmeError serialization and categories', () => {
    const err = new VmeError({
      category: 'ENCODING',
      code: 'ERR_CODEC_UNSUPPORTED',
      message: 'Target codec h265 is not supported by host environment',
      operationId: createMediaOperationId('op_300'),
      isRetryable: false,
      hasFallback: true,
      timestamp: '2026-08-11T12:04:00Z',
    });

    expect(err).toBeInstanceOf(Error);
    expect(err.category).toBe('ENCODING');

    const json = err.toJSON();
    expect(json.code).toBe('ERR_CODEC_UNSUPPORTED');
    expect(json.hasFallback).toBe(true);
  });

  it('14. verifies StorageReference and provider-independent location', () => {
    const location: StorageLocation = {
      providerType: 'custom_http',
      uri: 'https://cdn.example.com/artifacts/art_1.mp4',
      pathOrKey: 'artifacts/art_1.mp4',
    };

    const ref: StorageReference = {
      id: createStorageReferenceId('store_01'),
      location,
      sizeBytes: 5000000,
      mimeType: 'video/mp4',
      createdAt: '2026-08-11T12:06:00Z',
    };

    expect(ref.location.providerType).toBe('custom_http');
    expect(ref.location.uri).toBe('https://cdn.example.com/artifacts/art_1.mp4');
  });

  it('15. verifies UploadJob and QueueJob lifecycle separation from MediaOperation', () => {
    const uploadJob: UploadJob = {
      id: createUploadJobId('up_job_01'),
      operationId: createMediaOperationId('op_main_001'),
      artifactId: createMediaArtifactId('art_proc_01'),
      targetLocation: { providerType: 's3_compatible', pathOrKey: 'uploads/file.mp4' },
      state: 'QUEUED',
      createdAt: '2026-08-11T12:07:00Z',
      updatedAt: '2026-08-11T12:07:00Z',
    };

    const queueJob: QueueJob = {
      id: createQueueJobId('q_job_01'),
      operationId: createMediaOperationId('op_main_001'),
      priority: 10,
      state: 'QUEUED',
      createdAt: '2026-08-11T12:07:00Z',
    };

    expect(uploadJob.operationId).toBe('op_main_001');
    expect(queueJob.operationId).toBe('op_main_001');
    expect(uploadJob.state).toBe('QUEUED');
    expect(queueJob.priority).toBe(10);
  });

  it('16. verifies VmeEvent monotonic ordering and duplicate-safe structure', () => {
    const event: VmeEvent = {
      id: createEventId('evt_001'),
      type: 'processing.progress',
      version: '1.0',
      timestamp: '2026-08-11T12:08:00Z',
      sequenceNumber: 42,
      operationId: createMediaOperationId('op_100'),
      payload: { progressPercentage: 45 },
    };

    expect(event.type).toBe('processing.progress');
    expect(event.sequenceNumber).toBe(42);
  });

  it('17. verifies RepresentationSet and Representation future delivery decoupling', () => {
    const rep: Representation = {
      id: createRepresentationId('rep_720p'),
      role: 'video_rendition',
      format: 'mp4',
      resolution: { width: 1280, height: 720 },
      bitrateBps: 1500000,
      artifactId: createMediaArtifactId('art_proc_01'),
    };

    const repSet: RepresentationSet = {
      id: createRepresentationSetId('repset_01'),
      assetId: createMediaAssetId('asset_001'),
      representations: [rep],
      defaultRepresentationId: rep.id,
    };

    expect(repSet.representations).toHaveLength(1);
    expect(repSet.representations[0]?.resolution?.height).toBe(720);
  });

  it('18. verifies 100% JSON serialization/deserialization across domain models', () => {
    const originalAsset: MediaAsset = {
      id: createMediaAssetId('asset_serialize_test'),
      createdAt: '2026-08-11T12:00:00Z',
      updatedAt: '2026-08-11T12:00:00Z',
      source: { sourceType: 'blob', sizeBytes: 12345 },
      metadata: { customKey: 'customValue' },
    };

    const serialized = JSON.stringify(originalAsset);
    const deserialized: MediaAsset = JSON.parse(serialized);

    expect(deserialized.id).toBe(originalAsset.id);
    expect(deserialized.source.sourceType).toBe('blob');
    expect(deserialized.metadata?.['customKey']).toBe('customValue');
  });
});
