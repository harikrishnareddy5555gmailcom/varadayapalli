/**
 * Universal Media Engine (VME) - Packaging Registry (V2.8)
 * Extensible registry for media packaging strategies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { PackagingFormat } from './packaging-types.js';
import type { PackagingStrategy } from './packaging-port.js';

export class PackagingRegistry {
  private readonly _strategies = new Map<string, PackagingStrategy>();
  private readonly _formatMap = new Map<PackagingFormat, PackagingStrategy>();
  private _isDisposed = false;

  get size(): number {
    return this._strategies.size;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  /**
   * Registers a PackagingStrategy. Rejects duplicate strategy IDs unless explicitly removed first.
   */
  register(strategy: PackagingStrategy): void {
    if (this._isDisposed) {
      throw new Error('Cannot register strategy into a disposed PackagingRegistry');
    }
    if (!strategy || !strategy.id || !strategy.format) {
      throw new Error('Invalid PackagingStrategy provided');
    }
    if (this._strategies.has(strategy.id)) {
      throw new Error(`PackagingStrategy with id "${strategy.id}" is already registered`);
    }

    this._strategies.set(strategy.id, strategy);
    this._formatMap.set(strategy.format, strategy);
  }

  /**
   * Retrieves a strategy by unique strategy id.
   */
  get(id: string): PackagingStrategy | undefined {
    return this._strategies.get(id);
  }

  /**
   * Retrieves a strategy by packaging format.
   */
  getByFormat(format: PackagingFormat): PackagingStrategy | undefined {
    return this._formatMap.get(format);
  }

  /**
   * Checks if a strategy id is registered.
   */
  has(id: string): boolean {
    return this._strategies.has(id);
  }

  /**
   * Removes a strategy by id.
   */
  remove(id: string): boolean {
    const strategy = this._strategies.get(id);
    if (!strategy) return false;

    this._strategies.delete(id);
    if (this._formatMap.get(strategy.format)?.id === id) {
      this._formatMap.delete(strategy.format);
    }
    return true;
  }

  /**
   * Lists all registered packaging strategies.
   */
  list(): readonly PackagingStrategy[] {
    return Array.from(this._strategies.values());
  }

  /**
   * Clears all registrations.
   */
  clear(): void {
    this._strategies.clear();
    this._formatMap.clear();
  }

  /**
   * Disposes the registry.
   */
  dispose(): void {
    this._isDisposed = true;
    this.clear();
  }
}
