/**
 * Universal Media Engine (VME) - MediaOperation Contract
 * Logical identity and lifecycle contract for a VME media operation.
 * Connects MediaAsset -> MediaOperation -> ProcessingPlan -> ProcessingResult -> ValidationResult -> MediaArtifact(s).
 */

import type { MediaAssetId, MediaOperationId, ProcessingPlanId } from './id.js';

export type MediaOperationKind =
  'analyze' | 'process' | 'transcode' | 'thumbnail' | 'validate' | 'composite' | 'custom';

export interface MediaOperation {
  readonly id: MediaOperationId;
  readonly assetId: MediaAssetId;
  readonly kind: MediaOperationKind;
  readonly planId?: ProcessingPlanId;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
