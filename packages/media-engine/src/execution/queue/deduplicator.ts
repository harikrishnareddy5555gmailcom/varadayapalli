/**
 * Universal Media Engine (VME) - Queue Operation Deduplicator
 * Provides optional deduplication key tracking for concurrent operation deduplication.
 */

import type { MediaOperationId } from '../../id.js';

export class QueueDeduplicator {
  private readonly _activeKeys: Map<string, MediaOperationId> = new Map();

  tryRegister(key: string, operationId: MediaOperationId): boolean {
    if (this._activeKeys.has(key)) {
      return false;
    }
    this._activeKeys.set(key, operationId);
    return true;
  }

  unregister(key: string): boolean {
    return this._activeKeys.delete(key);
  }

  isRegistered(key: string): boolean {
    return this._activeKeys.has(key);
  }

  getOperationId(key: string): MediaOperationId | undefined {
    return this._activeKeys.get(key);
  }

  clear(): void {
    this._activeKeys.clear();
  }
}
