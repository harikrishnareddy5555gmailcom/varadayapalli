import { describe, expect, it } from 'vitest';
import {
  SwitchingCoordinator,
  type RepresentationSwitchRequest,
  type SwitchPolicy,
  type SwitchablePlaybackPort,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import {
  PackagingDescriptorBuilder,
  type MediaRepresentation,
} from '../representation/index.js';
import type { RepresentationSelectionDecision } from '../adaptive/index.js';

describe('VME V2.7: Representation Switching Unit Suite', () => {
  const assetId = createMediaAssetId('asset_switch_1');
  const otherAssetId = createMediaAssetId('asset_other_2');

  const createMockRep = (
    label: string,
    width: number,
    height: number,
    bitrateBps: number,
    targetAssetId = assetId,
    lifecycleState: 'CREATED' | 'PROCESSING' | 'VALIDATING' | 'CERTIFIED' | 'REJECTED' | 'DEPRECATED' = 'CERTIFIED',
    certificationState: 'UNVALIDATED' | 'VALIDATED' | 'CERTIFIED' | 'REJECTED' = 'CERTIFIED',
    codec = 'avc1.640028',
  ): MediaRepresentation => ({
    canonicalKey: `${targetAssetId}:rep_${label}:v1`,
    identity: {
      assetId: targetAssetId,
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

  describe('1. Safety Gate Evaluation', () => {
    it('approves and verifies a valid certified same-asset downswitch', async () => {
      const coordinator = new SwitchingCoordinator();

      const request: RepresentationSwitchRequest = {
        requestId: 'req_down_1',
        assetId,
        fromRepresentation: rep1080p,
        toRepresentation: rep720p,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Network throughput decrease',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      };

      const result = await coordinator.executeSwitch(request);

      expect(result.isVerified).toBe(true);
      expect(result.state).toBe('VERIFIED');
      expect(result.targetCanonicalKey).toBe(rep720p.canonicalKey);

      coordinator.dispose();
    });

    it('blocks switch to an uncertified or deprecated representation', async () => {
      const repUncertified = createMockRep('1080p_uncert', 1920, 1080, 6_000_000, assetId, 'CREATED', 'UNVALIDATED');
      const repDeprecated = createMockRep('720p_dep', 1280, 720, 2_500_000, assetId, 'DEPRECATED', 'CERTIFIED');

      const coordinator = new SwitchingCoordinator();

      // 1. Test uncertified target
      const res1 = await coordinator.executeSwitch({
        requestId: 'req_uncert',
        assetId,
        fromRepresentation: rep480p,
        toRepresentation: repUncertified,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Attempted upswitch to uncertified',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });
      expect(res1.isVerified).toBe(false);
      expect(res1.state).toBe('BLOCKED');
      expect(res1.error).toContain('is not CERTIFIED');

      // 2. Test deprecated target
      const res2 = await coordinator.executeSwitch({
        requestId: 'req_dep',
        assetId,
        fromRepresentation: rep480p,
        toRepresentation: repDeprecated,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Attempted switch to deprecated',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });
      expect(res2.isVerified).toBe(false);
      expect(res2.state).toBe('BLOCKED');

      coordinator.dispose();
    });

    it('blocks cross-asset target representations strictly', async () => {
      const crossAssetRep = createMockRep('720p_cross', 1280, 720, 2_500_000, otherAssetId);
      const coordinator = new SwitchingCoordinator();

      const res = await coordinator.executeSwitch({
        requestId: 'req_cross',
        assetId, // Current asset is asset_switch_1, target belongs to asset_other_2
        fromRepresentation: rep480p,
        toRepresentation: crossAssetRep,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Attempted cross-asset switch',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });

      expect(res.isVerified).toBe(false);
      expect(res.state).toBe('BLOCKED');
      expect(res.error).toContain('Target belongs to asset');

      coordinator.dispose();
    });

    it('blocks switch if target is identical to current representation', async () => {
      const coordinator = new SwitchingCoordinator();

      const res = await coordinator.executeSwitch({
        requestId: 'req_same',
        assetId,
        fromRepresentation: rep720p,
        toRepresentation: rep720p,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Redundant switch',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });

      expect(res.isVerified).toBe(false);
      expect(res.state).toBe('BLOCKED');
      expect(res.error).toContain('identical to current');

      coordinator.dispose();
    });

    it('blocks switch if target is incompatible with decoder capabilities', async () => {
      const hevcRep = createMockRep('4K_HEVC', 3840, 2160, 15_000_000, assetId, 'CERTIFIED', 'CERTIFIED', 'hvc1.1.6.L150.B0');
      const coordinator = new SwitchingCoordinator();

      const res = await coordinator.executeSwitch(
        {
          requestId: 'req_hevc',
          assetId,
          fromRepresentation: rep720p,
          toRepresentation: hevcRep,
          trigger: 'ADAPTIVE_SELECTION',
          reason: 'Upswitch to HEVC',
          requestedAt: new Date().toISOString(),
          mode: 'SAFE_RESTART',
        },
        {
          assetId,
          runtimeCapabilities: {
            hasWebCodecs: true,
            hasWebWorkers: true,
            hasOffscreenCanvas: true,
            hasWasm: true,
            hardwareAcceleration: 'full',
            supportedEncoders: ['avc1.640028'],
            supportedDecoders: ['avc1.640028'], // No HEVC
          },
        },
      );

      expect(res.isVerified).toBe(false);
      expect(res.state).toBe('BLOCKED');
      expect(res.error).toContain('incompatible with runtime capabilities');

      coordinator.dispose();
    });
  });

  describe('2. Upswitch Safety & Cooldown Enforcement', () => {
    it('blocks upswitch when buffer ahead or throughput confidence is insufficient', async () => {
      const coordinator = new SwitchingCoordinator();

      // Low buffer upswitch
      const resLowBuffer = await coordinator.executeSwitch(
        {
          requestId: 'req_up_low_buf',
          assetId,
          fromRepresentation: rep720p,
          toRepresentation: rep1080p,
          trigger: 'ADAPTIVE_SELECTION',
          reason: 'Attempted upswitch',
          requestedAt: new Date().toISOString(),
          mode: 'SAFE_RESTART',
        },
        {
          assetId,
          bufferState: { bufferedAheadSeconds: 3.0 }, // 3.0s < 6.0s required
        },
      );
      expect(resLowBuffer.state).toBe('BLOCKED');
      expect(resLowBuffer.error).toContain('buffer ahead');

      // Low confidence upswitch
      const resLowConf = await coordinator.executeSwitch(
        {
          requestId: 'req_up_low_conf',
          assetId,
          fromRepresentation: rep720p,
          toRepresentation: rep1080p,
          trigger: 'ADAPTIVE_SELECTION',
          reason: 'Attempted upswitch',
          requestedAt: new Date().toISOString(),
          mode: 'SAFE_RESTART',
        },
        {
          assetId,
          bufferState: { bufferedAheadSeconds: 10.0 },
          throughputEstimate: { estimatedBps: 20_000_000, confidence: 0.15 }, // 0.15 < 0.30 required
        },
      );
      expect(resLowConf.state).toBe('BLOCKED');
      expect(resLowConf.error).toContain('throughput confidence');

      coordinator.dispose();
    });

    it('enforces execution cooldown between successive switches', async () => {
      const coordinator = new SwitchingCoordinator();

      // Switch 1: Succeeds
      const res1 = await coordinator.executeSwitch({
        requestId: 'req_cooldown_1',
        assetId,
        fromRepresentation: rep1080p,
        toRepresentation: rep720p,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Initial downswitch',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });
      expect(res1.state).toBe('VERIFIED');

      // Switch 2: Immediate follow-up attempt -> BLOCKED by cooldown (3000ms)
      const res2 = await coordinator.executeSwitch({
        requestId: 'req_cooldown_2',
        assetId,
        fromRepresentation: rep720p,
        toRepresentation: rep480p,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Rapid second switch',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });
      expect(res2.state).toBe('BLOCKED');
      expect(res2.error).toContain('Switch cooldown is active');

      coordinator.dispose();
    });
  });

  describe('3. Playback Position Continuity & Adapter Execution', () => {
    it('executes SAFE_RESTART preserving exact playback position via adapter port', async () => {
      let loadedPosition = -1;
      let activeRep: MediaRepresentation | undefined = rep1080p;

      const mockAdapter: SwitchablePlaybackPort = {
        getCurrentTime: () => 42.5,
        isPlaying: () => true,
        loadRepresentation: async (rep, pos) => {
          activeRep = rep;
          loadedPosition = pos ?? 0;
        },
      };

      const coordinator = new SwitchingCoordinator();

      const result = await coordinator.executeSwitch(
        {
          requestId: 'req_restart_1',
          assetId,
          fromRepresentation: rep1080p,
          toRepresentation: rep720p,
          trigger: 'ADAPTIVE_SELECTION',
          reason: 'Smooth downswitch',
          requestedAt: new Date().toISOString(),
          mode: 'SAFE_RESTART',
        },
        { assetId },
        mockAdapter,
      );

      expect(result.isVerified).toBe(true);
      expect(result.state).toBe('VERIFIED');
      expect(loadedPosition).toBe(42.5); // Position captured and restored
      expect(activeRep?.canonicalKey).toBe(rep720p.canonicalKey);

      coordinator.dispose();
    });

    it('returns DEFERRED honestly when SEAMLESS mode is requested but unsupported by adapter', async () => {
      const mockAdapter: SwitchablePlaybackPort = {
        canSwitchSeamlessly: () => false, // Adapter explicitly cannot switch seamlessly
      };

      const policy: SwitchPolicy = {
        cooldownMs: 0,
        minBufferForUpswitchSeconds: 0,
        allowImmediateDownswitchOnCritical: true,
        minConfidenceForUpswitch: 0,
        preferredMode: 'DEFERRED',
        verifyAfterSwitch: true,
        timeoutMs: 5000,
        positionToleranceSeconds: 1.0,
      };

      const coordinator = new SwitchingCoordinator({ defaultPolicy: policy });

      const result = await coordinator.executeSwitch(
        {
          requestId: 'req_seamless_unsupported',
          assetId,
          fromRepresentation: rep720p,
          toRepresentation: rep1080p,
          trigger: 'ADAPTIVE_SELECTION',
          reason: 'Seamless requested',
          requestedAt: new Date().toISOString(),
          mode: 'SEAMLESS',
        },
        { assetId },
        mockAdapter,
      );

      expect(result.isVerified).toBe(false);
      expect(result.state).toBe('DEFERRED');
      expect(result.error).toContain('Seamless representation switching is unsupported');

      coordinator.dispose();
    });
  });

  describe('4. V2.6 Selection Decision Integration', () => {
    it('translates actionable V2.6 decision into verified switch request', async () => {
      const coordinator = new SwitchingCoordinator();

      const decision: RepresentationSelectionDecision = {
        decision: 'SELECT',
        selectedRepresentation: rep720p,
        currentRepresentation: rep1080p,
        recommendedAction: 'SWITCH',
        reason: 'Throughput matches 720p profile',
        reasonCodes: ['THROUGHPUT_SUSTAINABLE', 'BUFFER_HEALTHY'],
        confidence: 0.9,
        candidates: [],
        evidence: {
          throughputBps: 3_000_000,
          throughputConfidence: 0.9,
          bufferAheadSeconds: 10.0,
          totalCandidateCount: 2,
          certifiedCandidateCount: 2,
          compatibleCandidateCount: 2,
          sustainableCandidateCount: 1,
        },
        evaluatedAt: new Date().toISOString(),
      };

      const result = await coordinator.requestSwitchFromDecision(decision, {
        assetId,
        currentRepresentation: rep1080p,
      });

      expect(result.isVerified).toBe(true);
      expect(result.state).toBe('VERIFIED');
      expect(result.targetCanonicalKey).toBe(rep720p.canonicalKey);

      coordinator.dispose();
    });

    it('defers execution when V2.6 decision recommends KEEP_CURRENT', async () => {
      const coordinator = new SwitchingCoordinator();

      const decision: RepresentationSelectionDecision = {
        decision: 'KEEP_CURRENT',
        selectedRepresentation: rep1080p,
        currentRepresentation: rep1080p,
        recommendedAction: 'MAINTAIN',
        reason: 'Current representation remains optimal',
        reasonCodes: ['CURRENT_REPRESENTATION_SAFE'],
        confidence: 0.9,
        candidates: [],
        evidence: {
          throughputBps: 8_000_000,
          throughputConfidence: 0.9,
          bufferAheadSeconds: 15.0,
          totalCandidateCount: 2,
          certifiedCandidateCount: 2,
          compatibleCandidateCount: 2,
          sustainableCandidateCount: 2,
        },
        evaluatedAt: new Date().toISOString(),
      };

      const result = await coordinator.requestSwitchFromDecision(decision, {
        assetId,
        currentRepresentation: rep1080p,
      });

      expect(result.isVerified).toBe(false);
      expect(result.state).toBe('DEFERRED');

      coordinator.dispose();
    });
  });
});
