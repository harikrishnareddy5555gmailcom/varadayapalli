/**
 * compressionRegistry.ts
 *
 * Single authoritative compression registry for Village Memories.
 * Prevents duplicate video compression across eager compression in MemoriesPage
 * and background upload pipeline in memoriesUploadService.
 *
 * Key Capabilities:
 * 1. In-flight Promise deduplication: subsequent requests for the same file attach to the existing Promise.
 * 2. Multi-listener progress fanout: all callers receive progress updates.
 * 3. Pre-compressed result handoff: cached completed compression outputs return in 0ms.
 * 4. Cancellation isolation: callers can abort their individual wait without disrupting other attached callers.
 */

export interface CompressionOutput {
  file: File;
  wasCompressed: boolean;
}

interface InFlightJob {
  promise: Promise<CompressionOutput>;
  progressListeners: Set<(progress: number) => void>;
  callerSignals: Set<AbortSignal>;
  rootController: AbortController;
}

interface CompletedCacheEntry {
  result: CompressionOutput;
  timestamp: number;
}

export function getCompressionKey(
  file: File,
  quality: string = "standard",
  trimStart?: number,
  trimEnd?: number
): string {
  return `${file.name}::${file.size}::${file.lastModified}::${quality}::${trimStart ?? 0}::${trimEnd ?? 0}`;
}

export class CompressionRegistry {
  private inFlightJobs = new Map<string, InFlightJob>();
  private completedCache = new Map<string, CompletedCacheEntry>();
  private readonly ttlMs = 15 * 60 * 1000; // 15 minutes
  private readonly maxCacheSize = 20;

  public resetForTest(): void {
    this.inFlightJobs.clear();
    this.completedCache.clear();
  }

  public hasInFlight(key: string): boolean {
    return this.inFlightJobs.has(key);
  }

  public hasCompleted(key: string): boolean {
    const entry = this.completedCache.get(key);
    if (!entry) return false;
    if (Date.now() - entry.timestamp > this.ttlMs) {
      this.completedCache.delete(key);
      return false;
    }
    return true;
  }

  public getCompleted(key: string): CompressionOutput | null {
    const entry = this.completedCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > this.ttlMs) {
      this.completedCache.delete(key);
      return null;
    }
    return entry.result;
  }

  /**
   * Executes or attaches to a compression job.
   */
  public async run(
    file: File,
    executeFn: (onProgress: (pct: number) => void, signal: AbortSignal) => Promise<CompressionOutput>,
    options?: {
      quality?: string;
      trimStart?: number;
      trimEnd?: number;
      onProgress?: (pct: number) => void;
      signal?: AbortSignal;
      jobId?: string;
    }
  ): Promise<CompressionOutput> {
    const key = getCompressionKey(file, options?.quality, options?.trimStart, options?.trimEnd);

    // 1. Immediate cancellation check
    if (options?.signal?.aborted) {
      throw new Error("Cancelled by user");
    }

    // 2. Check Completed Cache
    const cached = this.getCompleted(key);
    if (cached) {
      console.info(`[COMPRESSION][REGISTRY][CACHE_HIT] key=${key} returning cached compression output`);
      options?.onProgress?.(100);
      return cached;
    }

    // 3. Check In-Flight Registry
    const existing = this.inFlightJobs.get(key);
    if (existing) {
      console.info(`[COMPRESSION][REGISTRY][ATTACH] key=${key} attaching to existing in-flight compression`);
      if (options?.onProgress) {
        existing.progressListeners.add(options.onProgress);
      }

      if (options?.signal) {
        existing.callerSignals.add(options.signal);
      }

      return new Promise<CompressionOutput>((resolve, reject) => {
        let abortHandler: (() => void) | undefined;

        if (options?.signal) {
          abortHandler = () => {
            if (options.onProgress) {
              existing.progressListeners.delete(options.onProgress);
            }
            existing.callerSignals.delete(options.signal!);
            reject(new Error("Cancelled by user"));
          };
          options.signal.addEventListener("abort", abortHandler, { once: true });
        }

        existing.promise
          .then((res) => {
            if (abortHandler && options?.signal) {
              options.signal.removeEventListener("abort", abortHandler);
            }
            resolve(res);
          })
          .catch((err) => {
            if (abortHandler && options?.signal) {
              options.signal.removeEventListener("abort", abortHandler);
            }
            reject(err);
          });
      });
    }

    // 4. Create New In-Flight Job
    const rootController = new AbortController();
    const progressListeners = new Set<(pct: number) => void>();
    const callerSignals = new Set<AbortSignal>();

    if (options?.onProgress) {
      progressListeners.add(options.onProgress);
    }
    if (options?.signal) {
      callerSignals.add(options.signal);
    }

    const broadcastProgress = (pct: number) => {
      progressListeners.forEach((fn) => {
        try {
          fn(pct);
        } catch {}
      });
    };

    // If caller aborts, check if any caller signals remain active
    let primaryAbortHandler: (() => void) | undefined;
    if (options?.signal) {
      primaryAbortHandler = () => {
        callerSignals.delete(options.signal!);
        if (options.onProgress) {
          progressListeners.delete(options.onProgress);
        }
        if (callerSignals.size === 0) {
          rootController.abort();
        }
      };
      options.signal.addEventListener("abort", primaryAbortHandler, { once: true });
    }

    const promise = (async () => {
      try {
        const result = await executeFn(broadcastProgress, rootController.signal);

        // Store successful compression in completed cache
        if (result.wasCompressed && result.file) {
          if (this.completedCache.size >= this.maxCacheSize) {
            const oldest = this.completedCache.keys().next().value;
            if (oldest) this.completedCache.delete(oldest);
          }
          this.completedCache.set(key, { result, timestamp: Date.now() });
        }

        return result;
      } finally {
        if (primaryAbortHandler && options?.signal) {
          options.signal.removeEventListener("abort", primaryAbortHandler);
        }
        this.inFlightJobs.delete(key);
      }
    })();

    this.inFlightJobs.set(key, {
      promise,
      progressListeners,
      callerSignals,
      rootController,
    });

    return promise;
  }
}

export const compressionRegistry = new CompressionRegistry();
