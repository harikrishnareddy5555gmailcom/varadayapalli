/**
 * Universal Media Engine (VME) - Execution Controller
 * Coordinates pause, resume, cancel, resource release, state machine transitions, and persistent state.
 */

import { VmeError } from '../../errors.js';
import type { VmeErrorDetails } from '../../errors.js';
import type { MediaOperationId } from '../../id.js';
import { createEventId } from '../../id.js';
import type { OperationEventPublisher } from '../events/event-publisher.js';
import type { OperationPersistencePort } from '../persistence/persistence-port.js';
import type { ProgressCalculator } from '../progress/progress-calculator.js';
import type { PriorityQueue } from '../queue/priority-queue.js';
import type { Scheduler } from '../scheduler/scheduler.js';
import type { OperationStateMachine } from '../state-machine/operation-instance.js';
import type { CancelResult, PauseResult, ResumeResult } from './control-result.js';
import type { ExecutionHandle } from './execution-handle.js';

export interface ExecutionControllerOptions {
  readonly queue: PriorityQueue;
  readonly scheduler: Scheduler;
  readonly eventPublisher: OperationEventPublisher;
  readonly persistence?: OperationPersistencePort | undefined;
  readonly clock?: (() => number) | undefined;
}

export class ExecutionController {
  private readonly _queue: PriorityQueue;
  private readonly _scheduler: Scheduler;
  private readonly _eventPublisher: OperationEventPublisher;
  private readonly _persistence?: OperationPersistencePort | undefined;
  private readonly _clock: () => number;

  private readonly _stateMachines: Map<MediaOperationId, OperationStateMachine> = new Map();
  private readonly _progressCalculators: Map<MediaOperationId, ProgressCalculator> = new Map();
  private readonly _handles: Map<MediaOperationId, ExecutionHandle> = new Map();
  private readonly _opLocks: Map<MediaOperationId, Promise<void>> = new Map();
  private _sequenceNumber = 1;

  constructor(options: ExecutionControllerOptions) {
    this._queue = options.queue;
    this._scheduler = options.scheduler;
    this._eventPublisher = options.eventPublisher;
    this._persistence = options.persistence;
    this._clock = options.clock ?? (() => Date.now());
  }

  registerStateMachine(sm: OperationStateMachine): void {
    this._stateMachines.set(sm.operationId, sm);
  }

  getStateMachine(operationId: MediaOperationId): OperationStateMachine | undefined {
    return this._stateMachines.get(operationId);
  }

  registerProgressCalculator(calc: ProgressCalculator, operationId: MediaOperationId): void {
    this._progressCalculators.set(operationId, calc);
  }

  getProgressCalculator(operationId: MediaOperationId): ProgressCalculator | undefined {
    return this._progressCalculators.get(operationId);
  }

  registerHandle(handle: ExecutionHandle): void {
    this._handles.set(handle.operationId, handle);
  }

  unregisterHandle(operationId: MediaOperationId): boolean {
    return this._handles.delete(operationId);
  }

  getHandle(operationId: MediaOperationId): ExecutionHandle | undefined {
    return this._handles.get(operationId);
  }

  private async _withOpLock<T>(operationId: MediaOperationId, fn: () => Promise<T>): Promise<T> {
    const currentLock = this._opLocks.get(operationId) ?? Promise.resolve();
    let releaseLock: () => void;
    const nextLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    this._opLocks.set(operationId, nextLock);

    try {
      await currentLock;
      return await fn();
    } finally {
      releaseLock!();
      if (this._opLocks.get(operationId) === nextLock) {
        this._opLocks.delete(operationId);
      }
    }
  }

  async pause(operationId: MediaOperationId, reason?: string): Promise<PauseResult> {
    return this._withOpLock(operationId, async () => {
      const sm = this._stateMachines.get(operationId);
      if (!sm) {
        throw new VmeError({
          category: 'INTERNAL',
          code: 'ERR_OPERATION_NOT_FOUND',
          message: `Operation '${operationId}' has no registered state machine`,
          operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date(this._clock()).toISOString(),
        });
      }

      const currentState = sm.state;

      // Idempotent: already paused
      if (currentState === 'paused') {
        return { success: true, state: 'paused' };
      }

      // Terminal checks
      if (currentState === 'completed' || currentState === 'cancelled') {
        return {
          success: false,
          state: currentState,
          reason: `Cannot pause terminal operation in state '${currentState}'`,
        };
      }

      // If active execution handle exists, check capability
      const handle = this._handles.get(operationId);
      if (handle) {
        if (!handle.capabilities.canPause) {
          throw new VmeError({
            category: 'PROCESSING',
            code: 'ERR_PAUSE_NOT_SUPPORTED',
            message: `Execution handle for operation '${operationId}' does not support pause`,
            operationId,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date(this._clock()).toISOString(),
          });
        }
        if (handle.pause) {
          await handle.pause();
        }
      }

      // Legal state transition
      sm.transition('paused', reason ?? 'Paused via ExecutionController');

      // Update queue eligibility if still queued
      if (this._queue.contains(operationId)) {
        this._queue.setEligibility(operationId, false);
      }

      // Release scheduler resources so paused tasks do not occupy slots indefinitely
      this._scheduler.release(operationId);

      // Update progress calculator
      const calc = this._progressCalculators.get(operationId);
      if (calc) {
        calc.setState('paused');
      }

      // Persist state if persistence port exists
      if (this._persistence) {
        const existing = await this._persistence.getOperation(operationId);
        if (existing) {
          await this._persistence.updateOperation({
            ...existing,
            state: 'paused',
            updatedAt: new Date(this._clock()).toISOString(),
          });
        }
      }

      // Publish lifecycle event
      this._eventPublisher.publish({
        eventId: createEventId(`evt_${this._sequenceNumber++}`),
        operationId,
        type: 'paused',
        timestamp: new Date(this._clock()).toISOString(),
        sequenceNumber: this._sequenceNumber,
        overallProgress: calc?.getSnapshot().overallProgress,
      });

      return { success: true, state: 'paused' };
    });
  }

  async resume(operationId: MediaOperationId): Promise<ResumeResult> {
    return this._withOpLock(operationId, async () => {
      const sm = this._stateMachines.get(operationId);
      if (!sm) {
        throw new VmeError({
          category: 'INTERNAL',
          code: 'ERR_OPERATION_NOT_FOUND',
          message: `Operation '${operationId}' has no registered state machine`,
          operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date(this._clock()).toISOString(),
        });
      }

      const currentState = sm.state;

      // Idempotent: already queued
      if (currentState === 'queued') {
        const entry = this._queue.get(operationId);
        return { success: true, state: 'queued', queueEntry: entry };
      }

      if (currentState !== 'paused') {
        return {
          success: false,
          state: currentState,
          reason: `Operation '${operationId}' is not paused (current state: '${currentState}')`,
        };
      }

      // Verify source recovery status if persistence port exists
      if (this._persistence) {
        const record = await this._persistence.getOperation(operationId);
        if (record && record.sourceRecoveryStatus === 'RECOVERY_BLOCKED') {
          throw new VmeError({
            category: 'STORAGE',
            code: 'ERR_SOURCE_RECOVERY_BLOCKED',
            message: `Cannot resume operation '${operationId}': source status is RECOVERY_BLOCKED. Reattach source first.`,
            operationId,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date(this._clock()).toISOString(),
          });
        }
      }

      // Transition paused -> queued (scheduler will handle fresh admission)
      sm.transition('queued', 'Resumed via ExecutionController');

      let entry = this._queue.get(operationId);
      if (entry) {
        this._queue.setEligibility(operationId, true);
      } else if (this._persistence) {
        const record = await this._persistence.getOperation(operationId);
        if (record) {
          entry = {
            operationId: record.operationId,
            assetId: record.assetId,
            declaredPriority: record.declaredPriority,
            queuedAt: record.queuedAt,
            isEligible: true,
            metadata: record.metadata,
          };
          this._queue.enqueue(entry);
        }
      }

      // Update progress calculator
      const calc = this._progressCalculators.get(operationId);
      if (calc) {
        calc.setState('queued');
      }

      // Persist state
      if (this._persistence) {
        const existing = await this._persistence.getOperation(operationId);
        if (existing) {
          await this._persistence.updateOperation({
            ...existing,
            state: 'queued',
            updatedAt: new Date(this._clock()).toISOString(),
          });
        }
      }

      // Publish lifecycle event
      this._eventPublisher.publish({
        eventId: createEventId(`evt_${this._sequenceNumber++}`),
        operationId,
        type: 'resumed',
        timestamp: new Date(this._clock()).toISOString(),
        sequenceNumber: this._sequenceNumber,
        overallProgress: calc?.getSnapshot().overallProgress,
      });

      return { success: true, state: 'queued', queueEntry: entry };
    });
  }

  async cancel(operationId: MediaOperationId, reason?: string): Promise<CancelResult> {
    return this._withOpLock(operationId, async () => {
      const sm = this._stateMachines.get(operationId);
      if (!sm) {
        throw new VmeError({
          category: 'INTERNAL',
          code: 'ERR_OPERATION_NOT_FOUND',
          message: `Operation '${operationId}' has no registered state machine`,
          operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date(this._clock()).toISOString(),
        });
      }

      const currentState = sm.state;

      // Idempotent: already cancelled
      if (currentState === 'cancelled') {
        return { success: true, state: 'cancelled' };
      }

      // Terminal guard: already completed
      if (currentState === 'completed') {
        return {
          success: false,
          state: 'completed',
          reason: 'Cannot cancel an already completed operation',
        };
      }

      // If active execution handle exists, request underlying cancellation
      const handle = this._handles.get(operationId);
      if (handle && handle.cancel) {
        try {
          await handle.cancel(reason);
        } catch (err) {
          console.error(`Handle cancellation error for operation '${operationId}':`, err);
        }
      }

      // Transition to cancelling if legal, then cancelled
      if (sm.canTransitionTo('cancelling')) {
        sm.transition('cancelling', reason ?? 'Cancelling via ExecutionController');
      }

      if (sm.canTransitionTo('cancelled')) {
        sm.transition('cancelled', reason ?? 'Cancelled via ExecutionController');
      }

      // Cleanup runtime resources
      this._queue.remove(operationId);
      this._scheduler.release(operationId);
      this._handles.delete(operationId);

      // Update progress calculator
      const calc = this._progressCalculators.get(operationId);
      if (calc) {
        calc.setState('cancelled');
      }

      // Persist terminal state
      if (this._persistence) {
        const existing = await this._persistence.getOperation(operationId);
        if (existing) {
          await this._persistence.updateOperation({
            ...existing,
            state: 'cancelled',
            updatedAt: new Date(this._clock()).toISOString(),
          });
        }
      }

      // Publish lifecycle event
      this._eventPublisher.publish({
        eventId: createEventId(`evt_${this._sequenceNumber++}`),
        operationId,
        type: 'cancelled',
        timestamp: new Date(this._clock()).toISOString(),
        sequenceNumber: this._sequenceNumber,
        overallProgress: calc?.getSnapshot().overallProgress,
      });

      return { success: true, state: 'cancelled' };
    });
  }

  async completeOperation(operationId: MediaOperationId): Promise<void> {
    return this._withOpLock(operationId, async () => {
      const sm = this._stateMachines.get(operationId);
      if (sm && sm.canTransitionTo('completed')) {
        sm.transition('completed', 'Operation completed successfully');
      }

      this._queue.remove(operationId);
      this._scheduler.release(operationId);
      this._handles.delete(operationId);

      const calc = this._progressCalculators.get(operationId);
      if (calc) {
        calc.complete();
      }

      if (this._persistence) {
        const existing = await this._persistence.getOperation(operationId);
        if (existing) {
          await this._persistence.updateOperation({
            ...existing,
            state: 'completed',
            overallProgress: 1.0,
            updatedAt: new Date(this._clock()).toISOString(),
          });
        }
      }

      this._eventPublisher.publish({
        eventId: createEventId(`evt_${this._sequenceNumber++}`),
        operationId,
        type: 'completed',
        timestamp: new Date(this._clock()).toISOString(),
        sequenceNumber: this._sequenceNumber,
        overallProgress: 1.0,
      });
    });
  }

  async failOperation(operationId: MediaOperationId, error: unknown): Promise<void> {
    return this._withOpLock(operationId, async () => {
      const sm = this._stateMachines.get(operationId);
      if (sm && sm.canTransitionTo('failed')) {
        sm.transition('failed', error instanceof Error ? error.message : 'Operation failed');
      }

      this._queue.remove(operationId);
      this._scheduler.release(operationId);
      this._handles.delete(operationId);

      const calc = this._progressCalculators.get(operationId);
      if (calc) {
        calc.setState('failed');
      }

      const vmeError: VmeErrorDetails | undefined =
        error instanceof VmeError
          ? {
              category: error.category,
              code: error.code,
              message: error.message,
              ...(error.operationId !== undefined ? { operationId: error.operationId } : {}),
              isRetryable: error.isRetryable,
              hasFallback: error.hasFallback,
              ...(error.cause !== undefined ? { cause: error.cause } : {}),
              ...(error.context !== undefined ? { context: error.context } : {}),
              timestamp: error.timestamp,
            }
          : error instanceof Error
            ? {
                category: 'INTERNAL',
                code: 'ERR_UNEXPECTED_FAILURE',
                message: error.message,
                operationId,
                isRetryable: false,
                hasFallback: false,
                timestamp: new Date(this._clock()).toISOString(),
              }
            : undefined;

      if (this._persistence) {
        const existing = await this._persistence.getOperation(operationId);
        if (existing) {
          await this._persistence.updateOperation({
            ...existing,
            state: 'failed',
            lastError: vmeError,
            updatedAt: new Date(this._clock()).toISOString(),
          });
        }
      }

      this._eventPublisher.publish({
        eventId: createEventId(`evt_${this._sequenceNumber++}`),
        operationId,
        type: 'failed',
        error: vmeError,
        timestamp: new Date(this._clock()).toISOString(),
        sequenceNumber: this._sequenceNumber,
        overallProgress: calc?.getSnapshot().overallProgress,
      });
    });
  }
}
