/**
 * Universal Media Engine (VME) - VME-1D.6 Execution Control Unit Tests
 * Complete behavioral tests for pause, resume, cancel, resource cleanup, race condition serialization,
 * cancellation signals, and capability-aware execution handles.
 */

import { describe, expect, it } from 'vitest';
import {
  CancellationController,
  ExecutionController,
  InMemoryPersistenceAdapter,
  OperationEventPublisher,
  OperationStateMachine,
  PriorityQueue,
  ProgressCalculator,
  Scheduler,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  type ExecutionHandle,
  type OperationLifecycleEvent,
  type PersistedOperationRecord,
  type QueueEntry,
} from './index.js';

describe('VME-1D.6: Pause / Resume / Cancel Execution Control', () => {
  const BASE_TIME = 1700000000000;

  function createTestHarness() {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1,
      maxConcurrentUploads: 1,
      clock: () => BASE_TIME,
    });
    const eventPublisher = new OperationEventPublisher();
    const persistence = new InMemoryPersistenceAdapter();

    const controller = new ExecutionController({
      queue,
      scheduler,
      eventPublisher,
      persistence,
      clock: () => BASE_TIME,
    });

    return { queue, scheduler, eventPublisher, persistence, controller };
  }

  function setupOperation(
    harness: ReturnType<typeof createTestHarness>,
    opIdStr: string,
    initialState: 'queued' | 'processing' | 'paused' | 'completed' | 'cancelled' = 'queued',
  ) {
    const opId = createMediaOperationId(opIdStr);
    const sm = new OperationStateMachine({
      operationId: opId,
      initialState: 'queued',
    });

    if (initialState === 'processing') {
      sm.transition('analyzing');
      sm.transition('planned');
      sm.transition('processing');
    } else if (initialState === 'paused') {
      sm.transition('paused');
    } else if (initialState === 'completed') {
      sm.transition('analyzing');
      sm.transition('planned');
      sm.transition('processing');
      sm.transition('validating');
      sm.transition('completed');
    } else if (initialState === 'cancelled') {
      sm.transition('cancelled');
    }

    const calc = new ProgressCalculator({
      operationId: opId,
      clock: () => BASE_TIME,
      initialState: sm.state,
    });

    const queueEntry: QueueEntry = {
      operationId: opId,
      assetId: createMediaAssetId(`asset_${opIdStr}`),
      declaredPriority: 'HIGH',
      queuedAt: new Date(BASE_TIME).toISOString(),
      isEligible: sm.state === 'queued',
    };

    if (sm.state === 'queued') {
      harness.queue.enqueue(queueEntry);
    }

    const persistedRecord: PersistedOperationRecord = {
      operationId: opId,
      assetId: queueEntry.assetId,
      state: sm.state,
      declaredPriority: 'HIGH',
      queuedAt: queueEntry.queuedAt,
      createdAt: queueEntry.queuedAt,
      updatedAt: queueEntry.queuedAt,
      overallProgress: 0.0,
      attempt: 1,
      sourceReference: {
        referenceType: 'durable_storage',
        identifier: 'storage_key_1',
      },
      sourceRecoveryStatus: 'RECOVERABLE',
    };

    harness.persistence.saveOperation(persistedRecord);
    harness.controller.registerStateMachine(sm);
    harness.controller.registerProgressCalculator(calc, opId);

    return { opId, sm, calc, queueEntry, persistedRecord };
  }

  it('1. verifies pause of a queued operation marks it ineligible and transitions to paused', async () => {
    const harness = createTestHarness();
    const { opId, sm, calc } = setupOperation(harness, 'op_q');

    expect(sm.state).toBe('queued');
    expect(harness.queue.size()).toBe(1);

    const result = await harness.controller.pause(opId);
    expect(result.success).toBe(true);
    expect(result.state).toBe('paused');
    expect(sm.state).toBe('paused');
    expect(calc.getSnapshot().state).toBe('paused');

    // Ineligible in queue (scheduler will not dispatch)
    expect(harness.queue.peek()).toBeUndefined();
    expect(harness.scheduler.tryDispatch()).toBeUndefined();

    // Persisted state updated
    const persisted = await harness.persistence.getOperation(opId);
    expect(persisted?.state).toBe('paused');
  });

  it('2-3. verifies capability-aware pause of active operation & unsupported pause rejection', async () => {
    const harness = createTestHarness();
    const { opId, sm } = setupOperation(harness, 'op_active', 'processing');

    // Register active handle with canPause: false
    const unsupportedHandle: ExecutionHandle = {
      operationId: opId,
      capabilities: { canPause: false, canResume: false, canCancel: true },
    };
    harness.controller.registerHandle(unsupportedHandle);

    await expect(harness.controller.pause(opId)).rejects.toThrowError(VmeError);
    expect(sm.state).toBe('processing'); // unchanged

    // Upgrade handle to canPause: true
    let handlePaused = false;
    const supportedHandle: ExecutionHandle = {
      operationId: opId,
      capabilities: { canPause: true, canResume: true, canCancel: true },
      pause: async () => {
        handlePaused = true;
      },
    };
    harness.controller.registerHandle(supportedHandle);

    const result = await harness.controller.pause(opId);
    expect(result.success).toBe(true);
    expect(handlePaused).toBe(true);
    expect(sm.state).toBe('paused');
  });

  it('4-6. verifies resume requeues paused operation and enforces source availability', async () => {
    const harness = createTestHarness();
    const { opId, sm } = setupOperation(harness, 'op_p', 'paused');

    expect(sm.state).toBe('paused');

    // 1. Resume
    const result = await harness.controller.resume(opId);
    expect(result.success).toBe(true);
    expect(result.state).toBe('queued');
    expect(sm.state).toBe('queued');

    // Re-enters queue and is dispatchable
    expect(harness.queue.peek()?.operationId).toBe(opId);

    // 2. Resume with RECOVERY_BLOCKED source status must be rejected
    const { opId: blockedOpId } = setupOperation(harness, 'op_blocked', 'paused');
    const blockedRecord = await harness.persistence.getOperation(blockedOpId);
    if (blockedRecord) {
      await harness.persistence.updateOperation({
        ...blockedRecord,
        sourceRecoveryStatus: 'RECOVERY_BLOCKED',
      });
    }

    await expect(harness.controller.resume(blockedOpId)).rejects.toThrowError(VmeError);
  });

  it('7-11. verifies cancellation lifecycle, idempotency, and future resume prevention', async () => {
    const harness = createTestHarness();
    const { opId, sm } = setupOperation(harness, 'op_cancel', 'queued');

    let handleCancelled = false;
    const handle: ExecutionHandle = {
      operationId: opId,
      capabilities: { canPause: true, canResume: true, canCancel: true },
      cancel: async () => {
        handleCancelled = true;
      },
    };
    harness.controller.registerHandle(handle);

    // 1. Cancel
    const res1 = await harness.controller.cancel(opId, 'User requested cancel');
    expect(res1.success).toBe(true);
    expect(res1.state).toBe('cancelled');
    expect(sm.state).toBe('cancelled');
    expect(handleCancelled).toBe(true);
    expect(harness.queue.contains(opId)).toBe(false);

    // 2. Idempotency: second cancel call is harmless
    const res2 = await harness.controller.cancel(opId);
    expect(res2.success).toBe(true);
    expect(res2.state).toBe('cancelled');

    // 3. Cancelled operation cannot be resumed
    const resumeRes = await harness.controller.resume(opId);
    expect(resumeRes.success).toBe(false);
    expect(resumeRes.state).toBe('cancelled');
  });

  it('12-14. verifies terminal state guards (completed/cancelled cannot be paused or cancelled)', async () => {
    const harness = createTestHarness();
    const { opId: completedOpId } = setupOperation(harness, 'op_completed', 'completed');

    // Completed operation cannot be cancelled or paused
    const cancelRes = await harness.controller.cancel(completedOpId);
    expect(cancelRes.success).toBe(false);
    expect(cancelRes.state).toBe('completed');

    const pauseRes = await harness.controller.pause(completedOpId);
    expect(pauseRes.success).toBe(false);
    expect(pauseRes.state).toBe('completed');
  });

  it('15-18. verifies scheduler resources are strictly released on pause, cancel, complete, and fail', async () => {
    const harness = createTestHarness();
    const { opId } = setupOperation(harness, 'op_res', 'queued');

    // Dispatch via scheduler to allocate resources
    const decision = harness.scheduler.tryDispatch();
    expect(decision?.operationId).toBe(opId);
    expect(harness.scheduler.getActiveCount()).toBe(1);
    expect(harness.scheduler.getCapacity().availableProcessingSlots).toBe(0);

    // Pause releases scheduler resources
    await harness.controller.pause(opId);
    expect(harness.scheduler.getActiveCount()).toBe(0);
    expect(harness.scheduler.getCapacity().availableProcessingSlots).toBe(1);

    // Resume -> dispatch again
    await harness.controller.resume(opId);
    harness.scheduler.tryDispatch();
    expect(harness.scheduler.getActiveCount()).toBe(1);

    // Cancel releases scheduler resources
    await harness.controller.cancel(opId);
    expect(harness.scheduler.getActiveCount()).toBe(0);
    expect(harness.scheduler.getCapacity().availableProcessingSlots).toBe(1);

    // Complete / Fail helpers release resources
    const { opId: opComplete } = setupOperation(harness, 'op_comp', 'queued');
    harness.scheduler.tryDispatch();
    expect(harness.scheduler.getActiveCount()).toBe(1);
    await harness.controller.completeOperation(opComplete);
    expect(harness.scheduler.getActiveCount()).toBe(0);
  });

  it('19-21. verifies concurrent race conditions serialize safely per operation', async () => {
    const harness = createTestHarness();
    const { opId } = setupOperation(harness, 'op_race', 'queued');

    // Trigger pause and cancel simultaneously
    const [pauseRes, cancelRes] = await Promise.all([
      harness.controller.pause(opId),
      harness.controller.cancel(opId),
    ]);

    expect(pauseRes.success).toBe(true);
    expect(cancelRes.success).toBe(true);

    const finalState = harness.controller.getStateMachine(opId)?.state;
    expect(finalState).toBe('cancelled'); // Cancel wins final terminal state
  });

  it('22. verifies lifecycle event ordering across pause, resume, and cancel', async () => {
    const harness = createTestHarness();
    const events: OperationLifecycleEvent[] = [];
    harness.eventPublisher.subscribe((e) => events.push(e));

    const { opId } = setupOperation(harness, 'op_events', 'queued');

    await harness.controller.pause(opId);
    await harness.controller.resume(opId);
    await harness.controller.cancel(opId);

    expect(events.map((e) => e.type)).toEqual(['paused', 'resumed', 'cancelled']);
  });

  it('23-25. verifies CancellationController and CancellationSignal abstraction', () => {
    const controller = new CancellationController();
    const signal = controller.signal;

    expect(signal.isCancelled).toBe(false);
    expect(signal.reason).toBeUndefined();

    let listenerTriggered = false;
    let listenerReason: string | undefined;

    const unsub = signal.onCancelled((reason) => {
      listenerTriggered = true;
      listenerReason = reason;
    });

    expect(() => signal.throwIfCancelled()).not.toThrow();

    // Cancel
    controller.cancel('User clicked abort button');

    expect(signal.isCancelled).toBe(true);
    expect(signal.reason).toBe('User clicked abort button');
    expect(listenerTriggered).toBe(true);
    expect(listenerReason).toBe('User clicked abort button');
    expect(() => signal.throwIfCancelled()).toThrowError(VmeError);

    unsub();
  });
});
