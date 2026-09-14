/**
 * Universal Media Engine (VME) - BrowserMediaRuntime
 * Concrete browser implementation of MediaRuntime SPI with safe fallback in non-browser environments.
 */

import type {
  MediaRuntime,
  RuntimePlatform,
  RuntimeSystemMetrics,
  RuntimeTimerHandle,
  RuntimeWorkerChannel,
} from '../media-runtime.js';

export interface BrowserMediaRuntimeOptions {
  readonly platformOverride?: RuntimePlatform;
}

export class BrowserMediaRuntime implements MediaRuntime {
  readonly platform: RuntimePlatform;

  constructor(options?: BrowserMediaRuntimeOptions) {
    if (options?.platformOverride) {
      this.platform = options.platformOverride;
    } else if (
      typeof globalThis !== 'undefined' &&
      typeof (globalThis as Record<string, unknown>).WorkerGlobalScope !== 'undefined' &&
      typeof (globalThis as Record<string, unknown>).importScripts === 'function'
    ) {
      this.platform = 'browser-dedicated-worker';
    } else if (typeof window !== 'undefined') {
      this.platform = 'browser-window';
    } else if (typeof process !== 'undefined' && process.versions?.node) {
      this.platform = 'node';
    } else {
      this.platform = 'unknown';
    }
  }

  async getSystemMetrics(): Promise<RuntimeSystemMetrics> {
    const isBrowser = typeof window !== 'undefined' || typeof globalThis !== 'undefined';
    const globalRef = isBrowser ? (globalThis as Record<string, unknown>) : {};
    const nav = typeof navigator !== 'undefined' ? (navigator as unknown as Record<string, unknown>) : {};

    const hasWebCodecs =
      'VideoDecoder' in globalRef &&
      'VideoEncoder' in globalRef &&
      'AudioDecoder' in globalRef &&
      'AudioEncoder' in globalRef;

    const hasSharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';
    const hasOffscreenCanvas = 'OffscreenCanvas' in globalRef;

    const cores =
      typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
        ? nav.hardwareConcurrency
        : 4;

    let availableMemoryBytes: number | undefined;
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0) {
      availableMemoryBytes = nav.deviceMemory * 1024 * 1024 * 1024;
    }

    return {
      platform: this.platform,
      logicalCores: cores,
      hasSharedArrayBuffer,
      hasOffscreenCanvas,
      hasWebCodecs,
      ...(availableMemoryBytes !== undefined ? { availableMemoryBytes } : {}),
      ...(availableMemoryBytes !== undefined ? { totalMemoryBytes: availableMemoryBytes } : {}),
    };
  }

  getHighResolutionTime(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now() * 1000; // Return in microseconds
    }
    return Date.now() * 1000;
  }

  createTimer(callback: () => void, ms: number): RuntimeTimerHandle {
    const timerId = setTimeout(callback, ms);
    return {
      dispose: () => {
        clearTimeout(timerId);
      },
    };
  }

  supportsWorkers(): boolean {
    return typeof Worker !== 'undefined';
  }

  spawnWorker<TMessage, TResponse>(workerPathOrBlobUrl: string): RuntimeWorkerChannel<TMessage, TResponse> {
    if (!this.supportsWorkers()) {
      throw new Error('Web Workers are not supported in this runtime environment');
    }

    const worker = new Worker(workerPathOrBlobUrl);

    return {
      postMessage: (message: TMessage, transfer?: unknown[]) => {
        if (transfer && transfer.length > 0) {
          worker.postMessage(message, transfer as Transferable[]);
        } else {
          worker.postMessage(message);
        }
      },
      onMessage: (handler: (message: TResponse) => void) => {
        worker.onmessage = (event: MessageEvent<TResponse>) => {
          handler(event.data);
        };
      },
      onError: (handler: (error: Error) => void) => {
        worker.onerror = (event: ErrorEvent) => {
          handler(new Error(event.message || 'Worker execution error'));
        };
      },
      terminate: async () => {
        worker.terminate();
      },
    };
  }
}
