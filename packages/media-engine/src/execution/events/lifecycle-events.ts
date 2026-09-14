/**
 * Universal Media Engine (VME) - Operation Lifecycle Event Contracts
 * Strongly typed, ordered, immutable event definitions for operation execution.
 */

import type { VmeErrorDetails } from '../../errors.js';
import type { EventId, MediaOperationId } from '../../id.js';
import type { LifecycleStage } from '../progress/progress-types.js';

export type OperationLifecycleEventType =
  | 'created'
  | 'queued'
  | 'started'
  | 'stageStarted'
  | 'progress'
  | 'stageCompleted'
  | 'paused'
  | 'resumed'
  | 'retryScheduled'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface OperationLifecycleEvent {
  readonly eventId: EventId;
  readonly operationId: MediaOperationId;
  readonly type: OperationLifecycleEventType;
  readonly timestamp: string;
  readonly sequenceNumber: number;
  readonly stage?: LifecycleStage | undefined;
  readonly stageProgress?: number | undefined;
  readonly overallProgress?: number | undefined;
  readonly isIndeterminate?: boolean | undefined;
  readonly error?: VmeErrorDetails | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
