/**
 * Universal Media Engine (VME) - Frame Scheduler
 * Bounded frame queue and backpressure scheduler for VideoFrame processing.
 * Prevents memory overflow and ensures zero accidental frame drops.
 */

import { VmeError } from '../../../errors.js';
import type { FrameLike } from '../webcodecs/frame-lifecycle.js';
import { VideoFrameLifecycleManager } from '../webcodecs/frame-lifecycle.js';

export interface FrameSchedulerOptions {
  readonly maxQueueSize?: number;
  readonly signal?: AbortSignal;
}

export class FrameScheduler {
  private readonly maxQueueSize: number;
  private readonly queue: FrameLike[] = [];
  private readonly frameManager = new VideoFrameLifecycleManager();
  private isClosed = false;

  constructor(options?: FrameSchedulerOptions) {
    this.maxQueueSize = options?.maxQueueSize ?? 4;
    if (options?.signal) {
      options.signal.addEventListener('abort', () => {
        this.close();
      });
    }
  }

  async enqueue(frame: FrameLike, signal?: AbortSignal): Promise<void> {
    if (this.isClosed || signal?.aborted) {
      this.frameManager.release(frame);
      throw new VmeError({
        category: 'CANCELLATION',
        code: 'ERR_PROCESSOR_CANCELLED',
        message: 'FrameScheduler operation cancelled',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    // Backpressure loop: wait until queue space is available
    while (this.queue.length >= this.maxQueueSize) {
      if (this.isClosed || signal?.aborted) {
        this.frameManager.release(frame);
        throw new VmeError({
          category: 'CANCELLATION',
          code: 'ERR_PROCESSOR_CANCELLED',
          message: 'FrameScheduler cancelled during backpressure wait',
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    const tracked = this.frameManager.track(frame);
    this.queue.push(tracked);
  }

  dequeue(): FrameLike | undefined {
    if (this.queue.length === 0) return undefined;
    const frame = this.queue.shift();
    if (frame) {
      this.frameManager.transfer(frame);
    }
    return frame;
  }

  get queueLength(): number {
    return this.queue.length;
  }

  get activeFrameCount(): number {
    return this.frameManager.activeFrameCount;
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.queue.length = 0;
    this.frameManager.closeAll();
  }
}
