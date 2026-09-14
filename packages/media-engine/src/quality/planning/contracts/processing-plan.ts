/**
 * Universal Media Engine (VME) - Quality Processing Plan Contract (VME-2L)
 * Strongly typed declarative intent produced by the Quality Planner.
 * Immutable data representation consumed by the processing pipeline.
 */

import type { PlanningReason } from '../planning-reasons.js';
import type { EvidenceApplicabilityReport } from './planning-evidence.js';
import type { QualityContract } from './quality-contract.js';

export type CandidateTier = 'CONSERVATIVE' | 'BALANCED' | 'COMPACT';

export interface TargetVideoPlan {
  readonly codec: string;
  readonly bitrateRange: {
    readonly minBps: number;
    readonly targetBps: number;
    readonly maxBps: number;
  };
  readonly resolution: {
    readonly width: number;
    readonly height: number;
  };
  readonly fpsPolicy: {
    readonly mode: 'PRESERVE' | 'CUSTOM';
    readonly targetFps: number;
  };
  readonly keyframeIntervalSeconds: number;
  readonly profileLevel?: string | undefined;
  readonly experimentalBppSignal?: number | undefined; // Explicitly marked heuristic signal
}

export interface TargetAudioPlan {
  readonly codec: string;
  readonly bitrateBps: number;
  readonly sampleRateHz: number;
  readonly channels: number;
}

export interface ExecutionStrategyPlan {
  readonly preferHardwareAcceleration: boolean;
  readonly workerConcurrency: number;
  readonly memoryStrategy: 'BOUNDED_STREAM' | 'IN_MEMORY';
}

export interface QualityProcessingPlan {
  readonly planId: string;
  readonly qualityContract: QualityContract;
  readonly candidateTier: CandidateTier;
  readonly targetVideo: TargetVideoPlan;
  readonly targetAudio: TargetAudioPlan;
  readonly executionStrategy: ExecutionStrategyPlan;
  readonly planningReasons: readonly PlanningReason[];
  readonly evidenceApplicability: EvidenceApplicabilityReport;
  readonly attemptIndex: 1 | 2;
  readonly createdAt: string;
  readonly isImmutable: true;
}
