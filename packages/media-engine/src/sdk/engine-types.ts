/**
 * Universal Media Engine (VME) - Engine & SDK Public Contracts
 * Framework-independent types for operation submission, status snapshots, and engine lifecycle.
 */

import type { ProcessOptions } from '../config.js';
import type { VmeErrorDetails } from '../errors.js';
import type { SourceReferenceMetadata } from '../execution/persistence/persisted-record.js';
import type { LifecycleStage } from '../execution/progress/progress-types.js';
import type { OperationPriority } from '../execution/queue/queue-entry.js';
import type { OperationState } from '../execution/state-machine/operation-state.js';
import type { MediaAssetId, MediaOperationId } from '../id.js';
import type { MediaSource } from '../source.js';

export type EngineLifecycleState =
  | 'created'
  | 'ready'
  | 'recovering'
  | 'running'
  | 'disposing'
  | 'disposed';

export interface SubmitOperationRequest {
  readonly operationId?: MediaOperationId | undefined;
  readonly assetId: MediaAssetId;
  readonly source: MediaSource;
  readonly priority?: OperationPriority | undefined;
  readonly options?: ProcessOptions | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly sourceReference?: SourceReferenceMetadata | undefined;
}

export interface OperationHandle {
  readonly operationId: MediaOperationId;
  readonly assetId: MediaAssetId;
}

export interface OperationStatusSnapshot {
  readonly operationId: MediaOperationId;
  readonly assetId: MediaAssetId;
  readonly state: OperationState;
  readonly currentStage?: LifecycleStage | undefined;
  readonly overallProgress: number;
  readonly stageProgress?: number | undefined;
  readonly attempt: number;
  readonly declaredPriority: OperationPriority;
  readonly queuedAt: string;
  readonly updatedAt: string;
  readonly canPause: boolean;
  readonly canResume: boolean;
  readonly canCancel: boolean;
  readonly error?: VmeErrorDetails | undefined;
}
