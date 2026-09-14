/**
 * Universal Media Engine (VME) - ProcessingPlan Contract
 * Declarative intent for media processing pipeline execution.
 * Immutable after execution begins.
 */

import type { ArtifactRole } from './artifact.js';
import type { CapabilityProfile } from './capabilities.js';
import type { MediaAssetId, ProcessingPlanId } from './id.js';
import type { QualityPolicy, ResourcePolicy, RetryPolicy } from './policies.js';

export interface TargetOutputSpec {
  readonly role: ArtifactRole;
  readonly format: string;
  readonly resolution?: {
    readonly width: number;
    readonly height: number;
  };
  readonly bitrateBps?: number;
}

export interface ProcessingPlan {
  readonly id: ProcessingPlanId;
  readonly assetId: MediaAssetId;
  readonly planVersion: string;
  readonly targetOutputs: readonly TargetOutputSpec[];
  readonly strategy: string;
  readonly qualityPolicy: QualityPolicy;
  readonly resourcePolicy: ResourcePolicy;
  readonly retryPolicy: RetryPolicy;
  readonly capabilitiesUsed: Partial<CapabilityProfile>;
  readonly fallbackStrategy?: string;
  readonly decisionMetadata?: Readonly<Record<string, unknown>>;
  readonly isImmutable: true;
}
