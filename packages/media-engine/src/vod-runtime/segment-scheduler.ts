/**
 * Universal Media Engine (VME) - Segment Scheduler (V3.1)
 * Deterministic priority queue scheduler with bounded concurrency and duplicate suppression.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaSegment } from '../streaming/segment-types.js';
import type {
  SegmentDeliveryPriority,
  SegmentDeliveryState,
  SegmentDeliveryResult,
  RuntimePolicy,
} from './vod-runtime-types.js';
import type { VodRuntimeEventEmitter } from './vod-runtime-events.js';
import type { VodRuntimeTelemetry } from './vod-runtime-telemetry.js';

export interface ScheduleSegmentOptions {
  readonly segment: MediaSegment;
  readonly priority: SegmentDeliveryPriority;
  readonly fetchFn: (signal?: AbortSignal) => Promise<SegmentDeliveryResult>;
}

interface QueuedTask {
  readonly taskId: string;
  readonly segment: MediaSegment;
  readonly priority: SegmentDeliveryPriority;
  readonly fetchFn: (signal?: AbortSignal) => Promise<SegmentDeliveryResult>;
  readonly resolve: (result: SegmentDeliveryResult) => void;
  readonly reject: (error: any) => void;
  readonly abortController: AbortController;
  state: SegmentDeliveryState;
  readonly createdAt: number;
}

const PRIORITY_WEIGHTS: Record<SegmentDeliveryPriority, number> = {
  IMMEDIATE: 4,
  HIGH: 3,
  NORMAL: 2,
  PREFETCH: 1,
};

export class SegmentScheduler {
  private readonly _policy: RuntimePolicy;
  private readonly _events?: VodRuntimeEventEmitter | undefined;
  private readonly _telemetry?: VodRuntimeTelemetry | undefined;

  private readonly _queue: QueuedTask[] = [];
  private readonly _inFlight = new Map<string, QueuedTask>();
  private readonly _pendingPromises = new Map<string, Promise<SegmentDeliveryResult>>();
  private _activeConcurrency = 0;
  private _taskCounter = 0;
  private _isDisposed = false;

  constructor(
    policy: RuntimePolicy,
    events?: VodRuntimeEventEmitter | undefined,
    telemetry?: VodRuntimeTelemetry | undefined,
  ) {
    this._policy = policy;
    this._events = events;
    this._telemetry = telemetry;
  }

  get activeConcurrency(): number {
    return this._activeConcurrency;
  }

  get queueLength(): number {
    return this._queue.length;
  }

  get inFlightCount(): number {
    return this._inFlight.size;
  }

  /**
   * Schedules a segment fetch with deterministic priority and concurrency bounds.
   * If a fetch for this exact canonical segment is already in-flight or queued,
   * returns the existing promise to suppress duplicate network requests.
   */
  async schedule(options: ScheduleSegmentOptions): Promise<SegmentDeliveryResult> {
    if (this._isDisposed) {
      throw new Error('SegmentScheduler has been disposed');
    }

    const { segment, priority, fetchFn } = options;
    const key = segment.canonicalKey;

    // Duplicate in-flight suppression
    const existing = this._pendingPromises.get(key);
    if (existing) {
      return await existing;
    }

    const taskId = `task_${++this._taskCounter}_${segment.sequenceNumber}`;
    const abortController = new AbortController();

    this._events?.emit('segmentrequested', {
      segment,
      priority,
      timestamp: Date.now(),
    });

    const promise = new Promise<SegmentDeliveryResult>((resolve, reject) => {

      const task: QueuedTask = {
        taskId,
        segment,
        priority,
        fetchFn,
        resolve,
        reject,
        abortController,
        state: 'QUEUED',
        createdAt: Date.now(),
      };

      this.enqueueTask(task);
      this.drainQueue();
    }).finally(() => {
      this._pendingPromises.delete(key);
    });

    this._pendingPromises.set(key, promise);
    return await promise;
  }

  /**
   * Cancels all queued and active prefetch tasks (e.g. after a seek).
   * Returns the count of cancelled tasks.
   */
  cancelPrefetchTasks(): number {
    let cancelledCount = 0;

    // 1. Cancel queued prefetch tasks
    for (let i = this._queue.length - 1; i >= 0; i--) {
      const task = this._queue[i]!;
      if (task.priority === 'PREFETCH') {
        this._queue.splice(i, 1);
        task.state = 'CANCELLED';
        task.abortController.abort();
        task.reject(new Error(`Prefetch cancelled for sequence ${task.segment.sequenceNumber}`));
        this._pendingPromises.delete(task.segment.canonicalKey);
        this._events?.emit('segmentcancelled', {
          segment: task.segment,
          reason: 'SEEK_PREFETCH_INVALIDATION',
          timestamp: Date.now(),
        });
        this._telemetry?.recordCancellation();
        cancelledCount++;
      }
    }

    // 2. Abort in-flight prefetch tasks
    for (const [key, task] of Array.from(this._inFlight.entries())) {
      if (task.priority === 'PREFETCH') {
        task.state = 'CANCELLED';
        task.abortController.abort();
        this._inFlight.delete(key);
        this._activeConcurrency = Math.max(0, this._activeConcurrency - 1);
        task.reject(new Error(`In-flight prefetch cancelled for sequence ${task.segment.sequenceNumber}`));
        this._pendingPromises.delete(task.segment.canonicalKey);
        this._events?.emit('segmentcancelled', {
          segment: task.segment,
          reason: 'SEEK_IN_FLIGHT_PREFETCH_ABORT',
          timestamp: Date.now(),
        });
        this._telemetry?.recordCancellation();
        cancelledCount++;
      }
    }

    this.drainQueue();
    return cancelledCount;
  }

  private enqueueTask(task: QueuedTask): void {
    // Insert in priority order: higher weight first, then FIFO by createdAt
    const taskWeight = PRIORITY_WEIGHTS[task.priority] ?? 1;
    let insertIndex = this._queue.length;

    for (let i = 0; i < this._queue.length; i++) {
      const current = this._queue[i]!;
      const currentWeight = PRIORITY_WEIGHTS[current.priority] ?? 1;

      if (taskWeight > currentWeight) {
        insertIndex = i;
        break;
      }
    }

    this._queue.splice(insertIndex, 0, task);
  }

  private drainQueue(): void {
    if (this._isDisposed) return;

    while (
      this._activeConcurrency < this._policy.maxConcurrentRequests &&
      this._queue.length > 0
    ) {
      const nextTask = this._queue.shift();
      if (!nextTask) break;

      this.executeTask(nextTask);
    }
  }

  private async executeTask(task: QueuedTask): Promise<void> {
    const key = task.segment.canonicalKey;
    this._activeConcurrency++;
    this._inFlight.set(key, task);
    task.state = 'FETCHING';

    this._events?.emit('segmentfetchstarted', {
      segment: task.segment,
      taskId: task.taskId,
      timestamp: Date.now(),
    });

    try {
      if (task.abortController.signal.aborted) {
        throw new Error('Task was aborted before execution');
      }

      const result = await task.fetchFn(task.abortController.signal);
      task.state = 'DELIVERED';
      this._inFlight.delete(key);
      this._activeConcurrency = Math.max(0, this._activeConcurrency - 1);
      task.resolve(result);
    } catch (err) {
      const isAbort =
        task.abortController.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');

      task.state = isAbort ? 'CANCELLED' : 'FAILED';
      this._inFlight.delete(key);
      this._activeConcurrency = Math.max(0, this._activeConcurrency - 1);
      task.reject(err);
    } finally {
      this.drainQueue();
    }
  }

  dispose(): void {
    if (this._isDisposed) return;
    this._isDisposed = true;

    // Abort all in-flight and queued tasks
    for (const task of this._queue) {
      task.state = 'CANCELLED';
      task.abortController.abort();
      task.reject(new Error('SegmentScheduler disposed'));
    }
    this._queue.length = 0;

    for (const task of Array.from(this._inFlight.values())) {
      task.state = 'CANCELLED';
      task.abortController.abort();
      task.reject(new Error('SegmentScheduler disposed'));
    }
    this._inFlight.clear();
    this._pendingPromises.clear();
    this._activeConcurrency = 0;
  }
}
