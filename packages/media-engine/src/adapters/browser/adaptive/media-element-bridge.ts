/**
 * Universal Media Engine (VME) - HTMLMediaElement Playback Bridge (V3.2 Stage 6C)
 * Encapsulates HTMLMediaElement playback controls (play, pause, seek), buffered range
 * extraction, playback state snapshot, browser event translation, and error normalization.
 * Pure platform-agnostic TypeScript with zero DOM type leaks into VME core.
 */

import type { PlaybackBufferedRange, PlaybackStateSnapshot } from '../../../adaptive-vod/adaptive-playback-port.js';
import { validatePlaybackBufferedRange } from '../../../adaptive-vod/adaptive-playback-port.js';
import { AdaptiveVodError } from '../../../adaptive-vod/adaptive-vod-errors.js';
import type {
  HTMLMediaElementLike,
  IMediaElementBridge,
  MediaBridgeEvent,
  MediaBridgeEventType,
  NormalizedMediaError,
} from './media-element-types.js';

const MONITORED_DOM_EVENTS: readonly MediaBridgeEventType[] = [
  'play',
  'playing',
  'pause',
  'waiting',
  'stalled',
  'seeking',
  'seeked',
  'ended',
  'error',
  'timeupdate',
  'durationchange',
  'progress',
];

export class MediaElementBridge implements IMediaElementBridge {
  private readonly _element: HTMLMediaElementLike;
  private _listener: ((event: MediaBridgeEvent) => void) | null = null;
  private _isDisposed = false;
  private readonly _cleanupListeners: (() => void)[] = [];

  constructor(element: HTMLMediaElementLike) {
    if (!element) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'MediaElementBridge requires a valid HTMLMediaElement instance.',
      });
    }

    this._element = element;
    this.attachDomEventListeners();
  }

  /**
   * Factory method to instantiate MediaElementBridge.
   */
  static create(element: HTMLMediaElementLike): MediaElementBridge {
    return new MediaElementBridge(element);
  }

  // ============================================================================
  // 1. PUBLIC PROPERTIES & GETTERS
  // ============================================================================

  get element(): HTMLMediaElementLike {
    return this._element;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  // ============================================================================
  // 2. PLAYBACK COMMANDS
  // ============================================================================

  async play(): Promise<void> {
    this.throwIfDisposed();

    try {
      await this._element.play();
    } catch (err: unknown) {
      const normalized = this.normalizeError(err);
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: `HTMLMediaElement.play() rejected: ${normalized.message}`,
        cause: normalized.message,
        context: { errorName: normalized.name, errorCode: normalized.code },
      });
    }
  }

  pause(): void {
    if (this._isDisposed) {
      return;
    }

    try {
      this._element.pause();
    } catch {
      // Safe ignore
    }
  }

  async seek(timeSeconds: number): Promise<void> {
    this.throwIfDisposed();

    if (typeof timeSeconds !== 'number' || !Number.isFinite(timeSeconds) || timeSeconds < 0) {
      throw new AdaptiveVodError({
        code: 'SEEK_EXECUTION_FAILED',
        message: `Invalid seek time coordinate: ${timeSeconds}. Must be a finite non-negative number.`,
      });
    }

    try {
      this._element.currentTime = timeSeconds;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new AdaptiveVodError({
        code: 'SEEK_EXECUTION_FAILED',
        message: `Failed to set HTMLMediaElement currentTime to ${timeSeconds}: ${msg}`,
        cause: msg,
      });
    }
  }

  setSourceUrl(url: string | null): void {
    if (this._isDisposed) {
      return;
    }

    try {
      this._element.src = url ?? '';
      if (!url && typeof this._element.load === 'function') {
        this._element.load();
      }
    } catch {
      // Safe ignore
    }
  }

  // ============================================================================
  // 3. BUFFERED RANGES & STATE SNAPSHOT
  // ============================================================================

  getBufferedRanges(): readonly PlaybackBufferedRange[] {
    if (this._isDisposed) {
      return [];
    }

    const raw = this._element.buffered;
    if (!raw || typeof raw.length !== 'number' || raw.length === 0) {
      return [];
    }

    const ranges: PlaybackBufferedRange[] = [];
    for (let i = 0; i < raw.length; i++) {
      try {
        const start = raw.start(i);
        const end = raw.end(i);
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end >= start) {
          const range: PlaybackBufferedRange = {
            startSeconds: start,
            endSeconds: end,
          };
          validatePlaybackBufferedRange(range);
          ranges.push(Object.freeze(range));
        }
      } catch {
        // Skip invalid/unreadable range coordinate
      }
    }

    return Object.freeze(ranges);
  }

  getBufferedAhead(): number {
    if (this._isDisposed) {
      return 0;
    }

    const currentTime = this._element.currentTime ?? 0;
    const ranges = this.getBufferedRanges();

    for (const range of ranges) {
      if (currentTime >= range.startSeconds && currentTime <= range.endSeconds) {
        return Math.max(0, range.endSeconds - currentTime);
      }
    }

    return 0;
  }

  getSnapshot(): PlaybackStateSnapshot {
    let playhead = 0;
    let duration = 0;
    let paused = true;
    let ended = false;
    let playbackRate = 1.0;

    if (!this._isDisposed) {
      try {
        playhead = Number.isFinite(this._element.currentTime) ? this._element.currentTime : 0;
        duration = Number.isFinite(this._element.duration) ? this._element.duration : 0;
        paused = Boolean(this._element.paused);
        ended = Boolean(this._element.ended);
        playbackRate = Number.isFinite(this._element.playbackRate) ? this._element.playbackRate : 1.0;
      } catch {
        // Fallback to defaults
      }
    }

    return Object.freeze({
      currentTimeSeconds: playhead,
      durationSeconds: duration,
      paused,
      ended,
      bufferedRanges: this.getBufferedRanges(),
      playbackRate,
      timestamp: Date.now(),
    });
  }

  // ============================================================================
  // 4. EVENT SUBSCRIPTIONS & BRIDGE
  // ============================================================================

  setEventListener(listener: (event: MediaBridgeEvent) => void): void {
    this._listener = listener;
  }

  // ============================================================================
  // 5. TEARDOWN & DISPOSAL
  // ============================================================================

  async dispose(): Promise<void> {
    if (this._isDisposed) {
      return;
    }

    this._isDisposed = true;

    // 1. Detach all DOM event listeners
    for (const cleanup of this._cleanupListeners) {
      try {
        cleanup();
      } catch {
        // Safe ignore
      }
    }
    this._cleanupListeners.length = 0;

    // 2. Clear event listener reference
    this._listener = null;
  }

  // ============================================================================
  // 6. INTERNAL EVENT WIRING & HELPERS
  // ============================================================================

  private attachDomEventListeners(): void {
    for (const eventType of MONITORED_DOM_EVENTS) {
      const handler = (evt?: unknown) => {
        this.handleDomEvent(eventType, evt);
      };

      try {
        this._element.addEventListener(eventType, handler);
        this._cleanupListeners.push(() => {
          try {
            this._element.removeEventListener(eventType, handler);
          } catch {
            // Safe ignore
          }
        });
      } catch {
        // Safe ignore
      }
    }
  }

  private handleDomEvent(type: MediaBridgeEventType, rawEvt?: unknown): void {
    if (this._isDisposed || !this._listener) {
      return;
    }

    const snapshot = this.getSnapshot();
    let normalizedError: NormalizedMediaError | undefined = undefined;

    if (type === 'error' || this._element.error) {
      normalizedError = this.normalizeError(this._element.error || rawEvt);
    }

    const bridgeEvent: MediaBridgeEvent = Object.freeze({
      type,
      currentTimeSeconds: snapshot.currentTimeSeconds,
      durationSeconds: snapshot.durationSeconds,
      paused: snapshot.paused,
      ended: snapshot.ended,
      bufferedRanges: snapshot.bufferedRanges,
      error: normalizedError,
      timestamp: Date.now(),
    });

    try {
      this._listener(bridgeEvent);
    } catch {
      // Listener errors must not crash the bridge
    }
  }

  private normalizeError(raw: unknown): NormalizedMediaError {
    if (!raw) {
      return {
        code: 0,
        name: 'UNKNOWN_MEDIA_ERROR',
        message: 'An unknown media error occurred.',
      };
    }

    if (typeof raw === 'object' && 'code' in raw && typeof (raw as { code: unknown }).code === 'number') {
      const code = (raw as { code: number }).code;
      const message = (raw as { message?: string }).message || this.getMediaErrorMessage(code);
      return {
        code,
        name: this.getMediaErrorName(code),
        message,
        rawError: raw,
      };
    }

    if (raw instanceof Error) {
      return {
        code: 0,
        name: raw.name || 'Error',
        message: raw.message,
        rawError: raw,
      };
    }

    return {
      code: 0,
      name: 'MEDIA_ERROR',
      message: String(raw),
      rawError: raw,
    };
  }

  private getMediaErrorName(code: number): string {
    switch (code) {
      case 1:
        return 'MEDIA_ERR_ABORTED';
      case 2:
        return 'MEDIA_ERR_NETWORK';
      case 3:
        return 'MEDIA_ERR_DECODE';
      case 4:
        return 'MEDIA_ERR_SRC_NOT_SUPPORTED';
      default:
        return 'MEDIA_ERR_UNKNOWN';
    }
  }

  private getMediaErrorMessage(code: number): string {
    switch (code) {
      case 1:
        return 'The fetching process for the media resource was aborted by the user agent at the user\'s request.';
      case 2:
        return 'A network error of some description caused the user agent to stop fetching the media resource.';
      case 3:
        return 'An error occurred while decoding the media resource.';
      case 4:
        return 'The media resource indicated by the src attribute was not suitable.';
      default:
        return 'An unknown media element error occurred.';
    }
  }

  private throwIfDisposed(): void {
    if (this._isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: 'MediaElementBridge has been disposed.',
      });
    }
  }
}
