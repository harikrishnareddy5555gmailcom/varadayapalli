import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getVmeEngine,
  setVmeEngineForTest,
  probeVmeCapabilities,
  setVmeCapabilityDetectorForTest,
  compressVideoWithVme,
  getEngineInfo,
  MediaEngine,
  BrowserCapabilityDetector,
  VmeError,
  type OperationOrchestrationResult,
  type ValidationResult,
  type MediaAnalysis,
} from '@/services/media/vme-engine';
import { getDefaultWorkerUrl } from '@universal-media-engine/media-engine';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';
import { runVmeSmokeTest } from '@/services/media/vme-smoke-test';

const { mockFallbackFn } = vi.hoisted(() => {
  return {
    mockFallbackFn: vi.fn(async (file: File) => {
      return {
        file: new File([new ArrayBuffer(100)], 'fallback_' + file.name, { type: file.type }),
        wasCompressed: true,
      };
    }),
  };
});

vi.mock('@/services/videoProcessor', () => ({
  compressVideoSilent: mockFallbackFn,
  getVideoMetadata: vi.fn(),
  extractVideoThumbnail: vi.fn(),
  extractVideoThumbnailFile: vi.fn(),
  extractFilmstripThumbnails: vi.fn(),
  estimateProcessingTime: vi.fn(),
  getMaxClipSeconds: vi.fn(() => 60),
  getSegmentBreakdown: vi.fn(() => []),
  mergeImageAndAudioToVideo: vi.fn(),
}));

function createDummyFile(sizeBytes: number, name = 'test_video.mp4', type = 'video/mp4'): File {
  const buffer = new ArrayBuffer(sizeBytes);
  return new File([buffer], name, { type });
}

describe('VME -> Village Integration Phase 1 Contract Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setVmeEngineForTest(null);
    setVmeCapabilityDetectorForTest(null);
  });

  describe('1. VME Package Imports & Metadata', () => {
    it('imports VME package and resolves engine metadata', () => {
      const info = getEngineInfo();
      expect(info).toBeDefined();
      expect(info.name).toBe('Universal Media Engine');
      expect(info.version).toBe('1.0.0');
    });

    it('creates default browser MediaEngine instance', () => {
      const engine = getVmeEngine();
      expect(engine).toBeDefined();
      expect(typeof engine.process).toBe('function');
      expect(typeof engine.analyze).toBe('function');
      expect(typeof engine.validate).toBe('function');
    });

    it('resolves deterministic co-located worker URL without escaping dist folder', () => {
      const workerUrl = getDefaultWorkerUrl();
      expect(workerUrl).toBeInstanceOf(URL);
      expect(workerUrl.pathname).toMatch(/pipeline.worker.js$/);
      expect(workerUrl.href).not.toContain('../../pipeline.worker.js');
    });
  });

  describe('2. Capability Probing & Detection', () => {
    it('probes browser capabilities via BrowserCapabilityDetector', async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({
          hasWebCodecs: true,
          hardwareAcceleration: 'full',
          supportedCodecs: ['avc1.42E01E', 'vp09.00.10.08'],
          maxVideoDimension: 4096,
        }),
      } as unknown as BrowserCapabilityDetector;

      setVmeCapabilityDetectorForTest(mockDetector);
      const caps = await probeVmeCapabilities();

      expect(caps.hasWebCodecs).toBe(true);
      expect(caps.hasHardwareAcceleration).toBe(true);
      expect(caps.supportedCodecs).toContain('avc1.42E01E');
    });

    it('fails gracefully when WebCodecs is unsupported', async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({
          hasWebCodecs: false,
          hasHardwareAcceleration: false,
        }),
      } as unknown as BrowserCapabilityDetector;

      setVmeCapabilityDetectorForTest(mockDetector);
      const file = createDummyFile(10 * 1024 * 1024);

      const result = await compressVideoWithVme(file, {
        qualityPolicy: {
          qualityTarget: 'balanced',
          maxSizeBytes: 40 * 1024 * 1024,
        },
      });

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('WebCodecs is not supported');
    });
  });

  describe('3. Status Video Compression Execution & Diagnostics', () => {
    it('successfully processes video and captures structured diagnostics', async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true, hardwareAcceleration: 'full' }),
      } as unknown as BrowserCapabilityDetector;
      setVmeCapabilityDetectorForTest(mockDetector);

      const outputBlob = new Blob([new ArrayBuffer(10 * 1024 * 1024)], { type: 'video/mp4' });
      const mockEngine = {
        analyze: vi.fn().mockResolvedValue({
          mediaType: 'video',
          mimeType: 'video/mp4',
          sizeBytes: 30 * 1024 * 1024,
          durationSeconds: 60,
          resolution: { width: 1920, height: 1080 },
          analyzedAt: new Date().toISOString(),
        } as MediaAnalysis),
        process: vi.fn().mockResolvedValue({
          processingResult: {
            producedArtifacts: [
              {
                id: 'art-1',
                role: 'processed',
                mimeType: 'video/mp4',
                sizeBytes: 10 * 1024 * 1024,
                provenance: { assetId: 'asset-1', createdAt: '', version: 1 },
                metadata: { blob: outputBlob },
              },
            ],
          },
        } as unknown as OperationOrchestrationResult),
        validate: vi.fn().mockResolvedValue({ status: 'VALID' } as ValidationResult),
      } as unknown as MediaEngine;

      setVmeEngineForTest(mockEngine);

      const file = createDummyFile(30 * 1024 * 1024);
      const res = await StatusCompressionService.compressVideo(file);

      expect(res.wasCompressed).toBe(true);
      expect(res.file.size).toBe(10 * 1024 * 1024);
      expect(mockFallbackFn).not.toHaveBeenCalled();
    });

    it('falls back to compressVideoSilent on validation failure (INVALID status)', async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
      } as unknown as BrowserCapabilityDetector;
      setVmeCapabilityDetectorForTest(mockDetector);

      const outputBlob = new Blob([new ArrayBuffer(10 * 1024 * 1024)], { type: 'video/mp4' });
      const mockEngine = {
        analyze: vi.fn().mockResolvedValue({
          mediaType: 'video',
          mimeType: 'video/mp4',
          sizeBytes: 30 * 1024 * 1024,
          durationSeconds: 60,
          resolution: { width: 1920, height: 1080 },
        } as MediaAnalysis),
        process: vi.fn().mockResolvedValue({
          processingResult: {
            producedArtifacts: [
              {
                id: 'art-1',
                role: 'processed',
                mimeType: 'video/mp4',
                sizeBytes: 10 * 1024 * 1024,
                provenance: { assetId: 'asset-1', createdAt: '', version: 1 },
                metadata: { blob: outputBlob },
              },
            ],
          },
        } as unknown as OperationOrchestrationResult),
        validate: vi.fn().mockResolvedValue({
          status: 'INVALID',
          issues: [{ message: 'Frame timing violation detected' }],
        } as ValidationResult),
      } as unknown as MediaEngine;

      setVmeEngineForTest(mockEngine);

      const file = createDummyFile(30 * 1024 * 1024);
      const res = await StatusCompressionService.compressVideo(file);

      expect(mockFallbackFn).toHaveBeenCalled();
      expect(res.file.name).toContain('fallback_');
    });

    it('re-throws user cancellation without triggering fallback', async () => {
      const abortController = new AbortController();
      abortController.abort();

      const file = createDummyFile(30 * 1024 * 1024);
      await expect(
        StatusCompressionService.compressVideo(file, undefined, abortController.signal)
      ).rejects.toThrow('Cancelled by user');

      expect(mockFallbackFn).not.toHaveBeenCalled();
    });
  });

  describe('4. Smoke Test Harness', () => {
    it('executes runVmeSmokeTest without throwing and captures structured result', async () => {
      const result = await runVmeSmokeTest();
      expect(result).toBeDefined();
      expect(result.packageImportable).toBe(true);
      expect(result.engineCreated).toBe(true);
      expect(result.engineInfo?.name).toBe('Universal Media Engine');
      expect(result.webCodecsFlags).toBeDefined();
    });
  });
});
