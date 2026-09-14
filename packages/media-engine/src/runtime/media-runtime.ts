/**
 * Universal Media Engine (VME) - MediaRuntime SPI
 * Platform-independent runtime environment abstraction for capability discovery,
 * high-resolution timing, and platform concurrency primitives.
 */

export type RuntimePlatform =
  | 'browser-window'
  | 'browser-dedicated-worker'
  | 'browser-shared-worker'
  | 'node'
  | 'react-native'
  | 'android-native'
  | 'ios-native'
  | 'electron-renderer'
  | 'electron-main'
  | 'unknown';

export interface RuntimeSystemMetrics {
  readonly platform: RuntimePlatform;
  readonly logicalCores: number;
  readonly totalMemoryBytes?: number;
  readonly availableMemoryBytes?: number;
  readonly hasSharedArrayBuffer: boolean;
  readonly hasOffscreenCanvas: boolean;
  readonly hasWebCodecs: boolean;
  readonly isHardwareAccelerated?: boolean;
}

export interface RuntimeTimerHandle {
  dispose(): void;
}

export interface RuntimeWorkerChannel<TIn = unknown, TOut = unknown> {
  postMessage(message: TIn, transfer?: unknown[]): void;
  onMessage(handler: (message: TOut) => void): void;
  onError(handler: (error: Error) => void): void;
  terminate(): Promise<void>;
}

export interface MediaRuntime {
  readonly platform: RuntimePlatform;
  getSystemMetrics(): Promise<RuntimeSystemMetrics>;
  getHighResolutionTime(): number;
  createTimer(callback: () => void, ms: number): RuntimeTimerHandle;
  supportsWorkers(): boolean;
  spawnWorker?<TMessage, TResponse>(workerPathOrBlobUrl: string): RuntimeWorkerChannel<TMessage, TResponse>;
}
