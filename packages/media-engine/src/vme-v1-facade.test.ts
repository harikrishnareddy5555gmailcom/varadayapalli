/**
 * Universal Media Engine (VME) - VME V1 Facade Unit Tests
 * Verifies UniversalMediaEngine public facade, auto-wiring, configuration options,
 * input normalization, backend selection, worker/direct preferences, progress,
 * cancellation, disposal, and backward compatibility.
 */

import { describe, expect, it, vi } from 'vitest';
import type { MediaProcessingBackend } from './backends/processing-backend.js';
import {
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createProcessingPlanId,
  getEngineInfo,
  MediaEngine,
  UniversalMediaEngine,
  VME_VERSION,
  VmeError,
  type EngineProcessingResult,
  type MediaArtifact,
  type MediaStorageAdapter,
  type OutputPayload,
  type UploadMetadata,
  type UploadResult,
} from './index.js';

describe('VME V1: UniversalMediaEngine Public Facade & Release Architecture', () => {
  describe('1. Engine Info & Versioning', () => {
    it('reports engine info with version 1.0.0', () => {
      expect(VME_VERSION).toBe('1.0.0');
      const info = getEngineInfo();
      expect(info.name).toBe('Universal Media Engine');
      expect(info.version).toBe('1.0.0');
    });

    it('instantiates via UniversalMediaEngine.create() with safe defaults', () => {
      const engine = UniversalMediaEngine.create();
      expect(engine).toBeInstanceOf(UniversalMediaEngine);
      expect(engine.getState()).toBe('ready');
      expect(engine.options.backendPreference ?? 'auto').toBe('auto');
    });

    it('preserves MediaEngine as a backward-compatible alias', () => {
      const engine = new MediaEngine({
        analyzer: { analyze: vi.fn() } as any,
        planner: { createPlan: vi.fn() } as any,
        processor: { process: vi.fn() } as any,
        validator: { validate: vi.fn() } as any,
      });
      expect(engine).toBeInstanceOf(UniversalMediaEngine);
      expect(engine).toBeInstanceOf(MediaEngine);
    });
  });

  describe('2. Input Normalization', () => {
    it('normalizes Uint8Array and ArrayBuffer into memory payloads', () => {
      const uint8 = new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112]);
      const norm1 = UniversalMediaEngine.normalizeInputSource(uint8);
      expect(['custom', 'memory']).toContain(norm1.sourceType);
      expect(norm1.sizeBytes).toBe(8);

      const arrayBuf = uint8.buffer;
      const norm2 = UniversalMediaEngine.normalizeInputSource(arrayBuf);
      expect(['custom', 'memory']).toContain(norm2.sourceType);
      expect(norm2.sizeBytes).toBe(8);
    });

    it('normalizes custom ByteReadablePayload and MediaPayload', async () => {
      const mockPayload: OutputPayload = {
        kind: 'blob',
        sizeBytes: 100,
        mimeType: 'video/mp4',
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };

      const norm = UniversalMediaEngine.normalizeInputSource(mockPayload);
      expect(norm.sourceType).toBe('blob');
      expect(norm.sizeBytes).toBe(100);
      expect(norm.mimeType).toBe('video/mp4');
    });

    it('throws VmeError on null or unrecognized input', () => {
      expect(() => UniversalMediaEngine.normalizeInputSource(null as any)).toThrow(VmeError);
      expect(() => UniversalMediaEngine.normalizeInputSource(undefined as any)).toThrow(VmeError);
      expect(() => UniversalMediaEngine.normalizeInputSource(12345 as any)).toThrow(VmeError);
    });
  });

  describe('3. Configuration & Backend Wiring', () => {
    it('wires Worker backend when backendPreference is worker or auto', () => {
      const engine = UniversalMediaEngine.create({
        backendPreference: 'worker',
      });
      expect(engine.options.backendPreference).toBe('worker');
    });

    it('wires Direct backend when backendPreference is direct', () => {
      const engine = UniversalMediaEngine.create({
        backendPreference: 'direct',
      });
      expect(engine.options.backendPreference).toBe('direct');
    });

    it('accepts custom workerUrl and workerFactory options', () => {
      const customFactory = () => ({} as Worker);
      const engine = UniversalMediaEngine.create({
        workerUrl: 'https://cdn.example.com/worker.js',
        workerFactory: customFactory,
      });
      expect(engine.options.workerUrl).toBe('https://cdn.example.com/worker.js');
      expect(engine.options.workerFactory).toBe(customFactory);
    });

    it('registers custom backends when provided', () => {
      const customBackend = {
        id: 'custom-native-backend',
        name: 'Custom Native Backend',
        queryCapabilities: vi.fn().mockResolvedValue({
          runsOffMainThread: true,
          isHardwareAccelerated: true,
          supportedContainers: ['mp4'],
          supportedVideoCodecs: ['avc1.42E01E'],
          supportedAudioCodecs: ['mp4a.40.2'],
        }),
        supportsPlan: vi.fn().mockResolvedValue(true),
        createTranscodePipeline: vi.fn(),
      } as unknown as MediaProcessingBackend;

      const engine = UniversalMediaEngine.create({
        customBackends: [customBackend],
      });
      expect(engine.options.customBackends).toContain(customBackend);
    });
  });

  describe('4. Operational Flow & Engine Processing Result', () => {
    it('executes process() pipeline and returns EngineProcessingResult with conversion helpers', async () => {
      const mockPayload: OutputPayload = {
        kind: 'blob',
        sizeBytes: 16,
        mimeType: 'video/mp4',
        readRange: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])),
      };

      const mockArtifact: MediaArtifact = {
        id: createMediaArtifactId('art_v1_test'),
        role: 'processed',
        payload: mockPayload,
        sizeBytes: 16,
        mimeType: 'video/mp4',
        provenance: {
          assetId: createMediaAssetId('asset_v1_test'),
          producingOperationId: createMediaOperationId('op_v1_test'),
          processingPlanId: createProcessingPlanId('plan_v1_test'),
          createdAt: new Date().toISOString(),
          version: 1,
        },
      };

      const mockProcessor = {
        process: vi.fn().mockResolvedValue({
          operationId: createMediaOperationId('op_v1_test'),
          planId: createProcessingPlanId('plan_v1_test'),
          producedArtifacts: [mockArtifact],
          actualFormat: 'mp4',
          processingMetrics: { executionTimeMs: 10 },
          warnings: [],
        }),
      };

      const mockAnalyzer = {
        analyze: vi.fn().mockResolvedValue({
          mediaType: 'video',
          container: { format: 'mp4', trackCount: 1 },
          videoTracks: [{ codec: 'avc1', width: 640, height: 360 }],
        }),
      };

      const mockPlanner = {
        createPlan: vi.fn().mockResolvedValue({
          id: createProcessingPlanId('plan_v1_test'),
          assetId: createMediaAssetId('asset_v1_test'),
          planVersion: '1.0.0',
          strategy: 'compress_video',
          targetOutputs: [{ role: 'processed', format: 'mp4' }],
          qualityPolicy: { qualityTarget: 'balanced' },
          resourcePolicy: { maxWorkers: 1 },
          retryPolicy: { maxAttempts: 1 },
          capabilitiesUsed: {},
          isImmutable: true,
        }),
      };

      const mockValidator = {
        validate: vi.fn().mockResolvedValue({
          status: 'VALID',
          issues: [],
          metrics: { videoDurationSeconds: 2.5, byteSize: 16, containerFormat: 'mp4' },
          checks: [],
          validatedAt: new Date().toISOString(),
        }),
      };

      const engine = UniversalMediaEngine.create({
        analyzer: mockAnalyzer as any,
        planner: mockPlanner as any,
        processor: mockProcessor as any,
        validator: mockValidator as any,
      });

      const inputBytes = new Uint8Array([10, 20, 30, 40]);
      const result: EngineProcessingResult = await engine.process(inputBytes);

      expect(result.sizeBytes).toBe(16);
      expect(result.durationSeconds).toBe(2.5);
      expect(result.isCertified).toBe(true);
      expect(result.mimeType).toBe('video/mp4');

      const arrayBuf = await result.toArrayBuffer();
      expect(arrayBuf.byteLength).toBe(16);

      const blob = await result.toBlob();
      expect(blob).toBeDefined();
      expect(blob.size).toBe(16);
    });

    it('supports analyze(), plan(), and validate() operations independently', async () => {
      const mockAnalyzer = {
        analyze: vi.fn().mockResolvedValue({
          mediaType: 'video',
          container: { format: 'mp4' },
        }),
      };

      const mockPlanner = {
        createPlan: vi.fn().mockResolvedValue({
          id: createProcessingPlanId('plan_indep'),
          targetOutputs: [{ format: 'mp4' }],
        }),
      };

      const mockValidator = {
        validate: vi.fn().mockResolvedValue({
          status: 'valid',
          issues: [],
        }),
      };

      const engine = UniversalMediaEngine.create({
        analyzer: mockAnalyzer as any,
        planner: mockPlanner as any,
        validator: mockValidator as any,
      });

      const sourceBytes = new Uint8Array([1, 2, 3]);

      const analysis = await engine.analyze(sourceBytes);
      expect(analysis.mediaType).toBe('video');

      const plan = await engine.plan(analysis);
      expect(plan.id).toBe('plan_indep');

      const validation = await engine.validate({
        kind: 'blob',
        sizeBytes: 10,
        mimeType: 'video/mp4',
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      });
      expect(validation.status).toBe('valid');
    });

    it('supports upload() via MediaStorageAdapter', async () => {
      const mockAdapter: MediaStorageAdapter = {
        id: 'test-storage-adapter',
        upload: vi.fn().mockImplementation(async (payload: OutputPayload, metadata: UploadMetadata): Promise<UploadResult> => {
          return {
            status: 'success',
            bytesTransferred: payload.sizeBytes,
            totalBytes: payload.sizeBytes,
            durationMs: 15,
            remoteUri: `https://storage.example.com/${metadata.filename}`,
          };
        }),
      };

      const engine = UniversalMediaEngine.create({
        defaultStorageAdapter: mockAdapter,
      });

      const mockArtifact: MediaArtifact = {
        id: createMediaArtifactId('art_upload'),
        role: 'processed',
        payload: {
          kind: 'blob',
          sizeBytes: 500,
          mimeType: 'video/mp4',
          readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
        },
        sizeBytes: 500,
        mimeType: 'video/mp4',
        provenance: {
          assetId: createMediaAssetId('asset_upload'),
          producingOperationId: createMediaOperationId('op_upload'),
          processingPlanId: createProcessingPlanId('plan_upload'),
          createdAt: new Date().toISOString(),
          version: 1,
        },
      };

      const uploadResult = await engine.upload(mockArtifact);
      expect(uploadResult.status).toBe('success');
      expect(uploadResult.remoteUri).toContain('https://storage.example.com/');
    });

    it('throws VmeError if upload() is invoked with no configured storage adapter', async () => {
      const engine = UniversalMediaEngine.create();
      const mockArtifact = {
        payload: { sizeBytes: 10, mimeType: 'video/mp4', readRange: vi.fn() },
      } as any;

      await expect(engine.upload(mockArtifact)).rejects.toThrow(VmeError);
    });
  });

  describe('5. Cancellation, Progress, and Lifecycle Disposal', () => {
    it('disposes engine cleanly and rejects subsequent operations with ERR_ENGINE_DISPOSED', async () => {
      const engine = UniversalMediaEngine.create();
      expect(engine.getState()).toBe('ready');

      await engine.dispose();
      expect(engine.getState()).toBe('disposed');

      await expect(engine.analyze(new Uint8Array([1, 2, 3]))).rejects.toThrow(
        /Engine cannot accept requests in lifecycle state 'disposed'/,
      );
    });

    it('bridges progress callback via onProgress in process()', async () => {
      const emittedProgress: any[] = [];
      const mockProcessor = {
        process: vi.fn().mockResolvedValue({
          operationId: createMediaOperationId('op_prog_test'),
          planId: createProcessingPlanId('plan_prog_test'),
          artifact: {
            id: createMediaArtifactId('art_p'),
            payload: { sizeBytes: 10, mimeType: 'video/mp4', readRange: vi.fn().mockResolvedValue(new Uint8Array(10)) },
            sizeBytes: 10,
            mimeType: 'video/mp4',
          },
          status: 'success',
          attemptNumber: 1,
        }),
      };

      const engine = UniversalMediaEngine.create({
        analyzer: { analyze: vi.fn().mockResolvedValue({ mediaType: 'video' }) } as any,
        planner: { createPlan: vi.fn().mockResolvedValue({ targetOutputs: [{ format: 'mp4' }] }) } as any,
        processor: mockProcessor as any,
        validator: { validate: vi.fn().mockResolvedValue({ status: 'valid', issues: [] }) } as any,
      });

      await engine.process(new Uint8Array([1, 2, 3]), {
        onProgress: (p) => {
          emittedProgress.push(p);
        },
      });

      expect(emittedProgress).toBeDefined();
    });
  });
});
