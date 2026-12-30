import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';
import {
  AdaptiveCompressionPlanner,
  MediaProfile,
} from '@/services/media/adaptiveCompressionPlanner';
import type {
  MediaEngine,
  MediaAnalysis,
  BrowserCapabilityDetector,
  ProcessOptions,
  OperationOrchestrationResult,
} from '@/features/status/services/StatusCompressionService';

function createDummyFile(size: number, name = 'test-video.mp4'): File {
  const buffer = new ArrayBuffer(Math.min(size, 1024));
  const blob = new Blob([buffer], { type: 'video/mp4' });
  const file = new File([blob], name, { type: 'video/mp4' });
  Object.defineProperty(file, 'size', { value: size, writable: false });
  return file;
}

describe('PHASE 2.0.1 — Production Runtime Wiring & Verification Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Real Source FPS Propagation to Adaptive Planner', () => {
    const fpsCases = [
      { name: '60 FPS', inputFps: 60, expectedPlanFps: 60 },
      { name: '59.94 FPS', inputFps: 59.94, expectedPlanFps: 60 }, // Smooth rounding within tolerance
      { name: '30 FPS', inputFps: 30, expectedPlanFps: 30 },
      { name: '29.97 FPS', inputFps: 29.97, expectedPlanFps: 30 },
      { name: '24 FPS', inputFps: 24, expectedPlanFps: 24 },
      { name: '25 FPS', inputFps: 25, expectedPlanFps: 25 },
    ];

    for (const { name, inputFps } of fpsCases) {
      it(`passes real ${name} from analysis to AdaptiveCompressionPlanner.calculatePlan`, async () => {
        const mockDetector = {
          detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
        } as unknown as BrowserCapabilityDetector;
        StatusCompressionService.setCapabilityDetectorForTest(mockDetector);

        let receivedProfile: MediaProfile | undefined;
        const calculatePlanSpy = vi
          .spyOn(AdaptiveCompressionPlanner, 'calculatePlan')
          .mockImplementation((profile, pass) => {
            receivedProfile = profile;
            return {
              targetWidth: 1920,
              targetHeight: 1080,
              targetFPS: Math.round(profile.sourceFPS ?? 30),
              targetVideoBitrate: 4_500_000,
              targetAudioBitrate: 128_000,
              expectedSizeBytes: 18 * 1024 * 1024,
              minimumAcceptableBitrate: 2_500_000,
              maximumAcceptableBitrate: 5_500_000,
              qualityTier: 'maximum',
              preserveResolution: true,
              preserveFPS: true,
              passNumber: pass,
              reason: 'test_spy',
            };
          });

        const outputBlob = new Blob([new ArrayBuffer(12 * 1024 * 1024)], { type: 'video/mp4' });
        const mockEngine = {
          analyze: vi.fn().mockResolvedValue({
            mediaType: 'video',
            mimeType: 'video/mp4',
            sizeBytes: 90 * 1024 * 1024,
            durationSeconds: 30,
            resolution: { width: 1920, height: 1080 },
            frameRate: inputFps,
            analyzedAt: new Date().toISOString(),
          } as MediaAnalysis),
          process: vi.fn().mockImplementation(async (_src, opts: ProcessOptions) => {
            return {
              processingResult: {
                producedArtifacts: [
                  {
                    id: 'art-fps',
                    role: 'processed',
                    mimeType: 'video/mp4',
                    sizeBytes: 12 * 1024 * 1024,
                    provenance: { assetId: 'asset-fps', createdAt: '', version: 1 },
                    metadata: { blob: outputBlob },
                  },
                ],
              },
            } as unknown as OperationOrchestrationResult;
          }),
          validate: vi.fn().mockResolvedValue({ status: 'VALID' }),
        } as unknown as MediaEngine;

        StatusCompressionService.setEngineForTest(mockEngine);

        const file = createDummyFile(90 * 1024 * 1024, `test-${inputFps}fps.mp4`);
        const result = await StatusCompressionService.compressVideo(file);

        expect(calculatePlanSpy).toHaveBeenCalled();
        expect(receivedProfile).toBeDefined();
        // The planner must see the exact real source frameRate from analysis, NOT 30!
        expect(receivedProfile!.sourceFPS).toBeCloseTo(inputFps, 2);
        expect(result.wasCompressed).toBe(true);
      });
    }
  });

  describe('2. Runtime Distribution & Orientation Symmetry in node_modules dist', () => {
    it('confirms the symmetrical orientation fix is physically present in node_modules dist/index.js', () => {
      const distPath = path.resolve(
        process.cwd(),
        'node_modules',
        '@universal-media-engine',
        'media-engine',
        'dist',
        'index.js'
      );

      expect(fs.existsSync(distPath)).toBe(true);
      const content = fs.readFileSync(distPath, 'utf8');

      // Must contain the symmetrical check
      expect(content).toContain('targetResolution.width > targetResolution.height && maxH > maxW');
    });

    it('confirms the runtime version banner is present in node_modules dist/index.js', () => {
      const distPath = path.resolve(
        process.cwd(),
        'node_modules',
        '@universal-media-engine',
        'media-engine',
        'dist',
        'index.js'
      );

      const content = fs.readFileSync(distPath, 'utf8');
      expect(content).toContain('[VME][RUNTIME][VERSION] 1.0.2-p2-adaptive active_bundle_patched');
    });

    it('verifies symmetrical orientation calculation prevents 720x406 distortion', () => {
      // Direct orientation simulation with 1080x1920 portrait input
      const portraitProfile: MediaProfile = {
        sourceWidth: 1080,
        sourceHeight: 1920,
        durationSeconds: 60,
        originalBytes: 100 * 1024 * 1024,
      };

      const portraitPlan = AdaptiveCompressionPlanner.calculatePlan(portraitProfile);
      expect(portraitPlan.targetWidth).toBe(1080);
      expect(portraitPlan.targetHeight).toBe(1920);
      expect(portraitPlan.targetHeight).toBeGreaterThan(portraitPlan.targetWidth);
      expect(portraitPlan.targetHeight).not.toBe(406);

      // Landscape 1920x1080 input
      const landscapeProfile: MediaProfile = {
        sourceWidth: 1920,
        sourceHeight: 1080,
        durationSeconds: 60,
        originalBytes: 100 * 1024 * 1024,
      };

      const landscapePlan = AdaptiveCompressionPlanner.calculatePlan(landscapeProfile);
      expect(landscapePlan.targetWidth).toBe(1920);
      expect(landscapePlan.targetHeight).toBe(1080);
      expect(landscapePlan.targetWidth).toBeGreaterThan(landscapePlan.targetHeight);
      expect(landscapePlan.targetHeight).not.toBe(406);
    });
  });
});
