/**
 * Universal Media Engine (VME) - Validator Port
 * Dependency inversion port interface for processing result validation.
 */

import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan } from '../plan.js';
import type { ProcessingResult } from '../result.js';
import type { OutputPayload } from '../source.js';
import type { ValidationResult } from '../validation.js';

export interface MediaValidationProbePort {
  probeDecode(
    payload: OutputPayload,
    expected: { readonly width: number; readonly height: number; readonly codec: string },
    context: OperationContext,
  ): Promise<{ readonly canDecodeFirstFrame: boolean; readonly playbackError?: string }>;
}

export interface MediaValidatorPort {
  validate(
    result: ProcessingResult,
    context: OperationContext,
    plan?: ProcessingPlan,
  ): Promise<ValidationResult>;
}
