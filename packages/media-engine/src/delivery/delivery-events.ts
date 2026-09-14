/**
 * Universal Media Engine (VME) - Delivery Events (V2.2)
 * Strongly typed events emitted by the DeliveryController.
 */

import type { NetworkConditionSnapshot } from './network-observer.js';

export interface DeliveryEventMap {
  bufferlow: { bufferedAheadSeconds: number; minBufferSeconds: number; timestamp: number };
  buffercritical: { bufferedAheadSeconds: number; criticalThresholdSeconds: number; timestamp: number };
  throughputupdate: { estimatedBps: number; confidence: number; sampleCount: number; timestamp: number };
  networkchange: NetworkConditionSnapshot;
  deliverysuccess: { uri: string; receivedBytes: number; durationMs: number; timestamp: number };
  deliveryfailure: { uri: string; error: string; durationMs: number; isRetryable: boolean; timestamp: number };
}

export type DeliveryEventType = keyof DeliveryEventMap;

export type DeliveryEventListener<T extends DeliveryEventType> = (event: DeliveryEventMap[T]) => void;

export interface DeliveryEventSubscription {
  unsubscribe(): void;
}

export class DeliveryEventEmitter {
  private readonly _listeners = new Map<DeliveryEventType, Set<(payload: any) => void>>();
  private _isDisposed = false;

  on<T extends DeliveryEventType>(type: T, listener: DeliveryEventListener<T>): DeliveryEventSubscription {
    if (this._isDisposed) {
      return { unsubscribe: () => {} };
    }

    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(listener as (payload: any) => void);

    return {
      unsubscribe: () => {
        set?.delete(listener as (payload: any) => void);
        if (set?.size === 0) {
          this._listeners.delete(type);
        }
      },
    };
  }

  emit<T extends DeliveryEventType>(type: T, payload: DeliveryEventMap[T]): void {
    if (this._isDisposed) {
      return;
    }

    const set = this._listeners.get(type);
    if (set) {
      for (const listener of Array.from(set)) {
        try {
          listener(payload);
        } catch (err) {
          console.error(`Error in delivery event listener for ${type}:`, err);
        }
      }
    }
  }

  dispose(): void {
    this._isDisposed = true;
    this._listeners.clear();
  }
}
