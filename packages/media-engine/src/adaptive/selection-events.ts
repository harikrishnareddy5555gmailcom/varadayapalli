/**
 * Universal Media Engine (VME) - Adaptive Selection Events (V2.6)
 * Strongly typed observational event system for adaptive representation evaluation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { RepresentationSelectionDecision } from './selection-types.js';

export interface SelectionEventMap {
  selectionevaluated: {
    readonly decision: RepresentationSelectionDecision;
  };
  selectionchanged: {
    readonly fromKey?: string | undefined;
    readonly toKey: string;
    readonly reason: string;
  };
  selectionheld: {
    readonly currentKey: string;
    readonly proposedKey: string;
    readonly holdCount: number;
    readonly requiredHolds: number;
  };
  selectionblocked: {
    readonly candidateKey: string;
    readonly reason: string;
  };
}

export type SelectionEventType = keyof SelectionEventMap;
export type SelectionEventListener<T extends SelectionEventType> = (event: SelectionEventMap[T]) => void;

export interface SelectionEventSubscription {
  unsubscribe(): void;
}

export class SelectionEventEmitter {
  private readonly _listeners = new Map<SelectionEventType, Set<SelectionEventListener<any>>>();

  on<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription {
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

  once<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription {
    const subscription = this.on(type, (data) => {
      subscription.unsubscribe();
      listener(data);
    });
    return subscription;
  }

  emit<T extends SelectionEventType>(type: T, data: SelectionEventMap[T]): void {
    const set = this._listeners.get(type);
    if (!set || set.size === 0) return;

    for (const listener of Array.from(set)) {
      try {
        listener(data);
      } catch (err) {
        console.error(`[SelectionEventEmitter] Error in listener for event "${type}":`, err);
      }
    }
  }

  removeAllListeners(): void {
    this._listeners.clear();
  }
}
