/**
 * Universal Media Engine (VME) - Browser Playback Engine Adapter (V2.1)
 * Concrete browser adapter encapsulating HTMLVideoElement, native media events,
 * and owned object URL lifecycles.
 */

import { VmeError } from '../../../errors.js';
import type {
  PlaybackAdapterEventListener,
  PlaybackEngineAdapter,
} from '../../../playback/ports/playback-adapter.port.js';
import type { PlaybackMediaSource } from '../../../playback/playback-source.js';
import type { BufferedTimeRange } from '../../../playback/buffering/buffering-tracker.js';

export interface BrowserPlaybackAdapterOptions {
  readonly videoElement?: HTMLVideoElement;
  readonly muted?: boolean;
  readonly playsInline?: boolean;
}

export class BrowserPlaybackAdapter implements PlaybackEngineAdapter {
  readonly id = 'browser_native_video';
  private _element: HTMLVideoElement | null = null;
  private _listener: PlaybackAdapterEventListener | null = null;
  private _ownedObjectUrl: string | null = null;
  private _isExternallyProvidedElement = false;
  private _isDisposed = false;
  private readonly _cleanupListeners: (() => void)[] = [];

  constructor(options?: BrowserPlaybackAdapterOptions) {
    if (typeof document !== 'undefined') {
      if (options?.videoElement) {
        this._element = options.videoElement;
        this._isExternallyProvidedElement = true;
      } else {
        this._element = document.createElement('video');
        this._isExternallyProvidedElement = false;
      }

      if (options?.muted !== undefined) {
        this._element.muted = options.muted;
      } else {
        this._element.muted = true; // Auto-mute default for seamless browser autoplay policy
      }

      this._element.playsInline = options?.playsInline ?? true;
      if (!this._isExternallyProvidedElement && typeof document !== 'undefined' && document.body) {
        this._element.style.cssText = 'position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none;';
        document.body.appendChild(this._element);
      }
      this.attachElementListeners(this._element);
    }
  }

  get element(): HTMLVideoElement | null {
    return this._element;
  }

  setEventListener(listener: PlaybackAdapterEventListener): void {
    this._listener = listener;
  }

  async load(source: PlaybackMediaSource): Promise<void> {
    this.throwIfDisposed();

    if (!this._element) {
      // In headless/Node environments without DOM, simulate load metadata
      setTimeout(() => {
        this._listener?.onLoadedMetadata?.({
          duration: source.durationSeconds ?? 10,
          width: 1280,
          height: 720,
        });
        this._listener?.onCanPlay?.();
      }, 10);
      return;
    }

    // Clean up previously owned object URL if any
    this.revokeOwnedObjectUrl();

    let mediaSrc = '';

    if (source.kind === 'url' && source.uri) {
      mediaSrc = source.uri;
    } else if (source.metadata?.rawBlob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      this._ownedObjectUrl = URL.createObjectURL(source.metadata.rawBlob as Blob);
      mediaSrc = this._ownedObjectUrl;
    } else if (source.kind === 'file' || source.kind === 'blob') {
      // Create object URL from payload or blob
      if (source.payload && 'kind' in source.payload && typeof Blob !== 'undefined') {
        const bytes = await source.payload.readRange(0, source.payload.sizeBytes ?? 1024 * 1024);
        const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const blob = new Blob([arrayBuf], { type: source.mimeType ?? 'video/mp4' });
        this._ownedObjectUrl = URL.createObjectURL(blob);
        mediaSrc = this._ownedObjectUrl;
      } else if (source.uri) {
        mediaSrc = source.uri;
      }
    } else if (source.kind === 'artifact' && source.artifact?.payload) {
      const p = source.artifact.payload;
      const bytes = await p.readRange(0, p.sizeBytes);
      const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const blob = new Blob([arrayBuf], { type: source.artifact.mimeType });
      this._ownedObjectUrl = URL.createObjectURL(blob);
      mediaSrc = this._ownedObjectUrl;
    }

    if (!mediaSrc) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_UNRESOLVABLE_PLAYBACK_SOURCE',
        message: 'Could not resolve playable media URL from source descriptor',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this._element.src = mediaSrc;
    this._element.load();
  }

  async play(): Promise<void> {
    this.throwIfDisposed();
    if (!this._element) return;

    try {
      await this._element.play();
    } catch (err) {
      throw new VmeError({
        category: 'PLAYBACK',
        code: 'ERR_BROWSER_PLAY_FAILED',
        message: `Browser HTMLVideoElement play() failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: true,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  async pause(): Promise<void> {
    this.throwIfDisposed();
    if (!this._element) return;
    this._element.pause();
  }

  async seek(timeSeconds: number): Promise<void> {
    this.throwIfDisposed();
    if (!this._element) return;

    const clamped = Math.max(0, Math.min(timeSeconds, this.getDuration()));
    this._element.currentTime = clamped;
  }

  async stop(): Promise<void> {
    this.throwIfDisposed();
    if (!this._element) return;
    this._element.pause();
    this._element.currentTime = 0;
  }

  getCurrentTime(): number {
    return this._element?.currentTime ?? 0;
  }

  getDuration(): number {
    const d = this._element?.duration;
    return typeof d === 'number' && !isNaN(d) ? d : 0;
  }

  getBuffered(): readonly BufferedTimeRange[] {
    if (!this._element || !this._element.buffered) {
      return [];
    }

    const ranges: BufferedTimeRange[] = [];
    const b = this._element.buffered;
    for (let i = 0; i < b.length; i++) {
      ranges.push({
        start: b.start(i),
        end: b.end(i),
      });
    }
    return ranges;
  }

  private attachElementListeners(el: HTMLVideoElement): void {
    const add = (eventName: string, handler: (ev: Event) => void) => {
      el.addEventListener(eventName, handler);
      this._cleanupListeners.push(() => el.removeEventListener(eventName, handler));
    };

    add('loadedmetadata', () => {
      this._listener?.onLoadedMetadata?.({
        duration: this.getDuration(),
        width: el.videoWidth,
        height: el.videoHeight,
      });
    });

    add('canplay', () => {
      this._listener?.onCanPlay?.();
    });

    add('playing', () => {
      this._listener?.onPlaying?.();
    });

    add('pause', () => {
      this._listener?.onPaused?.();
    });

    add('waiting', () => {
      this._listener?.onWaiting?.();
    });

    add('seeking', () => {
      this._listener?.onSeeking?.();
    });

    add('seeked', () => {
      this._listener?.onSeeked?.();
    });

    add('timeupdate', () => {
      this._listener?.onTimeUpdate?.(this.getCurrentTime(), this.getDuration());
    });

    add('progress', () => {
      this._listener?.onProgress?.(this.getBuffered());
    });

    add('ended', () => {
      this._listener?.onEnded?.();
    });

    add('error', () => {
      const err = el.error ? new Error(`MediaError: ${el.error.message} (code ${el.error.code})`) : new Error('Unknown HTMLVideoElement playback error');
      this._listener?.onError?.(err);
    });
  }

  private revokeOwnedObjectUrl(): void {
    if (this._ownedObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(this._ownedObjectUrl);
      } catch {}
      this._ownedObjectUrl = null;
    }
  }

  private throwIfDisposed(): void {
    if (this._isDisposed) {
      throw new VmeError({
        category: 'PLAYBACK',
        code: 'ERR_ADAPTER_DISPOSED',
        message: 'BrowserPlaybackAdapter has been disposed',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  dispose(): void {
    if (this._isDisposed) {
      return;
    }
    this._isDisposed = true;

    // Run DOM listener cleanups
    for (const cleanup of this._cleanupListeners) {
      try {
        cleanup();
      } catch {}
    }
    this._cleanupListeners.length = 0;

    // Revoke object URL
    this.revokeOwnedObjectUrl();

    // Detach element source if we own it
    if (this._element) {
      try {
        this._element.pause();
        this._element.removeAttribute('src');
        this._element.load();
        if (!this._isExternallyProvidedElement && this._element.parentNode) {
          this._element.parentNode.removeChild(this._element);
        }
      } catch {}
      if (!this._isExternallyProvidedElement) {
        this._element = null;
      }
    }

    this._listener = null;
  }
}
