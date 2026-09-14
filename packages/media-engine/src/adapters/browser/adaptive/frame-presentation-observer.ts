/**
 * Universal Media Engine (VME) - Frame Presentation Observer (V3.2 Stage 6C)
 * Read-only presentation timing observer using `HTMLVideoElement.requestVideoFrameCallback`
 * when supported. Captures presented frames, media time jitter, and dropped frame counts
 * with zero polling and clean recursive scheduling.
 * Pure platform-agnostic TypeScript.
 */

import type {
  FramePresentationSnapshot,
  HTMLMediaElementLike,
  IFramePresentationObserver,
  VideoFrameCallbackMetadataLike,
} from './media-element-types.js';

export class FramePresentationObserver implements IFramePresentationObserver {
  private readonly _element: HTMLMediaElementLike;
  private readonly _isSupported: boolean;
  private _isObserving = false;
  private _isDisposed = false;
  private _activeHandle: number | null = null;

  private _presentedFrames = 0;
  private _droppedFrames: number | null = null;
  private _lastMediaTimeSeconds = 0;
  private _lastExpectedDisplayTimeMs = 0;
  private _lastProcessingDurationMs: number | null = null;

  constructor(element: HTMLMediaElementLike) {
    this._element = element;
    this._isSupported = typeof element?.requestVideoFrameCallback === 'function';
  }

  /**
   * Factory method to instantiate FramePresentationObserver.
   */
  static create(element: HTMLMediaElementLike): FramePresentationObserver {
    return new FramePresentationObserver(element);
  }

  // ============================================================================
  // 1. PUBLIC PROPERTIES & GETTERS
  // ============================================================================

  get isSupported(): boolean {
    return this._isSupported;
  }

  get isObserving(): boolean {
    return this._isObserving;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  // ============================================================================
  // 2. OBSERVATION LIFECYCLE
  // ============================================================================

  start(): boolean {
    if (!this._isSupported || this._isDisposed) {
      return false;
    }

    if (this._isObserving) {
      return true; // Already active
    }

    this._isObserving = true;
    this.scheduleNextFrame();
    return true;
  }

  stop(): void {
    if (!this._isObserving) {
      return;
    }

    this._isObserving = false;
    this.cancelScheduledCallback();
  }

  getSnapshot(): FramePresentationSnapshot {
    // Read hardware dropped frames counter if exposed by browser
    if (typeof this._element.webkitDroppedFrameCount === 'number') {
      this._droppedFrames = this._element.webkitDroppedFrameCount;
    }

    return Object.freeze({
      isSupported: this._isSupported,
      presentedFrames: this._presentedFrames,
      droppedFrames: this._droppedFrames,
      lastMediaTimeSeconds: this._lastMediaTimeSeconds,
      lastExpectedDisplayTimeMs: this._lastExpectedDisplayTimeMs,
      lastProcessingDurationMs: this._lastProcessingDurationMs,
      isObserving: this._isObserving,
      timestamp: Date.now(),
    });
  }

  // ============================================================================
  // 3. TEARDOWN & DISPOSAL
  // ============================================================================

  dispose(): void {
    if (this._isDisposed) {
      return;
    }

    this._isDisposed = true;
    this.stop();
  }

  // ============================================================================
  // 4. INTERNAL SCHEDULING & CALLBACK
  // ============================================================================

  private scheduleNextFrame(): void {
    if (!this._isObserving || this._isDisposed || !this._isSupported) {
      return;
    }

    try {
      this._activeHandle = this._element.requestVideoFrameCallback!((now, metadata) => {
        this.handleFrameCallback(now, metadata);
      });
    } catch {
      this._isObserving = false;
      this._activeHandle = null;
    }
  }

  private handleFrameCallback(now: number, metadata: VideoFrameCallbackMetadataLike): void {
    this._activeHandle = null;

    if (!this._isObserving || this._isDisposed) {
      return;
    }

    // Process read-only metadata supplied by browser
    if (typeof metadata?.presentedFrames === 'number') {
      this._presentedFrames = metadata.presentedFrames;
    } else {
      this._presentedFrames++;
    }

    if (typeof metadata?.mediaTime === 'number' && Number.isFinite(metadata.mediaTime)) {
      this._lastMediaTimeSeconds = metadata.mediaTime;
    } else if (Number.isFinite(this._element.currentTime)) {
      this._lastMediaTimeSeconds = this._element.currentTime;
    }

    if (typeof metadata?.expectedDisplayTime === 'number' && Number.isFinite(metadata.expectedDisplayTime)) {
      this._lastExpectedDisplayTimeMs = metadata.expectedDisplayTime;
    } else {
      this._lastExpectedDisplayTimeMs = now;
    }

    if (typeof metadata?.processingDuration === 'number' && Number.isFinite(metadata.processingDuration)) {
      this._lastProcessingDurationMs = metadata.processingDuration;
    }

    if (typeof this._element.webkitDroppedFrameCount === 'number') {
      this._droppedFrames = this._element.webkitDroppedFrameCount;
    }

    // Schedule next frame presentation callback recursively
    this.scheduleNextFrame();
  }

  private cancelScheduledCallback(): void {
    if (this._activeHandle !== null) {
      if (typeof this._element.cancelVideoFrameCallback === 'function') {
        try {
          this._element.cancelVideoFrameCallback(this._activeHandle);
        } catch {
          // Safe ignore
        }
      }
      this._activeHandle = null;
    }
  }
}
