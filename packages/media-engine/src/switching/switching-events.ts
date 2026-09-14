/**
 * Universal Media Engine (VME) - Representation Switch Events (V2.7)
 * Strongly typed observational event system for representation switching lifecycle.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type {
  RepresentationSwitchRequest,
  SwitchDecision,
  SwitchMode,
  SwitchVerificationResult,
} from './switching-types.js';

export interface SwitchEventMap {
  switchrequested: {
    readonly request: RepresentationSwitchRequest;
  };
  switchapproved: {
    readonly decision: SwitchDecision;
  };
  switchblocked: {
    readonly decision: SwitchDecision;
  };
  switchexecuting: {
    readonly request: RepresentationSwitchRequest;
    readonly mode: SwitchMode;
  };
  switchverified: {
    readonly result: SwitchVerificationResult;
  };
  switchfailed: {
    readonly requestId: string;
    readonly error: string;
    readonly fromKey?: string | undefined;
    readonly toKey: string;
  };
  switchcancelled: {
    readonly requestId: string;
    readonly reason: string;
  };
  switchdeferred: {
    readonly requestId: string;
    readonly reason: string;
  };
}

export type SwitchEventType = keyof SwitchEventMap;
export type SwitchEventListener<T extends SwitchEventType> = (event: SwitchEventMap[T]) => void;

export interface SwitchEventSubscription {
  unsubscribe(): void;
}

export class SwitchEventEmitter {
  private readonly _listeners = new Map<SwitchEventType, Set<SwitchEventListener<any>>>();

  on<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription {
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

  once<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription {
    const subscription = this.on(type, (data) => {
      subscription.unsubscribe();
      listener(data);
    });
    return subscription;
  }

  emit<T extends SwitchEventType>(type: T, data: SwitchEventMap[T]): void {
    const set = this._listeners.get(type);
    if (!set || set.size === 0) return;

    for (const listener of Array.from(set)) {
      try {
        listener(data);
      } catch (err) {
        console.error(`[SwitchEventEmitter] Error in listener for event "${type}":`, err);
      }
    }
  }

  removeAllListeners(): void {
    this._listeners.clear();
  }
}
