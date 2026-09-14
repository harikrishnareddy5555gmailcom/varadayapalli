/**
 * Universal Media Engine (VME) - Execution Orchestrator (VME-2M)
 * Bridge between VME-2L Quality Planning and VME Media Processing.
 * Orchestrates the quality-controlled execution loop with strict attempt bounds and certification verification.
 *
 * Invariants:
 * - Bounded to maximum 2 processing attempts.
 * - Successful Attempt 1 immediately certifies and STOPS (no second attempt).
 * - Attempt 2 cannot create Attempt 3.
 * - QualityContract determines certification.
 * - Performance profiling strictly separates engine transcode duration from diagnostic certification duration.
 * - Hardware capabilities never lower quality contracts.
 */

import type { MediaArtifact } from '../../artifact.js';
import type { CapabilityProfile } from '../../capabilities.js';
import type { ValidationResult } from '../../validation.js';
import {
  QualityCertificateBuilder,
  type VmeQualityCertificate,
} from '../contracts/quality-certificate.js';
import type { QualityDiagnostic, QualityEvidence } from '../contracts/quality-evidence.js';
import type { QualityProcessingPlan } from '../planning/contracts/processing-plan.js';
import { QualityPlanner } from '../planning/quality-planner.js';
import { QualityGateway, type QualityMeasurementParams } from '../quality-gateway.js';
import type { ExecutionAttempt } from './contracts/execution-attempt.js';
import type { ExecutionResult } from './contracts/execution-result.js';
import type { QualityEvaluationResult } from './contracts/quality-evaluation.js';
import { ExecutionDiagnosticsClassifier } from './execution-diagnostics.js';
import { ExecutionStateMachine } from './execution-state.js';
import { QualityEvaluator } from './quality-evaluator.js';

export interface AttemptExecutionInput {
  readonly plan: QualityProcessingPlan;
  readonly attemptIndex: 1 | 2;
}

export interface AttemptExecutionOutput {
  readonly outputArtifact?: MediaArtifact | undefined;
  readonly measurementParams: QualityMeasurementParams;
  readonly validationResult?: ValidationResult | undefined;
}

export type AttemptProcessorFn = (
  input: AttemptExecutionInput,
) => Promise<AttemptExecutionOutput> | AttemptExecutionOutput;

export interface ExecutionOrchestratorParams {
  readonly executionId?: string | undefined;
  readonly initialPlan: QualityProcessingPlan;
  readonly processor: AttemptProcessorFn;
  readonly capabilities?: Partial<CapabilityProfile> | undefined;
}

export class ExecutionOrchestrator {
  /**
   * Executes the quality-controlled processing loop.
   */
  static async execute(params: ExecutionOrchestratorParams): Promise<ExecutionResult> {
    const executionId = params.executionId ?? `exec_${Date.now().toString(36)}`;
    const stateMachine = new ExecutionStateMachine();
    const attempts: ExecutionAttempt[] = [];
    const startTime = Date.now();

    let currentPlan = params.initialPlan;
    let totalEngineTranscodeMs = 0;
    let totalCertMs = 0;

    stateMachine.transition('PLAN_READY');

    for (let attemptIdx = 1; attemptIdx <= 2; attemptIdx++) {
      const attemptIndex = attemptIdx as 1 | 2;
      const attemptStartTime = Date.now();

      // 1. Transition to EXECUTING
      stateMachine.transition('EXECUTING');

      // 2. Invoke Attempt Processing
      const executionOutput = await params.processor({
        plan: currentPlan,
        attemptIndex,
      });

      stateMachine.transition('OUTPUT_READY');

      // 3. Transition to VALIDATING
      stateMachine.transition('VALIDATING');
      const validationResult = executionOutput.validationResult;

      // 4. Transition to MEASURING
      stateMachine.transition('MEASURING');
      const certStartTime = Date.now();
      const evidence: QualityEvidence = QualityGateway.gatherEvidence(executionOutput.measurementParams);
      const certDurationMs = Date.now() - certStartTime;

      totalEngineTranscodeMs += executionOutput.measurementParams.performance.engineTranscodeDurationMs;
      totalCertMs += certDurationMs + executionOutput.measurementParams.performance.certificationDurationMs;

      // 5. Transition to EVALUATING
      stateMachine.transition('EVALUATING');
      const evaluation: QualityEvaluationResult = QualityEvaluator.evaluate(
        currentPlan.qualityContract,
        evidence,
        validationResult,
      );

      const diagnostics: readonly QualityDiagnostic[] = ExecutionDiagnosticsClassifier.extractDiagnostics(
        evidence,
        evaluation,
      );

      const attemptEndTime = Date.now();
      const totalAttemptDurationMs = attemptEndTime - attemptStartTime;

      const attemptRecord: ExecutionAttempt = {
        executionId,
        attemptIndex,
        processingPlan: currentPlan,
        outputArtifact: executionOutput.outputArtifact,
        validationResult,
        qualityEvidence: evidence,
        qualityEvaluation: evaluation,
        diagnostics,
        status: evaluation.isCertified ? 'SUCCESS' : attemptIndex === 1 ? 'REPLAN_REQUESTED' : 'FAILED',
        timing: {
          transcodeDurationMs: executionOutput.measurementParams.performance.engineTranscodeDurationMs,
          validationDurationMs: 0,
          qualityMeasurementDurationMs: certDurationMs,
          totalAttemptDurationMs,
        },
        createdAt: new Date(attemptStartTime).toISOString(),
        completedAt: new Date(attemptEndTime).toISOString(),
      };

      attempts.push(attemptRecord);

      // 6. Branch on Certification Decision
      if (evaluation.isCertified) {
        stateMachine.transition('CERTIFIED');

        const certificate: VmeQualityCertificate = QualityCertificateBuilder.createFromEvidence(evidence);

        return {
          executionId,
          status: 'CERTIFIED',
          finalPlan: currentPlan,
          finalAttemptIndex: attemptIndex,
          attemptCount: attempts.length,
          attempts,
          outputArtifact: executionOutput.outputArtifact,
          qualityCertificate: certificate,
          qualityEvidence: evidence,
          validationResult,
          qualityEvaluation: evaluation,
          diagnostics,
          totalEngineTranscodeDurationMs: totalEngineTranscodeMs,
          totalCertificationDurationMs: totalCertMs,
          totalExecutionDurationMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
        };
      }

      // If NOT certified:
      stateMachine.transition('DIAGNOSING');

      if (attemptIndex === 1) {
        // Prepare Attempt 2 Replan
        stateMachine.transition('REPLAN_REQUIRED');

        currentPlan = QualityPlanner.replan({
          previousPlan: currentPlan,
          failureDiagnostics: diagnostics,
          capabilities: params.capabilities,
        });

        stateMachine.transition('PLAN_READY');
      } else {
        // Attempt 2 Failed -> Terminal FAIL (No Attempt 3!)
        stateMachine.transition('FAILED');

        return {
          executionId,
          status: 'FAILED',
          finalPlan: currentPlan,
          finalAttemptIndex: attemptIndex,
          attemptCount: attempts.length,
          attempts,
          outputArtifact: executionOutput.outputArtifact,
          qualityEvidence: evidence,
          validationResult,
          qualityEvaluation: evaluation,
          diagnostics,
          failureReason: evaluation.gateFailures.join('; '),
          totalEngineTranscodeDurationMs: totalEngineTranscodeMs,
          totalCertificationDurationMs: totalCertMs,
          totalExecutionDurationMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
        };
      }
    }

    // Fallback safety (should not be reached due to loop structure)
    stateMachine.transition('FAILED');
    return {
      executionId,
      status: 'FAILED',
      finalPlan: currentPlan,
      finalAttemptIndex: 2,
      attemptCount: attempts.length,
      attempts,
      diagnostics: [],
      failureReason: 'Attempt limit exceeded',
      totalEngineTranscodeDurationMs: totalEngineTranscodeMs,
      totalCertificationDurationMs: totalCertMs,
      totalExecutionDurationMs: Date.now() - startTime,
      executedAt: new Date().toISOString(),
    };
  }
}
