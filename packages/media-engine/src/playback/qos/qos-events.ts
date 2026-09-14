/**
 * Universal Media Engine (VME) - QoS Event Emitter & Types (V2.3)
 * Lightweight, strongly typed event emitter for QoS observations and health transitions.
 * Pure platform-agnostic TypeScript.
 */

import type { QoSClassification, QoSDiagnostic, QoSSnapshot } from './qos-types.js';

export interface QoSEventMap {
  readonly qosupdate: { readonly snapshot: QoSSnapshot };
  readonly qosdegraded: {
    readonly snapshot: QoSSnapshot;
    readonly previousClassification: QoSClassification;
    readonly currentClassification: QoSClassification;
  };
  readonly qosrecovered: {
    readonly snapshot: QoSSnapshot;
    readonly previousClassification: QoSClassification;
    readonly currentClassification: QoSClassification;
  };
  readonly diagnostic: { readonly diagnostic: QoSDiagnostic };
  readonly disposed: { readonly timestamp: number };
}

export type QoSEventType = keyof QoSEventMap;
export type QoSEventListener<T extends QoSEventType> = (event: QoSEventMap[T]) => void;

export interface QoSEventSubscription {
  readonly unsubscribe: () => void;
}

export class QoSEventEmitter {
  private readonly _listeners = new Map<QoSEventType, Set<QoSEventListener<any>>>();

  on<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription {
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(listener);

    return {
      unsubscribe: () => {
        set?.delete(listener);
        if (set && set.size === 0) {
          this._listeners.delete(type);
        }
      },
    };
  }

  once<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription {
    const subscription = this.on(type, (event) => {
      subscription.unsubscribe();
      listener(event);
    });
    return subscription;
  }

  emit<T extends QoSEventType>(type: T, event: QoSEventMap[T]): void {
    const set = this._listeners.get(type);
    if (set && set.size > 0) {
      for (const listener of Array.from(set)) {
        try {
          listener(event);
        } catch (err) {
          console.error(`[VME QoS] Error in event listener for '${type}':`, err);
        }
      }
    }
  }

  dispose(): void {
    this._listeners.clear();
  }
}
