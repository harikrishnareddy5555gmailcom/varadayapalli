/**
 * Universal Media Engine (VME) - Execution Attempt Contract (VME-2M)
 * Strongly typed representation of an individual processing attempt in the execution loop.
 */

import type { MediaArtifact } from '../../../artifact.js';
import type { ValidationResult } from '../../../validation.js';
import type { QualityDiagnostic, QualityEvidence } from '../../contracts/quality-evidence.js';
import type { QualityProcessingPlan } from '../../planning/contracts/processing-plan.js';
import type { QualityEvaluationResult } from './quality-evaluation.js';

export type AttemptStatus = 'SUCCESS' | 'FAILED' | 'REPLAN_REQUESTED';

export interface AttemptTimingBreakdown {
  readonly transcodeDurationMs: number;
  readonly validationDurationMs: number;
  readonly qualityMeasurementDurationMs: number;
  readonly totalAttemptDurationMs: number;
}

export interface ExecutionAttempt {
  readonly executionId: string;
  readonly attemptIndex: 1 | 2;
  readonly processingPlan: QualityProcessingPlan;
  readonly outputArtifact?: MediaArtifact | undefined;
  readonly validationResult?: ValidationResult | undefined;
  readonly qualityEvidence?: QualityEvidence | undefined;
  readonly qualityEvaluation?: QualityEvaluationResult | undefined;
  readonly diagnostics: readonly QualityDiagnostic[];
  readonly status: AttemptStatus;
  readonly timing: AttemptTimingBreakdown;
  readonly createdAt: string;
  readonly completedAt: string;
}
