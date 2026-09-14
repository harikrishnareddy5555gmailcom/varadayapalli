/**
 * Universal Media Engine (VME) - PipelineWorkerPool
 * Elastic multi-worker pool executing concurrent WebCodecs video transcoding
 * across dedicated Web Workers without overloading GPU/OS encoder sessions.
 */

import { VmeError } from '../../errors.js';
import type { OperationContext } from '../../orchestration/context.js';
import type { ProcessingPlan } from '../../plan.js';
import type { VideoTranscoderExecutionResult } from '../../ports/video-transcoder.port.js';
import type { MediaPayload } from '../../source.js';
import type { BackendCapabilities, BackendTranscodeResult } from '../processing-backend.js';
import {
  PipelineWorkerController,
  type PipelineWorkerControllerOptions,
} from './pipeline-worker-controller.js';

export interface PipelineWorkerPoolOptions extends PipelineWorkerControllerOptions {
  /** Maximum number of concurrent Web Workers to maintain in the pool. Defaults to 2 (optimal for mobile & desktop GPU encoders). */
  readonly maxConcurrency?: number | undefined;
}

export class PipelineWorkerPool {
  private readonly _options: PipelineWorkerPoolOptions;
  private readonly _maxConcurrency: number;
  private readonly _controllers: PipelineWorkerController[] = [];
  private readonly _busyControllers = new Set<PipelineWorkerController>();
  private readonly _waitQueue: Array<(controller: PipelineWorkerController) => void> = [];
  private _isDisposed = false;
  private _cachedCapabilities: BackendCapabilities | null = null;

  constructor(options?: PipelineWorkerPoolOptions) {
    this._options = options ?? {};
    const requested = options?.maxConcurrency;
    if (requested !== undefined && requested > 0) {
      this._maxConcurrency = Math.min(Math.max(1, requested), 8);
    } else {
      // Default to 2 concurrent workers (ideal balance for hardware acceleration and memory)
      this._maxConcurrency = 2;
    }
  }

  get maxConcurrency(): number {
    return this._maxConcurrency;
  }

  get activeWorkersCount(): number {
    return this._controllers.length;
  }

  get busyWorkersCount(): number {
    return this._busyControllers.size;
  }

  get waitingQueueLength(): number {
    return this._waitQueue.length;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  static isSupported(): boolean {
    return PipelineWorkerController.isSupported();
  }

  /**
   * Queries capabilities from the pool. Starts a controller if none exists yet.
   */
  async queryCapabilities(): Promise<BackendCapabilities> {
    if (this._cachedCapabilities) {
      return {
        ...this._cachedCapabilities,
        maxConcurrentOperations: this._maxConcurrency,
      };
    }

    if (this._controllers.length === 0) {
      const probe = new PipelineWorkerController(this._options);
      this._controllers.push(probe);
      const caps = await probe.start();
      this._cachedCapabilities = caps;
      return {
        ...caps,
        maxConcurrentOperations: this._maxConcurrency,
      };
    }

    const caps = await this._controllers[0]!.start();
    this._cachedCapabilities = caps;
    return {
      ...caps,
      maxConcurrentOperations: this._maxConcurrency,
    };
  }

  /**
   * Acquires an idle worker controller or waits in queue until one becomes available.
   */
  async acquire(context: OperationContext): Promise<PipelineWorkerController> {
    if (this._isDisposed) {
      throw new VmeError({
        category: 'INTERNAL',
        code: 'ERR_WORKER_TERMINATED',
        message: 'PipelineWorkerPool has been disposed',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    context.throwIfCancelled();

    // 1. Look for an existing idle controller
    for (const ctrl of this._controllers) {
      if (!this._busyControllers.has(ctrl) && (ctrl.state === 'READY' || ctrl.state === 'IDLE')) {
        this._busyControllers.add(ctrl);
        return ctrl;
      }
    }

    // 2. If under max concurrency, spawn a new controller
    if (this._controllers.length < this._maxConcurrency) {
      const newCtrl = new PipelineWorkerController(this._options);
      this._controllers.push(newCtrl);
      this._busyControllers.add(newCtrl);
      try {
        await newCtrl.start();
        return newCtrl;
      } catch (err) {
        this._busyControllers.delete(newCtrl);
        const idx = this._controllers.indexOf(newCtrl);
        if (idx !== -1) {
          this._controllers.splice(idx, 1);
        }
        throw err;
      }
    }

    // 3. Concurrency limit reached, wait in fair FIFO queue
    return new Promise<PipelineWorkerController>((resolve, reject) => {
      const onAbort = () => {
        const idx = this._waitQueue.indexOf(grant);
        if (idx !== -1) {
          this._waitQueue.splice(idx, 1);
        }
        reject(
          new VmeError({
            category: 'CANCELLATION',
            code: 'ERR_OPERATION_CANCELLED',
            message: 'Queued worker acquisition was cancelled',
            operationId: context.operationId,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
      };

      if (context.signal?.aborted) {
        onAbort();
        return;
      }

      context.signal?.addEventListener('abort', onAbort, { once: true });

      const grant = (controller: PipelineWorkerController) => {
        context.signal?.removeEventListener('abort', onAbort);
        resolve(controller);
      };

      this._waitQueue.push(grant);
    });
  }

  /**
   * Releases an acquired worker controller back to the pool or hands it to the next waiting operation.
   */
  release(controller: PipelineWorkerController): void {
    this._busyControllers.delete(controller);

    if (this._isDisposed) {
      void controller.dispose();
      return;
    }

    // If there is an operation waiting in queue, pass the controller directly
    while (this._waitQueue.length > 0) {
      const nextGrant = this._waitQueue.shift();
      if (nextGrant) {
        this._busyControllers.add(controller);
        nextGrant(controller);
        return;
      }
    }
  }

  /**
   * Transcodes a video by acquiring an available worker from the pool,
   * executing the transcode operation, and releasing the worker back to the pool.
   */
  async transcode(
    payload: MediaPayload,
    plan: ProcessingPlan,
    context: OperationContext,
    segment?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult> {
    const controller = await this.acquire(context);
    try {
      return await controller.transcode(payload, plan, context, segment);
    } finally {
      this.release(controller);
    }
  }

  /**
   * Disposes the pool and all constituent workers.
   */
  async dispose(): Promise<void> {
    this._isDisposed = true;

    // Clear all queued requests
    this._waitQueue.length = 0;

    const disposePromises = this._controllers.map((c) => c.dispose());
    this._controllers.length = 0;
    this._busyControllers.clear();
    await Promise.all(disposePromises);
  }
}
