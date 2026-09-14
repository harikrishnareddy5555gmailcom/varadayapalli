/**
 * Universal Media Engine (VME) - Persistence Port
 * Framework-independent storage interface for durable operation lifecycles and recovery scans.
 */

import type { MediaOperationId } from '../../id.js';
import type { PersistedOperationRecord } from './persisted-record.js';

export interface OperationPersistencePort {
  saveOperation(record: PersistedOperationRecord): Promise<void>;
  getOperation(operationId: MediaOperationId): Promise<PersistedOperationRecord | undefined>;
  updateOperation(record: PersistedOperationRecord): Promise<void>;
  deleteOperation(operationId: MediaOperationId): Promise<boolean>;
  listNonTerminalOperations(): Promise<readonly PersistedOperationRecord[]>;
  listAllOperations(): Promise<readonly PersistedOperationRecord[]>;
  clear(): Promise<void>;
}
