/**
 * Universal Media Engine (VME) - MediaSource Lifecycle Manager (V3.2 Stage 6B)
 * Encapsulates MediaSource state transitions (CLOSED, OPEN, ENDED, DISPOSED),
 * object URL lifecycle, and safe SourceBuffer creation only after `sourceopen`.
 * Pure platform-agnostic TypeScript with injectable browser primitives.
 */

import type {
  IMediaSourceManager,
  MediaSourceLifecycleState,
  MediaSourceSnapshot,
  MediaSourceLike,
  SourceBufferLike,
  MsePlatformContext,
} from './source-buffer-types.js';

export class MediaSourceManager implements IMediaSourceManager {
  private readonly _context: MsePlatformContext;
  private _mediaSource: MediaSourceLike | null = null;
  private _objectUrl: string | null = null;
  private _state: MediaSourceLifecycleState = 'CLOSED';
  private _isDisposed = false;
  private _sourceBuffer: SourceBufferLike | null = null;

  private _sourceOpenPromise: Promise<void> | null = null;
  private _resolveSourceOpen?: (() => void) | undefined;
  private _cleanupListeners: (() => void)[] = [];

  constructor(context?: MsePlatformContext) {
    if (context) {
      this._context = context;
    } else {
      this._context = this.resolveGlobalContext();
    }
  }

  /**
   * Factory method to instantiate MediaSourceManager with optional platform context.
   */
  static create(context?: MsePlatformContext): MediaSourceManager {
    return new MediaSourceManager(context);
  }

  // ============================================================================
  // 1. PUBLIC PROPERTIES & GETTERS
  // ============================================================================

  get state(): MediaSourceLifecycleState {
    return this._state;
  }

  get objectUrl(): string | null {
    return this._objectUrl;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  get mediaSource(): MediaSourceLike | null {
    return this._mediaSource;
  }

  get sourceBuffer(): SourceBufferLike | null {
    return this._sourceBuffer;
  }

  // ============================================================================
  // 2. LIFECYCLE & SOURCE INITIALIZATION
  // ============================================================================

  async initSource(): Promise<string> {
    if (this._isDisposed) {
      throw new Error('MediaSourceManager has been disposed.');
    }

    if (this._objectUrl && this._mediaSource) {
      return this._objectUrl;
    }

    const MediaSourceClass = this._context.MediaSource;
    if (!MediaSourceClass) {
      throw new Error('MediaSource API is not available in this environment.');
    }

    const mediaSource = new MediaSourceClass();
    this._mediaSource = mediaSource;
    this._state = mediaSource.readyState === 'open' ? 'OPEN' : 'CLOSED';

    // Prepare sourceopen synchronization promise
    if (mediaSource.readyState === 'open') {
      this._sourceOpenPromise = Promise.resolve();
    } else {
      this._sourceOpenPromise = new Promise<void>((resolve) => {
        this._resolveSourceOpen = resolve;
      });
    }

    // Attach lifecycle listeners
    this.attachMediaSourceListeners(mediaSource);

    // Create object URL
    const urlApi = this._context.URL;
    if (urlApi && typeof urlApi.createObjectURL === 'function') {
      try {
        this._objectUrl = urlApi.createObjectURL(mediaSource);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`Failed to create MediaSource object URL: ${msg}`);
      }
    } else {
      this._objectUrl = `blob:vme-mock-source-${Date.now()}`;
    }

    return this._objectUrl;
  }

  // ============================================================================
  // 3. SOURCEBUFFER CREATION
  // ============================================================================

  async createSourceBuffer(mimeType: string): Promise<SourceBufferLike> {
    if (this._isDisposed) {
      throw new Error('MediaSourceManager has been disposed.');
    }

    if (!mimeType || typeof mimeType !== 'string') {
      throw new Error('Valid MIME type is required to create SourceBuffer.');
    }

    if (!this._mediaSource) {
      await this.initSource();
    }

    // Await sourceopen event if MediaSource is not yet open
    if (this._state !== 'OPEN' && this._sourceOpenPromise) {
      await this._sourceOpenPromise;
    }

    if (!this._mediaSource || this._mediaSource.readyState !== 'open') {
      throw new Error(`Cannot add SourceBuffer in state '${this._mediaSource?.readyState ?? 'closed'}'. MediaSource must be 'open'.`);
    }

    try {
      const sb = this._mediaSource.addSourceBuffer(mimeType);
      try {
        // Set fMP4 ISO BMFF segment mode where supported
        if ('mode' in sb) {
          sb.mode = 'segments';
        }
      } catch {
        // Mode set ignore
      }
      this._sourceBuffer = sb;
      return sb;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`MediaSource.addSourceBuffer failed for '${mimeType}': ${msg}`);
    }
  }

  // ============================================================================
  // 4. END OF STREAM SIGNALING
  // ============================================================================

  endOfStream(error?: 'network' | 'decode'): void {
    if (this._isDisposed || !this._mediaSource) {
      return;
    }

    if (this._mediaSource.readyState === 'open' && typeof this._mediaSource.endOfStream === 'function') {
      try {
        if (error) {
          this._mediaSource.endOfStream(error);
        } else {
          this._mediaSource.endOfStream();
        }
        this._state = 'ENDED';
      } catch {
        // End of stream safe ignore
      }
    }
  }

  // ============================================================================
  // 5. SNAPSHOT & TELEMETRY
  // ============================================================================

  getSnapshot(): MediaSourceSnapshot {
    return Object.freeze({
      state: this._state,
      objectUrl: this._objectUrl,
      hasSourceBuffer: this._sourceBuffer !== null,
      isUpdating: this._sourceBuffer?.updating ?? false,
      isDisposed: this._isDisposed,
      timestamp: Date.now(),
    });
  }

  // ============================================================================
  // 6. TEARDOWN & DISPOSAL
  // ============================================================================

  async dispose(): Promise<void> {
    if (this._isDisposed) {
      return;
    }

    this._isDisposed = true;
    this._state = 'DISPOSED';

    // 1. Detach all MediaSource event listeners
    for (const cleanup of this._cleanupListeners) {
      try {
        cleanup();
      } catch {
        // Safe ignore
      }
    }
    this._cleanupListeners = [];

    // 2. Revoke Object URL if active
    if (this._objectUrl && this._context.URL && typeof this._context.URL.revokeObjectURL === 'function') {
      try {
        this._context.URL.revokeObjectURL(this._objectUrl);
      } catch {
        // Safe ignore
      }
    }
    this._objectUrl = null;

    // 3. Remove SourceBuffer if MediaSource is open
    if (
      this._mediaSource &&
      this._mediaSource.readyState === 'open' &&
      this._sourceBuffer &&
      typeof this._mediaSource.removeSourceBuffer === 'function'
    ) {
      try {
        this._mediaSource.removeSourceBuffer(this._sourceBuffer);
      } catch {
        // Safe ignore
      }
    }

    this._sourceBuffer = null;
    this._mediaSource = null;
    this._sourceOpenPromise = null;
    this._resolveSourceOpen = undefined;
  }

  // ============================================================================
  // 7. INTERNAL EVENT WIRING & HELPERS
  // ============================================================================

  private attachMediaSourceListeners(mediaSource: MediaSourceLike): void {
    const onSourceOpen = () => {
      this._state = 'OPEN';
      if (this._resolveSourceOpen) {
        this._resolveSourceOpen();
        this._resolveSourceOpen = undefined;
      }
    };

    const onSourceClose = () => {
      if (this._state !== 'DISPOSED') {
        this._state = 'CLOSED';
      }
    };

    const onSourceEnded = () => {
      if (this._state !== 'DISPOSED') {
        this._state = 'ENDED';
      }
    };

    mediaSource.addEventListener('sourceopen', onSourceOpen);
    mediaSource.addEventListener('sourceclose', onSourceClose);
    mediaSource.addEventListener('sourceended', onSourceEnded);

    this._cleanupListeners.push(() => {
      mediaSource.removeEventListener('sourceopen', onSourceOpen);
      mediaSource.removeEventListener('sourceclose', onSourceClose);
      mediaSource.removeEventListener('sourceended', onSourceEnded);
    });
  }

  private resolveGlobalContext(): MsePlatformContext {
    const ms = typeof MediaSource !== 'undefined' ? MediaSource : undefined;
    const url = typeof URL !== 'undefined' ? URL : undefined;
    return {
      MediaSource: ms as MsePlatformContext['MediaSource'],
      URL: url as MsePlatformContext['URL'],
    };
  }
}
