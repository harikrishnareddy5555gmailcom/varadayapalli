/**
 * Universal Media Engine (VME) - Adaptive VOD Policy (V3.2)
 * Orchestration-only configuration for adaptive VOD session management.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 *
 * CRITICAL ARCHITECTURAL BOUNDARY:
 * This policy governs orchestration parameters ONLY (buffer thresholds, timers, concurrency).
 * It contains strictly ZERO ABR heuristics, candidate scoring, bitrate margins, switch cooldowns,
 * or hysteresis formulas (which remain the sole authority of V2.6 and V2.7).
 */

export interface AdaptiveVodPolicy {
  readonly startupMinBufferSeconds: number;
  readonly targetBufferSeconds: number;
  readonly minBufferSeconds: number;
  readonly maxBufferSeconds: number;
  readonly criticalBufferSeconds: number;
  readonly evaluationIntervalMs: number;
  readonly minEvaluationIntervalMs: number;
  readonly maxConcurrentRequests: number;
  readonly maxRetries: number;
}

export const DEFAULT_ADAPTIVE_VOD_POLICY: AdaptiveVodPolicy = Object.freeze({
  startupMinBufferSeconds: 2.0,
  targetBufferSeconds: 6.0,
  minBufferSeconds: 1.5,
  maxBufferSeconds: 20.0,
  criticalBufferSeconds: 0.5,
  evaluationIntervalMs: 2000,
  minEvaluationIntervalMs: 1500,
  maxConcurrentRequests: 2,
  maxRetries: 3,
});

export class AdaptiveVodPolicyValidator {
  /**
   * Validates orchestration policy bounds.
   * Throws Error on invalid parameters with descriptive message.
   */
  static validate(policy: AdaptiveVodPolicy): void {
    if (!policy) {
      throw new Error('AdaptiveVodPolicy cannot be null or undefined');
    }

    if (typeof policy.startupMinBufferSeconds !== 'number' || policy.startupMinBufferSeconds <= 0 || !Number.isFinite(policy.startupMinBufferSeconds)) {
      throw new Error(`Invalid startupMinBufferSeconds: ${policy.startupMinBufferSeconds}. Must be a positive finite number.`);
    }

    if (typeof policy.targetBufferSeconds !== 'number' || policy.targetBufferSeconds <= 0 || !Number.isFinite(policy.targetBufferSeconds)) {
      throw new Error(`Invalid targetBufferSeconds: ${policy.targetBufferSeconds}. Must be a positive finite number.`);
    }

    if (policy.targetBufferSeconds < policy.startupMinBufferSeconds) {
      throw new Error(
        `targetBufferSeconds (${policy.targetBufferSeconds}) must be greater than or equal to startupMinBufferSeconds (${policy.startupMinBufferSeconds}).`,
      );
    }

    if (typeof policy.minBufferSeconds !== 'number' || policy.minBufferSeconds <= 0 || !Number.isFinite(policy.minBufferSeconds)) {
      throw new Error(`Invalid minBufferSeconds: ${policy.minBufferSeconds}. Must be a positive finite number.`);
    }

    if (policy.minBufferSeconds > policy.targetBufferSeconds) {
      throw new Error(
        `minBufferSeconds (${policy.minBufferSeconds}) cannot exceed targetBufferSeconds (${policy.targetBufferSeconds}).`,
      );
    }

    if (typeof policy.maxBufferSeconds !== 'number' || policy.maxBufferSeconds <= 0 || !Number.isFinite(policy.maxBufferSeconds)) {
      throw new Error(`Invalid maxBufferSeconds: ${policy.maxBufferSeconds}. Must be a positive finite number.`);
    }

    if (policy.maxBufferSeconds < policy.targetBufferSeconds) {
      throw new Error(
        `maxBufferSeconds (${policy.maxBufferSeconds}) must be greater than or equal to targetBufferSeconds (${policy.targetBufferSeconds}).`,
      );
    }

    if (typeof policy.criticalBufferSeconds !== 'number' || policy.criticalBufferSeconds <= 0 || !Number.isFinite(policy.criticalBufferSeconds)) {
      throw new Error(`Invalid criticalBufferSeconds: ${policy.criticalBufferSeconds}. Must be a positive finite number.`);
    }

    if (policy.criticalBufferSeconds >= policy.minBufferSeconds) {
      throw new Error(
        `criticalBufferSeconds (${policy.criticalBufferSeconds}) must be strictly less than minBufferSeconds (${policy.minBufferSeconds}).`,
      );
    }

    if (typeof policy.evaluationIntervalMs !== 'number' || policy.evaluationIntervalMs <= 0 || !Number.isFinite(policy.evaluationIntervalMs)) {
      throw new Error(`Invalid evaluationIntervalMs: ${policy.evaluationIntervalMs}. Must be a positive finite number.`);
    }

    if (typeof policy.minEvaluationIntervalMs !== 'number' || policy.minEvaluationIntervalMs <= 0 || !Number.isFinite(policy.minEvaluationIntervalMs)) {
      throw new Error(`Invalid minEvaluationIntervalMs: ${policy.minEvaluationIntervalMs}. Must be a positive finite number.`);
    }

    if (policy.minEvaluationIntervalMs > policy.evaluationIntervalMs) {
      throw new Error(
        `minEvaluationIntervalMs (${policy.minEvaluationIntervalMs}) cannot exceed evaluationIntervalMs (${policy.evaluationIntervalMs}).`,
      );
    }

    if (
      typeof policy.maxConcurrentRequests !== 'number' ||
      !Number.isInteger(policy.maxConcurrentRequests) ||
      policy.maxConcurrentRequests < 1 ||
      policy.maxConcurrentRequests > 4
    ) {
      throw new Error(
        `Invalid maxConcurrentRequests: ${policy.maxConcurrentRequests}. Must be an integer between 1 and 4.`,
      );
    }

    if (typeof policy.maxRetries !== 'number' || !Number.isInteger(policy.maxRetries) || policy.maxRetries < 0) {
      throw new Error(`Invalid maxRetries: ${policy.maxRetries}. Must be a non-negative integer.`);
    }
  }

  /**
   * Merges user overrides with default policy, validates all bounds, and returns a frozen policy.
   */
  static create(overrides?: Partial<AdaptiveVodPolicy> | undefined): AdaptiveVodPolicy {
    const merged: AdaptiveVodPolicy = {
      ...DEFAULT_ADAPTIVE_VOD_POLICY,
      ...overrides,
    };
    AdaptiveVodPolicyValidator.validate(merged);
    return Object.freeze(merged);
  }
}
