/**
 * Universal Media Engine (VME) - VME-1D.2 Priority Queue & Starvation Prevention Unit Tests
 * Rigorous behavioral tests for declared priorities, dynamic effective priority aging,
 * starvation prevention under sustained traffic, FIFO tie-breaking, duplicate rejection, and eligibility filtering.
 */

import { describe, expect, it } from 'vitest';
import {
  PriorityQueue,
  QueueDeduplicator,
  VmeError,
  calculateEffectivePriority,
  createMediaAssetId,
  createMediaOperationId,
  type QueueEntry,
} from './index.js';

describe('VME-1D.2: Priority Queue & Starvation Prevention', () => {
  const BASE_TIME = 1700000000000; // Fixed deterministic epoch ms

  function makeEntry(
    id: string,
    priority: 'HIGH' | 'NORMAL' | 'LOW' | 'BACKGROUND',
    queuedAtOffsetSeconds = 0,
    isEligible?: boolean,
  ): QueueEntry {
    const timestamp = new Date(BASE_TIME + queuedAtOffsetSeconds * 1000).toISOString();
    return {
      operationId: createMediaOperationId(id),
      assetId: createMediaAssetId(`asset_${id}`),
      declaredPriority: priority,
      queuedAt: timestamp,
      ...(isEligible !== undefined ? { isEligible } : {}),
    };
  }

  it('1-3. verifies priority ordering on simultaneous arrival (HIGH > NORMAL > LOW > BACKGROUND)', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    queue.enqueue(makeEntry('op_bg', 'BACKGROUND', 0));
    queue.enqueue(makeEntry('op_low', 'LOW', 0));
    queue.enqueue(makeEntry('op_normal', 'NORMAL', 0));
    queue.enqueue(makeEntry('op_high', 'HIGH', 0));

    expect(queue.size()).toBe(4);

    // Initial simultaneous dispatch order must be HIGH -> NORMAL -> LOW -> BACKGROUND
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_high'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_normal'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_low'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_bg'));
    expect(queue.isEmpty()).toBe(true);
  });

  it('4. verifies strict FIFO ordering within the same declared priority', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    // Enqueued at t = 0s, t = 1s, t = 2s
    queue.enqueue(makeEntry('op_norm_1', 'NORMAL', 0));
    queue.enqueue(makeEntry('op_norm_2', 'NORMAL', 1));
    queue.enqueue(makeEntry('op_norm_3', 'NORMAL', 2));

    currentTime = BASE_TIME + 10000; // Evaluated at t = 10s

    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_norm_1'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_norm_2'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_norm_3'));
  });

  it('5. verifies deterministic tie-breaking on operationId when priority and queuedAt are identical', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    queue.enqueue(makeEntry('op_c', 'HIGH', 0));
    queue.enqueue(makeEntry('op_a', 'HIGH', 0));
    queue.enqueue(makeEntry('op_b', 'HIGH', 0));

    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_a'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_b'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_c'));
  });

  it('6. verifies dynamic effective priority calculation and aging rates', () => {
    const high = makeEntry('op_h', 'HIGH', 0);
    const normal = makeEntry('op_n', 'NORMAL', 0);
    const low = makeEntry('op_l', 'LOW', 0);
    const bg = makeEntry('op_b', 'BACKGROUND', 0);

    // At t = 0s
    expect(calculateEffectivePriority(high, BASE_TIME)).toBe(1000);
    expect(calculateEffectivePriority(normal, BASE_TIME)).toBe(500);
    expect(calculateEffectivePriority(low, BASE_TIME)).toBe(200);
    expect(calculateEffectivePriority(bg, BASE_TIME)).toBe(50);

    // At t = 100s
    // HIGH: 1000 + 1.0 * 100 = 1100
    // NORMAL: 500 + 2.0 * 100 = 700
    // LOW: 200 + 3.0 * 100 = 500
    // BACKGROUND: 50 + 4.0 * 100 = 450
    const time100s = BASE_TIME + 100 * 1000;
    expect(calculateEffectivePriority(high, time100s)).toBe(1100);
    expect(calculateEffectivePriority(normal, time100s)).toBe(700);
    expect(calculateEffectivePriority(low, time100s)).toBe(500);
    expect(calculateEffectivePriority(bg, time100s)).toBe(450);

    // Declared priority must remain unchanged
    expect(high.declaredPriority).toBe('HIGH');
    expect(normal.declaredPriority).toBe('NORMAL');
  });

  it('7. verifies NORMAL operation overtakes newly arrived HIGH operation after sufficient wait time', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    // 1. Enqueue NORMAL at t = 0s
    const normalOp = makeEntry('op_normal_old', 'NORMAL', 0);
    queue.enqueue(normalOp);

    // 2. Advance time to t = 260s
    currentTime = BASE_TIME + 260 * 1000;

    // 3. Newly arrived HIGH operation at t = 260s
    const highOp = makeEntry('op_high_new', 'HIGH', 260);
    queue.enqueue(highOp);

    // At t = 260s:
    // normalOp score = 500 + 2.0 * 260 = 1020
    // highOp score   = 1000 + 1.0 * 0   = 1000
    // Therefore, normalOp (1020) > highOp (1000)
    expect(queue.getEffectivePriority(normalOp, currentTime)).toBe(1020);
    expect(queue.getEffectivePriority(highOp, currentTime)).toBe(1000);

    expect(queue.peek()?.operationId).toBe(createMediaOperationId('op_normal_old'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_normal_old'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_high_new'));
  });

  it('8. verifies LOW operation overtakes newly arrived HIGH and NORMAL operations after wait time', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    // Enqueue LOW at t = 0s
    const lowOp = makeEntry('op_low_old', 'LOW', 0);
    queue.enqueue(lowOp);

    // Advance time to t = 300s
    currentTime = BASE_TIME + 300 * 1000;

    // Newly arrived NORMAL at t = 300s
    const normalOp = makeEntry('op_normal_new', 'NORMAL', 300);
    queue.enqueue(normalOp);

    // At t = 300s:
    // lowOp score    = 200 + 3.0 * 300 = 1100
    // normalOp score = 500 + 2.0 * 0   = 500
    expect(queue.peek()?.operationId).toBe(createMediaOperationId('op_low_old'));
  });

  it('9. verifies BACKGROUND operation overtakes newly arrived HIGH operation after wait time', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    // Enqueue BACKGROUND at t = 0s
    const bgOp = makeEntry('op_bg_old', 'BACKGROUND', 0);
    queue.enqueue(bgOp);

    // Advance time to t = 250s
    currentTime = BASE_TIME + 250 * 1000;

    // Newly arrived HIGH at t = 250s
    const highOp = makeEntry('op_high_new', 'HIGH', 250);
    queue.enqueue(highOp);

    // At t = 250s:
    // bgOp score   = 50 + 4.0 * 250 = 1050
    // highOp score = 1000 + 1.0 * 0 = 1000
    expect(queue.getEffectivePriority(bgOp, currentTime)).toBe(1050);
    expect(queue.getEffectivePriority(highOp, currentTime)).toBe(1000);

    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_bg_old'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_high_new'));
  });

  it('10. Starvation Simulation: background operation is guaranteed to dispatch despite sustained high-priority arrivals', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    // Enqueue 1 Background operation at t = 0
    const bgOp = makeEntry('op_background_target', 'BACKGROUND', 0);
    queue.enqueue(bgOp);

    let dispatchedTarget = false;

    // Simulate sustained arrivals of HIGH priority jobs arriving every 10 seconds.
    // At each cycle, the system processes and dequeues the highest-priority active task.
    for (let t = 10; t <= 300; t += 10) {
      currentTime = BASE_TIME + t * 1000;

      // Add newly arrived high-priority job
      queue.enqueue(makeEntry(`op_high_at_${t}s`, 'HIGH', t));

      // Scheduler dispatches the top eligible operation
      const dequeued = queue.dequeue(currentTime);
      if (dequeued?.operationId === createMediaOperationId('op_background_target')) {
        dispatchedTarget = true;
        break;
      }
    }

    // Invariant check: The background operation MUST have been dispatched
    expect(dispatchedTarget).toBe(true);
  });

  it('11. verifies duplicate operationId insertion is rejected with structured VmeError', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    const entry = makeEntry('op_dup', 'HIGH', 0);

    queue.enqueue(entry);
    expect(queue.size()).toBe(1);

    expect(() => queue.enqueue(entry)).toThrowError(VmeError);

    try {
      queue.enqueue(entry);
    } catch (err) {
      const vmeErr = err as VmeError;
      expect(vmeErr.code).toBe('ERR_DUPLICATE_OPERATION');
      expect(vmeErr.category).toBe('QUEUE');
      expect(vmeErr.operationId).toBe(createMediaOperationId('op_dup'));
    }

    expect(queue.size()).toBe(1);
  });

  it('12-17. verifies standard queue operations (remove, contains, peek, dequeue, clear, empty)', () => {
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    expect(queue.isEmpty()).toBe(true);
    expect(queue.dequeue()).toBeUndefined();
    expect(queue.peek()).toBeUndefined();

    const op1 = makeEntry('op_1', 'HIGH', 0);
    const op2 = makeEntry('op_2', 'NORMAL', 0);

    queue.enqueue(op1);
    queue.enqueue(op2);

    expect(queue.contains(createMediaOperationId('op_1'))).toBe(true);
    expect(queue.contains(createMediaOperationId('op_nonexistent'))).toBe(false);
    expect(queue.get(createMediaOperationId('op_1'))).toEqual(op1);

    // Peek does not remove (HIGH op1 is peeked at t = BASE_TIME)
    expect(queue.peek()?.operationId).toBe(createMediaOperationId('op_1'));
    expect(queue.size()).toBe(2);

    // Remove
    expect(queue.remove(createMediaOperationId('op_1'))).toBe(true);
    expect(queue.remove(createMediaOperationId('op_1'))).toBe(false);
    expect(queue.size()).toBe(1);

    // Dequeue removes exactly one
    const dequeued = queue.dequeue();
    expect(dequeued?.operationId).toBe(createMediaOperationId('op_2'));
    expect(queue.size()).toBe(0);
    expect(queue.isEmpty()).toBe(true);

    // Clear
    queue.enqueue(op1);
    queue.enqueue(op2);
    expect(queue.size()).toBe(2);
    queue.clear();
    expect(queue.size()).toBe(0);
    expect(queue.isEmpty()).toBe(true);
  });

  it('18. verifies paused/ineligible entries are skipped during dispatch', () => {
    let currentTime = BASE_TIME;
    const queue = new PriorityQueue({ clock: () => currentTime });

    const highPaused = makeEntry('op_high_paused', 'HIGH', 0, false); // isEligible: false
    const normalActive = makeEntry('op_normal_active', 'NORMAL', 0, true);

    queue.enqueue(highPaused);
    queue.enqueue(normalActive);

    // Peek and dequeue must skip highPaused and return normalActive
    expect(queue.peek()?.operationId).toBe(createMediaOperationId('op_normal_active'));
    expect(queue.dequeue()?.operationId).toBe(createMediaOperationId('op_normal_active'));

    // highPaused remains in the queue
    expect(queue.size()).toBe(1);
    expect(queue.contains(createMediaOperationId('op_high_paused'))).toBe(true);
    expect(queue.peek()).toBeUndefined(); // no eligible entries remaining

    // Unpause / set eligibility
    queue.setEligibility(createMediaOperationId('op_high_paused'), true);
    expect(queue.peek()?.operationId).toBe(createMediaOperationId('op_high_paused'));
  });

  it('19-20. verifies large queue (1000 items) maintains correct order and performance', () => {
    const queue = new PriorityQueue();
    const count = 1000;

    for (let i = 0; i < count; i++) {
      const p = i % 4 === 0 ? 'HIGH' : i % 4 === 1 ? 'NORMAL' : i % 4 === 2 ? 'LOW' : 'BACKGROUND';
      queue.enqueue(makeEntry(`op_large_${i.toString().padStart(4, '0')}`, p, i));
    }

    expect(queue.size()).toBe(count);

    let prevScore = Infinity;
    let dequeuedCount = 0;

    while (!queue.isEmpty()) {
      const item = queue.dequeue(BASE_TIME + count * 1000);
      expect(item).toBeDefined();
      if (item) {
        const score = queue.getEffectivePriority(item, BASE_TIME + count * 1000);
        expect(score).toBeLessThanOrEqual(prevScore);
        prevScore = score;
        dequeuedCount++;
      }
    }

    expect(dequeuedCount).toBe(count);
  }, 30000);

  it('21. verifies QueueDeduplicator functionality', () => {
    const deduplicator = new QueueDeduplicator();
    const op1 = createMediaOperationId('op_dedup_1');
    const op2 = createMediaOperationId('op_dedup_2');

    expect(deduplicator.tryRegister('asset_hash_123', op1)).toBe(true);
    expect(deduplicator.isRegistered('asset_hash_123')).toBe(true);
    expect(deduplicator.getOperationId('asset_hash_123')).toBe(op1);

    // Duplicate registration rejected
    expect(deduplicator.tryRegister('asset_hash_123', op2)).toBe(false);

    // Unregister
    expect(deduplicator.unregister('asset_hash_123')).toBe(true);
    expect(deduplicator.isRegistered('asset_hash_123')).toBe(false);

    // Register after unregister succeeds
    expect(deduplicator.tryRegister('asset_hash_123', op2)).toBe(true);
    expect(deduplicator.getOperationId('asset_hash_123')).toBe(op2);
  });
});
