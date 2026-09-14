/**
 * Universal Media Engine (VME) - Packaging Validator (V2.9)
 * Validates PackagingPlan invariants, certification states, and asset boundaries.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { PackagingPlan } from '../packaging-plan.js';

export interface ValidationIssue {
  readonly severity: 'ERROR' | 'WARNING';
  readonly message: string;
}

export interface PackagingValidationResult {
  readonly isValid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

export class PackagingValidator {
  /**
   * Validates a PackagingPlan for delivery readiness.
   */
  static validatePlan(plan: PackagingPlan): PackagingValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!plan) {
      return {
        isValid: false,
        errors: ['PackagingPlan is required'],
        warnings: [],
      };
    }

    if (!plan.packageId || typeof plan.packageId !== 'string') {
      errors.push(`Invalid packageId: "${plan.packageId}"`);
    }

    if (!plan.assetId || typeof plan.assetId !== 'string') {
      errors.push(`Invalid assetId: "${plan.assetId}"`);
    }

    if (!plan.representations || plan.representations.length === 0) {
      errors.push('PackagingPlan must contain at least one MediaRepresentation');
    } else {
      for (const rep of plan.representations) {
        if (!rep) {
          errors.push('Plan contains null or undefined representation');
          continue;
        }

        if (rep.identity.assetId !== plan.assetId) {
          errors.push(
            `Cross-asset mismatch: representation "${rep.identity.representationId}" belongs to asset "${rep.identity.assetId}", expected "${plan.assetId}"`,
          );
        }

        if (rep.certificationState !== 'CERTIFIED') {
          errors.push(
            `Representation "${rep.identity.representationId}" is not CERTIFIED (current state: "${rep.certificationState}")`,
          );
        }

        if (!Number.isFinite(rep.durationSeconds) || (rep.durationSeconds ?? 0) <= 0) {
          errors.push(
            `Representation "${rep.identity.representationId}" has invalid duration: ${rep.durationSeconds}s`,
          );
        }
      }
    }

    if (!Number.isFinite(plan.targetSegmentDurationSeconds) || plan.targetSegmentDurationSeconds <= 0) {
      errors.push(
        `Invalid targetSegmentDurationSeconds: ${plan.targetSegmentDurationSeconds}. Must be a finite number > 0`,
      );
    }

    return Object.freeze({
      isValid: errors.length === 0,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
    });
  }
}
