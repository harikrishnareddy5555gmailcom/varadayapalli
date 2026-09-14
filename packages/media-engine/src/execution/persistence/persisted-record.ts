/**
 * Universal Media Engine (VME) - Persisted Record Contracts & Validation
 * Defines durable operation records, source recoverability states, and corrupt-record validation.
 */

import type { VmeErrorDetails } from '../../errors.js';
import type { MediaAssetId, MediaOperationId } from '../../id.js';
import type { LifecycleStage } from '../progress/progress-types.js';
import type { OperationPriority } from '../queue/queue-entry.js';
import type { OperationState } from '../state-machine/operation-state.js';

export type SourceRecoveryStatus = 'RECOVERABLE' | 'RECOVERY_BLOCKED';

export type RecoveryClassification = 'RECOVERABLE' | 'RECOVERY_BLOCKED' | 'CORRUPT_RECORD';

export interface SourceReferenceMetadata {
  readonly referenceType: 'durable_storage' | 'durable_uri' | 'ephemeral_browser_file' | 'custom';
  readonly identifier?: string | undefined;
  readonly uri?: string | undefined;
  readonly sizeBytes?: number | undefined;
  readonly mimeType?: string | undefined;
  readonly name?: string | undefined;
  readonly lastModified?: number | undefined;
}

export interface PersistedOperationRecord {
  readonly operationId: MediaOperationId;
  readonly assetId: MediaAssetId;
  readonly state: OperationState;
  readonly declaredPriority: OperationPriority;
  readonly queuedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly currentStage?: LifecycleStage | undefined;
  readonly stageProgress?: number | undefined;
  readonly overallProgress: number;
  readonly attempt: number;
  readonly sourceReference: SourceReferenceMetadata;
  readonly sourceRecoveryStatus: SourceRecoveryStatus;
  readonly processingCheckpoint?: {
    readonly isResumable: boolean;
    readonly checkpointData?: Readonly<Record<string, unknown>> | undefined;
  } | undefined;
  readonly uploadMetadata?: {
    readonly uploadId?: string | undefined;
    readonly bytesUploaded?: number | undefined;
    readonly totalBytes?: number | undefined;
  } | undefined;
  readonly retryMetadata?: {
    readonly retryCount: number;
    readonly maxRetries: number;
    readonly lastError?: VmeErrorDetails | undefined;
  } | undefined;
  readonly lastError?: VmeErrorDetails | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface ClassifiedOperation {
  readonly record: PersistedOperationRecord;
  readonly classification: RecoveryClassification;
  readonly reason: string;
}

export interface RecoveryScanResult {
  readonly totalScanned: number;
  readonly recoverable: readonly ClassifiedOperation[];
  readonly recoveryBlocked: readonly ClassifiedOperation[];
  readonly corrupt: readonly { readonly rawRecord: unknown; readonly reason: string }[];
}

const VALID_STATES = new Set<OperationState>([
  'queued',
  'analyzing',
  'planned',
  'processing',
  'validating',
  'uploading',
  'paused',
  'cancelling',
  'completed',
  'failed',
  'cancelled',
]);

const VALID_PRIORITIES = new Set<OperationPriority>(['HIGH', 'NORMAL', 'LOW', 'BACKGROUND']);

const VALID_STAGES = new Set<LifecycleStage>([
  'analyzing',
  'planning',
  'processing',
  'validating',
  'uploading',
]);

export function validatePersistedRecord(
  raw: unknown,
): { isValid: true; record: PersistedOperationRecord } | { isValid: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { isValid: false, reason: 'Record must be a non-null object' };
  }

  const r = raw as Record<string, unknown>;

  if (typeof r.operationId !== 'string' || !r.operationId.trim()) {
    return { isValid: false, reason: 'Missing or invalid operationId' };
  }

  if (typeof r.assetId !== 'string' || !r.assetId.trim()) {
    return { isValid: false, reason: 'Missing or invalid assetId' };
  }

  if (typeof r.state !== 'string' || !VALID_STATES.has(r.state as OperationState)) {
    return { isValid: false, reason: `Invalid operation state: '${r.state}'` };
  }

  if (typeof r.declaredPriority !== 'string' || !VALID_PRIORITIES.has(r.declaredPriority as OperationPriority)) {
    return { isValid: false, reason: `Invalid declared priority: '${r.declaredPriority}'` };
  }

  if (typeof r.queuedAt !== 'string' || isNaN(Date.parse(r.queuedAt))) {
    return { isValid: false, reason: 'Invalid or missing queuedAt ISO timestamp' };
  }

  if (typeof r.createdAt !== 'string' || isNaN(Date.parse(r.createdAt))) {
    return { isValid: false, reason: 'Invalid or missing createdAt ISO timestamp' };
  }

  if (typeof r.updatedAt !== 'string' || isNaN(Date.parse(r.updatedAt))) {
    return { isValid: false, reason: 'Invalid or missing updatedAt ISO timestamp' };
  }

  if (typeof r.overallProgress !== 'number' || r.overallProgress < 0 || r.overallProgress > 1 || isNaN(r.overallProgress)) {
    return { isValid: false, reason: `Invalid overallProgress: ${r.overallProgress} (must be 0.0 to 1.0)` };
  }

  if (r.stageProgress !== undefined && (typeof r.stageProgress !== 'number' || r.stageProgress < 0 || r.stageProgress > 1 || isNaN(r.stageProgress))) {
    return { isValid: false, reason: `Invalid stageProgress: ${r.stageProgress}` };
  }

  if (r.currentStage !== undefined && (typeof r.currentStage !== 'string' || !VALID_STAGES.has(r.currentStage as LifecycleStage))) {
    return { isValid: false, reason: `Invalid currentStage: '${r.currentStage}'` };
  }

  if (typeof r.attempt !== 'number' || r.attempt < 1 || !Number.isInteger(r.attempt)) {
    return { isValid: false, reason: `Invalid attempt number: ${r.attempt}` };
  }

  if (!r.sourceReference || typeof r.sourceReference !== 'object') {
    return { isValid: false, reason: 'Missing sourceReference metadata' };
  }

  if (r.sourceRecoveryStatus !== 'RECOVERABLE' && r.sourceRecoveryStatus !== 'RECOVERY_BLOCKED') {
    return { isValid: false, reason: `Invalid sourceRecoveryStatus: '${r.sourceRecoveryStatus}'` };
  }

  return {
    isValid: true,
    record: r as unknown as PersistedOperationRecord,
  };
}
