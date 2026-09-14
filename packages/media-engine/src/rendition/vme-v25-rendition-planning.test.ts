import { describe, expect, it } from 'vitest';
import {
  RenditionPlanner,
  type RenditionPlan,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import {
  PackagingDescriptorBuilder,
  RepresentationCatalog,
  type MediaRepresentation,
} from '../representation/index.js';
import type { MediaAnalysis } from '../analysis.js';

describe('VME V2.5: Rendition Planner Unit Suite', () => {
  const assetId = createMediaAssetId('asset_plan_1');

  const createMockAnalysis = (width: number, height: number, fps = 30, bitrate = 8_000_000): MediaAnalysis => ({
    mediaType: 'video',
    mimeType: 'video/mp4',
    sizeBytes: 50_000_000,
    durationSeconds: 60.0,
    resolution: { width, height },
    frameRate: fps,
    codec: 'avc1.640028',
    container: 'mp4',
    bitrateBps: bitrate,
    analyzedAt: new Date().toISOString(),
  });

  describe('1. Source-Aware Derivation & No-Upscale Policy', () => {
    it('plans 1080p source into standard ladder <= 1080p', () => {
      const plan: RenditionPlan = {
        planId: 'plan_1080p',
        assetId,
        sourceAnalysis: createMockAnalysis(1920, 1080),
        ladderPreset: 'standard_vod',
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);

      expect(targets.length).toBeGreaterThanOrEqual(4);
      expect(targets[0]?.height).toBe(1080);
      expect(targets[0]?.width).toBe(1920);
      expect(targets[1]?.height).toBe(720);
      expect(targets[1]?.width).toBe(1280);
      expect(targets.every((t) => !t.isUpscaling)).toBe(true);
    });

    it('plans 480p source strictly <= 480p without generating fake 1080p or 720p', () => {
      const plan: RenditionPlan = {
        planId: 'plan_480p',
        assetId,
        sourceAnalysis: createMockAnalysis(854, 480, 30, 1_500_000),
        ladderPreset: 'standard_vod',
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);

      expect(targets.some((t) => t.height > 480)).toBe(false);
      expect(targets[0]?.height).toBe(480);
      expect(targets.every((t) => !t.isUpscaling)).toBe(true);
    });

    it('allows upscaling only when explicitly enabled via allowUpscaling: true', () => {
      const plan: RenditionPlan = {
        planId: 'plan_upscale',
        assetId,
        sourceAnalysis: createMockAnalysis(1280, 720),
        requestedTargets: [
          { targetHeight: 1080, label: '1080p Upscaled' },
          { targetHeight: 720, label: '720p Native' },
        ],
        constraints: { allowUpscaling: true },
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);

      expect(targets.length).toBe(2);
      expect(targets[0]?.height).toBe(1080);
      expect(targets[0]?.isUpscaling).toBe(true);
      expect(targets[1]?.height).toBe(720);
      expect(targets[1]?.isUpscaling).toBe(false);
    });
  });

  describe('2. Aspect Ratio Preservation (16:9, 4:3, 1:1, 9:16 portrait, 21:9 ultrawide)', () => {
    it('preserves 4:3 aspect ratio accurately', () => {
      const plan: RenditionPlan = {
        planId: 'plan_4_3',
        assetId,
        sourceAnalysis: createMockAnalysis(1440, 1080), // 4:3 source
        ladderPreset: 'standard_vod',
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);
      const target720 = targets.find((t) => t.height === 720);

      expect(target720).toBeDefined();
      expect(target720!.width).toBe(960); // 720 * (4/3) = 960
    });

    it('preserves 9:16 portrait aspect ratio accurately', () => {
      const plan: RenditionPlan = {
        planId: 'plan_portrait',
        assetId,
        sourceAnalysis: createMockAnalysis(1080, 1920), // 9:16 portrait source
        requestedTargets: [
          { targetHeight: 1280 }, // target height 1280 -> width = 1280 * (9/16) = 720
          { targetHeight: 854 },  // target height 854 -> width = 854 * (9/16) = 480
        ],
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);

      expect(targets[0]?.height).toBe(1280);
      expect(targets[0]?.width).toBe(720);
      expect(targets[1]?.height).toBe(854);
      expect(targets[1]?.width).toBe(480);
    });

    it('preserves 1:1 square aspect ratio', () => {
      const plan: RenditionPlan = {
        planId: 'plan_square',
        assetId,
        sourceAnalysis: createMockAnalysis(1080, 1080), // 1:1 square source
        requestedTargets: [{ targetHeight: 720 }, { targetHeight: 480 }],
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);

      expect(targets[0]?.width).toBe(720);
      expect(targets[0]?.height).toBe(720);
      expect(targets[1]?.width).toBe(480);
      expect(targets[1]?.height).toBe(480);
    });
  });

  describe('3. Deterministic Ordering & Constraint Enforcement', () => {
    it('sorts targets with strict total ordering (height desc, bitrate desc)', () => {
      const plan: RenditionPlan = {
        planId: 'plan_sort',
        assetId,
        sourceAnalysis: createMockAnalysis(1920, 1080),
        requestedTargets: [
          { targetHeight: 480, bitrateBps: 1_000_000 },
          { targetHeight: 1080, bitrateBps: 5_000_000 },
          { targetHeight: 720, bitrateBps: 2_500_000 },
          { targetHeight: 360, bitrateBps: 600_000 },
        ],
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);

      expect(targets[0]?.height).toBe(1080);
      expect(targets[1]?.height).toBe(720);
      expect(targets[2]?.height).toBe(480);
      expect(targets[3]?.height).toBe(360);
    });

    it('enforces maxRenditions, minBitrate, and maxBitrate constraints', () => {
      const plan: RenditionPlan = {
        planId: 'plan_constraints',
        assetId,
        sourceAnalysis: createMockAnalysis(1920, 1080, 30, 10_000_000),
        ladderPreset: 'standard_vod',
        constraints: {
          maxRenditions: 2,
          minBitrateBps: 500_000,
          maxBitrateBps: 4_000_000,
        },
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan);

      expect(targets.length).toBe(2);
      expect(targets[0]?.videoBitrateBps).toBeLessThanOrEqual(4_000_000);
      expect(targets[1]?.videoBitrateBps).toBeGreaterThanOrEqual(500_000);
    });
  });

  describe('4. Catalog Deduplication & Existing Certified Reuse', () => {
    it('detects and marks existing certified representations in catalog', () => {
      const catalog = new RepresentationCatalog();

      const existing1080p: MediaRepresentation = {
        canonicalKey: `${assetId}:rep_1080p:v1`,
        identity: {
          assetId,
          representationId: createRepresentationId('rep_1080p'),
          version: 1,
          label: '1080p',
        },
        mediaType: 'video',
        container: 'mp4',
        video: {
          width: 1920,
          height: 1080,
          frameRate: 30,
          codec: 'avc1.640028',
          bitrateBps: 5_000_000,
        },
        lifecycleState: 'CERTIFIED',
        certificationState: 'CERTIFIED',
        qualitySummary: { isIntegrityPreserved: true },
        packaging: PackagingDescriptorBuilder.createStandalone(),
        createdAt: new Date().toISOString(),
      };

      catalog.register(existing1080p);

      const plan: RenditionPlan = {
        planId: 'plan_dedup',
        assetId,
        sourceAnalysis: createMockAnalysis(1920, 1080),
        requestedTargets: [
          { targetHeight: 1080 },
          { targetHeight: 720 },
        ],
        createdAt: new Date().toISOString(),
      };

      const targets = RenditionPlanner.plan(plan, catalog);

      const target1080 = targets.find((t) => t.height === 1080);
      const target720 = targets.find((t) => t.height === 720);

      expect(target1080?.isAlreadyCertified).toBe(true);
      expect(target1080?.existingRepresentation).toBeDefined();
      expect(target720?.isAlreadyCertified).toBeFalsy();

      catalog.dispose();
    });
  });
});
