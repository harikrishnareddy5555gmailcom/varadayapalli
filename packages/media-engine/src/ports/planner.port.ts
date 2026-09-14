/**
 * Universal Media Engine (VME) - Planner Port
 * Dependency inversion port interface for processing planning.
 */

import type { MediaAnalysis } from '../analysis.js';
import type { CapabilityProfile } from '../capabilities.js';
import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan } from '../plan.js';
import type { QualityPolicy, ResourcePolicy, RetryPolicy } from '../policies.js';

export interface PlanInput {
  readonly analysis: MediaAnalysis;
  readonly capabilities: CapabilityProfile;
  readonly qualityPolicy: QualityPolicy;
  readonly resourcePolicy: ResourcePolicy;
  readonly retryPolicy: RetryPolicy;
}

export interface MediaPlannerPort {
  createPlan(input: PlanInput, context: OperationContext): Promise<ProcessingPlan>;
}
