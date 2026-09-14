/**
 * Universal Media Engine (VME) - Packaging Provider Registry (V2.9)
 * Provider-neutral extensible registry for custom and platform packaging strategies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { PackagingFormat } from '../../streaming/packaging/packaging-types.js';
import type { PackagingStrategy } from '../../streaming/packaging/packaging-port.js';

export class PackagingProviderRegistry {
  private readonly _providers = new Map<string, PackagingStrategy>();
  private readonly _formatMap = new Map<PackagingFormat, PackagingStrategy>();
  private _isDisposed = false;

  get size(): number {
    return this._providers.size;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  /**
   * Registers a packaging provider strategy. Rejects duplicate IDs.
   */
  register(provider: PackagingStrategy): void {
    if (this._isDisposed) {
      throw new Error('Cannot register provider in a disposed PackagingProviderRegistry');
    }
    if (!provider || !provider.id || !provider.format) {
      throw new Error('Invalid PackagingStrategy provided');
    }
    if (this._providers.has(provider.id)) {
      throw new Error(`Packaging provider "${provider.id}" is already registered`);
    }

    this._providers.set(provider.id, provider);
    this._formatMap.set(provider.format, provider);
  }

  /**
   * Retrieves a provider by strategy ID.
   */
  get(id: string): PackagingStrategy | undefined {
    return this._providers.get(id);
  }

  /**
   * Retrieves a provider by PackagingFormat.
   */
  getByFormat(format: PackagingFormat): PackagingStrategy | undefined {
    return this._formatMap.get(format);
  }

  /**
   * Checks if a provider ID exists.
   */
  has(id: string): boolean {
    return this._providers.has(id);
  }

  /**
   * Removes a provider by ID.
   */
  remove(id: string): boolean {
    const provider = this._providers.get(id);
    if (!provider) return false;

    this._providers.delete(id);
    if (this._formatMap.get(provider.format)?.id === id) {
      this._formatMap.delete(provider.format);
    }
    return true;
  }

  /**
   * Lists all registered packaging providers.
   */
  list(): readonly PackagingStrategy[] {
    return Array.from(this._providers.values());
  }

  /**
   * Disposes the registry.
   */
  dispose(): void {
    this._isDisposed = true;
    this._providers.clear();
    this._formatMap.clear();
  }
}
