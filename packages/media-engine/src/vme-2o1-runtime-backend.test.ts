/**
 * Universal Media Engine (VME) - VME-2O.1 Unit Tests
 * Tests for MediaRuntime SPI, BrowserMediaRuntime, ProcessingBackend SPI,
 * WebCodecsDirectBackend, BackendRegistry, and DefaultBackendSelector.
 */

import { describe, expect, it, vi } from 'vitest';
import { BackendRegistry } from './backends/backend-registry.js';
import { DefaultBackendSelector } from './backends/backend-selector.js';
import type { BackendTranscodeRequest, MediaProcessingBackend } from './backends/processing-backend.js';
import { WebCodecsDirectBackend } from './backends/webcodecs/webcodecs-direct-backend.js';
import { createOperationContext } from './orchestration/context.js';
import type { ProcessingPlan } from './plan.js';
import type { VideoTranscoderExecutionResult, VideoTranscoderPort } from './ports/video-transcoder.port.js';
import { BrowserMediaRuntime } from './runtime/browser/browser-runtime.js';
import type { MediaPayload } from './source.js';

describe('VME-2O.1: Cross-Platform Runtime & Reusable Backends', () => {
  describe('1. MediaRuntime SPI & BrowserMediaRuntime', () => {
    it('initializes with expected default platform or explicit override', () => {
      const defaultRuntime = new BrowserMediaRuntime();
      expect(typeof defaultRuntime.platform).toBe('string');

      const workerRuntime = new BrowserMediaRuntime({ platformOverride: 'browser-dedicated-worker' });
      expect(workerRuntime.platform).toBe('browser-dedicated-worker');

      const nodeRuntime = new BrowserMediaRuntime({ platformOverride: 'node' });
      expect(nodeRuntime.platform).toBe('node');
    });

    it('returns high-resolution timestamps in microseconds', () => {
      const runtime = new BrowserMediaRuntime();
      const t1 = runtime.getHighResolutionTime();
      const t2 = runtime.getHighResolutionTime();

      expect(typeof t1).toBe('number');
      expect(t1).toBeGreaterThan(0);
      expect(t2).toBeGreaterThanOrEqual(t1);
    });

    it('creates manageable runtime timers with dispose capability', async () => {
      const runtime = new BrowserMediaRuntime();
      let fired = false;

      const timer = runtime.createTimer(() => {
        fired = true;
      }, 10);

      expect(typeof timer.dispose).toBe('function');
      await new Promise((r) => setTimeout(r, 25));
      expect(fired).toBe(true);

      // Verify dispose cancels before firing
      let cancelledFired = false;
      const cancelTimer = runtime.createTimer(() => {
        cancelledFired = true;
      }, 50);
      cancelTimer.dispose();

      await new Promise((r) => setTimeout(r, 70));
      expect(cancelledFired).toBe(false);
    });

    it('queries system metrics and hardware flags safely', async () => {
      const runtime = new BrowserMediaRuntime();
      const metrics = await runtime.getSystemMetrics();

      expect(metrics.platform).toBe(runtime.platform);
      expect(typeof metrics.logicalCores).toBe('number');
      expect(metrics.logicalCores).toBeGreaterThanOrEqual(1);
      expect(typeof metrics.hasWebCodecs).toBe('boolean');
      expect(typeof metrics.hasSharedArrayBuffer).toBe('boolean');
      expect(typeof metrics.hasOffscreenCanvas).toBe('boolean');
    });
  });

  describe('2. WebCodecsDirectBackend & ProcessingBackend SPI', () => {
    it('reports comprehensive backend capabilities', async () => {
      const backend = new WebCodecsDirectBackend();
      const caps = await backend.queryCapabilities();

      expect(caps.backendId).toBe('webcodecs-direct');
      expect(caps.backendName).toBe('WebCodecs Direct Processing Backend');
      expect(caps.supportedMediaKinds).toContain('video');
      expect(caps.supportedMediaKinds).toContain('audio');
      expect(caps.supportedContainers).toContain('mp4');
      expect(caps.supportedContainers).toContain('webm');
      expect(caps.supportsZeroCopy).toBe(true);
      expect(caps.runsOffMainThread).toBe(false);
    });

    it('evaluates supportsPlan for compatible container formats', async () => {
      const backend = new WebCodecsDirectBackend();
      const mockAnalysis = { mediaType: 'video' } as unknown as import('./analysis.js').MediaAnalysis;

      const mp4Plan = {
        id: 'plan_1' as import('./id.js').ProcessingPlanId,
        strategy: 'transcode',
        targetOutputs: [{ format: 'mp4' }],
      } as unknown as ProcessingPlan;

      const webmPlan = {
        id: 'plan_2' as import('./id.js').ProcessingPlanId,
        strategy: 'transcode',
        targetOutputs: [{ format: 'webm' }],
      } as unknown as ProcessingPlan;

      const unsupportedPlan = {
        id: 'plan_3' as import('./id.js').ProcessingPlanId,
        strategy: 'transcode',
        targetOutputs: [{ format: 'avi' }],
      } as unknown as ProcessingPlan;

      // Note: in simulated Node env without WebCodecs global, WebCodecsProbe returns false
      const isMp4Supported = await backend.supportsPlan(mp4Plan, mockAnalysis);
      const isWebmSupported = await backend.supportsPlan(webmPlan, mockAnalysis);
      const isAviSupported = await backend.supportsPlan(unsupportedPlan, mockAnalysis);

      expect(isAviSupported).toBe(false);
      expect(typeof isMp4Supported).toBe('boolean');
      expect(typeof isWebmSupported).toBe('boolean');
    });

    it('delegates transcode to underlying VideoTranscoderPort seamlessly', async () => {
      const mockResult: VideoTranscoderExecutionResult = {
        outputSizeBytes: 102400,
        durationSeconds: 10.0,
        totalFramesProcessed: 300,
        hasAudioTrack: true,
      };

      const mockTranscoder: VideoTranscoderPort = {
        transcode: vi.fn().mockResolvedValue(mockResult),
      };

      const backend = new WebCodecsDirectBackend({ transcoderAdapter: mockTranscoder });

      const mockPayload: MediaPayload = {
        kind: 'buffer',
        sizeBytes: 204800,
        mimeType: 'video/mp4',
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };

      const mockPlan = {
        id: 'plan_transcode' as import('./id.js').ProcessingPlanId,
        strategy: 'transcode',
        targetOutputs: [{ format: 'mp4' }],
      } as unknown as ProcessingPlan;

      const context = createOperationContext({
        operationId: 'op_test' as import('./id.js').MediaOperationId,
        assetId: 'asset_test' as import('./id.js').MediaAssetId,
      });

      // 1. Test positional VideoTranscoderPort invocation
      const res1 = await backend.transcode(mockPayload, mockPlan, context, { startTimeSeconds: 0, endTimeSeconds: 5 });
      expect(res1.outputSizeBytes).toBe(102400);
      expect(res1.durationSeconds).toBe(10.0);
      expect(mockTranscoder.transcode).toHaveBeenCalledTimes(1);

      // 2. Test BackendTranscodeRequest invocation
      const transcodeReq: BackendTranscodeRequest = {
        payload: mockPayload,
        plan: mockPlan,
        context,
        segment: { startTimeSeconds: 0, endTimeSeconds: 5 },
      };

      const res2 = await backend.transcode(transcodeReq);
      expect(res2.outputSizeBytes).toBe(102400);
      expect(mockTranscoder.transcode).toHaveBeenCalledTimes(2);
    });

    it('handles disposal cleanly and rejects subsequent processing requests', async () => {
      const backend = new WebCodecsDirectBackend();
      backend.dispose();

      const mockPayload: MediaPayload = {
        kind: 'buffer',
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };
      const mockPlan = { id: 'plan_1' } as unknown as ProcessingPlan;
      const context = createOperationContext({
        operationId: 'op_1' as import('./id.js').MediaOperationId,
        assetId: 'asset_1' as import('./id.js').MediaAssetId,
      });

      await expect(backend.transcode(mockPayload, mockPlan, context)).rejects.toThrow(
        'WebCodecsDirectBackend has been disposed',
      );
    });
  });

  describe('3. BackendRegistry & BackendSelector', () => {
    it('manages backend registrations correctly', () => {
      const registry = new BackendRegistry();
      const backend = new WebCodecsDirectBackend();

      expect(registry.list().length).toBe(0);
      expect(registry.has(backend.id)).toBe(false);

      registry.register(backend);
      expect(registry.has(backend.id)).toBe(true);
      expect(registry.get(backend.id)).toBe(backend);
      expect(registry.list()).toEqual([backend]);

      expect(registry.unregister(backend.id)).toBe(true);
      expect(registry.has(backend.id)).toBe(false);
      expect(registry.list().length).toBe(0);
    });

    it('deterministically selects compatible backend and generates diagnostic log', async () => {
      const registry = new BackendRegistry();

      // Custom mock backend with positive plan support
      const mockBackend: MediaProcessingBackend = {
        id: 'custom-hardware-backend',
        name: 'Custom Hardware Backend',
        version: '1.0.0',
        queryCapabilities: vi.fn().mockResolvedValue({
          backendId: 'custom-hardware-backend',
          backendName: 'Custom Hardware Backend',
          supportedMediaKinds: ['video'],
          supportedVideoCodecs: ['avc1.42E01E'],
          supportedAudioCodecs: ['mp4a.40.2'],
          supportedImageFormats: [],
          supportedContainers: ['mp4'],
          isHardwareAccelerated: true,
          runsOffMainThread: true,
          supportsZeroCopy: true,
          maxConcurrentOperations: 4,
        }),
        supportsPlan: vi.fn().mockResolvedValue(true),
      };

      registry.register(mockBackend);
      const selector = new DefaultBackendSelector({ registry });

      const plan = { id: 'plan_test' } as unknown as ProcessingPlan;
      const analysis = { mediaType: 'video' } as unknown as import('./analysis.js').MediaAnalysis;
      const runtime = new BrowserMediaRuntime();

      const decision = await selector.selectBackend(plan, analysis, runtime);
      expect(decision).toBeDefined();
      expect(decision?.selectedBackend.id).toBe('custom-hardware-backend');
      expect(decision?.capabilities.isHardwareAccelerated).toBe(true);
      expect(decision?.evaluationLog.length).toBe(1);
      const firstEntry = decision?.evaluationLog[0];
      expect(firstEntry?.isEligible).toBe(true);
    });

    it('returns undefined when no registered backend matches', async () => {
      const registry = new BackendRegistry();
      const mockBackend: MediaProcessingBackend = {
        id: 'incompatible-backend',
        name: 'Incompatible Backend',
        version: '1.0.0',
        queryCapabilities: vi.fn().mockResolvedValue({
          backendId: 'incompatible-backend',
          backendName: 'Incompatible Backend',
          supportedMediaKinds: ['image'],
          supportedVideoCodecs: [],
          supportedAudioCodecs: [],
          supportedImageFormats: ['png'],
          supportedContainers: ['png'],
          isHardwareAccelerated: false,
          runsOffMainThread: false,
          supportsZeroCopy: false,
          maxConcurrentOperations: 1,
        }),
        supportsPlan: vi.fn().mockResolvedValue(false),
      };

      registry.register(mockBackend);
      const selector = new DefaultBackendSelector({ registry });

      const plan = { id: 'plan_test' } as unknown as ProcessingPlan;
      const analysis = { mediaType: 'video' } as unknown as import('./analysis.js').MediaAnalysis;

      const decision = await selector.selectBackend(plan, analysis);
      expect(decision).toBeUndefined();
    });
  });
});
