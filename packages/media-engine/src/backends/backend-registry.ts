/**
 * Universal Media Engine (VME) - BackendRegistry
 * Lightweight runtime registry for registering, looking up, and managing processing backends.
 */

import type { MediaProcessingBackend } from './processing-backend.js';

export class BackendRegistry {
  private readonly _backends: Map<string, MediaProcessingBackend> = new Map();

  register(backend: MediaProcessingBackend): void {
    this._backends.set(backend.id, backend);
  }

  get(id: string): MediaProcessingBackend | undefined {
    return this._backends.get(id);
  }

  has(id: string): boolean {
    return this._backends.has(id);
  }

  list(): readonly MediaProcessingBackend[] {
    return Array.from(this._backends.values());
  }

  unregister(id: string): boolean {
    return this._backends.delete(id);
  }

  clear(): void {
    this._backends.clear();
  }
}
