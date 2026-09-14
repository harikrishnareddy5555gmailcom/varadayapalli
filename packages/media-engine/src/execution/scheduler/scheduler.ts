/**
 * Universal Media Engine (VME) - Dual-Pool Media Scheduler
 * Governs resource admission, capacity backpressure, queue dispatching, and active operation lifecycles.
 */

import type { MediaOperationId } from '../../id.js';
import type { PriorityQueue } from '../queue/priority-queue.js';
import type { OperationStateMachine } from '../state-machine/operation-instance.js';
import { ResourceGovernor } from './resource-governor.js';
import type {
  ResourceCapacity,
  ResourceRequirements,
  SchedulerConfig,
  SchedulingDecision,
} from './resource-types.js';

export interface SchedulerOptions extends SchedulerConfig {
  readonly queue: PriorityQueue;
  readonly operationResolver?: ((operationId: MediaOperationId) => OperationStateMachine | undefined) | undefined;
}

export class Scheduler {
  private readonly _queue: PriorityQueue;
  private readonly _governor: ResourceGovernor;
  private readonly _operationResolver?: ((operationId: MediaOperationId) => OperationStateMachine | undefined) | undefined;
  private readonly _clock: () => number;
  private readonly _config: SchedulerConfig;

  constructor(options: SchedulerOptions) {
    this._queue = options.queue;
    this._config = options;
    this._governor = new ResourceGovernor(options);
    this._operationResolver = options.operationResolver;
    this._clock = options.clock ?? (() => Date.now());
  }

  tryDispatch(now?: number | Date): SchedulingDecision | undefined {
    const currentNow = now ?? this._clock();
    const orderedEntries = this._queue.getOrderedEntries(currentNow);

    for (const entry of orderedEntries) {
      // Ineligible entries (e.g. paused) are skipped
      if (entry.isEligible === false) {
        continue;
      }

      // Extract declared resource requirements or safe defaults
      const requirements = (entry.metadata?.resourceRequirements as ResourceRequirements | undefined);

      // Check if resources can admit this entry
      if (!this._governor.canAdmit(requirements)) {
        // Backpressure: If the top eligible entry cannot be admitted, we maintain strict queue priority
        // and do not bypass it unless configured otherwise
        return undefined;
      }

      // Allocate resources atomically
      const allocation = this._governor.tryAllocate(entry.operationId, requirements);
      if (!allocation) {
        return undefined;
      }

      try {
        // Optional state machine integration: transition state if currently queued
        if (this._operationResolver) {
          const sm = this._operationResolver(entry.operationId);
          if (sm && sm.state === 'queued' && sm.canTransitionTo('analyzing')) {
            sm.transition('analyzing', 'Dispatched by scheduler');
          }
        }

        // Remove from queue now that admission and transition have succeeded
        this._queue.remove(entry.operationId);

        return {
          operationId: entry.operationId,
          queueEntry: entry,
          allocatedResources: {
            processingSlots: allocation.processingSlots,
            uploadSlots: allocation.uploadSlots,
            memoryBytes: allocation.memoryBytes,
          },
          dispatchedAt: allocation.allocatedAt,
        };
      } catch (err) {
        // ROLLBACK INVARIANT: Restore all reserved resources if any post-admission step throws
        this._governor.release(entry.operationId);
        throw err;
      }
    }

    return undefined;
  }

  schedule(now?: number | Date): readonly SchedulingDecision[] {
    const decisions: SchedulingDecision[] = [];

    while (true) {
      const decision = this.tryDispatch(now);
      if (!decision) {
        break;
      }
      decisions.push(decision);
    }

    return decisions;
  }

  release(operationId: MediaOperationId): boolean {
    return this._governor.release(operationId);
  }

  canAdmit(requirements?: ResourceRequirements): boolean {
    return this._governor.canAdmit(requirements);
  }

  isOperationActive(operationId: MediaOperationId): boolean {
    return this._governor.isOperationActive(operationId);
  }

  getActiveCount(): number {
    return this._governor.getActiveCount();
  }

  getActiveOperationIds(): readonly MediaOperationId[] {
    return this._governor.getActiveOperationIds();
  }

  getCapacity(): ResourceCapacity {
    return this._governor.getCapacity();
  }

  getQueue(): PriorityQueue {
    return this._queue;
  }

  getConfig(): SchedulerConfig {
    return this._config;
  }

  clear(): void {
    this._governor.clear();
  }
}
