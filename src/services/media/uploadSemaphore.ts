/**
 * uploadSemaphore.ts
 *
 * Centralized upload concurrency semaphore for Village Memories.
 * Enforces a strict upper bound on simultaneous network upload operations to Cloudinary/storage,
 * preventing network saturation and high memory pressure during multi-video uploads.
 *
 * Concurrency limit: MAX_UPLOAD_CONCURRENCY = 3
 */

export const MAX_UPLOAD_CONCURRENCY = 3;

export class UploadSemaphore {
  private maxConcurrency: number;
  private activeCount = 0;
  private queue: Array<{
    resolve: (release: () => void) => void;
    reject: (err: any) => void;
    signal?: AbortSignal;
    abortHandler?: () => void;
  }> = [];

  constructor(maxConcurrency: number = MAX_UPLOAD_CONCURRENCY) {
    this.maxConcurrency = maxConcurrency;
  }

  public get activeUploads(): number {
    return this.activeCount;
  }

  public get queuedUploads(): number {
    return this.queue.length;
  }

  public setMaxConcurrencyForTest(limit: number): void {
    this.maxConcurrency = limit;
  }

  public resetForTest(): void {
    this.activeCount = 0;
    this.queue = [];
  }

  /**
   * Acquires an upload permit.
   * If available, resolves immediately with a release function.
   * Otherwise, queues until a slot is released or the signal is aborted.
   */
  public acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) {
      return Promise.reject(new Error("Cancelled by user"));
    }

    if (this.activeCount < this.maxConcurrency) {
      this.activeCount++;
      return Promise.resolve(this.createReleaseFn());
    }

    return new Promise<() => void>((resolve, reject) => {
      const item: {
        resolve: (release: () => void) => void;
        reject: (err: any) => void;
        signal?: AbortSignal;
        abortHandler?: () => void;
      } = { resolve, reject, signal };

      if (signal) {
        item.abortHandler = () => {
          const idx = this.queue.indexOf(item);
          if (idx !== -1) {
            this.queue.splice(idx, 1);
          }
          reject(new Error("Cancelled by user"));
        };
        signal.addEventListener("abort", item.abortHandler, { once: true });
      }

      this.queue.push(item);
    });
  }

  private createReleaseFn(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activeCount = Math.max(0, this.activeCount - 1);
      this.dequeue();
    };
  }

  private dequeue(): void {
    while (this.activeCount < this.maxConcurrency && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) break;

      if (next.signal?.aborted) {
        if (next.abortHandler) {
          next.signal.removeEventListener("abort", next.abortHandler);
        }
        continue;
      }

      if (next.signal && next.abortHandler) {
        next.signal.removeEventListener("abort", next.abortHandler);
      }

      this.activeCount++;
      next.resolve(this.createReleaseFn());
    }
  }
}

export const uploadSemaphore = new UploadSemaphore(MAX_UPLOAD_CONCURRENCY);
