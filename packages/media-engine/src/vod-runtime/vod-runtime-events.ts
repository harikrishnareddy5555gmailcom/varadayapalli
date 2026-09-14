/**
 * Universal Media Engine (VME) - VOD Runtime Events (V3.1)
 * Strongly-typed event emitter for VOD runtime lifecycle and delivery telemetry.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaSegment } from '../streaming/segment-types.js';
import type { SegmentDeliveryResult, SeekResult } from './vod-runtime-types.js';

export interface SegmentRequestedPayload {
  readonly segment: MediaSegment;
  readonly priority: string;
  readonly timestamp: number;
}

export interface SegmentCachedPayload {
  readonly segment: MediaSegment;
  readonly byteLength: number;
  readonly timestamp: number;
}

export interface SegmentFetchStartedPayload {
  readonly segment: MediaSegment;
  readonly taskId: string;
  readonly timestamp: number;
}

export interface SegmentDeliveredPayload {
  readonly result: SegmentDeliveryResult;
  readonly timestamp: number;
}

export interface SegmentFailedPayload {
  readonly segment: MediaSegment;
  readonly error: string;
  readonly attemptCount: number;
  readonly timestamp: number;
}

export interface SegmentCancelledPayload {
  readonly segment: MediaSegment;
  readonly reason: string;
  readonly timestamp: number;
}

export interface PrefetchStartedPayload {
  readonly segment: MediaSegment;
  readonly targetBufferSeconds: number;
  readonly timestamp: number;
}

export interface PrefetchCompletedPayload {
  readonly segment: MediaSegment;
  readonly fromCache: boolean;
  readonly timestamp: number;
}

export interface BufferLowPayload {
  readonly bufferedAheadSeconds: number;
  readonly minBufferSeconds: number;
  readonly timestamp: number;
}

export interface BufferCriticalPayload {
  readonly bufferedAheadSeconds: number;
  readonly criticalThresholdSeconds: number;
  readonly timestamp: number;
}

export interface SeekStartedPayload {
  readonly seekId: string;
  readonly targetTimeSeconds: number;
  readonly timestamp: number;
}

export interface SeekReadyPayload {
  readonly result: SeekResult;
  readonly timestamp: number;
}

export interface SeekFailedPayload {
  readonly seekId: string;
  readonly error: string;
  readonly timestamp: number;
}

export interface RuntimeErrorPayload {
  readonly error: string;
  readonly category: string;
  readonly timestamp: number;
}

export interface RuntimeDisposedPayload {
  readonly timestamp: number;
}

export interface VodRuntimeEventMap {
  segmentrequested: SegmentRequestedPayload;
  segmentcached: SegmentCachedPayload;
  segmentfetchstarted: SegmentFetchStartedPayload;
  segmentdelivered: SegmentDeliveredPayload;
  segmentfailed: SegmentFailedPayload;
  segmentcancelled: SegmentCancelledPayload;
  prefetchstarted: PrefetchStartedPayload;
  prefetchcompleted: PrefetchCompletedPayload;
  bufferlow: BufferLowPayload;
  buffercritical: BufferCriticalPayload;
  seekstarted: SeekStartedPayload;
  seekready: SeekReadyPayload;
  seekfailed: SeekFailedPayload;
  runtimeerror: RuntimeErrorPayload;
  disposed: RuntimeDisposedPayload;
}

export type VodRuntimeEventType = keyof VodRuntimeEventMap;
export type VodRuntimeEventListener<T extends VodRuntimeEventType> = (
  payload: VodRuntimeEventMap[T],
) => void;

export interface VodRuntimeEventSubscription {
  unsubscribe(): void;
}

export class VodRuntimeEventEmitter {
  private readonly _listeners = new Map<
    VodRuntimeEventType,
    Set<VodRuntimeEventListener<any>>
  >();
  private _isDisposed = false;

  on<T extends VodRuntimeEventType>(
    type: T,
    listener: VodRuntimeEventListener<T>,
  ): VodRuntimeEventSubscription {
    if (this._isDisposed) {
      return { unsubscribe: () => {} };
    }

    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(listener);

    return {
      unsubscribe: () => {
        const currentSet = this._listeners.get(type);
        if (currentSet) {
          currentSet.delete(listener);
          if (currentSet.size === 0) {
            this._listeners.delete(type);
          }
        }
      },
    };
  }

  emit<T extends VodRuntimeEventType>(type: T, payload: VodRuntimeEventMap[T]): void {
    if (this._isDisposed) return;
    const set = this._listeners.get(type);
    if (!set || set.size === 0) return;

    for (const listener of Array.from(set)) {
      try {
        listener(payload);
      } catch (err) {
        console.error(`Error in VodRuntimeEvent listener for '${type}':`, err);
      }
    }
  }

  dispose(): void {
    this._isDisposed = true;
    this._listeners.clear();
  }
}
