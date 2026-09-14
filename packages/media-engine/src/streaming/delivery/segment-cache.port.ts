/**
 * Universal Media Engine (VME) - Segment Cache Port & In-Memory Cache (V2.8)
 * Platform-neutral cache interface and bounded in-memory segment cache.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

export interface SegmentCachePort {
  get(key: string): Promise<ArrayBuffer | Uint8Array | undefined> | ArrayBuffer | Uint8Array | undefined;
  put(key: string, data: ArrayBuffer | Uint8Array, byteLength?: number): Promise<void> | void;
  has(key: string): Promise<boolean> | boolean;
  remove(key: string): Promise<boolean> | boolean;
  clear(): Promise<void> | void;
  size(): Promise<number> | number;
  byteSize(): Promise<number> | number;
  dispose(): Promise<void> | void;
}

export interface InMemorySegmentCacheOptions {
  readonly maxItems?: number | undefined;     // Default: 100 segments
  readonly maxBytes?: number | undefined;     // Default: 50MB (52,428,800 bytes)
}

interface CacheEntry {
  readonly key: string;
  readonly data: ArrayBuffer | Uint8Array;
  readonly byteLength: number;
  lastAccessed: number;
}

export class InMemorySegmentCache implements SegmentCachePort {
  private readonly _maxItems: number;
  private readonly _maxBytes: number;
  private readonly _entries = new Map<string, CacheEntry>();
  private _accessCounter = 0;
  private _currentBytes = 0;
  private _isDisposed = false;

  constructor(options?: InMemorySegmentCacheOptions) {
    this._maxItems = options?.maxItems ?? 100;
    this._maxBytes = options?.maxBytes ?? 50 * 1024 * 1024; // 50 MB
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  size(): number {
    return this._entries.size;
  }

  byteSize(): number {
    return this._currentBytes;
  }

  has(key: string): boolean {
    if (this._isDisposed) return false;
    return this._entries.has(key);
  }

  get(key: string): ArrayBuffer | Uint8Array | undefined {
    if (this._isDisposed) return undefined;
    const entry = this._entries.get(key);
    if (!entry) return undefined;

    entry.lastAccessed = ++this._accessCounter;
    return entry.data;
  }

  put(key: string, data: ArrayBuffer | Uint8Array, byteLength?: number): void {
    if (this._isDisposed) {
      throw new Error('Cannot put into a disposed InMemorySegmentCache');
    }
    if (!key || !data) {
      throw new Error('key and data are required for cache put');
    }

    const actualByteLength = byteLength ?? (data instanceof Uint8Array ? data.byteLength : data.byteLength);

    // If existing entry, remove its old size
    const existing = this._entries.get(key);
    if (existing) {
      this._currentBytes -= existing.byteLength;
      this._entries.delete(key);
    }

    // Evict oldest entries until within maxItems and maxBytes
    while (
      (this._entries.size >= this._maxItems || this._currentBytes + actualByteLength > this._maxBytes) &&
      this._entries.size > 0
    ) {
      this.evictOldest();
    }

    this._entries.set(key, {
      key,
      data,
      byteLength: actualByteLength,
      lastAccessed: ++this._accessCounter,
    });
    this._currentBytes += actualByteLength;
  }

  remove(key: string): boolean {
    if (this._isDisposed) return false;
    const entry = this._entries.get(key);
    if (!entry) return false;

    this._currentBytes -= entry.byteLength;
    return this._entries.delete(key);
  }

  clear(): void {
    this._entries.clear();
    this._currentBytes = 0;
  }

  dispose(): void {
    this._isDisposed = true;
    this.clear();
  }

  private evictOldest(): void {
    let oldestKey: string | null = null;
    let oldestCounter = Number.POSITIVE_INFINITY;

    for (const [k, v] of this._entries) {
      if (v.lastAccessed < oldestCounter) {
        oldestCounter = v.lastAccessed;
        oldestKey = k;
      }
    }

    if (oldestKey) {
      this.remove(oldestKey);
    }
  }
}
