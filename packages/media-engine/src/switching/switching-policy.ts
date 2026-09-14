/**
 * Universal Media Engine (VME) - Representation Switch Policy (V2.7)
 * Configurable, validated execution policies for safe representation transitions.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { SwitchMode } from './switching-types.js';

export interface SwitchPolicy {
  readonly cooldownMs: number;                      // Minimum time between switch executions (default: 3000ms)
  readonly minBufferForUpswitchSeconds: number;     // Buffer required for upswitch (default: 6.0s)
  readonly allowImmediateDownswitchOnCritical: boolean; // Allow immediate downswitch if buffer critical (default: true)
  readonly minConfidenceForUpswitch: number;         // Minimum throughput confidence for upswitch (default: 0.30)
  readonly preferredMode: SwitchMode;               // Preferred switch mode (default: 'SAFE_RESTART')
  readonly verifyAfterSwitch: boolean;              // Verify post-switch position and identity (default: true)
  readonly timeoutMs: number;                       // Switch execution timeout (default: 5000ms)
  readonly positionToleranceSeconds: number;        // Allowed playback position drift tolerance (default: 1.0s)
}

export class SwitchPolicyValidator {
  /**
   * Validates switch policy parameters. Throws Error on NaN, Infinity, or out-of-range values.
   */
  static validate(policy: SwitchPolicy): void {
    if (!policy) {
      throw new Error('SwitchPolicy is required');
    }

    if (!['SEAMLESS', 'SAFE_RESTART', 'DEFERRED'].includes(policy.preferredMode)) {
      throw new Error(`Invalid SwitchPolicy preferredMode: "${policy.preferredMode}"`);
    }

    SwitchPolicyValidator.assertPositiveFinite('cooldownMs', policy.cooldownMs, 0);
    SwitchPolicyValidator.assertPositiveFinite('minBufferForUpswitchSeconds', policy.minBufferForUpswitchSeconds, 0);
    SwitchPolicyValidator.assertPositiveFinite('timeoutMs', policy.timeoutMs, 100);
    SwitchPolicyValidator.assertPositiveFinite('positionToleranceSeconds', policy.positionToleranceSeconds, 0);

    if (
      !Number.isFinite(policy.minConfidenceForUpswitch) ||
      policy.minConfidenceForUpswitch < 0 ||
      policy.minConfidenceForUpswitch > 1
    ) {
      throw new Error(
        `Invalid minConfidenceForUpswitch: ${policy.minConfidenceForUpswitch}. Must be finite in range [0.0, 1.0]`,
      );
    }
  }

  private static assertPositiveFinite(name: string, value: number, min: number): void {
    if (!Number.isFinite(value) || value < min) {
      throw new Error(`Invalid SwitchPolicy property "${name}": ${value}. Must be a finite number >= ${min}`);
    }
  }
}

export const DEFAULT_SWITCH_POLICY: SwitchPolicy = Object.freeze({
  cooldownMs: 3000,
  minBufferForUpswitchSeconds: 6.0,
  allowImmediateDownswitchOnCritical: true,
  minConfidenceForUpswitch: 0.30,
  preferredMode: 'SAFE_RESTART',
  verifyAfterSwitch: true,
  timeoutMs: 5000,
  positionToleranceSeconds: 1.0,
});

export const CONSERVATIVE_SWITCH_POLICY: SwitchPolicy = Object.freeze({
  cooldownMs: 5000,
  minBufferForUpswitchSeconds: 10.0,
  allowImmediateDownswitchOnCritical: true,
  minConfidenceForUpswitch: 0.50,
  preferredMode: 'SAFE_RESTART',
  verifyAfterSwitch: true,
  timeoutMs: 8000,
  positionToleranceSeconds: 0.5,
});

export const AGGRESSIVE_SWITCH_POLICY: SwitchPolicy = Object.freeze({
  cooldownMs: 1500,
  minBufferForUpswitchSeconds: 3.0,
  allowImmediateDownswitchOnCritical: true,
  minConfidenceForUpswitch: 0.20,
  preferredMode: 'SAFE_RESTART',
  verifyAfterSwitch: true,
  timeoutMs: 4000,
  positionToleranceSeconds: 1.5,
});
