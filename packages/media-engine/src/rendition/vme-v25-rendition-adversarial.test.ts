import { describe, expect, it } from 'vitest';
import {
  RenditionOrchestrator,
  RenditionPlanner,
  type RenditionPlan,
  type RenditionProcessorPort,
} from './index.js';
import { createMediaAssetId } from '../id.js';
import { RepresentationCatalog } from '../representation/index.js';
import type { MediaAnalysis } from '../analysis.js';

describe('VME V2.5: Rendition Subsystem Adversarial & Boundary Suite', () => {
  const assetId = createMediaAssetId('asset_adv_25');

  const createMockAnalysis = (width = 1920, height = 1080): MediaAnalysis => ({
    mediaType: 'video',
    mimeType: 'video/mp4',
    sizeBytes: 80_000_000,
    durationSeconds: 60.0,
    resolution: { width, height },
    frameRate: 30,
    codec: 'avc1.640028',
    container: 'mp4',
    bitrateBps: 8_000_000,
    analyzedAt: new Date().toISOString(),
  });

  it('rejects invalid plan with missing planId or assetId', () => {
    expect(() =>
      RenditionPlanner.plan({
        planId: '',
        assetId,
        createdAt: new Date().toISOString(),
      }),
    ).toThrow(/non-empty planId/);

    expect(() =>
      RenditionPlanner.plan({
        planId: 'p1',
        assetId: '' as any,
        createdAt: new Date().toISOString(),
      }),
    ).toThrow(/non-empty assetId/);
  });

  it('ignores NaN and negative target heights in requested specs', () => {
    const plan: RenditionPlan = {
      planId: 'plan_nan_height',
      assetId,
      sourceAnalysis: createMockAnalysis(),
      requestedTargets: [
        { targetHeight: NaN },
        { targetHeight: -720 },
        { targetHeight: 0 },
        { targetHeight: 480 },
      ],
      createdAt: new Date().toISOString(),
    };

    const targets = RenditionPlanner.plan(plan);
    expect(targets.length).toBe(1);
    expect(targets[0]?.height).toBe(480);
  });

  it('deduplicates identical heights specified multiple times in same plan', () => {
    const plan: RenditionPlan = {
      planId: 'plan_dup_targets',
      assetId,
      sourceAnalysis: createMockAnalysis(),
      requestedTargets: [
        { targetHeight: 720, label: '720p A' },
        { targetHeight: 720, label: '720p B' },
        { targetHeight: 720, label: '720p C' },
        { targetHeight: 480 },
      ],
      createdAt: new Date().toISOString(),
    };

    const targets = RenditionPlanner.plan(plan);
    expect(targets.length).toBe(2);
    expect(targets[0]?.height).toBe(720);
    expect(targets[1]?.height).toBe(480);
  });

  it('bounds large requested target lists by maxRenditions limit', () => {
    const plan: RenditionPlan = {
      planId: 'plan_large_ladder',
      assetId,
      sourceAnalysis: createMockAnalysis(3840, 2160),
      requestedTargets: Array.from({ length: 20 }, (_, i) => ({
        targetHeight: (i + 1) * 100,
      })),
      constraints: { maxRenditions: 4 },
      createdAt: new Date().toISOString(),
    };

    const targets = RenditionPlanner.plan(plan);
    expect(targets.length).toBe(4);
  });

  it('returns FAILED result when derived target set is completely empty', async () => {
    const orchestrator = new RenditionOrchestrator();

    const plan: RenditionPlan = {
      planId: 'plan_empty',
      assetId,
      sourceAnalysis: createMockAnalysis(640, 360),
      requestedTargets: [
        { targetHeight: 1080 }, // Cannot upscale without allowUpscaling
      ],
      constraints: { allowUpscaling: false },
      createdAt: new Date().toISOString(),
    };

    const result = await orchestrator.execute(plan);

    expect(result.overallStatus).toBe('FAILED');
    expect(result.renditions.length).toBe(0);
    expect(result.errors.length).toBeGreaterThan(0);

    orchestrator.catalog.dispose();
  });

  it('handles uncertified output without registering it as certified representation', async () => {
    const uncertifiedProcessor: RenditionProcessorPort = {
      async processRendition(target) {
        return {
          artifact: {
            id: `art_${target.height}p` as any,
            role: 'rendition',
            mimeType: 'video/mp4',
            sizeBytes: 1000,
            provenance: { assetId, createdAt: new Date().toISOString(), version: 1 },
          },
          isCertified: false, // Validation failed
        };
      },
    };

    const orchestrator = new RenditionOrchestrator({ processor: uncertifiedProcessor });

    const plan: RenditionPlan = {
      planId: 'plan_uncertified',
      assetId,
      sourceAnalysis: createMockAnalysis(),
      requestedTargets: [{ targetHeight: 720 }],
      createdAt: new Date().toISOString(),
    };

    const result = await orchestrator.execute(plan);

    expect(result.overallStatus).toBe('FAILED');
    expect(result.certifiedRepresentations.length).toBe(0);
    expect(orchestrator.catalog.getCertified(assetId).length).toBe(0);

    orchestrator.catalog.dispose();
  });

  it('handles catalog capacity overflow during multi-rendition execution', async () => {
    const limitedCatalog = new RepresentationCatalog({ maxCapacity: 1 });
    const orchestrator = new RenditionOrchestrator({ catalog: limitedCatalog });

    const plan: RenditionPlan = {
      planId: 'plan_overflow',
      assetId,
      sourceAnalysis: createMockAnalysis(),
      requestedTargets: [
        { targetHeight: 1080 },
        { targetHeight: 720 }, // Second one will overflow catalog of capacity 1
      ],
      executionPolicy: { mode: 'SEQUENTIAL' },
      createdAt: new Date().toISOString(),
    };

    const result = await orchestrator.execute(plan);

    expect(result.overallStatus).toBe('PARTIAL_SUCCESS');
    expect(result.certifiedRepresentations.length).toBe(1);
    expect(result.renditions[1]?.status).toBe('FAILED');
    expect(result.renditions[1]?.error).toMatch(/capacity limit reached/);

    limitedCatalog.dispose();
  });
});
