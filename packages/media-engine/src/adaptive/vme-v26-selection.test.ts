import { describe, expect, it } from 'vitest';
import {
  SelectionEngine,
  type SelectionContext,
  type SelectionPolicy,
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

describe('VME V2.6: Adaptive Representation Selection Unit Suite', () => {
  const assetId = createMediaAssetId('asset_sel_1');

  const createMockRep = (
    label: string,
    width: number,
    height: number,
    bitrateBps: number,
    codec = 'avc1.640028',
    lifecycleState: 'CREATED' | 'PROCESSING' | 'VALIDATING' | 'CERTIFIED' | 'REJECTED' | 'DEPRECATED' = 'CERTIFIED',
    certificationState: 'UNVALIDATED' | 'VALIDATED' | 'CERTIFIED' | 'REJECTED' = 'CERTIFIED',
  ): MediaRepresentation => ({
    canonicalKey: `${assetId}:rep_${label}:v1`,
    identity: {
      assetId,
      representationId: createRepresentationId(`rep_${label}`),
      version: 1,
      label,
    },
    mediaType: 'video',
    container: 'mp4',
    video: {
      width,
      height,
      frameRate: 30,
      codec,
      bitrateBps,
    },
    audio: {
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      channels: 2,
      bitrateBps: 128000,
    },
    totalBitrateBps: bitrateBps + 128000,
    lifecycleState,
    certificationState,
    qualitySummary: { isIntegrityPreserved: true },
    packaging: PackagingDescriptorBuilder.createStandalone(),
    createdAt: new Date().toISOString(),
  });

  const rep1080p = createMockRep('1080p', 1920, 1080, 6_000_000);
  const rep720p = createMockRep('720p', 1280, 720, 2_500_000);
  const rep480p = createMockRep('480p', 854, 480, 1_000_000);
  const rep360p = createMockRep('360p', 640, 360, 500_000);

  describe('1. Single & Multiple Certified Representation Selection', () => {
    it('selects the single available certified representation on startup', () => {
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep720p],
      };

      const decision = engine.evaluate(context);

      expect(decision.decision).toBe('SELECT');
      expect(decision.selectedRepresentation?.canonicalKey).toBe(rep720p.canonicalKey);
      expect(decision.recommendedAction).toBe('SWITCH');
      expect(decision.candidates.length).toBe(1);
    });

    it('selects highest sustainable representation in strong network conditions', () => {
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep1080p, rep720p, rep480p, rep360p],
        throughputEstimate: { estimatedBps: 12_000_000, confidence: 0.9 }, // 12 Mbps >> 6.128 Mbps
        bufferState: { bufferedAheadSeconds: 12.0 },
      };

      const decision = engine.evaluate(context);

      expect(decision.decision).toBe('SELECT');
      expect(decision.selectedRepresentation?.canonicalKey).toBe(rep1080p.canonicalKey);
      expect(decision.reasonCodes).toContain('THROUGHPUT_SUSTAINABLE');
      expect(decision.reasonCodes).toContain('BUFFER_HEALTHY');
    });

    it('selects lower sustainable representation in weak network conditions', () => {
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep1080p, rep720p, rep480p, rep360p],
        throughputEstimate: { estimatedBps: 1_800_000, confidence: 0.8 }, // 1.8 Mbps -> 480p (1.128 Mbps) is sustainable, 720p (2.628 Mbps) is not
        bufferState: { bufferedAheadSeconds: 5.0 },
      };

      const decision = engine.evaluate(context);

      expect(decision.decision).toBe('SELECT');
      expect(decision.selectedRepresentation?.canonicalKey).toBe(rep480p.canonicalKey);
    });
  });

  describe('2. Decoder Compatibility Filtering', () => {
    it('excludes unsupported codec representation even if high bitrate/resolution is possible', () => {
      const unsupportedRep = createMockRep('4K_HEVC', 3840, 2160, 15_000_000, 'hvc1.1.6.L150.B0');
      const engine = new SelectionEngine();

      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [unsupportedRep, rep1080p],
        runtimeCapabilities: {
          hasWebCodecs: true,
          hasWebWorkers: true,
          hasOffscreenCanvas: true,
          hasWasm: true,
          hardwareAcceleration: 'full',
          supportedEncoders: ['avc1.640028'],
          supportedDecoders: ['avc1.640028'], // No HEVC support
        },
        throughputEstimate: { estimatedBps: 50_000_000, confidence: 0.9 },
      };

      const decision = engine.evaluate(context);

      expect(decision.selectedRepresentation?.canonicalKey).toBe(rep1080p.canonicalKey);

      const candidateHevc = decision.candidates.find((c) => c.representation.canonicalKey === unsupportedRep.canonicalKey);
      expect(candidateHevc?.compatibility.isCompatible).toBe(false);
      expect(candidateHevc?.score).toBe(0);
    });
  });

  describe('3. Buffer Safety & Critical Buffer Downswitch', () => {
    it('triggers immediate fallback to lowest safe representation on critical buffer', () => {
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep1080p, rep720p, rep480p],
        currentRepresentation: rep1080p,
        bufferState: { bufferedAheadSeconds: 0.8, isBufferCritical: true }, // Critical buffer < 1.5s
        throughputEstimate: { estimatedBps: 8_000_000, confidence: 0.7 },
      };

      const decision = engine.evaluate(context);

      expect(decision.decision).toBe('SELECT');
      expect(decision.recommendedAction).toBe('FALLBACK_LOWEST');
      expect(decision.selectedRepresentation?.canonicalKey).toBe(rep480p.canonicalKey);
      expect(decision.reasonCodes).toContain('BUFFER_CRITICAL');
    });

    it('blocks upswitch when buffer ahead is low (< minBufferForUpswitchSeconds)', () => {
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep1080p, rep720p, rep480p],
        currentRepresentation: rep720p,
        bufferState: { bufferedAheadSeconds: 3.0 }, // Low buffer (< 6.0s required for upswitch)
        throughputEstimate: { estimatedBps: 20_000_000, confidence: 0.9 }, // Huge network spike
      };

      const decision = engine.evaluate(context);

      // Must KEEP_CURRENT because buffer is insufficient for upswitch
      expect(decision.decision).toBe('KEEP_CURRENT');
      expect(decision.selectedRepresentation?.canonicalKey).toBe(rep720p.canonicalKey);
      expect(decision.recommendedAction).toBe('MAINTAIN');
      expect(decision.reasonCodes).toContain('UPSWITCH_BUFFER_INSUFFICIENT');
    });
  });

  describe('4. QoS Integration & Root Cause Isolation', () => {
    it('penalizes high bitrates when QoS signals network limitation or buffer starvation', () => {
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep1080p, rep720p, rep480p],
        currentRepresentation: rep1080p,
        playbackQoS: {
          score: 45,
          classification: 'DEGRADED',
          rootCauses: ['BUFFER_STARVATION', 'NETWORK_LIMITATION'],
        },
        bufferState: { bufferedAheadSeconds: 2.0 },
      };

      const decision = engine.evaluate(context);

      expect(decision.decision).toBe('SELECT');
      expect(decision.selectedRepresentation?.canonicalKey).not.toBe(rep1080p.canonicalKey);
      expect(decision.reasonCodes).toContain('QOS_DEGRADED');
      expect(decision.reasonCodes).toContain('NETWORK_LIMITATION');
    });

    it('does NOT degrade media selection when QoS issue is strictly environment limitation', () => {
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep1080p, rep720p],
        currentRepresentation: rep1080p,
        playbackQoS: {
          score: 55,
          classification: 'DEGRADED',
          rootCauses: ['ENVIRONMENT_LIMITATION'], // E.g. background tab or compositor throttle
        },
        throughputEstimate: { estimatedBps: 15_000_000, confidence: 0.9 },
        bufferState: { bufferedAheadSeconds: 15.0 },
      };

      const decision = engine.evaluate(context);

      // Remains on 1080p because environment limitation does not penalize media
      expect(decision.decision).toBe('KEEP_CURRENT');
      expect(decision.selectedRepresentation?.canonicalKey).toBe(rep1080p.canonicalKey);
    });
  });

  describe('5. Hysteresis & Oscillation Damping', () => {
    it('holds upswitch recommendation until required consecutive hold evaluations pass', () => {
      const customPolicy: SelectionPolicy = {
        mode: 'BALANCED',
        upswitchThroughputMargin: 1.30,
        downswitchThroughputMargin: 0.90,
        minBufferForUpswitchSeconds: 6.0,
        criticalBufferThresholdSeconds: 1.5,
        minThroughputConfidence: 0.30,
        hysteresisHoldEvaluations: 2, // Requires 2 consecutive cycles
        preferCurrentOnTie: true,
        qualityWeight: 0.20,
        stabilityWeight: 0.30,
        safetyWeight: 0.50,
      };

      const engine = new SelectionEngine({ defaultPolicy: customPolicy });
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [rep1080p, rep720p],
        currentRepresentation: rep720p,
        throughputEstimate: { estimatedBps: 15_000_000, confidence: 0.8 },
        bufferState: { bufferedAheadSeconds: 10.0 },
      };

      let heldFired = false;
      engine.on('selectionheld', () => (heldFired = true));

      // Evaluation 1: Held by hysteresis (1/2)
      const decision1 = engine.evaluate(context);
      expect(decision1.decision).toBe('KEEP_CURRENT');
      expect(decision1.selectedRepresentation?.canonicalKey).toBe(rep720p.canonicalKey);
      expect(decision1.reasonCodes).toContain('HYSTERESIS_ACTIVE');
      expect(heldFired).toBe(true);

      // Evaluation 2: Confirmed upswitch (2/2)
      const decision2 = engine.evaluate(context);
      expect(decision2.decision).toBe('SELECT');
      expect(decision2.selectedRepresentation?.canonicalKey).toBe(rep1080p.canonicalKey);
      expect(decision2.recommendedAction).toBe('SWITCH');
    });
  });

  describe('6. Full Event Sequence & Catalog Integration', () => {
    it('consumes RepresentationCatalog directly and emits selection events', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep1080p);
      catalog.register(rep720p);
      catalog.register(rep480p);

      const engine = new SelectionEngine();
      const events: string[] = [];

      engine.on('selectionevaluated', () => events.push('selectionevaluated'));
      engine.on('selectionchanged', () => events.push('selectionchanged'));

      const context: SelectionContext = {
        assetId,
        catalog,
        currentRepresentation: rep720p,
        throughputEstimate: { estimatedBps: 100_000, confidence: 0.9 }, // Severe drop -> downswitch
        bufferState: { bufferedAheadSeconds: 1.0, isBufferCritical: true },
      };

      const decision = engine.evaluate(context);

      expect(decision.decision).toBe('SELECT');
      expect(events).toContain('selectionevaluated');

      catalog.dispose();
    });
  });
});
