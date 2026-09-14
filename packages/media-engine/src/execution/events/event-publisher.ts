/**
 * Universal Media Engine (VME) - Operation Event Publisher
 * Framework-independent subscriber mechanism with strict listener isolation and immutability.
 */

import type { MediaOperationId } from '../../id.js';
import type {
  OperationLifecycleEvent,
  OperationLifecycleEventType,
} from './lifecycle-events.js';

export interface EventFilter {
  readonly operationId?: MediaOperationId | undefined;
  readonly type?: OperationLifecycleEventType | undefined;
}

export type OperationEventListener = (event: Readonly<OperationLifecycleEvent>) => void;

interface Subscription {
  readonly listener: OperationEventListener;
  readonly filter?: EventFilter | undefined;
}

export interface OperationEventPublisherOptions {
  readonly onError?: ((err: unknown, event: Readonly<OperationLifecycleEvent>) => void) | undefined;
}

export class OperationEventPublisher {
  private readonly _subscriptions: Set<Subscription> = new Set();
  private readonly _onError?: ((err: unknown, event: Readonly<OperationLifecycleEvent>) => void) | undefined;

  constructor(options?: OperationEventPublisherOptions) {
    this._onError = options?.onError;
  }

  subscribe(listener: OperationEventListener, filter?: EventFilter): () => void {
    const sub: Subscription = { listener, filter };
    this._subscriptions.add(sub);

    return () => {
      this._subscriptions.delete(sub);
    };
  }

  publish(event: OperationLifecycleEvent): void {
    const immutableEvent = Object.freeze({ ...event });

    for (const sub of this._subscriptions) {
      if (sub.filter) {
        if (sub.filter.operationId && sub.filter.operationId !== immutableEvent.operationId) {
          continue;
        }
        if (sub.filter.type && sub.filter.type !== immutableEvent.type) {
          continue;
        }
      }

      try {
        sub.listener(immutableEvent);
      } catch (err) {
        // LISTENER ISOLATION: Failing listeners must not break execution or prevent other subscribers
        // from receiving events
        if (this._onError) {
          this._onError(err, immutableEvent);
        }
      }
    }
  }

  listenerCount(): number {
    return this._subscriptions.size;
  }

  clear(): void {
    this._subscriptions.clear();
  }
}
