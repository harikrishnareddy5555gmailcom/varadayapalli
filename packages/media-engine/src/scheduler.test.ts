/**
 * Universal Media Engine (VME) - VME-1D.3 Scheduler & Resource Governance Unit Tests
 * Complete behavioral verification of dual-pool capacity limits, atomic resource allocation,
 * memory budget backpressure, active operation tracking, and clean release lifecycle.
 */

import { describe, expect, it } from 'vitest';
import {
  OperationStateMachine,
  PriorityQueue,
  ResourceGovernor,
  Scheduler,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  type QueueEntry,
  type ResourceRequirements,
} from './index.js';

describe('VME-1D.3: Dual-Pool Scheduler & Resource Governance', () => {
  const BASE_TIME = 1700000000000;

  function makeEntry(
    id: string,
    priority: 'HIGH' | 'NORMAL' | 'LOW' | 'BACKGROUND',
    req?: ResourceRequirements,
    isEligible = true,
    queuedAtTime = BASE_TIME,
  ): QueueEntry {
    return {
      operationId: createMediaOperationId(id),
      assetId: createMediaAssetId(`asset_${id}`),
      declaredPriority: priority,
      queuedAt: new Date(queuedAtTime).toISOString(),
      isEligible,
      metadata: req ? { resourceRequirements: req } : undefined,
    };
  }

  it('1. verifies empty queue dispatch returns undefined', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    expect(scheduler.tryDispatch()).toBeUndefined();
    expect(scheduler.schedule()).toEqual([]);
    expect(scheduler.getActiveCount()).toBe(0);
  });

  it('2. verifies highest effective-priority eligible operation is dispatched first', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    queue.enqueue(makeEntry('op_norm', 'NORMAL'));
    queue.enqueue(makeEntry('op_high', 'HIGH'));
    queue.enqueue(makeEntry('op_low', 'LOW'));

    const decision = scheduler.tryDispatch();
    expect(decision).toBeDefined();
    expect(decision?.operationId).toBe(createMediaOperationId('op_high'));
    expect(scheduler.getActiveCount()).toBe(1);
    expect(scheduler.isOperationActive(createMediaOperationId('op_high'))).toBe(true);
    expect(queue.size()).toBe(2);
  });

  it('3. verifies ineligible / paused operations are skipped during dispatch', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    queue.enqueue(makeEntry('op_high_paused', 'HIGH', undefined, false)); // ineligible
    queue.enqueue(makeEntry('op_normal_active', 'NORMAL', undefined, true));

    const decision = scheduler.tryDispatch();
    expect(decision?.operationId).toBe(createMediaOperationId('op_normal_active'));
    expect(queue.size()).toBe(1);
    expect(queue.contains(createMediaOperationId('op_high_paused'))).toBe(true);
  });

  it('4. verifies processing capacity limit is strictly respected', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1, // only 1 processing slot allowed
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    queue.enqueue(makeEntry('op_p1', 'HIGH', { processingSlots: 1 }));
    queue.enqueue(makeEntry('op_p2', 'HIGH', { processingSlots: 1 }));

    const d1 = scheduler.tryDispatch();
    expect(d1?.operationId).toBe(createMediaOperationId('op_p1'));

    // Second processing task must be blocked by backpressure
    const d2 = scheduler.tryDispatch();
    expect(d2).toBeUndefined();

    expect(scheduler.getActiveCount()).toBe(1);
    expect(queue.size()).toBe(1);
    expect(queue.contains(createMediaOperationId('op_p2'))).toBe(true);
  });

  it('5. verifies upload capacity limit is strictly respected', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2, // max 2 uploads
      clock: () => BASE_TIME,
    });

    queue.enqueue(makeEntry('op_u1', 'HIGH', { processingSlots: 0, uploadSlots: 1 }));
    queue.enqueue(makeEntry('op_u2', 'HIGH', { processingSlots: 0, uploadSlots: 1 }));
    queue.enqueue(makeEntry('op_u3', 'HIGH', { processingSlots: 0, uploadSlots: 1 }));

    const decisions = scheduler.schedule();
    expect(decisions).toHaveLength(2);
    expect(decisions.map((d) => d.operationId)).toEqual([
      createMediaOperationId('op_u1'),
      createMediaOperationId('op_u2'),
    ]);

    expect(scheduler.getActiveCount()).toBe(2);
    expect(queue.size()).toBe(1);
    expect(queue.contains(createMediaOperationId('op_u3'))).toBe(true);
  });

  it('6. verifies processing and upload pools operate independently', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    // 1 processing-only task + 2 upload-only tasks can all run concurrently
    queue.enqueue(makeEntry('op_proc', 'HIGH', { processingSlots: 1, uploadSlots: 0 }));
    queue.enqueue(makeEntry('op_up_1', 'HIGH', { processingSlots: 0, uploadSlots: 1 }));
    queue.enqueue(makeEntry('op_up_2', 'HIGH', { processingSlots: 0, uploadSlots: 1 }));

    const decisions = scheduler.schedule();
    expect(decisions).toHaveLength(3);
    expect(scheduler.getActiveCount()).toBe(3);

    const cap = scheduler.getCapacity();
    expect(cap.allocatedProcessingSlots).toBe(1);
    expect(cap.availableProcessingSlots).toBe(0);
    expect(cap.allocatedUploadSlots).toBe(2);
    expect(cap.availableUploadSlots).toBe(0);
  });

  it('7-8. verifies ATOMIC resource acquisition (all-or-nothing, zero partial leaks)', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1,
      maxConcurrentUploads: 1,
      clock: () => BASE_TIME,
    });

    // Occupy upload slot with op_up
    queue.enqueue(makeEntry('op_up', 'HIGH', { processingSlots: 0, uploadSlots: 1 }));
    scheduler.tryDispatch();
    expect(scheduler.getCapacity().availableUploadSlots).toBe(0);
    expect(scheduler.getCapacity().availableProcessingSlots).toBe(1);

    // op_combo requires 1 processing slot AND 1 upload slot
    queue.enqueue(makeEntry('op_combo', 'HIGH', { processingSlots: 1, uploadSlots: 1 }));

    // Cannot acquire upload slot, so MUST NOT partially allocate processing slot
    const decision = scheduler.tryDispatch();
    expect(decision).toBeUndefined();

    // Processing slot must remain available and unreserved
    expect(scheduler.getCapacity().availableProcessingSlots).toBe(1);
    expect(scheduler.getCapacity().allocatedProcessingSlots).toBe(0);
    expect(scheduler.getActiveCount()).toBe(1);
    expect(queue.contains(createMediaOperationId('op_combo'))).toBe(true);
  });

  it('9-10. verifies release restores capacity and double-release is safe and idempotent', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    queue.enqueue(makeEntry('op_rel', 'HIGH', { processingSlots: 1, uploadSlots: 1 }));
    scheduler.tryDispatch();

    expect(scheduler.getCapacity().allocatedProcessingSlots).toBe(1);
    expect(scheduler.getCapacity().allocatedUploadSlots).toBe(1);
    expect(scheduler.getActiveCount()).toBe(1);

    // First release succeeds
    expect(scheduler.release(createMediaOperationId('op_rel'))).toBe(true);
    expect(scheduler.getCapacity().allocatedProcessingSlots).toBe(0);
    expect(scheduler.getCapacity().allocatedUploadSlots).toBe(0);
    expect(scheduler.getActiveCount()).toBe(0);

    // Second release is a safe no-op and must not create fake capacity
    expect(scheduler.release(createMediaOperationId('op_rel'))).toBe(false);
    expect(scheduler.getCapacity().availableProcessingSlots).toBe(2);
    expect(scheduler.getCapacity().availableUploadSlots).toBe(2);
  });

  it('11. verifies duplicate active operation allocation in governor throws structured error', () => {
    const governor = new ResourceGovernor({
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    const opId = createMediaOperationId('op_dup_alloc');
    governor.tryAllocate(opId, { processingSlots: 1 });

    expect(() => governor.tryAllocate(opId, { processingSlots: 1 })).toThrowError(VmeError);

    try {
      governor.tryAllocate(opId, { processingSlots: 1 });
    } catch (err) {
      const vmeErr = err as VmeError;
      expect(vmeErr.code).toBe('ERR_DUPLICATE_ACTIVE_OPERATION');
      expect(vmeErr.category).toBe('RESOURCE');
      expect(vmeErr.operationId).toBe(opId);
    }
  });

  it('12-13. verifies memory admission budget enforcement', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      maxMemoryBudgetBytes: 500 * 1024 * 1024, // 500 MB budget
      clock: () => BASE_TIME,
    });

    // 1. First operation requires 300 MB (fits in 500 MB)
    queue.enqueue(makeEntry('op_mem_1', 'HIGH', { estimatedMemoryBytes: 300 * 1024 * 1024 }));
    // 2. Second operation requires 300 MB (300 + 300 = 600 MB > 500 MB -> blocked)
    queue.enqueue(makeEntry('op_mem_2', 'HIGH', { estimatedMemoryBytes: 300 * 1024 * 1024 }));

    const d1 = scheduler.tryDispatch();
    expect(d1?.operationId).toBe(createMediaOperationId('op_mem_1'));

    const d2 = scheduler.tryDispatch();
    expect(d2).toBeUndefined(); // blocked by memory admission

    expect(scheduler.getCapacity().allocatedMemoryBytes).toBe(300 * 1024 * 1024);
    expect(scheduler.getCapacity().availableMemoryBytes).toBe(200 * 1024 * 1024);
  });

  it('14. verifies unknown operation release returns false', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    expect(scheduler.release(createMediaOperationId('op_unknown'))).toBe(false);
  });

  it('15-16. verifies active operation tracking and available capacity calculation', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 3,
      maxConcurrentUploads: 3,
      clock: () => BASE_TIME,
    });

    queue.enqueue(makeEntry('op_a', 'HIGH'));
    queue.enqueue(makeEntry('op_b', 'NORMAL'));

    scheduler.schedule();

    expect(scheduler.getActiveCount()).toBe(2);
    expect(scheduler.getActiveOperationIds()).toEqual([
      createMediaOperationId('op_a'),
      createMediaOperationId('op_b'),
    ]);
    expect(scheduler.isOperationActive(createMediaOperationId('op_a'))).toBe(true);
    expect(scheduler.isOperationActive(createMediaOperationId('op_c'))).toBe(false);

    const cap = scheduler.getCapacity();
    expect(cap.allocatedProcessingSlots).toBe(2);
    expect(cap.availableProcessingSlots).toBe(1);
  });

  it('17-19. verifies priority queue ordering remains authoritative and no second priority policy is created', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1, // 1 slot at a time
      maxConcurrentUploads: 1,
      clock: () => currentTime,
    });

    // Enqueue NORMAL at t = 0s
    queue.enqueue(makeEntry('op_normal_old', 'NORMAL'));

    // Advance time by 300s so NORMAL ages past newly queued HIGH
    currentTime = BASE_TIME + 300 * 1000;

    // Enqueue HIGH at t = 300s
    queue.enqueue(makeEntry('op_high_new', 'HIGH', undefined, true, currentTime));

    // Scheduler must strictly dispatch op_normal_old first as dictated by PriorityQueue aging
    const d1 = scheduler.tryDispatch(currentTime);
    expect(d1?.operationId).toBe(createMediaOperationId('op_normal_old'));
  });

  it('20-21. verifies no resource leaks after failed admission or full release cycle', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      clock: () => BASE_TIME,
    });

    // Enqueue 5 operations
    for (let i = 1; i <= 5; i++) {
      queue.enqueue(makeEntry(`op_leak_${i}`, 'HIGH'));
    }

    // Schedule 2 (capacity limit)
    scheduler.schedule();
    expect(scheduler.getActiveCount()).toBe(2);

    // Release 2
    scheduler.release(createMediaOperationId('op_leak_1'));
    scheduler.release(createMediaOperationId('op_leak_2'));

    expect(scheduler.getActiveCount()).toBe(0);
    expect(scheduler.getCapacity().availableProcessingSlots).toBe(2);

    // Schedule next 2
    scheduler.schedule();
    expect(scheduler.getActiveCount()).toBe(2);
    expect(scheduler.getActiveOperationIds()).toEqual([
      createMediaOperationId('op_leak_3'),
      createMediaOperationId('op_leak_4'),
    ]);
  });

  it('22. verifies state machine integration: queued transitions to analyzing upon dispatch', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const stateMachines = new Map<string, OperationStateMachine>();

    const opId1 = createMediaOperationId('op_sm_1');
    const opId2 = createMediaOperationId('op_sm_2');

    stateMachines.set(opId1, new OperationStateMachine({ operationId: opId1 }));
    stateMachines.set(opId2, new OperationStateMachine({ operationId: opId2 }));

    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1,
      maxConcurrentUploads: 1,
      clock: () => BASE_TIME,
      operationResolver: (id) => stateMachines.get(id),
    });

    queue.enqueue(makeEntry('op_sm_1', 'HIGH'));
    queue.enqueue(makeEntry('op_sm_2', 'NORMAL'));

    expect(stateMachines.get(opId1)?.state).toBe('queued');
    expect(stateMachines.get(opId2)?.state).toBe('queued');

    // Dispatch op_sm_1
    const d1 = scheduler.tryDispatch();
    expect(d1?.operationId).toBe(opId1);

    // State machine for op_sm_1 transitioned to analyzing
    expect(stateMachines.get(opId1)?.state).toBe('analyzing');
    // op_sm_2 remains queued
    expect(stateMachines.get(opId2)?.state).toBe('queued');
  });

  it('23. verifies resource rollback invariant when state transition unexpectedly throws', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const opId = createMediaOperationId('op_rollback_test');

    // Create a state machine and mock transition to throw an unexpected error
    const sm = new OperationStateMachine({ operationId: opId });
    sm.transition = () => {
      throw new Error('Simulated state machine transition failure');
    };

    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 2,
      maxConcurrentUploads: 2,
      maxMemoryBudgetBytes: 100 * 1024 * 1024,
      clock: () => BASE_TIME,
      operationResolver: (id) => (id === opId ? sm : undefined),
    });

    queue.enqueue(
      makeEntry('op_rollback_test', 'HIGH', {
        processingSlots: 1,
        uploadSlots: 1,
        estimatedMemoryBytes: 50 * 1024 * 1024,
      }),
    );

    // Verify initial capacity
    expect(scheduler.getCapacity().availableProcessingSlots).toBe(2);
    expect(scheduler.getCapacity().availableUploadSlots).toBe(2);
    expect(scheduler.getCapacity().availableMemoryBytes).toBe(100 * 1024 * 1024);

    // Attempt dispatch - must rethrow the original error
    expect(() => scheduler.tryDispatch()).toThrowError(
      'Simulated state machine transition failure',
    );

    // ROLLBACK VERIFICATION:
    // 1. Operation is not left active
    expect(scheduler.getActiveCount()).toBe(0);
    expect(scheduler.isOperationActive(opId)).toBe(false);

    // 2. All processing, upload, and memory slots are 100% restored
    const cap = scheduler.getCapacity();
    expect(cap.allocatedProcessingSlots).toBe(0);
    expect(cap.availableProcessingSlots).toBe(2);
    expect(cap.allocatedUploadSlots).toBe(0);
    expect(cap.availableUploadSlots).toBe(2);
    expect(cap.allocatedMemoryBytes).toBe(0);
    expect(cap.availableMemoryBytes).toBe(100 * 1024 * 1024);

    // 3. Queue state remains deterministic (entry was not lost)
    expect(queue.contains(opId)).toBe(true);
    expect(queue.size()).toBe(1);
  });

  it('24. verifies dispatch succeeds cleanly when operationResolver is undefined', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const opId = createMediaOperationId('op_no_sm');

    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1,
      maxConcurrentUploads: 1,
      clock: () => BASE_TIME,
      operationResolver: undefined, // Explicitly undefined
    });

    queue.enqueue(makeEntry('op_no_sm', 'HIGH', { processingSlots: 1, uploadSlots: 0 }));

    const decision = scheduler.tryDispatch();
    expect(decision).toBeDefined();
    expect(decision?.operationId).toBe(opId);
    expect(scheduler.getActiveCount()).toBe(1);
    expect(scheduler.isOperationActive(opId)).toBe(true);

    // Clean release
    expect(scheduler.release(opId)).toBe(true);
    expect(scheduler.getActiveCount()).toBe(0);
  });
});
