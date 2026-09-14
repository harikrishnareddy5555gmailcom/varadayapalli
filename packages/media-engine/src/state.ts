/**
 * Universal Media Engine (VME) - Lifecycle State Models
 * Distinct domain states for processing, upload, and queue lifecycles.
 */

export type ProcessingState =
  | 'CREATED'
  | 'ANALYZING'
  | 'PLANNED'
  | 'PROCESSING'
  | 'VALIDATING'
  | 'COMPLETED'
  | 'PAUSED'
  | 'RETRYING'
  | 'FAILED'
  | 'CANCELLED';

export type UploadState =
  'CREATED' | 'QUEUED' | 'UPLOADING' | 'PAUSED' | 'RETRYING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export type QueueState =
  'CREATED' | 'QUEUED' | 'DISPATCHED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
