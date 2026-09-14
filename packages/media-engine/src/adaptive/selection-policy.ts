/**
 * Universal Media Engine (VME) - Adaptive Selection Policy (V2.6)
 * Configurable, validated decision policies for adaptive representation selection.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

export type SelectionPolicyMode = 'BALANCED' | 'CONSERVATIVE' | 'AGGRESSIVE' | 'AUDIO_ONLY';

export interface SelectionPolicy {
  readonly mode: SelectionPolicyMode;
  readonly upswitchThroughputMargin: number;    // e.g. 1.30 (30% headroom required)
  readonly downswitchThroughputMargin: number;  // e.g. 0.90 (downswitch if < 90% required bitrate)
  readonly minBufferForUpswitchSeconds: number; // e.g. 6.0 seconds
  readonly criticalBufferThresholdSeconds: number; // e.g. 1.5 seconds
  readonly minThroughputConfidence: number;     // e.g. 0.30 (0.0 to 1.0)
  readonly hysteresisHoldEvaluations: number;   // e.g. 2 evaluations before confirming switch
  readonly preferCurrentOnTie: boolean;         // default true
  readonly qualityWeight: number;               // 0.0 to 1.0 (weight of visual/bitrate quality)
  readonly stabilityWeight: number;             // 0.0 to 1.0 (weight of buffer & switch stability)
  readonly safetyWeight: number;                // 0.0 to 1.0 (weight of playback safety)
}

export class SelectionPolicyValidator {
  /**
   * Validates and normalizes selection policy parameters.
   * Throws Error on corrupt, NaN, Infinity, or negative values.
   */
  static validate(policy: SelectionPolicy): void {
    if (!policy) {
      throw new Error('SelectionPolicy is required');
    }

    if (!['BALANCED', 'CONSERVATIVE', 'AGGRESSIVE', 'AUDIO_ONLY'].includes(policy.mode)) {
      throw new Error(`Invalid SelectionPolicy mode: "${policy.mode}"`);
    }

    SelectionPolicyValidator.assertPositiveFinite('upswitchThroughputMargin', policy.upswitchThroughputMargin, 1.0);
    SelectionPolicyValidator.assertPositiveFinite('downswitchThroughputMargin', policy.downswitchThroughputMargin, 0.1);
    SelectionPolicyValidator.assertPositiveFinite('minBufferForUpswitchSeconds', policy.minBufferForUpswitchSeconds, 0);
    SelectionPolicyValidator.assertPositiveFinite('criticalBufferThresholdSeconds', policy.criticalBufferThresholdSeconds, 0);

    if (
      !Number.isFinite(policy.minThroughputConfidence) ||
      policy.minThroughputConfidence < 0 ||
      policy.minThroughputConfidence > 1
    ) {
      throw new Error(
        `Invalid minThroughputConfidence: ${policy.minThroughputConfidence}. Must be finite between 0.0 and 1.0`,
      );
    }

    if (
      !Number.isFinite(policy.hysteresisHoldEvaluations) ||
      policy.hysteresisHoldEvaluations < 0 ||
      !Number.isInteger(policy.hysteresisHoldEvaluations)
    ) {
      throw new Error(
        `Invalid hysteresisHoldEvaluations: ${policy.hysteresisHoldEvaluations}. Must be a non-negative integer`,
      );
    }

    SelectionPolicyValidator.assertUnitRange('qualityWeight', policy.qualityWeight);
    SelectionPolicyValidator.assertUnitRange('stabilityWeight', policy.stabilityWeight);
    SelectionPolicyValidator.assertUnitRange('safetyWeight', policy.safetyWeight);
  }

  private static assertPositiveFinite(name: string, value: number, min: number): void {
    if (!Number.isFinite(value) || value < min) {
      throw new Error(`Invalid policy property "${name}": ${value}. Must be a finite number >= ${min}`);
    }
  }

  private static assertUnitRange(name: string, value: number): void {
    if (!Number.isFinite(value) || value < 0 || value > 1.0) {
      throw new Error(`Invalid policy weight "${name}": ${value}. Must be finite between 0.0 and 1.0`);
    }
  }
}

export const DEFAULT_BALANCED_POLICY: SelectionPolicy = Object.freeze({
  mode: 'BALANCED',
  upswitchThroughputMargin: 1.30,     // 30% throughput headroom required for upswitch
  downswitchThroughputMargin: 0.90,   // Downswitch if throughput < 90% of representation bitrate
  minBufferForUpswitchSeconds: 6.0,   // 6s ahead required before considering upswitch
  criticalBufferThresholdSeconds: 1.5,// < 1.5s triggers emergency downswitch/fallback
  minThroughputConfidence: 0.30,      // Need at least 30% confidence for aggressive decisions
  hysteresisHoldEvaluations: 2,       // Hold switch recommendation for 2 consecutive cycles
  preferCurrentOnTie: true,
  qualityWeight: 0.20,
  stabilityWeight: 0.30,
  safetyWeight: 0.50,
});

export const CONSERVATIVE_SELECTION_POLICY: SelectionPolicy = Object.freeze({
  mode: 'CONSERVATIVE',
  upswitchThroughputMargin: 1.60,     // 60% throughput headroom required for upswitch
  downswitchThroughputMargin: 1.00,   // Immediate downswitch if throughput drops below bitrate
  minBufferForUpswitchSeconds: 10.0,  // 10s buffer required
  criticalBufferThresholdSeconds: 2.5,// < 2.5s critical threshold
  minThroughputConfidence: 0.50,      // 50% confidence required
  hysteresisHoldEvaluations: 3,       // 3 hold cycles to avoid oscillation
  preferCurrentOnTie: true,
  qualityWeight: 0.10,
  stabilityWeight: 0.40,
  safetyWeight: 0.50,
});

export const AGGRESSIVE_SELECTION_POLICY: SelectionPolicy = Object.freeze({
  mode: 'AGGRESSIVE',
  upswitchThroughputMargin: 1.15,     // 15% throughput headroom required
  downswitchThroughputMargin: 0.80,   // 80% tolerance before downswitch
  minBufferForUpswitchSeconds: 3.0,   // 3s buffer required
  criticalBufferThresholdSeconds: 1.0,// 1s critical threshold
  minThroughputConfidence: 0.20,      // 20% confidence accepted
  hysteresisHoldEvaluations: 1,       // 1 hold cycle
  preferCurrentOnTie: false,
  qualityWeight: 0.40,
  stabilityWeight: 0.20,
  safetyWeight: 0.40,
});

export const AUDIO_ONLY_SELECTION_POLICY: SelectionPolicy = Object.freeze({
  mode: 'AUDIO_ONLY',
  upswitchThroughputMargin: 1.10,
  downswitchThroughputMargin: 0.80,
  minBufferForUpswitchSeconds: 2.0,
  criticalBufferThresholdSeconds: 1.0,
  minThroughputConfidence: 0.10,
  hysteresisHoldEvaluations: 1,
  preferCurrentOnTie: true,
  qualityWeight: 0.20,
  stabilityWeight: 0.30,
  safetyWeight: 0.50,
});
