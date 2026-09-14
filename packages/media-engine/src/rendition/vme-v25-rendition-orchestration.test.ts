import { describe, expect, it } from 'vitest';
import {
  RenditionOrchestrator,
  type RenditionPlan,
  type RenditionProcessorPort,
  type RenditionTarget,
} from './index.js';
import {
  createMediaArtifactId,
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import {
  PackagingDescriptorBuilder,
  RepresentationCatalog,
  type MediaRepresentation,
} from '../representation/index.js';
import type { MediaAnalysis } from '../analysis.js';

describe('VME V2.5: Rendition Orchestrator Unit Suite', () => {
  const assetId = createMediaAssetId('asset_orch_1');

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

  describe('1. Sequential & Bounded Parallel Execution', () => {
    it('executes rendition plan sequentially when configured', async () => {
      const orchestrator = new RenditionOrchestrator();

      const plan: RenditionPlan = {
        planId: 'plan_seq',
        assetId,
        sourceAnalysis: createMockAnalysis(),
        requestedTargets: [
          { targetHeight: 1080 },
          { targetHeight: 720 },
        ],
        executionPolicy: { mode: 'SEQUENTIAL' },
        createdAt: new Date().toISOString(),
      };

      const result = await orchestrator.execute(plan);

      expect(result.overallStatus).toBe('SUCCESS');
      expect(result.renditions.length).toBe(2);
      expect(result.certifiedRepresentations.length).toBe(2);
      expect(orchestrator.maxObservedConcurrency).toBe(1);

      orchestrator.catalog.dispose();
    });

    it('executes with bounded concurrency without exceeding limit (maxConcurrency: 2)', async () => {
      const orchestrator = new RenditionOrchestrator();

      const plan: RenditionPlan = {
        planId: 'plan_bounded',
        assetId,
        sourceAnalysis: createMockAnalysis(),
        requestedTargets: [
          { targetHeight: 1080 },
          { targetHeight: 720 },
          { targetHeight: 480 },
          { targetHeight: 360 },
        ],
        executionPolicy: { mode: 'BOUNDED_PARALLEL', maxConcurrency: 2 },
        createdAt: new Date().toISOString(),
      };

      const result = await orchestrator.execute(plan);

      expect(result.overallStatus).toBe('SUCCESS');
      expect(result.renditions.length).toBe(4);
      expect(orchestrator.maxObservedConcurrency).toBeLessThanOrEqual(2);

      orchestrator.catalog.dispose();
    });
  });

  describe('2. Partial Success & Independent Failure Isolation', () => {
    it('handles partial failure gracefully without invalidating successful sibling renditions', async () => {
      // Mock processor failing for 1080p but succeeding for 720p and 480p
      const mockProcessor: RenditionProcessorPort = {
        async processRendition(target: RenditionTarget) {
          if (target.height === 1080) {
            throw new Error('Encoder allocation failure for 1080p rendition');
          }
          return {
            artifact: {
              id: createMediaArtifactId(`art_${target.height}p`),
              role: 'rendition',
              mimeType: 'video/mp4',
              sizeBytes: 10_000_000,
              provenance: { assetId, createdAt: new Date().toISOString(), version: 1 },
            },
            isCertified: true,
            certificate: {
              version: '1.0.0',
              certificateId: `cert_${target.height}p`,
              operationId: `op_${target.height}p`,
              issuedAt: new Date().toISOString(),
              evidenceLevel: 'REAL_PHYSICAL_PROVEN',
              sourceSummary: { name: 'src.mp4', byteSize: 80_000_000, durationSeconds: 60 },
              outputSummary: { byteSize: 10_000_000, durationSeconds: 60, compressionPercentage: 50, resolution: { width: target.width, height: target.height }, codec: target.codec },
              frameIntegrityCheck: { sourceDecoded: 300, encoded: 300, muxed: 300, unexplainedDelta: 0, passed: true },
              avSyncCheck: { durationDeltaMs: 0, operationalBand: 'OPTIMAL', approvedHardLimitMs: 50, passed: true },
              performanceSummary: { engineTranscodeDurationMs: 100, engineThroughputFps: 60, certificationDurationMs: 20 },
              diagnostics: [],
              overallEvidenceStatus: 'CERTIFIED_EVIDENCE_GATHERED',
            },
          };
        },
      };

      const orchestrator = new RenditionOrchestrator({ processor: mockProcessor });

      const plan: RenditionPlan = {
        planId: 'plan_partial',
        assetId,
        sourceAnalysis: createMockAnalysis(),
        requestedTargets: [
          { targetHeight: 1080 },
          { targetHeight: 720 },
          { targetHeight: 480 },
        ],
        createdAt: new Date().toISOString(),
      };

      const result = await orchestrator.execute(plan);

      expect(result.overallStatus).toBe('PARTIAL_SUCCESS');
      expect(result.renditions.length).toBe(3);

      const item1080 = result.renditions.find((r) => r.target.height === 1080);
      const item720 = result.renditions.find((r) => r.target.height === 720);
      const item480 = result.renditions.find((r) => r.target.height === 480);

      expect(item1080?.status).toBe('FAILED');
      expect(item720?.status).toBe('CERTIFIED');
      expect(item480?.status).toBe('CERTIFIED');
      expect(result.certifiedRepresentations.length).toBe(2);

      // Verify catalog only contains certified ones
      expect(orchestrator.catalog.getCertified(assetId).length).toBe(2);

      orchestrator.catalog.dispose();
    });

    it('returns FAILED when all renditions fail', async () => {
      const failingProcessor: RenditionProcessorPort = {
        async processRendition() {
          throw new Error('Fatal device error');
        },
      };

      const orchestrator = new RenditionOrchestrator({ processor: failingProcessor });

      const plan: RenditionPlan = {
        planId: 'plan_total_fail',
        assetId,
        sourceAnalysis: createMockAnalysis(),
        requestedTargets: [{ targetHeight: 720 }],
        createdAt: new Date().toISOString(),
      };

      const result = await orchestrator.execute(plan);

      expect(result.overallStatus).toBe('FAILED');
      expect(result.certifiedRepresentations.length).toBe(0);
      expect(orchestrator.catalog.size).toBe(0);

      orchestrator.catalog.dispose();
    });
  });

  describe('3. Cancellation Lifecycle', () => {
    it('supports cooperative cancellation during orchestration', async () => {
      const slowProcessor: RenditionProcessorPort = {
        async processRendition(_target, _source, context) {
          if (context.isCancelled()) {
            throw new Error('Cancelled');
          }
          await new Promise((resolve) => setTimeout(resolve, 50));
          return {
            artifact: {
              id: createMediaArtifactId('art_slow'),
              role: 'rendition',
              mimeType: 'video/mp4',
              sizeBytes: 1000,
              provenance: { assetId, createdAt: new Date().toISOString(), version: 1 },
            },
            isCertified: true,
          };
        },
      };

      const orchestrator = new RenditionOrchestrator({ processor: slowProcessor });

      const plan: RenditionPlan = {
        planId: 'plan_cancel',
        assetId,
        sourceAnalysis: createMockAnalysis(),
        requestedTargets: [
          { targetHeight: 1080 },
          { targetHeight: 720 },
          { targetHeight: 480 },
        ],
        executionPolicy: { mode: 'SEQUENTIAL' },
        createdAt: new Date().toISOString(),
      };

      let cancelledEventFired = false;
      orchestrator.on('cancelled', () => (cancelledEventFired = true));

      const execPromise = orchestrator.execute(plan);
      // Cancel after brief moment
      setTimeout(() => orchestrator.cancel('User stopped workflow'), 10);

      const result = await execPromise;

      expect(result.overallStatus).toBe('CANCELLED');
      expect(cancelledEventFired).toBe(true);

      // Calling cancel again must be idempotent and safe
      expect(() => orchestrator.cancel()).not.toThrow();

      orchestrator.catalog.dispose();
    });
  });

  describe('4. Existing Certified Rendition Reuse', () => {
    it('skips regeneration and reuses existing certified representations', async () => {
      const catalog = new RepresentationCatalog();

      const existing720p: MediaRepresentation = {
        canonicalKey: `${assetId}:rep_720p:v1`,
        identity: {
          assetId,
          representationId: createRepresentationId('rep_720p'),
          version: 1,
          label: '720p',
        },
        mediaType: 'video',
        container: 'mp4',
        video: {
          width: 1280,
          height: 720,
          frameRate: 30,
          codec: 'avc1.640028',
          bitrateBps: 2_500_000,
        },
        lifecycleState: 'CERTIFIED',
        certificationState: 'CERTIFIED',
        qualitySummary: { isIntegrityPreserved: true },
        packaging: PackagingDescriptorBuilder.createStandalone(),
        createdAt: new Date().toISOString(),
      };

      catalog.register(existing720p);

      let processedCount = 0;
      const countingProcessor: RenditionProcessorPort = {
        async processRendition(target) {
          processedCount++;
          return {
            artifact: {
              id: createMediaArtifactId(`art_${target.height}p`),
              role: 'rendition',
              mimeType: 'video/mp4',
              sizeBytes: 1000,
              provenance: { assetId, createdAt: new Date().toISOString(), version: 1 },
            },
            isCertified: true,
          };
        },
      };

      const orchestrator = new RenditionOrchestrator({ catalog, processor: countingProcessor });

      const plan: RenditionPlan = {
        planId: 'plan_reuse',
        assetId,
        sourceAnalysis: createMockAnalysis(),
        requestedTargets: [
          { targetHeight: 720 },  // already in catalog
          { targetHeight: 480 },  // needs generation
        ],
        createdAt: new Date().toISOString(),
      };

      let skippedEventFired = false;
      orchestrator.on('renditionskipped', () => (skippedEventFired = true));

      const result = await orchestrator.execute(plan);

      expect(result.overallStatus).toBe('SUCCESS');
      expect(processedCount).toBe(1); // Only 480p was processed
      expect(skippedEventFired).toBe(true);
      expect(result.certifiedRepresentations.length).toBe(2);

      catalog.dispose();
    });
  });

  describe('5. Full Event Map Lifecycle', () => {
    it('emits typed lifecycle events in deterministic order', async () => {
      const orchestrator = new RenditionOrchestrator();

      const events: string[] = [];
      orchestrator.on('plancreated', () => events.push('plancreated'));
      orchestrator.on('renditionqueued', () => events.push('renditionqueued'));
      orchestrator.on('renditionstarted', () => events.push('renditionstarted'));
      orchestrator.on('renditionvalidated', () => events.push('renditionvalidated'));
      orchestrator.on('renditioncertified', () => events.push('renditioncertified'));
      orchestrator.on('completed', () => events.push('completed'));

      const plan: RenditionPlan = {
        planId: 'plan_events',
        assetId,
        sourceAnalysis: createMockAnalysis(),
        requestedTargets: [{ targetHeight: 720 }],
        createdAt: new Date().toISOString(),
      };

      await orchestrator.execute(plan);

      expect(events).toEqual([
        'plancreated',
        'renditionqueued',
        'renditionstarted',
        'renditionvalidated',
        'renditioncertified',
        'completed',
      ]);

      orchestrator.catalog.dispose();
    });
  });
});
