import { describe, expect, it, vi } from 'vitest';
import type { MediaAnalyzerPort } from './ports/analyzer.port.js';
import type { MediaPlannerPort } from './ports/planner.port.js';
import type { MediaProcessorPort } from './ports/processor.port.js';
import type { MediaValidatorPort } from './ports/validator.port.js';
import {
  BrowserSourceAdapter,
  MediaEngine,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createProcessingPlanId,
} from './index.js';

describe('VME Public API & Productization (Milestone 7.1)', () => {
  it('1. MediaEngine.createDefaultBrowserEngine creates a functional default engine instance', () => {
    const engine = MediaEngine.createDefaultBrowserEngine();
    expect(engine).toBeInstanceOf(MediaEngine);
    expect(engine.config.analyzer).toBeDefined();
    expect(engine.config.planner).toBeDefined();
    expect(engine.config.processor).toBeDefined();
    expect(engine.config.validator).toBeDefined();
  });

  it('2. MediaEngine.createDefaultBrowserEngine respects custom dependency overrides', () => {
    const mockAnalyzer = { analyze: vi.fn() };
    const engine = MediaEngine.createDefaultBrowserEngine({
      analyzer: mockAnalyzer as unknown as MediaAnalyzerPort,
    });
    expect(engine.config.analyzer).toBe(mockAnalyzer);
  });

  it('3. BrowserSourceAdapter constructs valid MediaSource contracts', () => {
    const blob = new Blob(['sample data'], { type: 'video/mp4' });
    const blobSource = BrowserSourceAdapter.fromBlob(blob, 'sample.mp4');

    expect(blobSource.sourceType).toBe('blob');
    expect(blobSource.filename).toBe('sample.mp4');
    expect(blobSource.mimeType).toBe('video/mp4');
    expect(blobSource.sizeBytes).toBe(blob.size);

    const urlSource = BrowserSourceAdapter.fromUrl(
      'https://example.com/video.mp4',
      'video/mp4',
      1024,
    );
    expect(urlSource.sourceType).toBe('url');
    expect(urlSource.uri).toBe('https://example.com/video.mp4');
    expect(urlSource.sizeBytes).toBe(1024);
  });

  it('4. process() invokes onProgress callback with stage progression', async () => {
    const mockAnalyzer = {
      analyze: vi.fn().mockResolvedValue({
        assetId: createMediaAssetId('asset_p01'),
        container: 'mp4',
        durationSeconds: 10,
        sizeBytes: 1000,
        videoStreams: [{ codec: 'h264', width: 1280, height: 720, bitrateBps: 2000000, fps: 30 }],
        audioStreams: [{ codec: 'aac', sampleRate: 44100, channels: 2, bitrateBps: 128000 }],
      }),
    };

    const mockPlanner = {
      createPlan: vi.fn().mockResolvedValue({
        id: createProcessingPlanId('plan_p01'),
        assetId: createMediaAssetId('asset_p01'),
        planVersion: '1.0.0',
        strategy: 'direct_upload',
        targetOutputs: [{ role: 'processed', format: 'mp4', bitrateBps: 2000000 }],
        qualityPolicy: { qualityTarget: 'balanced' },
        resourcePolicy: {},
        retryPolicy: {},
        capabilitiesUsed: {},
        isImmutable: true,
      }),
    };

    const mockProcessor = {
      process: vi.fn().mockResolvedValue({
        operationId: createMediaOperationId('op_p01'),
        planId: createProcessingPlanId('plan_p01'),
        producedArtifacts: [
          {
            id: 'art_p01',
            role: 'processed',
            mimeType: 'video/mp4',
            sizeBytes: 1000,
            provenance: {
              assetId: createMediaAssetId('asset_p01'),
              createdAt: new Date().toISOString(),
              version: 1,
            },
          },
        ],
        actualFormat: 'mp4',
        processingMetrics: { executionTimeMs: 10 },
        warnings: [],
      }),
    };

    const mockValidator = {
      validate: vi.fn().mockResolvedValue({
        status: 'VALID',
        checks: [
          {
            category: 'output_completeness',
            name: 'artifact_existence',
            status: 'VALID',
            passed: true,
          },
        ],
        validatedAt: new Date().toISOString(),
      }),
    };

    const engine = MediaEngine.createDefaultBrowserEngine({
      analyzer: mockAnalyzer as unknown as MediaAnalyzerPort,
      planner: mockPlanner as unknown as MediaPlannerPort,
      processor: mockProcessor as unknown as MediaProcessorPort,
      validator: mockValidator as unknown as MediaValidatorPort,
    });

    const stagesReported: (string | undefined)[] = [];
    const source = BrowserSourceAdapter.fromBlob(new Blob(['data']), 'test.mp4');

    const result = await engine.process(source, {
      onProgress: (progress) => {
        stagesReported.push(progress.stage);
      },
    });

    expect(result.validationResult.status).toBe('VALID');
    expect(stagesReported).toEqual(['analyzing', 'planning', 'processing', 'validating']);
  });

  it('5. Engine operations propagate VmeError instances on pipeline failure', async () => {
    const failingAnalyzer = {
      analyze: vi.fn().mockRejectedValue(
        new VmeError({
          category: 'SOURCE',
          code: 'ERR_SOURCE_INVALID',
          message: 'Invalid media source blob',
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        }),
      ),
    };

    const engine = MediaEngine.createDefaultBrowserEngine({
      analyzer: failingAnalyzer as unknown as MediaAnalyzerPort,
    });

    const source = BrowserSourceAdapter.fromBlob(new Blob(['data']), 'corrupt.mp4');
    await expect(engine.process(source)).rejects.toThrow(VmeError);
  });
});
