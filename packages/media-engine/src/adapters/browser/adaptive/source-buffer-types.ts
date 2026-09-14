/**
 * Universal Media Engine (VME) - MSE / SourceBuffer Append Types (V3.2 Stage 6B)
 * Strongly typed contracts for MediaSource lifecycle, SourceBuffer sequential
 * append queuing, error classification, and mechanical range removal.
 * Pure platform-agnostic TypeScript definitions.
 */

// ============================================================================
// 1. APPEND OUTCOMES & RESULTS
// ============================================================================

export type SourceBufferAppendOutcome =
  | 'APPENDED'
  | 'QUEUED'
  | 'CANCELLED'
  | 'DISPOSED'
  | 'SOURCE_NOT_OPEN'
  | 'SOURCE_BUFFER_UPDATING'
  | 'QUOTA_EXCEEDED'
  | 'APPEND_FAILED'
  | 'INVALID_MIME'
  | 'SOURCE_BUFFER_UNAVAILABLE';

export interface SourceBufferAppendResult {
  readonly outcome: SourceBufferAppendOutcome;
  readonly sequenceNumber?: number | undefined;
  readonly byteLength: number;
  readonly durationMs: number;
  readonly error?: string | undefined;
}

export interface SourceBufferRemoveResult {
  readonly success: boolean;
  readonly startSeconds: number;
  readonly endSeconds: number;
  readonly error?: string | undefined;
}

// ============================================================================
// 2. MEDIASOURCE LIFECYCLE STATES
// ============================================================================

export type MediaSourceLifecycleState = 'CLOSED' | 'OPEN' | 'ENDED' | 'DISPOSED';

export interface MediaSourceSnapshot {
  readonly state: MediaSourceLifecycleState;
  readonly objectUrl: string | null;
  readonly hasSourceBuffer: boolean;
  readonly isUpdating: boolean;
  readonly isDisposed: boolean;
  readonly timestamp: number;
}

// ============================================================================
// 3. INJECTABLE BROWSER PRIMITIVES (Testability & Decoupling)
// ============================================================================

export interface SourceBufferLike {
  updating: boolean;
  buffered: {
    readonly length: number;
    start(index: number): number;
    end(index: number): number;
  };
  mode?: string;
  appendBuffer(data: BufferSource): void;
  remove?(start: number, end: number): void;
  abort?(): void;
  addEventListener(type: string, listener: (evt?: unknown) => void, options?: boolean | { once?: boolean }): void;
  removeEventListener(type: string, listener: (evt?: unknown) => void): void;
}

export interface MediaSourceLike {
  readyState: 'closed' | 'open' | 'ended';
  sourceBuffers: { readonly length: number; [index: number]: SourceBufferLike };
  activeSourceBuffers: { readonly length: number; [index: number]: SourceBufferLike };
  duration?: number;
  addSourceBuffer(mimeType: string): SourceBufferLike;
  removeSourceBuffer?(sourceBuffer: SourceBufferLike): void;
  endOfStream?(error?: 'network' | 'decode'): void;
  addEventListener(type: string, listener: (evt?: unknown) => void, options?: boolean | { once?: boolean }): void;
  removeEventListener(type: string, listener: (evt?: unknown) => void): void;
}

export interface MsePlatformContext {
  MediaSource?: {
    new (): MediaSourceLike;
    isTypeSupported?: (type: string) => boolean;
  } | undefined;
  URL?: {
    createObjectURL: (source: unknown) => string;
    revokeObjectURL: (url: string) => void;
  } | undefined;
}

// ============================================================================
// 4. SUBSYSTEM CONTRACTS
// ============================================================================

export interface ISourceBufferAppender {
  readonly isUpdating: boolean;
  readonly isDisposed: boolean;
  readonly queueLength: number;
  append(data: Uint8Array, sequenceNumber?: number): Promise<SourceBufferAppendResult>;
  remove(startSeconds: number, endSeconds: number): Promise<SourceBufferRemoveResult>;
  cancelQueuedAppends(reason?: string): number;
  dispose(): Promise<void>;
}

export interface IMediaSourceManager {
  readonly state: MediaSourceLifecycleState;
  readonly objectUrl: string | null;
  readonly isDisposed: boolean;
  initSource(): Promise<string>;
  createSourceBuffer(mimeType: string): Promise<SourceBufferLike>;
  endOfStream(error?: 'network' | 'decode'): void;
  getSnapshot(): MediaSourceSnapshot;
  dispose(): Promise<void>;
}
