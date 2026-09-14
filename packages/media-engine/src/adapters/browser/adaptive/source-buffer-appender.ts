/**
 * Universal Media Engine (VME) - SourceBuffer Append Queue Manager (V3.2 Stage 6B)
 * Strictly sequential FIFO append queue driving SourceBuffer updates via asynchronous
 * `updateend` coordination with zero parallel appends, quota error handling, and
 * safe cancellation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser global leaks.
 */

import type {
  ISourceBufferAppender,
  SourceBufferAppendResult,
  SourceBufferRemoveResult,
  SourceBufferLike,
} from './source-buffer-types.js';

interface QueuedAppendTask {
  readonly data: Uint8Array;
  readonly sequenceNumber?: number | undefined;
  readonly startTimeMs: number;
  resolve: (result: SourceBufferAppendResult) => void;
}

interface QueuedRemoveTask {
  readonly startSeconds: number;
  readonly endSeconds: number;
  resolve: (result: SourceBufferRemoveResult) => void;
}

export class SourceBufferAppender implements ISourceBufferAppender {
  private readonly _sourceBuffer: SourceBufferLike;
  private readonly _queue: QueuedAppendTask[] = [];
  private readonly _removeQueue: QueuedRemoveTask[] = [];
  private _isProcessing = false;
  private _isDisposed = false;
  private _currentUpdateendHandler?: (() => void) | undefined;
  private _currentErrorHandler?: ((evt?: unknown) => void) | undefined;

  constructor(sourceBuffer: SourceBufferLike) {
    if (!sourceBuffer) {
      throw new Error('SourceBufferAppender requires a valid SourceBuffer instance.');
    }
    this._sourceBuffer = sourceBuffer;
  }

  /**
   * Factory method to instantiate a SourceBufferAppender.
   */
  static create(sourceBuffer: SourceBufferLike): SourceBufferAppender {
    return new SourceBufferAppender(sourceBuffer);
  }

  // ============================================================================
  // 1. PUBLIC PROPERTIES & GETTERS
  // ============================================================================

  get isUpdating(): boolean {
    if (this._isDisposed) {
      return false;
    }
    return this._sourceBuffer.updating || this._isProcessing;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  get queueLength(): number {
    return this._queue.length + this._removeQueue.length;
  }

  // ============================================================================
  // 2. APPEND QUEUE OPERATIONS
  // ============================================================================

  async append(data: Uint8Array, sequenceNumber?: number): Promise<SourceBufferAppendResult> {
    const startTimeMs = Date.now();

    if (this._isDisposed) {
      return Object.freeze({
        outcome: 'DISPOSED',
        sequenceNumber,
        byteLength: data ? data.byteLength : 0,
        durationMs: 0,
        error: 'SourceBufferAppender has been disposed.',
      });
    }

    if (!data || data.byteLength === 0) {
      return Object.freeze({
        outcome: 'APPENDED',
        sequenceNumber,
        byteLength: 0,
        durationMs: 0,
      });
    }

    return new Promise<SourceBufferAppendResult>((resolve) => {
      this._queue.push({
        data,
        sequenceNumber,
        startTimeMs,
        resolve,
      });
      this.processQueue();
    });
  }

  // ============================================================================
  // 3. MECHANICAL BUFFER REMOVAL
  // ============================================================================

  async remove(startSeconds: number, endSeconds: number): Promise<SourceBufferRemoveResult> {
    if (this._isDisposed) {
      return Object.freeze({
        success: false,
        startSeconds,
        endSeconds,
        error: 'SourceBufferAppender has been disposed.',
      });
    }

    if (startSeconds < 0 || endSeconds <= startSeconds) {
      return Object.freeze({
        success: false,
        startSeconds,
        endSeconds,
        error: `Invalid remove range: [${startSeconds}, ${endSeconds}].`,
      });
    }

    if (typeof this._sourceBuffer.remove !== 'function') {
      return Object.freeze({
        success: false,
        startSeconds,
        endSeconds,
        error: 'SourceBuffer.remove() is not supported on this platform.',
      });
    }

    return new Promise<SourceBufferRemoveResult>((resolve) => {
      this._removeQueue.push({
        startSeconds,
        endSeconds,
        resolve,
      });
      this.processQueue();
    });
  }

  // ============================================================================
  // 4. QUEUE CANCELLATION
  // ============================================================================

  cancelQueuedAppends(reason?: string): number {
    const cancelledCount = this._queue.length + this._removeQueue.length;

    while (this._queue.length > 0) {
      const task = this._queue.shift();
      if (task) {
        task.resolve(
          Object.freeze({
            outcome: 'CANCELLED',
            sequenceNumber: task.sequenceNumber,
            byteLength: task.data.byteLength,
            durationMs: Date.now() - task.startTimeMs,
            error: reason ?? 'Append cancelled.',
          }),
        );
      }
    }

    while (this._removeQueue.length > 0) {
      const removeTask = this._removeQueue.shift();
      if (removeTask) {
        removeTask.resolve(
          Object.freeze({
            success: false,
            startSeconds: removeTask.startSeconds,
            endSeconds: removeTask.endSeconds,
            error: reason ?? 'Buffer remove cancelled.',
          }),
        );
      }
    }

    return cancelledCount;
  }

  // ============================================================================
  // 5. TEARDOWN & DISPOSAL
  // ============================================================================

  async dispose(): Promise<void> {
    if (this._isDisposed) {
      return;
    }

    this._isDisposed = true;

    // 1. Cancel all waiting queue tasks
    this.cancelQueuedAppends('SourceBufferAppender disposed.');

    // 2. Detach active event listeners
    this.cleanupActiveListeners();

    // 3. Try to abort active operations safely
    try {
      if (!this._sourceBuffer.updating && typeof this._sourceBuffer.abort === 'function') {
        this._sourceBuffer.abort();
      }
    } catch {
      // Safe ignore abort error
    }

    this._isProcessing = false;
  }

  // ============================================================================
  // 6. INTERNAL QUEUE PROCESSING LOOP
  // ============================================================================

  private processQueue(): void {
    if (this._isProcessing || this._isDisposed) {
      return;
    }

    // Never call appendBuffer or remove while SourceBuffer.updating === true
    if (this._sourceBuffer.updating) {
      return;
    }

    // Process remove queue first if any
    if (this._removeQueue.length > 0) {
      const removeTask = this._removeQueue.shift()!;
      this.executeRemove(removeTask);
      return;
    }

    // Process append queue
    if (this._queue.length > 0) {
      const appendTask = this._queue.shift()!;
      this.executeAppend(appendTask);
    }
  }

  private executeAppend(task: QueuedAppendTask): void {
    this._isProcessing = true;

    const onUpdateEnd = () => {
      this.cleanupActiveListeners();
      this._isProcessing = false;

      task.resolve(
        Object.freeze({
          outcome: 'APPENDED',
          sequenceNumber: task.sequenceNumber,
          byteLength: task.data.byteLength,
          durationMs: Date.now() - task.startTimeMs,
        }),
      );

      // Process next queued item
      this.processQueue();
    };

    const onError = (evt?: unknown) => {
      this.cleanupActiveListeners();
      this._isProcessing = false;

      const errorMsg = evt instanceof Error ? evt.message : 'SourceBuffer error event occurred during append.';
      task.resolve(
        Object.freeze({
          outcome: 'APPEND_FAILED',
          sequenceNumber: task.sequenceNumber,
          byteLength: task.data.byteLength,
          durationMs: Date.now() - task.startTimeMs,
          error: errorMsg,
        }),
      );

      // Process next queued item
      this.processQueue();
    };

    this._currentUpdateendHandler = onUpdateEnd;
    this._currentErrorHandler = onError;

    this._sourceBuffer.addEventListener('updateend', onUpdateEnd, { once: true });
    this._sourceBuffer.addEventListener('error', onError, { once: true });

    try {
      // Create a zero-copy or exact slice view of buffer source
      const bufferSource =
        task.data.byteOffset === 0 && task.data.byteLength === task.data.buffer.byteLength
          ? task.data.buffer
          : task.data.buffer.slice(task.data.byteOffset, task.data.byteOffset + task.data.byteLength);

      this._sourceBuffer.appendBuffer(bufferSource as BufferSource);
    } catch (err: unknown) {
      this.cleanupActiveListeners();
      this._isProcessing = false;

      const isQuota =
        err instanceof Error &&
        (err.name === 'QuotaExceededError' || err.message.toLowerCase().includes('quota'));

      const outcome = isQuota ? 'QUOTA_EXCEEDED' : 'APPEND_FAILED';
      const msg = err instanceof Error ? err.message : String(err);

      task.resolve(
        Object.freeze({
          outcome,
          sequenceNumber: task.sequenceNumber,
          byteLength: task.data.byteLength,
          durationMs: Date.now() - task.startTimeMs,
          error: msg,
        }),
      );

      // Process next queued item
      this.processQueue();
    }
  }

  private executeRemove(task: QueuedRemoveTask): void {
    this._isProcessing = true;

    const onUpdateEnd = () => {
      this.cleanupActiveListeners();
      this._isProcessing = false;

      task.resolve(
        Object.freeze({
          success: true,
          startSeconds: task.startSeconds,
          endSeconds: task.endSeconds,
        }),
      );

      this.processQueue();
    };

    const onError = (evt?: unknown) => {
      this.cleanupActiveListeners();
      this._isProcessing = false;

      const errorMsg = evt instanceof Error ? evt.message : 'SourceBuffer error event occurred during remove.';
      task.resolve(
        Object.freeze({
          success: false,
          startSeconds: task.startSeconds,
          endSeconds: task.endSeconds,
          error: errorMsg,
        }),
      );

      this.processQueue();
    };

    this._currentUpdateendHandler = onUpdateEnd;
    this._currentErrorHandler = onError;

    this._sourceBuffer.addEventListener('updateend', onUpdateEnd, { once: true });
    this._sourceBuffer.addEventListener('error', onError, { once: true });

    try {
      this._sourceBuffer.remove!(task.startSeconds, task.endSeconds);
    } catch (err: unknown) {
      this.cleanupActiveListeners();
      this._isProcessing = false;

      const msg = err instanceof Error ? err.message : String(err);
      task.resolve(
        Object.freeze({
          success: false,
          startSeconds: task.startSeconds,
          endSeconds: task.endSeconds,
          error: msg,
        }),
      );

      this.processQueue();
    }
  }

  private cleanupActiveListeners(): void {
    if (this._currentUpdateendHandler) {
      try {
        this._sourceBuffer.removeEventListener('updateend', this._currentUpdateendHandler);
      } catch {
        // Safe ignore
      }
      this._currentUpdateendHandler = undefined;
    }

    if (this._currentErrorHandler) {
      try {
        this._sourceBuffer.removeEventListener('error', this._currentErrorHandler);
      } catch {
        // Safe ignore
      }
      this._currentErrorHandler = undefined;
    }
  }
}
