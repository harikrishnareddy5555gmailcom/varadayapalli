import { describe, expect, it } from 'vitest';
import {
  SelectionEngine,
  SelectionPolicyValidator,
  type SelectionContext,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import {
  PackagingDescriptorBuilder,
  type MediaRepresentation,
} from '../representation/index.js';

describe('VME V2.6: Adaptive Representation Selection Adversarial & Boundary Suite', () => {
  const assetId = createMediaAssetId('asset_adv_26');

  const createMockRep = (
    label: string,
    width: number,
    height: number,
    bitrateBps: number,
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
      codec: 'avc1.640028',
      bitrateBps,
    },
    totalBitrateBps: bitrateBps,
    lifecycleState,
    certificationState,
    qualitySummary: { isIntegrityPreserved: true },
    packaging: PackagingDescriptorBuilder.createStandalone(),
    createdAt: new Date().toISOString(),
  });

  describe('1. Certification Gate Enforcement', () => {
    it('strictly excludes unvalidated, validated-only, and rejected representations', () => {
      const repUnvalidated = createMockRep('1080p_unvalidated', 1920, 1080, 5_000_000, 'CREATED', 'UNVALIDATED');
      const repValidated = createMockRep('720p_validated', 1280, 720, 2_500_000, 'VALIDATING', 'VALIDATED');
      const repRejected = createMockRep('480p_rejected', 854, 480, 1_000_000, 'REJECTED', 'REJECTED');
      const repCertified = createMockRep('360p_certified', 640, 360, 500_000, 'CERTIFIED', 'CERTIFIED');

      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [repUnvalidated, repValidated, repRejected, repCertified],
        throughputEstimate: { estimatedBps: 10_000_000, confidence: 0.9 },
      };

      const decision = engine.evaluate(context);

      // Only the certified 360p representation can be selected
      expect(decision.selectedRepresentation?.canonicalKey).toBe(repCertified.canonicalKey);
      expect(decision.candidates.length).toBe(1);
      expect(decision.evidence.totalCandidateCount).toBe(4);
      expect(decision.evidence.certifiedCandidateCount).toBe(1);
    });

    it('returns NO_SAFE_REPRESENTATION when all provided representations are uncertified', () => {
      const repUnvalidated = createMockRep('1080p_unvalidated', 1920, 1080, 5_000_000, 'CREATED', 'UNVALIDATED');
      const engine = new SelectionEngine();
      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [repUnvalidated],
      };

      const decision = engine.evaluate(context);

      expect(decision.decision).toBe('NO_SAFE_REPRESENTATION');
      expect(decision.selectedRepresentation).toBeUndefined();
      expect(decision.reasonCodes).toContain('CERTIFIED_ONLY');
    });
  });

  describe('2. Malformed / Adversarial Numerical Input Handling', () => {
    it('safely handles NaN, Infinity, and negative throughput estimates without crashing', () => {
      const repCertified = createMockRep('720p', 1280, 720, 2_500_000, 'CERTIFIED');
      const engine = new SelectionEngine();

      const contextNaN: SelectionContext = {
        assetId,
        certifiedRepresentations: [repCertified],
        throughputEstimate: { estimatedBps: NaN, confidence: NaN },
      };
      expect(() => engine.evaluate(contextNaN)).not.toThrow();

      const contextInf: SelectionContext = {
        assetId,
        certifiedRepresentations: [repCertified],
        throughputEstimate: { estimatedBps: Infinity, confidence: Infinity },
      };
      expect(() => engine.evaluate(contextInf)).not.toThrow();

      const contextNeg: SelectionContext = {
        assetId,
        certifiedRepresentations: [repCertified],
        throughputEstimate: { estimatedBps: -5_000_000, confidence: -1.0 },
      };
      expect(() => engine.evaluate(contextNeg)).not.toThrow();
    });

    it('safely handles NaN and negative buffer state values', () => {
      const repCertified = createMockRep('720p', 1280, 720, 2_500_000, 'CERTIFIED');
      const engine = new SelectionEngine();

      const context: SelectionContext = {
        assetId,
        certifiedRepresentations: [repCertified],
        bufferState: { bufferedAheadSeconds: NaN },
      };

      const decision = engine.evaluate(context);
      expect(decision.candidates[0]?.score).toBeGreaterThan(0);
      expect(Number.isFinite(decision.candidates[0]?.score)).toBe(true);
    });
  });

  describe('3. Policy Validation & Rejection', () => {
    it('throws Error on corrupt or invalid policy parameters', () => {
      expect(() =>
        SelectionPolicyValidator.validate({
          mode: 'INVALID_MODE' as any,
          upswitchThroughputMargin: 1.3,
          downswitchThroughputMargin: 0.9,
          minBufferForUpswitchSeconds: 6,
          criticalBufferThresholdSeconds: 1.5,
          minThroughputConfidence: 0.3,
          hysteresisHoldEvaluations: 2,
          preferCurrentOnTie: true,
          qualityWeight: 0.2,
          stabilityWeight: 0.3,
          safetyWeight: 0.5,
        }),
      ).toThrow(/Invalid SelectionPolicy mode/);

      expect(() =>
        SelectionPolicyValidator.validate({
          mode: 'BALANCED',
          upswitchThroughputMargin: NaN,
          downswitchThroughputMargin: 0.9,
          minBufferForUpswitchSeconds: 6,
          criticalBufferThresholdSeconds: 1.5,
          minThroughputConfidence: 0.3,
          hysteresisHoldEvaluations: 2,
          preferCurrentOnTie: true,
          qualityWeight: 0.2,
          stabilityWeight: 0.3,
          safetyWeight: 0.5,
        }),
      ).toThrow(/upswitchThroughputMargin/);

      expect(() =>
        SelectionPolicyValidator.validate({
          mode: 'BALANCED',
          upswitchThroughputMargin: 1.3,
          downswitchThroughputMargin: 0.9,
          minBufferForUpswitchSeconds: 6,
          criticalBufferThresholdSeconds: 1.5,
          minThroughputConfidence: 2.5, // > 1.0 is invalid
          hysteresisHoldEvaluations: 2,
          preferCurrentOnTie: true,
          qualityWeight: 0.2,
          stabilityWeight: 0.3,
          safetyWeight: 0.5,
        }),
      ).toThrow(/minThroughputConfidence/);
    });
  });

  describe('4. Empty and Incompatible Contexts', () => {
    it('handles empty candidates list cleanly', () => {
      const engine = new SelectionEngine();
      const decision = engine.evaluate({
        assetId,
        certifiedRepresentations: [],
      });

      expect(decision.decision).toBe('INSUFFICIENT_EVIDENCE');
      expect(decision.recommendedAction).toBe('WAIT_FOR_EVIDENCE');
    });

    it('rejects invalid context with missing assetId', () => {
      const engine = new SelectionEngine();
      expect(() => engine.evaluate({ assetId: '' as any })).toThrow(/non-empty assetId/);
    });
  });
});
