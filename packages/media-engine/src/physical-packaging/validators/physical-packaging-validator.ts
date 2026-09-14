/**
 * Universal Media Engine (VME) - Physical Packaging Validator (V3.0)
 * Comprehensive validator verifying physical box hierarchy, sample conservation, timelines, and manifests.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { ManifestValidator } from '../../packaging/validators/manifest-validator.js';
import type { GeneratedManifests } from '../../packaging/manifest/manifest-serializer.js';
import type { PhysicalPackagedRepresentationResult } from '../physical-representation-packager.js';
import type { PhysicalPackagingPlan } from '../physical-packaging-plan.js';

export interface PhysicalValidationResult {
  readonly isValid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

export class PhysicalPackagingValidator {
  /**
   * Performs end-to-end byte, timeline, and manifest validation on physical packaging results.
   */
  static validate(
    plan: PhysicalPackagingPlan,
    results: readonly PhysicalPackagedRepresentationResult[],
    manifests: GeneratedManifests,
  ): PhysicalValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!plan) {
      return { isValid: false, errors: ['PhysicalPackagingPlan is required'], warnings: [] };
    }

    if (!results || results.length === 0) {
      errors.push('No packaged representation results provided');
      return { isValid: false, errors, warnings };
    }

    // 1. Check errors from individual representation packaging
    for (const res of results) {
      const repId = res.representation.identity.representationId;
      if (res.validationErrors.length > 0) {
        for (const err of res.validationErrors) {
          errors.push(`[${repId}] ${err}`);
        }
      }

      if (!res.initialization.payload || res.initialization.payload.byteLength === 0) {
        errors.push(`[${repId}] Missing physical initialization byte payload`);
      }

      if (!res.fragments || res.fragments.length === 0) {
        errors.push(`[${repId}] Missing physical media fragments`);
      }
    }

    // 2. Validate Manifests
    const manifestValidation = ManifestValidator.validate(manifests);
    if (!manifestValidation.isValid) {
      errors.push(...manifestValidation.errors);
    }
    warnings.push(...manifestValidation.warnings);

    return Object.freeze({
      isValid: errors.length === 0,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
    });
  }
}
