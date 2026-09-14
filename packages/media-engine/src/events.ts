/**
 * Universal Media Engine (VME) - Event Model
 * Typed, versioned, serializable lifecycle and progress event contracts.
 */

import type { EventId, MediaAssetId, MediaOperationId, QueueJobId, UploadJobId } from './id.js';

export type VmeEventType =
  | 'asset.created'
  | 'analysis.started'
  | 'analysis.completed'
  | 'plan.created'
  | 'processing.started'
  | 'processing.progress'
  | 'processing.completed'
  | 'processing.failed'
  | 'validation.completed'
  | 'upload.queued'
  | 'upload.progress'
  | 'upload.completed'
  | 'upload.failed'
  | 'queue.job.dispatched'
  | 'queue.job.completed'
  | 'queue.job.failed';

export interface VmeEvent {
  readonly id: EventId;
  readonly type: VmeEventType;
  readonly version: string;
  readonly timestamp: string;
  readonly sequenceNumber: number;
  readonly assetId?: MediaAssetId;
  readonly operationId?: MediaOperationId;
  readonly jobId?: UploadJobId | QueueJobId;
  readonly payload: Readonly<Record<string, unknown>>;
}
