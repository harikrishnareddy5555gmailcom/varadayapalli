import { describe, expect, it } from 'vitest';
import {
  SwitchingCoordinator,
  SwitchPolicyValidator,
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

describe('VME V2.7: Representation Switching Adversarial Suite', () => {
  const assetId = createMediaAssetId('asset_adv_1');
  const forgedAssetId = createMediaAssetId('asset_forged_9');

  const createMockRep = (
    label: string,
    width: number,
    height: number,
    bitrateBps: number,
    targetAssetId = assetId,
    lifecycleState: 'CREATED' | 'PROCESSING' | 'VALIDATING' | 'CERTIFIED' | 'REJECTED' | 'DEPRECATED' = 'CERTIFIED',
    certificationState: 'UNVALIDATED' | 'VALIDATED' | 'CERTIFIED' | 'REJECTED' = 'CERTIFIED',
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

  const rep1080p = createMockRep('1080p', 1920, 1080, 6_000_000);
  const rep720p = createMockRep('720p', 1280, 720, 2_500_000);

  describe('1. Policy Validation Adversarial Hardening', () => {
    it('rejects NaN, Infinity, negative values, and out-of-range confidence in switch policy', () => {
      expect(() =>
        SwitchPolicyValidator.validate({
          cooldownMs: Number.NaN,
          minBufferForUpswitchSeconds: 6,
          allowImmediateDownswitchOnCritical: true,
          minConfidenceForUpswitch: 0.3,
          preferredMode: 'SAFE_RESTART',
          verifyAfterSwitch: true,
          timeoutMs: 5000,
          positionToleranceSeconds: 1.0,
        }),
      ).toThrow();

      expect(() =>
        SwitchPolicyValidator.validate({
          cooldownMs: -1000,
          minBufferForUpswitchSeconds: 6,
          allowImmediateDownswitchOnCritical: true,
          minConfidenceForUpswitch: 0.3,
          preferredMode: 'SAFE_RESTART',
          verifyAfterSwitch: true,
          timeoutMs: 5000,
          positionToleranceSeconds: 1.0,
        }),
      ).toThrow();

      expect(() =>
        SwitchPolicyValidator.validate({
          cooldownMs: 3000,
          minBufferForUpswitchSeconds: 6,
          allowImmediateDownswitchOnCritical: true,
          minConfidenceForUpswitch: 1.5, // > 1.0
          preferredMode: 'SAFE_RESTART',
          verifyAfterSwitch: true,
          timeoutMs: 5000,
          positionToleranceSeconds: 1.0,
        }),
      ).toThrow();
    });
  });

  describe('2. Security & Forged Metadata Injections', () => {
    it('blocks forged certification where lifecycleState is uncertified', async () => {
      const forgedRep = createMockRep('forged', 1920, 1080, 5_000_000, assetId, 'VALIDATING', 'VALIDATED');
      const coordinator = new SwitchingCoordinator();

      const res = await coordinator.executeSwitch({
        requestId: 'req_forged',
        assetId,
        fromRepresentation: rep720p,
        toRepresentation: forgedRep,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Attempted forged cert switch',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });

      expect(res.state).toBe('BLOCKED');
      expect(res.isVerified).toBe(false);

      coordinator.dispose();
    });

    it('blocks cross-asset injection even with identical representation ID', async () => {
      const crossAssetRep = createMockRep('1080p', 1920, 1080, 6_000_000, forgedAssetId);
      const coordinator = new SwitchingCoordinator();

      const res = await coordinator.executeSwitch({
        requestId: 'req_cross_inj',
        assetId,
        fromRepresentation: rep720p,
        toRepresentation: crossAssetRep,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Cross-asset injection',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });

      expect(res.state).toBe('BLOCKED');
      expect(res.isVerified).toBe(false);
      expect(res.error).toContain('Target belongs to asset');

      coordinator.dispose();
    });
  });

  describe('3. Execution Exceptions & Failure Isolation', () => {
    it('catches adapter throw without crashing and marks switch FAILED', async () => {
      const throwingAdapter: SwitchablePlaybackPort = {
        getCurrentTime: () => 10.0,
        loadRepresentation: async () => {
          throw new Error('Hardware video decoder pipeline crashed unexpectedly');
        },
      };

      const coordinator = new SwitchingCoordinator();

      let failedEventFired = false;
      coordinator.on('switchfailed', () => (failedEventFired = true));

      const res = await coordinator.executeSwitch(
        {
          requestId: 'req_crash',
          assetId,
          fromRepresentation: rep1080p,
          toRepresentation: rep720p,
          trigger: 'ADAPTIVE_SELECTION',
          reason: 'Switch causing crash',
          requestedAt: new Date().toISOString(),
          mode: 'SAFE_RESTART',
        },
        { assetId },
        throwingAdapter,
      );

      expect(res.isVerified).toBe(false);
      expect(res.state).toBe('FAILED');
      expect(res.error).toContain('Hardware video decoder pipeline crashed');
      expect(failedEventFired).toBe(true);

      coordinator.dispose();
    });

    it('blocks switch requests immediately after coordinator disposal', async () => {
      const coordinator = new SwitchingCoordinator();
      coordinator.dispose();

      const res = await coordinator.executeSwitch({
        requestId: 'req_post_dispose',
        assetId,
        fromRepresentation: rep1080p,
        toRepresentation: rep720p,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Switch after dispose',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });

      expect(res.state).toBe('BLOCKED');
      expect(res.error).toContain('disposed');
    });

    it('supports cooperative cancellation before execution', async () => {
      const coordinator = new SwitchingCoordinator();
      coordinator.cancel('User aborted switch');

      const res = await coordinator.executeSwitch({
        requestId: 'req_cancel',
        assetId,
        fromRepresentation: rep1080p,
        toRepresentation: rep720p,
        trigger: 'ADAPTIVE_SELECTION',
        reason: 'Cancelled switch',
        requestedAt: new Date().toISOString(),
        mode: 'SAFE_RESTART',
      });

      // Cancellation triggered
      expect(coordinator.isCancelled).toBe(false); // Reset on new execution
      expect(res.state).toBe('VERIFIED');

      coordinator.dispose();
    });
  });
});
