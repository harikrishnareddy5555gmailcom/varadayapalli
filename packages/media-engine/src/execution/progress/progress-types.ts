/**
 * Universal Media Engine (VME) - Progress Types & Policy Contracts
 * Strongly typed lifecycle stages, normalized progress snapshots, and policy-driven stage weights.
 */

import type { MediaOperationId } from '../../id.js';
import type { OperationState } from '../state-machine/operation-state.js';

export type LifecycleStage = 'analyzing' | 'planning' | 'processing' | 'validating' | 'uploading';

export interface ProgressWeightPolicy {
  readonly name: string;
  readonly stageWeights: Readonly<Record<LifecycleStage, number>>;
}

export type ProgressPolicy = ProgressWeightPolicy;

export const VIDEO_TRANSCODE_PROGRESS_POLICY: ProgressWeightPolicy = {
  name: 'video-transcode',
  stageWeights: {
    analyzing: 0.05,
    planning: 0.05,
    processing: 0.60,
    validating: 0.10,
    uploading: 0.20,
  },
} as const;

export const DIRECT_UPLOAD_PROGRESS_POLICY: ProgressWeightPolicy = {
  name: 'direct-upload',
  stageWeights: {
    analyzing: 0.05,
    planning: 0.00,
    processing: 0.00,
    validating: 0.05,
    uploading: 0.90,
  },
} as const;

export const FAST_TRIM_PROGRESS_POLICY: ProgressWeightPolicy = {
  name: 'fast-trim',
  stageWeights: {
    analyzing: 0.05,
    planning: 0.05,
    processing: 0.20,
    validating: 0.20,
    uploading: 0.50,
  },
} as const;

export const IMAGE_PROCESSING_PROGRESS_POLICY: ProgressWeightPolicy = {
  name: 'image-processing',
  stageWeights: {
    analyzing: 0.10,
    planning: 0.05,
    processing: 0.45,
    validating: 0.10,
    uploading: 0.30,
  },
} as const;

export const THUMBNAIL_GENERATION_PROGRESS_POLICY: ProgressWeightPolicy = {
  name: 'thumbnail-generation',
  stageWeights: {
    analyzing: 0.10,
    planning: 0.05,
    processing: 0.55,
    validating: 0.10,
    uploading: 0.20,
  },
} as const;

export interface ProgressSnapshot {
  readonly operationId: MediaOperationId;
  readonly state: OperationState;
  readonly stage?: LifecycleStage | undefined;
  readonly stageProgress?: number | undefined; // 0.0 - 1.0 (normalized)
  readonly overallProgress: number; // 0.0 - 1.0 (normalized)
  readonly isIndeterminate: boolean;
  readonly attempt: number;
  readonly timestamp: string;
  readonly detail?: string | undefined;
}

export interface ProgressUpdate {
  readonly stage: LifecycleStage;
  readonly stageProgress?: number | undefined; // 0.0 - 1.0
  readonly isIndeterminate?: boolean | undefined;
  readonly detail?: string | undefined;
  readonly timestamp?: string | undefined;
}
