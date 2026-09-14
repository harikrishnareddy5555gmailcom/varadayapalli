/**
 * Universal Media Engine (VME) - Rendition Event System (V2.5)
 * Strongly typed, synchronous event emitter for rendition orchestration lifecycle.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaArtifact } from '../artifact.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type {
  RenditionPlan,
  RenditionResult,
  RenditionTarget,
} from './rendition-types.js';

export interface RenditionEventMap {
  plancreated: {
    readonly plan: RenditionPlan;
    readonly targets: readonly RenditionTarget[];
  };
  renditionqueued: {
    readonly target: RenditionTarget;
  };
  renditionstarted: {
    readonly target: RenditionTarget;
  };
  renditionprogress: {
    readonly target: RenditionTarget;
    readonly progress: number; // 0.0 to 1.0
    readonly stage: string;
  };
  renditionvalidated: {
    readonly target: RenditionTarget;
    readonly artifact: MediaArtifact;
    readonly passed: boolean;
  };
  renditioncertified: {
    readonly target: RenditionTarget;
    readonly representation: MediaRepresentation;
  };
  renditionfailed: {
    readonly target: RenditionTarget;
    readonly error: string;
  };
  renditionskipped: {
    readonly target: RenditionTarget;
    readonly reason: string;
  };
  completed: {
    readonly result: RenditionResult;
  };
  cancelled: {
    readonly planId: string;
    readonly assetId: string;
    readonly reason: string;
  };
}

export type RenditionEventType = keyof RenditionEventMap;
export type RenditionEventListener<T extends RenditionEventType> = (event: RenditionEventMap[T]) => void;

export interface RenditionEventSubscription {
  unsubscribe(): void;
}

export class RenditionEventEmitter {
  private readonly _listeners = new Map<RenditionEventType, Set<RenditionEventListener<any>>>();

  on<T extends RenditionEventType>(type: T, listener: RenditionEventListener<T>): RenditionEventSubscription {
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(listener);

    return {
      unsubscribe: () => {
        set?.delete(listener);
      },
    };
  }

  once<T extends RenditionEventType>(type: T, listener: RenditionEventListener<T>): RenditionEventSubscription {
    const subscription = this.on(type, (data) => {
      subscription.unsubscribe();
      listener(data);
    });
    return subscription;
  }

  emit<T extends RenditionEventType>(type: T, data: RenditionEventMap[T]): void {
    const set = this._listeners.get(type);
    if (!set || set.size === 0) return;

    for (const listener of Array.from(set)) {
      try {
        listener(data);
      } catch (err) {
        // Prevent listener errors from breaking orchestrator flow
        console.error(`[RenditionEventEmitter] Error in listener for event "${type}":`, err);
      }
    }
  }

  removeAllListeners(): void {
    this._listeners.clear();
  }
}
