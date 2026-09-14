/**
 * Universal Media Engine (VME) - Execution Result Contract (VME-2M)
 * Structured outcome of the quality-controlled execution loop.
 */

import type { MediaArtifact } from '../../../artifact.js';
import type { ValidationResult } from '../../../validation.js';
import type { VmeQualityCertificate } from '../../contracts/quality-certificate.js';
import type { QualityDiagnostic, QualityEvidence } from '../../contracts/quality-evidence.js';
import type { QualityProcessingPlan } from '../../planning/contracts/processing-plan.js';
import type { ExecutionAttempt } from './execution-attempt.js';
import type { QualityEvaluationResult } from './quality-evaluation.js';

export type ExecutionFinalStatus = 'CERTIFIED' | 'FAILED';

export interface ExecutionResult {
  readonly executionId: string;
  readonly status: ExecutionFinalStatus;
  readonly finalPlan: QualityProcessingPlan;
  readonly finalAttemptIndex: 1 | 2;
  readonly attemptCount: number;
  readonly attempts: readonly ExecutionAttempt[];
  readonly outputArtifact?: MediaArtifact | undefined;
  readonly qualityCertificate?: VmeQualityCertificate | undefined;
  readonly qualityEvidence?: QualityEvidence | undefined;
  readonly validationResult?: ValidationResult | undefined;
  readonly qualityEvaluation?: QualityEvaluationResult | undefined;
  readonly diagnostics: readonly QualityDiagnostic[];
  readonly failureReason?: string | undefined;
  readonly totalEngineTranscodeDurationMs: number;
  readonly totalCertificationDurationMs: number;
  readonly totalExecutionDurationMs: number;
  readonly executedAt: string;
}
