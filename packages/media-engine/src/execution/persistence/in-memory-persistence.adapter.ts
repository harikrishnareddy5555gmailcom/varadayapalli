/**
 * Universal Media Engine (VME) - In-Memory Persistence Adapter
 * Clean, transactional in-memory implementation of OperationPersistencePort for testing and headless environments.
 */

import { TERMINAL_OPERATION_STATES } from '../state-machine/operation-state.js';
import type { MediaOperationId } from '../../id.js';
import type { PersistedOperationRecord } from './persisted-record.js';
import type { OperationPersistencePort } from './persistence-port.js';

export class InMemoryPersistenceAdapter implements OperationPersistencePort {
  private readonly _records: Map<MediaOperationId, PersistedOperationRecord> = new Map();

  async saveOperation(record: PersistedOperationRecord): Promise<void> {
    this._records.set(record.operationId, { ...record });
  }

  async getOperation(operationId: MediaOperationId): Promise<PersistedOperationRecord | undefined> {
    const record = this._records.get(operationId);
    return record ? { ...record } : undefined;
  }

  async updateOperation(record: PersistedOperationRecord): Promise<void> {
    this._records.set(record.operationId, { ...record });
  }

  async deleteOperation(operationId: MediaOperationId): Promise<boolean> {
    return this._records.delete(operationId);
  }

  async listNonTerminalOperations(): Promise<readonly PersistedOperationRecord[]> {
    const all = Array.from(this._records.values());
    return all.filter((r) => !TERMINAL_OPERATION_STATES.has(r.state as 'completed' | 'cancelled'));
  }

  async listAllOperations(): Promise<readonly PersistedOperationRecord[]> {
    return Array.from(this._records.values());
  }

  async clear(): Promise<void> {
    this._records.clear();
  }
}
