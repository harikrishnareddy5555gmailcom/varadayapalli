/**
 * Universal Media Engine (VME) - BoundedFrameQueue
 * High-performance, asynchronous, zero-polling bounded FIFO queue with backpressure,
 * memory budgeting, and cancellation safety.
 */

import { QueueCancelledError, QueueClosedError } from './frame-errors.js';
import type { VmeFrame } from './vme-frame.js';

export interface QueueTelemetry {
  readonly currentFrames: number;
  readonly currentMemoryBytes: number;
  readonly peakFrames: number;
  readonly peakMemoryBytes: number;
  readonly totalEnqueued: number;
  readonly totalDequeued: number;
  readonly backpressureEventCount: number;
  readonly totalWaitDurationMs: number;
  readonly isClosed: boolean;
  readonly isCancelled: boolean;
}

export interface BoundedFrameQueueOptions {
  readonly maxCapacity?: number | undefined;
  readonly maxMemoryBytes?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

interface WaitingProducer {
  readonly frame: VmeFrame;
  readonly bytes: number;
  readonly startTime: number;
  readonly signal?: AbortSignal | undefined;
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
}

interface WaitingConsumer {
  readonly startTime: number;
  readonly signal?: AbortSignal | undefined;
  readonly resolve: (frame: VmeFrame | undefined) => void;
  readonly reject: (error: Error) => void;
}

export class BoundedFrameQueue {
  private readonly _maxCapacity: number;
  private readonly _maxMemoryBytes: number;
  private readonly _queue: VmeFrame[] = [];
  private readonly _waitingProducers: WaitingProducer[] = [];
  private readonly _waitingConsumers: WaitingConsumer[] = [];

  private _currentMemoryBytes = 0;
  private _peakFrames = 0;
  private _peakMemoryBytes = 0;
  private _totalEnqueued = 0;
  private _totalDequeued = 0;
  private _backpressureEventCount = 0;
  private _totalWaitDurationMs = 0;

  private _isClosed = false;
  private _isCancelled = false;
  private _cancelReason?: string | undefined;

  constructor(options?: BoundedFrameQueueOptions) {
    this._maxCapacity = Math.max(1, options?.maxCapacity ?? 8);
    this._maxMemoryBytes = Math.max(1024, options?.maxMemoryBytes ?? (128 * 1024 * 1024));

    if (options?.signal) {
      if (options.signal.aborted) {
        this.cancel('AbortSignal already triggered');
      } else {
        options.signal.addEventListener('abort', () => {
          this.cancel('AbortSignal triggered on queue');
        });
      }
    }
  }

  get capacity(): number {
    return this._maxCapacity;
  }

  get maxMemoryBytes(): number {
    return this._maxMemoryBytes;
  }

  size(): number {
    return this._queue.length;
  }

  currentMemoryBytes(): number {
    return this._currentMemoryBytes;
  }

  isClosed(): boolean {
    return this._isClosed;
  }

  isCancelled(): boolean {
    return this._isCancelled;
  }

  async enqueue(frame: VmeFrame, signal?: AbortSignal): Promise<void> {
    if (this._isCancelled || signal?.aborted) {
      frame.release();
      throw new QueueCancelledError(this._cancelReason ?? 'Queue operation was cancelled');
    }

    if (this._isClosed) {
      frame.release();
      throw new QueueClosedError('Cannot enqueue to closed queue');
    }

    // Fast Path 1: A waiting consumer is immediately available
    if (this._waitingConsumers.length > 0) {
      const consumer = this._waitingConsumers.shift();
      if (consumer) {
        this._totalEnqueued += 1;
        this._totalDequeued += 1;
        consumer.resolve(frame);
        return;
      }
    }

    const frameBytes = frame.estimatedSizeBytes;

    // Fast Path 2: Queue has capacity within frame count & memory limits
    if (
      this._queue.length < this._maxCapacity &&
      (this._queue.length === 0 || this._currentMemoryBytes + frameBytes <= this._maxMemoryBytes)
    ) {
      this._pushFrame(frame, frameBytes);
      return;
    }

    // Slow Path: Queue is full -> Apply backpressure (Producer waits)
    this._backpressureEventCount += 1;
    const startTime = Date.now();

    return new Promise<void>((resolve, reject) => {
      let abortHandler: (() => void) | undefined;

      const producerRecord: WaitingProducer = {
        frame,
        bytes: frameBytes,
        startTime,
        signal,
        resolve: () => {
          if (signal && abortHandler) {
            signal.removeEventListener('abort', abortHandler);
          }
          this._totalWaitDurationMs += Date.now() - startTime;
          resolve();
        },
        reject: (err) => {
          if (signal && abortHandler) {
            signal.removeEventListener('abort', abortHandler);
          }
          reject(err);
        },
      };

      if (signal) {
        abortHandler = () => {
          const idx = this._waitingProducers.indexOf(producerRecord);
          if (idx !== -1) {
            this._waitingProducers.splice(idx, 1);
            frame.release();
            producerRecord.reject(new QueueCancelledError('Enqueue operation aborted by signal'));
          }
        };
        signal.addEventListener('abort', abortHandler);
      }

      this._waitingProducers.push(producerRecord);
    });
  }

  async dequeue(signal?: AbortSignal): Promise<VmeFrame | undefined> {
    if (this._isCancelled || signal?.aborted) {
      throw new QueueCancelledError(this._cancelReason ?? 'Queue operation was cancelled');
    }

    // Fast Path 1: Item already in queue
    if (this._queue.length > 0) {
      const frame = this._popFrame();
      this._drainWaitingProducers();
      return frame;
    }

    // Fast Path 2: Queue is empty and closed
    if (this._isClosed) {
      return undefined;
    }

    // Slow Path: Queue is empty -> Consumer waits for next produced item
    const startTime = Date.now();

    return new Promise<VmeFrame | undefined>((resolve, reject) => {
      let abortHandler: (() => void) | undefined;

      const consumerRecord: WaitingConsumer = {
        startTime,
        signal,
        resolve: (frame) => {
          if (signal && abortHandler) {
            signal.removeEventListener('abort', abortHandler);
          }
          this._totalWaitDurationMs += Date.now() - startTime;
          resolve(frame);
        },
        reject: (err) => {
          if (signal && abortHandler) {
            signal.removeEventListener('abort', abortHandler);
          }
          reject(err);
        },
      };

      if (signal) {
        abortHandler = () => {
          const idx = this._waitingConsumers.indexOf(consumerRecord);
          if (idx !== -1) {
            this._waitingConsumers.splice(idx, 1);
            consumerRecord.reject(new QueueCancelledError('Dequeue operation aborted by signal'));
          }
        };
        signal.addEventListener('abort', abortHandler);
      }

      this._waitingConsumers.push(consumerRecord);
    });
  }

  private _pushFrame(frame: VmeFrame, bytes: number): void {
    this._queue.push(frame);
    this._currentMemoryBytes += bytes;
    this._totalEnqueued += 1;

    if (this._queue.length > this._peakFrames) {
      this._peakFrames = this._queue.length;
    }
    if (this._currentMemoryBytes > this._peakMemoryBytes) {
      this._peakMemoryBytes = this._currentMemoryBytes;
    }
  }

  private _popFrame(): VmeFrame | undefined {
    const frame = this._queue.shift();
    if (frame) {
      this._currentMemoryBytes = Math.max(0, this._currentMemoryBytes - frame.estimatedSizeBytes);
      this._totalDequeued += 1;
    }
    return frame;
  }

  private _drainWaitingProducers(): void {
    while (this._waitingProducers.length > 0) {
      const firstProducer = this._waitingProducers[0];
      if (!firstProducer) break;

      const hasCapacity =
        this._queue.length < this._maxCapacity &&
        (this._queue.length === 0 || this._currentMemoryBytes + firstProducer.bytes <= this._maxMemoryBytes);

      if (!hasCapacity) break;

      const producer = this._waitingProducers.shift();
      if (producer) {
        this._pushFrame(producer.frame, producer.bytes);
        producer.resolve();
      }
    }
  }

  close(): void {
    if (this._isClosed) return;
    this._isClosed = true;

    // Resolve any consumers waiting on an empty closed queue with undefined
    while (this._waitingConsumers.length > 0) {
      const consumer = this._waitingConsumers.shift();
      if (consumer) {
        consumer.resolve(undefined);
      }
    }

    // Reject producers waiting to enqueue on a closed queue
    while (this._waitingProducers.length > 0) {
      const producer = this._waitingProducers.shift();
      if (producer) {
        producer.frame.release();
        producer.reject(new QueueClosedError('Queue closed while producer was waiting'));
      }
    }
  }

  cancel(reason = 'Operation was cancelled'): void {
    if (this._isCancelled) return;
    this._isCancelled = true;
    this._isClosed = true;
    this._cancelReason = reason;

    // Drain and release all remaining queued frames immediately to prevent memory leak
    while (this._queue.length > 0) {
      const frame = this._queue.shift();
      if (frame && !frame.isReleased()) {
        frame.release();
      }
    }
    this._currentMemoryBytes = 0;

    // Reject all waiting consumers
    while (this._waitingConsumers.length > 0) {
      const consumer = this._waitingConsumers.shift();
      if (consumer) {
        consumer.reject(new QueueCancelledError(reason));
      }
    }

    // Reject all waiting producers and release their frames
    while (this._waitingProducers.length > 0) {
      const producer = this._waitingProducers.shift();
      if (producer) {
        if (!producer.frame.isReleased()) {
          producer.frame.release();
        }
        producer.reject(new QueueCancelledError(reason));
      }
    }
  }

  getTelemetry(): QueueTelemetry {
    return {
      currentFrames: this._queue.length,
      currentMemoryBytes: this._currentMemoryBytes,
      peakFrames: this._peakFrames,
      peakMemoryBytes: this._peakMemoryBytes,
      totalEnqueued: this._totalEnqueued,
      totalDequeued: this._totalDequeued,
      backpressureEventCount: this._backpressureEventCount,
      totalWaitDurationMs: this._totalWaitDurationMs,
      isClosed: this._isClosed,
      isCancelled: this._isCancelled,
    };
  }
}
