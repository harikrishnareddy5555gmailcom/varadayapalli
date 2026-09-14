/**
 * Universal Media Engine (VME) - VME-2O.2 Unit & Stress Tests
 * Tests for Frame Lifecycle, Memory Estimation, MemoryBudgetPolicy,
 * BoundedFrameQueue, FrameAccountant, and Telemetry.
 */

import { describe, expect, it, vi } from 'vitest';
import { BoundedFrameQueue } from './backends/frame/bounded-frame-queue.js';
import { FrameAccountant } from './backends/frame/frame-accountant.js';
import {
  FrameLifecycleError,
  QueueCancelledError,
  QueueClosedError,
} from './backends/frame/frame-errors.js';
import { FrameMemoryEstimator } from './backends/frame/memory-estimator.js';
import { MemoryBudgetPolicy } from './backends/frame/memory-budget-policy.js';
import { VmeFrame } from './backends/frame/vme-frame.js';
import type { RuntimeSystemMetrics } from './runtime/media-runtime.js';

function createMockFrame(id: string, timestampUs: number, width = 1920, height = 1080, onClose?: () => void): VmeFrame {
  return new VmeFrame({
    id,
    timestampUs,
    codedWidth: width,
    codedHeight: height,
    format: 'RGBA',
    handle: { kind: 'cpu_memory', buffer: new Uint8Array(16), bytesPerRow: 64 },
    onClose,
  });
}

describe('VME-2O.2: Frame Lifecycle, Memory Budget & Bounded Queue', () => {
  describe('1. Frame Lifecycle & Ownership', () => {
    it('creates frame with initial state OWNED and refCount 1', () => {
      const frame = createMockFrame('f_1', 1000);
      expect(frame.id).toBe('f_1');
      expect(frame.timestampUs).toBe(1000);
      expect(frame.state).toBe('OWNED');
      expect(frame.refCount).toBe(1);
      expect(frame.isReleased()).toBe(false);
    });

    it('supports retain and decrements on release', () => {
      const frame = createMockFrame('f_2', 2000);
      frame.retain();
      expect(frame.refCount).toBe(2);

      frame.release();
      expect(frame.refCount).toBe(1);
      expect(frame.isReleased()).toBe(false);

      frame.release();
      expect(frame.refCount).toBe(0);
      expect(frame.isReleased()).toBe(true);
      expect(frame.state).toBe('RELEASED');
    });

    it('triggers onClose callback on final release', () => {
      const onClose = vi.fn();
      const frame = createMockFrame('f_3', 3000, 1920, 1080, onClose);

      frame.retain();
      frame.release();
      expect(onClose).not.toHaveBeenCalled();

      frame.release();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('throws on double release', () => {
      const frame = createMockFrame('f_4', 4000);
      frame.release();
      expect(frame.isReleased()).toBe(true);

      expect(() => frame.release()).toThrow(FrameLifecycleError);
      expect(() => frame.release()).toThrow(/double-release detected/);
    });

    it('throws on use-after-release', () => {
      const frame = createMockFrame('f_5', 5000);
      frame.release();

      expect(() => frame.getHandle()).toThrow(FrameLifecycleError);
      expect(() => frame.getHandle()).toThrow(/use-after-release/);
      expect(() => frame.retain()).toThrow(/use-after-release/);
      expect(() => frame.setState('IN_PROCESS')).toThrow(/use-after-release/);
    });
  });

  describe('2. Frame Memory Estimation', () => {
    it('estimates RGBA/BGRA at 4 bytes per pixel', () => {
      const bytes = FrameMemoryEstimator.estimateBytes({ width: 1920, height: 1080, format: 'RGBA' });
      expect(bytes).toBe(1920 * 1080 * 4);
    });

    it('estimates I420 and NV12 at 1.5 bytes per pixel', () => {
      const i420Detailed = FrameMemoryEstimator.calculateDetailed({ width: 1920, height: 1080, format: 'I420' });
      expect(i420Detailed.bytesPerPixel).toBe(1.5);
      expect(i420Detailed.planeCount).toBe(3);
      expect(i420Detailed.totalSizeBytes).toBe(1920 * 1080 * 1.5);

      const nv12Detailed = FrameMemoryEstimator.calculateDetailed({ width: 1920, height: 1080, format: 'NV12' });
      expect(nv12Detailed.bytesPerPixel).toBe(1.5);
      expect(nv12Detailed.planeCount).toBe(2);
      expect(nv12Detailed.totalSizeBytes).toBe(1920 * 1080 * 1.5);
    });

    it('estimates I420A at 2.5 bytes per pixel', () => {
      const i420a = FrameMemoryEstimator.calculateDetailed({ width: 1280, height: 720, format: 'I420A' });
      expect(i420a.bytesPerPixel).toBe(2.5);
      expect(i420a.planeCount).toBe(4);
      expect(i420a.totalSizeBytes).toBe(1280 * 720 * 2.5);
    });

    it('scales for 10-bit depth and row stride alignment', () => {
      const tenBitDetailed = FrameMemoryEstimator.calculateDetailed({
        width: 1920,
        height: 1080,
        format: 'I420',
        bitDepth: 10,
        rowStrideAlignment: 64,
      });

      expect(tenBitDetailed.bytesPerPixel).toBe(3.0); // 1.5 * 2 bytes/sample
      expect(tenBitDetailed.isAligned).toBe(true);
      expect(tenBitDetailed.totalSizeBytes).toBeGreaterThan(1920 * 1080 * 1.5);
    });

    it('handles 4K and 8K dimensions without overflow', () => {
      const fourK = FrameMemoryEstimator.estimateBytes({ width: 3840, height: 2160, format: 'RGBA' });
      expect(fourK).toBe(3840 * 2160 * 4);

      const eightK = FrameMemoryEstimator.estimateBytes({ width: 7680, height: 4320, format: 'RGBA' });
      expect(eightK).toBe(7680 * 4320 * 4);
      expect(Number.isFinite(eightK)).toBe(true);
    });
  });

  describe('3. MemoryBudgetPolicy', () => {
    it('computes dynamic limits from available desktop metrics', () => {
      const metrics: RuntimeSystemMetrics = {
        platform: 'browser-window',
        logicalCores: 8,
        availableMemoryBytes: 4 * 1024 * 1024 * 1024, // 4GB
        hasSharedArrayBuffer: true,
        hasOffscreenCanvas: true,
        hasWebCodecs: true,
      };

      const limits = MemoryBudgetPolicy.computeLimits({
        width: 1920,
        height: 1080,
        format: 'RGBA',
        metrics,
      });

      expect(limits.maxInFlightFrames).toBeGreaterThanOrEqual(2);
      expect(limits.maxInFlightFrames).toBeLessThanOrEqual(32);
      expect(limits.highWatermarkFrames).toBe(limits.maxInFlightFrames);
      expect(limits.lowWatermarkFrames).toBe(Math.floor(limits.maxInFlightFrames / 2));
      expect(limits.maxUncompressedQueueBytes).toBe(limits.maxInFlightFrames * limits.estimatedFrameBytes);
    });

    it('adapts conservatively for constrained/mobile environments', () => {
      const mobileMetrics: RuntimeSystemMetrics = {
        platform: 'android-native',
        logicalCores: 4,
        availableMemoryBytes: 512 * 1024 * 1024, // 512MB
        hasSharedArrayBuffer: false,
        hasOffscreenCanvas: true,
        hasWebCodecs: true,
      };

      const limits = MemoryBudgetPolicy.computeLimits({
        width: 1920,
        height: 1080,
        format: 'RGBA',
        metrics: mobileMetrics,
      });

      expect(limits.maxInFlightFrames).toBeGreaterThanOrEqual(2);
      expect(limits.maxInFlightFrames).toBeLessThanOrEqual(16);
    });

    it('uses fallback defaults when metrics are omitted', () => {
      const limits = MemoryBudgetPolicy.computeLimits({
        width: 1280,
        height: 720,
        format: 'I420',
      });

      expect(limits.maxInFlightFrames).toBeGreaterThanOrEqual(2);
      expect(limits.estimatedFrameBytes).toBe(1280 * 720 * 1.5);
      expect(limits.maxDecoderQueueSize).toBeGreaterThanOrEqual(2);
      expect(limits.maxEncoderQueueSize).toBeGreaterThanOrEqual(2);
    });
  });

  describe('4. BoundedFrameQueue & Backpressure', () => {
    it('enqueues and dequeues frames preserving strict FIFO order and identity', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 4 });

      const f1 = createMockFrame('f_1', 1000);
      const f2 = createMockFrame('f_2', 2000);
      const f3 = createMockFrame('f_3', 3000);

      await queue.enqueue(f1);
      await queue.enqueue(f2);
      await queue.enqueue(f3);

      expect(queue.size()).toBe(3);

      const d1 = await queue.dequeue();
      const d2 = await queue.dequeue();
      const d3 = await queue.dequeue();

      expect(d1?.id).toBe('f_1');
      expect(d1?.timestampUs).toBe(1000);
      expect(d2?.id).toBe('f_2');
      expect(d3?.id).toBe('f_3');

      expect(queue.size()).toBe(0);
    });

    it('applies backpressure and blocks producer when capacity is reached', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 2 });

      const f1 = createMockFrame('f_1', 1000);
      const f2 = createMockFrame('f_2', 2000);
      const f3 = createMockFrame('f_3', 3000);

      await queue.enqueue(f1);
      await queue.enqueue(f2);
      expect(queue.size()).toBe(2);

      let producerResolved = false;
      const enqueuePromise = queue.enqueue(f3).then(() => {
        producerResolved = true;
      });

      // Give event loop tick to verify producer is paused
      await new Promise((r) => setTimeout(r, 15));
      expect(producerResolved).toBe(false);

      const d1 = await queue.dequeue();
      expect(d1?.id).toBe('f_1');

      await enqueuePromise;
      expect(producerResolved).toBe(true);

      const telemetry = queue.getTelemetry();
      expect(telemetry.backpressureEventCount).toBe(1);
    });

    it('wakes waiting consumers immediately when frame is enqueued', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 4 });

      let dequeuedFrame: VmeFrame | undefined;
      const dequeuePromise = queue.dequeue().then((f) => {
        dequeuedFrame = f;
      });

      await new Promise((r) => setTimeout(r, 10));
      expect(dequeuedFrame).toBeUndefined();

      const f1 = createMockFrame('f_waken', 1000);
      await queue.enqueue(f1);

      await dequeuePromise;
      expect(dequeuedFrame?.id).toBe('f_waken');
    });

    it('handles queue closing cleanly', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 4 });

      const f1 = createMockFrame('f_close_1', 1000);
      await queue.enqueue(f1);

      queue.close();
      expect(queue.isClosed()).toBe(true);

      const d1 = await queue.dequeue();
      expect(d1?.id).toBe('f_close_1');

      // Empty closed queue returns undefined
      const d2 = await queue.dequeue();
      expect(d2).toBeUndefined();

      // Enqueue on closed queue rejects
      const f2 = createMockFrame('f_close_2', 2000);
      await expect(queue.enqueue(f2)).rejects.toThrow(QueueClosedError);
    });

    it('handles cancellation and cleans up queued frames', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 4 });

      const onClose1 = vi.fn();
      const onClose2 = vi.fn();
      const f1 = createMockFrame('f_c1', 1000, 1920, 1080, onClose1);
      const f2 = createMockFrame('f_c2', 2000, 1920, 1080, onClose2);

      await queue.enqueue(f1);
      await queue.enqueue(f2);

      queue.cancel('User requested cancellation');
      expect(queue.isCancelled()).toBe(true);
      expect(queue.size()).toBe(0);

      // Verify queued frames were released to prevent memory leaks
      expect(f1.isReleased()).toBe(true);
      expect(f2.isReleased()).toBe(true);
      expect(onClose1).toHaveBeenCalled();
      expect(onClose2).toHaveBeenCalled();

      // Dequeue rejects after cancellation
      await expect(queue.dequeue()).rejects.toThrow(QueueCancelledError);
    });
  });

  describe('5. FrameAccountant & Integrity Tracking', () => {
    it('tracks frame accounting and flags violations', () => {
      const accountant = new FrameAccountant();

      const f1 = createMockFrame('f_acc_1', 1000);
      const f2 = createMockFrame('f_acc_2', 2000);

      accountant.onCreated(f1);
      accountant.onEnqueued(f1);
      accountant.onDequeued(f1);
      accountant.onProcessed(f1);
      accountant.onReleased(f1);
      f1.release();

      accountant.onCreated(f2);
      accountant.onEnqueued(f2);

      const summary = accountant.getSummary();
      expect(summary.totalCreated).toBe(2);
      expect(summary.totalProcessed).toBe(1);
      expect(summary.totalReleased).toBe(1);
      expect(summary.activeCount).toBe(1);
      expect(summary.violations.length).toBe(0);
    });

    it('detects duplicate IDs and non-monotonic timestamps', () => {
      const accountant = new FrameAccountant();

      const f1 = createMockFrame('dup_id', 5000);
      const f2 = createMockFrame('dup_id', 4000); // Duplicate ID + out-of-order timestamp

      accountant.onCreated(f1);
      accountant.onCreated(f2);

      const summary = accountant.getSummary();
      expect(summary.violations.length).toBe(2);
      expect(summary.violations[0]?.type).toBe('DUPLICATE_ID');
      expect(summary.violations[1]?.type).toBe('NON_MONOTONIC_TIMESTAMP');
    });

    it('throws when unreleased frame leaks are detected', () => {
      const accountant = new FrameAccountant();
      const f1 = createMockFrame('leaked_1', 1000);
      accountant.onCreated(f1);

      expect(() => accountant.assertNoLeaks()).toThrow(FrameLifecycleError);
      expect(() => accountant.assertNoLeaks()).toThrow(/Memory leak detected/);
    });
  });

  describe('6. Stress & Concurrency Scenarios', () => {
    it('processes 1,000 frames through bounded queue with slow consumer without dropping or deadlocking', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 8 });
      const accountant = new FrameAccountant();
      const totalFrames = 1000;

      const producedFrames: string[] = [];
      const consumedFrames: string[] = [];

      // Producer task
      const producer = (async () => {
        for (let i = 0; i < totalFrames; i++) {
          const frame = createMockFrame(`frame_${i}`, i * 33333);
          accountant.onCreated(frame);
          accountant.onEnqueued(frame);
          producedFrames.push(frame.id);
          await queue.enqueue(frame);
        }
        queue.close();
      })();

      // Consumer task (simulating slow processing work)
      const consumer = (async () => {
        let count = 0;
        while (true) {
          const frame = await queue.dequeue();
          if (!frame) break;

          count += 1;
          if (count % 20 === 0) {
            // Simulate processing work
            await new Promise((r) => setTimeout(r, 2));
          }

          accountant.onDequeued(frame);
          consumedFrames.push(frame.id);
          accountant.onProcessed(frame);
          accountant.onReleased(frame);
          frame.release();
        }
      })();

      await Promise.all([producer, consumer]);

      expect(producedFrames.length).toBe(totalFrames);
      expect(consumedFrames.length).toBe(totalFrames);
      expect(consumedFrames).toEqual(producedFrames);
      expect(queue.size()).toBe(0);

      accountant.assertNoLeaks();
      const telemetry = queue.getTelemetry();
      expect(telemetry.totalEnqueued).toBe(totalFrames);
      expect(telemetry.totalDequeued).toBe(totalFrames);
      expect(telemetry.backpressureEventCount).toBeGreaterThan(0);
    });

    it('handles cancellation during blocked enqueue gracefully without deadlock', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 2 });
      const controller = new AbortController();

      const f1 = createMockFrame('f_b1', 1000);
      const f2 = createMockFrame('f_b2', 2000);
      const f3 = createMockFrame('f_b3', 3000);

      await queue.enqueue(f1);
      await queue.enqueue(f2);

      const blockedPromise = queue.enqueue(f3, controller.signal);

      // Abort while producer is waiting
      setTimeout(() => {
        controller.abort();
      }, 10);

      await expect(blockedPromise).rejects.toThrow(QueueCancelledError);
      expect(f3.isReleased()).toBe(true);
    });

    it('handles cancellation during blocked dequeue gracefully without deadlock', async () => {
      const queue = new BoundedFrameQueue({ maxCapacity: 2 });
      const controller = new AbortController();

      const blockedPromise = queue.dequeue(controller.signal);

      // Abort while consumer is waiting
      setTimeout(() => {
        controller.abort();
      }, 10);

      await expect(blockedPromise).rejects.toThrow(QueueCancelledError);
    });
  });
});
