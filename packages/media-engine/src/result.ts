/**
 * Universal Media Engine (VME) - Processing & Thumbnail Result Contracts
 * Actual execution outputs and facts.
 */

import type { MediaArtifact } from './artifact.js';
import type { MediaArtifactId, MediaAssetId, MediaOperationId, ProcessingPlanId } from './id.js';

export interface ProcessingMetrics {
  readonly executionTimeMs: number;
  readonly memoryPeakMb?: number;
  readonly cpuTimeMs?: number;
}

export interface ProcessingResult {
  readonly operationId: MediaOperationId;
  readonly planId: ProcessingPlanId;
  readonly producedArtifacts: readonly MediaArtifact[];
  readonly actualFormat: string;
  readonly actualResolution?: {
    readonly width: number;
    readonly height: number;
  };
  readonly actualBitrateBps?: number;
  readonly actualDurationSeconds?: number;
  readonly processingMetrics: ProcessingMetrics;
  readonly compressionRatio?: number;
  readonly warnings: readonly string[];
}

export type ThumbnailKind = 'thumbnail' | 'poster' | 'animated_preview';

export interface ThumbnailItem {
  readonly kind: ThumbnailKind;
  readonly format: string;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly artifactId?: MediaArtifactId;
  readonly timestampOffsetSeconds?: number;
}

export interface ThumbnailResult {
  readonly assetId: MediaAssetId;
  readonly thumbnails: readonly ThumbnailItem[];
}
