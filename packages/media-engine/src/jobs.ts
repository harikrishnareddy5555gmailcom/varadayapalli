/**
 * Universal Media Engine (VME) - UploadJob & QueueJob Contracts
 * Dedicated contracts for upload execution and task scheduling lifecycles.
 */

import type { MediaArtifactId, MediaOperationId, QueueJobId, UploadJobId } from './id.js';
import type { OperationProgress } from './progress.js';
import type { QueueState, UploadState } from './state.js';
import type { StorageLocation } from './storage.js';

export interface UploadJob {
  readonly id: UploadJobId;
  readonly operationId?: MediaOperationId;
  readonly artifactId: MediaArtifactId;
  readonly targetLocation: StorageLocation;
  readonly state: UploadState;
  readonly progress?: OperationProgress;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface QueueJob {
  readonly id: QueueJobId;
  readonly operationId: MediaOperationId;
  readonly priority: number;
  readonly state: QueueState;
  readonly createdAt: string;
  readonly scheduledAt?: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
}
