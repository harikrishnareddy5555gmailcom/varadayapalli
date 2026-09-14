/**
 * Universal Media Engine (VME) - Segment Cache Manager (V3.1)
 * High-level cache manager wrapping V2.8 SegmentCachePort with telemetry and event integration.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { SegmentCachePort } from '../streaming/delivery/segment-cache.port.js';
import { InMemorySegmentCache } from '../streaming/delivery/segment-cache.port.js';
import type { MediaSegment } from '../streaming/segment-types.js';
import type { RuntimePolicy } from './vod-runtime-types.js';
import type { VodRuntimeEventEmitter } from './vod-runtime-events.js';
import type { VodRuntimeTelemetry } from './vod-runtime-telemetry.js';

export interface SegmentCacheManagerOptions {
  readonly cachePort?: SegmentCachePort | undefined;
  readonly policy?: RuntimePolicy | undefined;
  readonly events?: VodRuntimeEventEmitter | undefined;
  readonly telemetry?: VodRuntimeTelemetry | undefined;
}

export class SegmentCacheManager {
  private readonly _cachePort: SegmentCachePort;
  private readonly _events?: VodRuntimeEventEmitter | undefined;
  private readonly _telemetry?: VodRuntimeTelemetry | undefined;
  private _isDisposed = false;

  constructor(options?: SegmentCacheManagerOptions) {
    this._events = options?.events;
    this._telemetry = options?.telemetry;

    if (options?.cachePort) {
      this._cachePort = options.cachePort;
    } else {
      this._cachePort = new InMemorySegmentCache({
        maxBytes: options?.policy?.cacheMaxBytes ?? 50 * 1024 * 1024,
        maxItems: options?.policy?.cacheMaxItems ?? 100,
      });
    }
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  async has(segment: MediaSegment): Promise<boolean> {
    if (this._isDisposed) return false;
    const res = this._cachePort.has(segment.canonicalKey);
    return res instanceof Promise ? await res : res;
  }

  async get(segment: MediaSegment): Promise<ArrayBuffer | Uint8Array | undefined> {
    if (this._isDisposed) return undefined;
    const res = this._cachePort.get(segment.canonicalKey);
    return res instanceof Promise ? await res : res;
  }

  async put(
    segment: MediaSegment,
    data: ArrayBuffer | Uint8Array,
    byteLength?: number,
  ): Promise<void> {
    if (this._isDisposed) {
      throw new Error('Cannot put into disposed SegmentCacheManager');
    }

    const actualByteLength =
      byteLength ?? (data instanceof Uint8Array ? data.byteLength : data.byteLength);

    const res = this._cachePort.put(segment.canonicalKey, data, actualByteLength);
    if (res instanceof Promise) {
      await res;
    }

    this._events?.emit('segmentcached', {
      segment,
      byteLength: actualByteLength,
      timestamp: Date.now(),
    });

    await this.updateTelemetryStats();
  }

  async remove(segment: MediaSegment): Promise<boolean> {
    if (this._isDisposed) return false;
    const res = this._cachePort.remove(segment.canonicalKey);
    const removed = res instanceof Promise ? await res : res;
    await this.updateTelemetryStats();
    return removed;
  }

  async clear(): Promise<void> {
    if (this._isDisposed) return;
    const res = this._cachePort.clear();
    if (res instanceof Promise) {
      await res;
    }
    await this.updateTelemetryStats();
  }

  async size(): Promise<number> {
    if (this._isDisposed) return 0;
    const res = this._cachePort.size();
    return res instanceof Promise ? await res : res;
  }

  async byteSize(): Promise<number> {
    if (this._isDisposed) return 0;
    const res = this._cachePort.byteSize();
    return res instanceof Promise ? await res : res;
  }

  private async updateTelemetryStats(): Promise<void> {
    if (!this._telemetry) return;
    const [count, bytes] = await Promise.all([this.size(), this.byteSize()]);
    this._telemetry.updateCacheState(count, bytes);
  }

  async dispose(): Promise<void> {
    if (this._isDisposed) return;
    this._isDisposed = true;
    const res = this._cachePort.dispose();
    if (res instanceof Promise) {
      await res;
    }
  }
}
