/**
 * Universal Media Engine (VME) - Quality Planner (VME-2L)
 * Decision layer responsible for producing deterministic initial Processing Plans and reason-specific replanning.
 *
 * Invariants:
 * - Pure decision layer: does NOT decode, encode, upload, store, or access DOM/WebCodecs directly.
 * - Deterministic: identical inputs produce identical plans.
 * - Hardware Invariant: device capabilities alter execution strategy (workers, acceleration), NEVER output quality contracts.
 * - Bounded replanning: maximum 2 attempts.
 */

import type { MediaAnalysis } from '../../analysis.js';
import type { CapabilityProfile } from '../../capabilities.js';
import type { QualityDiagnostic } from '../contracts/quality-evidence.js';
import {
  BoundedCandidateGenerator,
  type CandidatePlanSpec,
  type ContentComplexitySignals,
} from './candidate-generator.js';
import type {
  CalibrationEvidenceItem,
  EvidenceApplicabilityReport,
} from './contracts/planning-evidence.js';
import type {
  ExecutionStrategyPlan,
  QualityProcessingPlan,
} from './contracts/processing-plan.js';
import { QualityContractBuilder, type QualityContract } from './contracts/quality-contract.js';
import { EvidenceApplicabilityEvaluator } from './evidence-applicability.js';
import { InsufficientAnalysisError } from './planning-errors.js';
import type { PlanningReason } from './planning-reasons.js';
import { BoundedReplanPolicy } from './replan-policy.js';

export interface QualityPlanningParams {
  readonly planId?: string | undefined;
  readonly sourceAnalysis: MediaAnalysis;
  readonly qualityContract?: QualityContract | undefined;
  readonly capabilities?: Partial<CapabilityProfile> | undefined;
  readonly calibrationEvidence?: CalibrationEvidenceItem | undefined;
  readonly contentSignals?: ContentComplexitySignals | undefined;
}

export interface QualityReplanningParams {
  readonly previousPlan: QualityProcessingPlan;
  readonly failureDiagnostics: readonly QualityDiagnostic[];
  readonly capabilities?: Partial<CapabilityProfile> | undefined;
}

export class QualityPlanner {
  /**
   * Plans the initial deterministic Processing Plan (Attempt 1).
   */
  static planInitial(params: QualityPlanningParams): QualityProcessingPlan {
    this.validateSourceAnalysis(params.sourceAnalysis);

    const contract = params.qualityContract ?? QualityContractBuilder.createDefault();
    const capabilities = params.capabilities ?? {};
    const planId = params.planId ?? `plan_${Date.now().toString(36)}`;

    // 1. Evaluate Evidence Applicability
    const evidenceReport: EvidenceApplicabilityReport = EvidenceApplicabilityEvaluator.evaluate(
      params.sourceAnalysis,
      params.calibrationEvidence,
    );

    // 2. Generate Bounded Candidates (Max 3)
    const candidates: readonly CandidatePlanSpec[] = BoundedCandidateGenerator.generateCandidates(
      params.sourceAnalysis,
      contract,
      capabilities,
      evidenceReport,
      params.contentSignals,
    );

    // 3. Select Initial Candidate Tier based on contract objective & content signals
    let selectedCandidate: CandidatePlanSpec;
    if (contract.optimizationObjective === 'PREFER_FIDELITY' || params.contentSignals?.motionLevel === 'HIGH') {
      selectedCandidate = candidates.find((c) => c.tier === 'CONSERVATIVE') ?? candidates[0]!;
    } else if (contract.optimizationObjective === 'MINIMIZE_SIZE_SUBJECT_TO_CONTRACT') {
      selectedCandidate = candidates.find((c) => c.tier === 'BALANCED') ?? candidates[0]!;
    } else {
      selectedCandidate = candidates[0]!;
    }

    // 4. Determine Hardware/Execution Strategy (Capabilities do NOT alter quality requirements)
    const executionStrategy: ExecutionStrategyPlan = this.determineExecutionStrategy(capabilities);

    const reasons: PlanningReason[] = [
      ...selectedCandidate.reasons,
      {
        code: 'SOURCE_RESOLUTION',
        description: `Source resolution: ${params.sourceAnalysis.resolution?.width ?? 1280}x${params.sourceAnalysis.resolution?.height ?? 720}`,
      },
      {
        code: 'HARDWARE_PRESERVED_QUALITY',
        description: 'Hardware capability adapted execution strategy without reducing configured quality targets.',
      },
    ];

    return {
      planId,
      qualityContract: contract,
      candidateTier: selectedCandidate.tier,
      targetVideo: selectedCandidate.video,
      targetAudio: selectedCandidate.audio,
      executionStrategy,
      planningReasons: reasons,
      evidenceApplicability: evidenceReport,
      attemptIndex: 1,
      createdAt: new Date().toISOString(),
      isImmutable: true,
    };
  }

  /**
   * Plans the reason-specific Replan (Attempt 2).
   */
  static replan(params: QualityReplanningParams): QualityProcessingPlan {
    const directive = BoundedReplanPolicy.evaluateReplan(
      params.previousPlan,
      params.failureDiagnostics,
    );

    const capabilities = params.capabilities ?? {};
    const executionStrategy = this.determineExecutionStrategy(capabilities);

    // Apply targeted modifications
    const targetVideo = {
      ...params.previousPlan.targetVideo,
      ...(directive.videoModifications ?? {}),
      bitrateRange: {
        ...params.previousPlan.targetVideo.bitrateRange,
        ...(directive.videoModifications?.bitrateRange ?? {}),
      },
    };

    const targetAudio = {
      ...params.previousPlan.targetAudio,
      ...(directive.audioModifications ?? {}),
    };

    const reasons: PlanningReason[] = [
      ...params.previousPlan.planningReasons,
      {
        code: 'REPLAN_ATTEMPT_2',
        description: `Replanning Attempt 2: ${directive.reasonMessage}`,
      },
      ...directive.planningReasons,
    ];

    return {
      planId: `${params.previousPlan.planId}_replan2`,
      qualityContract: params.previousPlan.qualityContract,
      candidateTier: params.previousPlan.candidateTier,
      targetVideo,
      targetAudio,
      executionStrategy,
      planningReasons: reasons,
      evidenceApplicability: params.previousPlan.evidenceApplicability,
      attemptIndex: 2,
      createdAt: new Date().toISOString(),
      isImmutable: true,
    };
  }

  private static determineExecutionStrategy(capabilities: Partial<CapabilityProfile>): ExecutionStrategyPlan {
    const preferHardware = capabilities.hardwareAcceleration !== 'none';
    const cpuCores = capabilities.cpuCores ?? 4;
    const workerConcurrency = capabilities.hasWebWorkers ? Math.max(1, Math.min(4, Math.floor(cpuCores / 2))) : 1;
    const memoryStrategy = (capabilities.memoryBudgetMb ?? 1024) < 512 ? 'BOUNDED_STREAM' : 'IN_MEMORY';

    return {
      preferHardwareAcceleration: preferHardware,
      workerConcurrency,
      memoryStrategy,
    };
  }

  private static validateSourceAnalysis(analysis?: MediaAnalysis): void {
    if (!analysis) {
      throw new InsufficientAnalysisError('MediaAnalysis is undefined.');
    }
    if (analysis.sizeBytes <= 0) {
      throw new InsufficientAnalysisError(`Invalid source media size (${analysis.sizeBytes} bytes).`);
    }
  }
}
