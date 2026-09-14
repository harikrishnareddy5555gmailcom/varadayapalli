/**
 * Universal Media Engine (VME) - Browser IndexedDB Persistence Adapter
 * Durable storage implementation using browser IndexedDB with versioned schema and atomic transactions.
 */

import { VmeError } from '../../../errors.js';
import type { MediaOperationId } from '../../../id.js';
import type { PersistedOperationRecord } from '../../../execution/persistence/persisted-record.js';
import type { OperationPersistencePort } from '../../../execution/persistence/persistence-port.js';
import { TERMINAL_OPERATION_STATES } from '../../../execution/state-machine/operation-state.js';

export interface IndexedDbPersistenceOptions {
  readonly dbName?: string | undefined;
  readonly version?: number | undefined;
  readonly indexedDbFactory?: IDBFactory | undefined;
}

const DEFAULT_DB_NAME = 'vme_operations_db';
const DEFAULT_VERSION = 1;

export class IndexedDbPersistenceAdapter implements OperationPersistencePort {
  private readonly _dbName: string;
  private readonly _version: number;
  private readonly _idbFactory: IDBFactory;
  private _dbPromise?: Promise<IDBDatabase> | undefined;

  constructor(options?: IndexedDbPersistenceOptions) {
    this._dbName = options?.dbName ?? DEFAULT_DB_NAME;
    this._version = options?.version ?? DEFAULT_VERSION;
    this._idbFactory =
      options?.indexedDbFactory ??
      (typeof indexedDB !== 'undefined' ? indexedDB : (undefined as unknown as IDBFactory));
  }

  private async _getDb(): Promise<IDBDatabase> {
    if (this._dbPromise) {
      return this._dbPromise;
    }

    if (!this._idbFactory) {
      throw new VmeError({
        category: 'STORAGE',
        code: 'ERR_INDEXEDDB_UNAVAILABLE',
        message: 'IndexedDB is not available in the current runtime environment',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this._dbPromise = new Promise((resolve, reject) => {
      const request = this._idbFactory.open(this._dbName, this._version);

      request.onupgradeneeded = (event) => {
        const db = request.result;
        const oldVersion = event.oldVersion;

        if (oldVersion < 1) {
          // Schema Version 1: Operations store
          if (!db.objectStoreNames.contains('operations')) {
            const opStore = db.createObjectStore('operations', { keyPath: 'operationId' });
            opStore.createIndex('state', 'state', { unique: false });
            opStore.createIndex('assetId', 'assetId', { unique: false });
            opStore.createIndex('declaredPriority', 'declaredPriority', { unique: false });
            opStore.createIndex('updatedAt', 'updatedAt', { unique: false });
          }

          // Schema Version 1: Queue metadata store
          if (!db.objectStoreNames.contains('queue_metadata')) {
            const queueStore = db.createObjectStore('queue_metadata', { keyPath: 'operationId' });
            queueStore.createIndex('declaredPriority', 'declaredPriority', { unique: false });
            queueStore.createIndex('queuedAt', 'queuedAt', { unique: false });
          }
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        reject(
          new VmeError({
            category: 'STORAGE',
            code: 'ERR_INDEXEDDB_OPEN_FAILED',
            message: `Failed to open IndexedDB '${this._dbName}': ${request.error?.message ?? 'Unknown error'}`,
            isRetryable: true,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
      };
    });

    return this._dbPromise;
  }

  async saveOperation(record: PersistedOperationRecord): Promise<void> {
    const db = await this._getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['operations', 'queue_metadata'], 'readwrite');
      const opStore = tx.objectStore('operations');
      const queueStore = tx.objectStore('queue_metadata');

      opStore.put(record);

      if (!TERMINAL_OPERATION_STATES.has(record.state as 'completed' | 'cancelled')) {
        queueStore.put({
          operationId: record.operationId,
          assetId: record.assetId,
          declaredPriority: record.declaredPriority,
          queuedAt: record.queuedAt,
          updatedAt: record.updatedAt,
        });
      } else {
        queueStore.delete(record.operationId);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(
          new VmeError({
            category: 'STORAGE',
            code: 'ERR_INDEXEDDB_WRITE_FAILED',
            message: `Failed to save operation '${record.operationId}': ${tx.error?.message ?? 'Unknown error'}`,
            operationId: record.operationId,
            isRetryable: true,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
    });
  }

  async getOperation(operationId: MediaOperationId): Promise<PersistedOperationRecord | undefined> {
    const db = await this._getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('operations', 'readonly');
      const store = tx.objectStore('operations');
      const request = store.get(operationId);

      request.onsuccess = () => resolve(request.result as PersistedOperationRecord | undefined);
      request.onerror = () =>
        reject(
          new VmeError({
            category: 'STORAGE',
            code: 'ERR_INDEXEDDB_READ_FAILED',
            message: `Failed to get operation '${operationId}': ${request.error?.message ?? 'Unknown error'}`,
            operationId,
            isRetryable: true,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
    });
  }

  async updateOperation(record: PersistedOperationRecord): Promise<void> {
    return this.saveOperation(record);
  }

  async deleteOperation(operationId: MediaOperationId): Promise<boolean> {
    const db = await this._getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['operations', 'queue_metadata'], 'readwrite');
      const opStore = tx.objectStore('operations');
      const queueStore = tx.objectStore('queue_metadata');

      opStore.delete(operationId);
      queueStore.delete(operationId);

      tx.oncomplete = () => resolve(true);
      tx.onerror = () =>
        reject(
          new VmeError({
            category: 'STORAGE',
            code: 'ERR_INDEXEDDB_DELETE_FAILED',
            message: `Failed to delete operation '${operationId}': ${tx.error?.message ?? 'Unknown error'}`,
            operationId,
            isRetryable: true,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
    });
  }

  async listNonTerminalOperations(): Promise<readonly PersistedOperationRecord[]> {
    const all = await this.listAllOperations();
    return all.filter((r) => !TERMINAL_OPERATION_STATES.has(r.state as 'completed' | 'cancelled'));
  }

  async listAllOperations(): Promise<readonly PersistedOperationRecord[]> {
    const db = await this._getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('operations', 'readonly');
      const store = tx.objectStore('operations');
      const request = store.getAll();

      request.onsuccess = () => resolve((request.result ?? []) as PersistedOperationRecord[]);
      request.onerror = () =>
        reject(
          new VmeError({
            category: 'STORAGE',
            code: 'ERR_INDEXEDDB_READ_FAILED',
            message: `Failed to list operations: ${request.error?.message ?? 'Unknown error'}`,
            isRetryable: true,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
    });
  }

  async clear(): Promise<void> {
    const db = await this._getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['operations', 'queue_metadata'], 'readwrite');
      tx.objectStore('operations').clear();
      tx.objectStore('queue_metadata').clear();

      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(
          new VmeError({
            category: 'STORAGE',
            code: 'ERR_INDEXEDDB_CLEAR_FAILED',
            message: `Failed to clear stores: ${tx.error?.message ?? 'Unknown error'}`,
            isRetryable: true,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
    });
  }
}
