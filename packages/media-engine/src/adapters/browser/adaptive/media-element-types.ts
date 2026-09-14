/**
 * Universal Media Engine (VME) - HTMLMediaElement Bridge & Frame Observation Types (V3.2 Stage 6C)
 * Strongly typed contracts for HTMLMediaElement playback control, event bridging,
 * error normalization, and requestVideoFrameCallback presentation observation.
 * Pure platform-agnostic TypeScript definitions.
 */

import type { PlaybackBufferedRange, PlaybackStateSnapshot } from '../../../adaptive-vod/adaptive-playback-port.js';

// ============================================================================
// 1. MEDIA ELEMENT EVENT TYPES
// ============================================================================

export type MediaBridgeEventType =
  | 'play'
  | 'playing'
  | 'pause'
  | 'waiting'
  | 'stalled'
  | 'seeking'
  | 'seeked'
  | 'ended'
  | 'error'
  | 'timeupdate'
  | 'durationchange'
  | 'progress';

export interface NormalizedMediaError {
  readonly code: number;
  readonly name: string;
  readonly message: string;
  readonly rawError?: unknown | undefined;
}

export interface MediaBridgeEvent {
  readonly type: MediaBridgeEventType;
  readonly currentTimeSeconds: number;
  readonly durationSeconds: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly bufferedRanges: readonly PlaybackBufferedRange[];
  readonly error?: NormalizedMediaError | undefined;
  readonly timestamp: number;
}

// ============================================================================
// 2. INJECTABLE MEDIA ELEMENT & FRAME METADATA PRIMITIVES
// ============================================================================

export interface TimeRangesLike {
  readonly length: number;
  start(index: number): number;
  end(index: number): number;
}

export interface VideoFrameCallbackMetadataLike {
  readonly presentationTime?: number | undefined;
  readonly expectedDisplayTime?: number | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly mediaTime?: number | undefined;
  readonly presentedFrames?: number | undefined;
  readonly processingDuration?: number | undefined;
  readonly captureTime?: number | undefined;
  readonly receiveTime?: number | undefined;
  readonly rtpTimestamp?: number | undefined;
}

export interface HTMLMediaElementLike {
  currentTime: number;
  duration: number;
  paused: boolean;
  ended: boolean;
  playbackRate: number;
  muted?: boolean | undefined;
  playsInline?: boolean | undefined;
  src?: string | undefined;
  error?: { code: number; message?: string | undefined } | null | undefined;
  buffered: TimeRangesLike;
  play(): Promise<void>;
  pause(): void;
  load?(): void;
  addEventListener(type: string, listener: (evt?: unknown) => void, options?: boolean | { once?: boolean }): void;
  removeEventListener(type: string, listener: (evt?: unknown) => void): void;
  requestVideoFrameCallback?(callback: (now: number, metadata: VideoFrameCallbackMetadataLike) => void): number;
  cancelVideoFrameCallback?(handle: number): void;
  webkitDroppedFrameCount?: number | undefined;
  webkitDecodedFrameCount?: number | undefined;
}

// ============================================================================
// 3. FRAME PRESENTATION OBSERVATION SNAPSHOT
// ============================================================================

export interface FramePresentationSnapshot {
  readonly isSupported: boolean;
  readonly presentedFrames: number;
  readonly droppedFrames: number | null;
  readonly lastMediaTimeSeconds: number;
  readonly lastExpectedDisplayTimeMs: number;
  readonly lastProcessingDurationMs: number | null;
  readonly isObserving: boolean;
  readonly timestamp: number;
}

// ============================================================================
// 4. SUBSYSTEM CONTRACTS
// ============================================================================

export interface IMediaElementBridge {
  readonly element: HTMLMediaElementLike;
  readonly isDisposed: boolean;
  play(): Promise<void>;
  pause(): void;
  seek(timeSeconds: number): Promise<void>;
  setSourceUrl(url: string | null): void;
  getSnapshot(): PlaybackStateSnapshot;
  getBufferedRanges(): readonly PlaybackBufferedRange[];
  getBufferedAhead(): number;
  setEventListener(listener: (event: MediaBridgeEvent) => void): void;
  dispose(): Promise<void>;
}

export interface IFramePresentationObserver {
  readonly isSupported: boolean;
  readonly isObserving: boolean;
  start(): boolean;
  stop(): void;
  getSnapshot(): FramePresentationSnapshot;
  dispose(): void;
}
