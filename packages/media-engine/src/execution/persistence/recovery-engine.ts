/**
 * Universal Media Engine (VME) - Recovery Engine
 * Scans persisted non-terminal operations, classifies recovery status, and reconstructs queue entries.
 */

import { VmeError } from '../../errors.js';
import type { MediaOperationId } from '../../id.js';
import type { QueueEntry } from '../queue/queue-entry.js';
import type {
  ClassifiedOperation,
  PersistedOperationRecord,
  RecoveryScanResult,
  SourceReferenceMetadata,
} from './persisted-record.js';
import { validatePersistedRecord } from './persisted-record.js';
import type { OperationPersistencePort } from './persistence-port.js';

export interface RecoveryEngineOptions {
  readonly clock?: (() => number) | undefined;
}

export class RecoveryEngine {
  private readonly _persistence: OperationPersistencePort;
  private readonly _clock: () => number;

  constructor(persistence: OperationPersistencePort, options?: RecoveryEngineOptions) {
    this._persistence = persistence;
    this._clock = options?.clock ?? (() => Date.now());
  }

  async scan(): Promise<RecoveryScanResult> {
    const rawRecords = await this._persistence.listNonTerminalOperations();

    const recoverable: ClassifiedOperation[] = [];
    const recoveryBlocked: ClassifiedOperation[] = [];
    const corrupt: { rawRecord: unknown; reason: string }[] = [];

    for (const raw of rawRecords) {
      const validation = validatePersistedRecord(raw);

      if (!validation.isValid) {
        corrupt.push({
          rawRecord: raw,
          reason: validation.reason,
        });
        continue;
      }

      const record = validation.record;

      // 1. Check Source Recoverability
      if (record.sourceRecoveryStatus === 'RECOVERY_BLOCKED') {
        recoveryBlocked.push({
          record,
          classification: 'RECOVERY_BLOCKED',
          reason: 'Source reference is ephemeral/missing and must be explicitly reattached',
        });
        continue;
      }

      // 2. Failed State Assessment
      if (record.state === 'failed') {
        const retryMeta = record.retryMetadata;
        if (retryMeta && retryMeta.retryCount < retryMeta.maxRetries) {
          recoverable.push({
            record,
            classification: 'RECOVERABLE',
            reason: `Failed operation eligible for retry (${retryMeta.retryCount + 1}/${retryMeta.maxRetries})`,
          });
        } else {
          recoveryBlocked.push({
            record,
            classification: 'RECOVERY_BLOCKED',
            reason: 'Failed operation with retry budget exhausted',
          });
        }
        continue;
      }

      // 3. Processing Interruption Assessment
      if (record.state === 'processing') {
        if (record.processingCheckpoint?.isResumable) {
          recoverable.push({
            record,
            classification: 'RECOVERABLE',
            reason: 'Resumable processing checkpoint found',
          });
        } else {
          recoverable.push({
            record,
            classification: 'RECOVERABLE',
            reason: 'Interrupted processing will safely restart from the beginning of the processing stage',
          });
        }
        continue;
      }

      // 4. Standard Recoverable States (queued, analyzing, planned, validating, uploading, paused)
      recoverable.push({
        record,
        classification: 'RECOVERABLE',
        reason: `Operation in '${record.state}' state is fully recoverable`,
      });
    }

    return {
      totalScanned: rawRecords.length,
      recoverable,
      recoveryBlocked,
      corrupt,
    };
  }

  async reattachSource(
    operationId: MediaOperationId,
    sourceRef: SourceReferenceMetadata,
  ): Promise<PersistedOperationRecord> {
    const existing = await this._persistence.getOperation(operationId);
    if (!existing) {
      throw new VmeError({
        category: 'STORAGE',
        code: 'ERR_OPERATION_NOT_FOUND',
        message: `Cannot reattach source to non-existent operation '${operationId}'`,
        operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date(this._clock()).toISOString(),
      });
    }

    const updated: PersistedOperationRecord = {
      ...existing,
      sourceReference: sourceRef,
      sourceRecoveryStatus: 'RECOVERABLE',
      updatedAt: new Date(this._clock()).toISOString(),
    };

    await this._persistence.updateOperation(updated);
    return updated;
  }

  reconstructQueueEntries(scanResult: RecoveryScanResult): readonly QueueEntry[] {
    const entries: QueueEntry[] = [];

    for (const item of scanResult.recoverable) {
      // Exclude terminal or already cancelled states
      if (item.record.state === 'completed' || item.record.state === 'cancelled') {
        continue;
      }

      entries.push({
        operationId: item.record.operationId,
        assetId: item.record.assetId,
        declaredPriority: item.record.declaredPriority,
        queuedAt: item.record.queuedAt,
        isEligible: item.record.state !== 'paused',
        metadata: item.record.metadata,
      });
    }

    return entries;
  }
}
