/**
 * Universal Media Engine (VME) - Segment Output Validator (V2.9)
 * Validates generated MediaSegments, timelines, and indices against strict continuity and timing rules.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentValidator } from '../../streaming/segment-validator.js';
import type { PackagedRepresentationResult } from '../representation-packager.js';
import type { PackagingValidationResult } from './packaging-validator.js';

export class SegmentOutputValidator {
  /**
   * Validates all packaged representation outputs.
   */
  static validate(
    results: readonly PackagedRepresentationResult[],
    toleranceSeconds = 0.001,
  ): PackagingValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!results || results.length === 0) {
      return {
        isValid: false,
        errors: ['No packaged representation results provided for validation'],
        warnings: [],
      };
    }

    for (const result of results) {
      const repId = result.representation.identity.representationId;

      // 1. Validate Init Segment
      try {
        SegmentValidator.validateInitializationSegment(result.initializationSegment);
      } catch (err: any) {
        errors.push(`Initialization segment validation failed for "${repId}": ${err.message}`);
      }

      // 2. Validate Media Segments
      if (!result.segments || result.segments.length === 0) {
        errors.push(`Representation "${repId}" contains zero media segments`);
      } else {
        for (const seg of result.segments) {
          try {
            SegmentValidator.validateSegment(seg);
          } catch (err: any) {
            errors.push(`Segment "${seg.segmentId}" in "${repId}" invalid: ${err.message}`);
          }
        }
      }

      // 3. Validate Timeline
      const timelineResult = result.timeline.validate(toleranceSeconds);
      if (!timelineResult.isValid) {
        for (const err of timelineResult.errors) {
          errors.push(`Timeline error in "${repId}": ${err}`);
        }
      }

      // 4. Validate Index Consistency
      if (result.index.segmentCount !== result.segments.length) {
        errors.push(
          `SegmentIndex count mismatch in "${repId}": index has ${result.index.segmentCount}, but segments list has ${result.segments.length}`,
        );
      }
    }

    return Object.freeze({
      isValid: errors.length === 0,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
    });
  }
}
