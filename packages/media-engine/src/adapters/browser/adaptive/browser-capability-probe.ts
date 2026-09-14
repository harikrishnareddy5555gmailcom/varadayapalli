/**
 * Universal Media Engine (VME) - Browser Capability Detection Probe (V3.2 Stage 6A)
 * Platform capability probe detecting MediaSource, WebCodecs, HTMLMediaElement,
 * requestVideoFrameCallback, and codec/container MIME capabilities.
 * Safe, dependency-injected, non-throwing, and immutable.
 */

import type {
  BrowserCapabilitySnapshot,
  BrowserPlatformContext,
  IBrowserCapabilityProbe,
  MediaSupportLevel,
  MediaSupportQuery,
  MediaSupportResult,
  PlaybackDeliveryMode,
} from './browser-capability-types.js';

export class BrowserCapabilityProbe implements IBrowserCapabilityProbe {
  private readonly _context: BrowserPlatformContext;
  private _cachedSnapshot: BrowserCapabilitySnapshot | null = null;

  constructor(context?: BrowserPlatformContext) {
    if (context) {
      this._context = context;
    } else {
      this._context = this.resolveGlobalContext();
    }
  }

  /**
   * Factory method to create a capability probe with optional platform context.
   */
  static create(context?: BrowserPlatformContext): BrowserCapabilityProbe {
    return new BrowserCapabilityProbe(context);
  }

  // ============================================================================
  // 1. SNAPSHOT RETRIEVAL
  // ============================================================================

  getSnapshot(): BrowserCapabilitySnapshot {
    if (this._cachedSnapshot) {
      return this._cachedSnapshot;
    }

    const isBrowser = this.detectBrowserEnvironment();
    const supportsMediaElement = this.detectMediaElementSupport();
    const supportsMse = this.detectMediaSourceSupport();
    const supportsMms = this.detectManagedMediaSourceSupport();
    const supportsVDec = this.detectVideoDecoderSupport();
    const supportsADec = this.detectAudioDecoderSupport();
    const supportsWebCodecs = supportsVDec && supportsADec;
    const supportsrVFC = this.detectFrameCallbackSupport();
    const supportsFullscreen = this.detectFullscreenSupport();
    const supportsPiP = this.detectPictureInPictureSupport();
    const supportsSeamless = supportsMse; // MSE is the baseline for seamless fMP4 track switching

    const snapshot: BrowserCapabilitySnapshot = Object.freeze({
      isBrowserEnvironment: isBrowser,
      supportsMediaElement,
      supportsMediaSource: supportsMse,
      supportsManagedMediaSource: supportsMms,
      supportsWebCodecs,
      supportsVideoDecoder: supportsVDec,
      supportsAudioDecoder: supportsADec,
      supportsRequestVideoFrameCallback: supportsrVFC,
      supportsFullscreen,
      supportsPictureInPicture: supportsPiP,
      supportsSeamlessSwitching: supportsSeamless,
      probedAt: Date.now(),
    });

    this._cachedSnapshot = snapshot;
    return snapshot;
  }

  // ============================================================================
  // 2. MEDIA SUPPORT PROBING
  // ============================================================================

  checkMediaSupport(query: MediaSupportQuery): MediaSupportResult {
    const startTime = Date.now();

    if (!query || !query.mimeType || typeof query.mimeType !== 'string') {
      return Object.freeze({
        supported: false,
        level: 'UNSUPPORTED',
        mimeType: query?.mimeType ?? '',
        codecs: query?.codecs,
        playbackMode: 'NONE',
        queryDurationMs: Date.now() - startTime,
      });
    }

    const fullMime = this.buildFullMimeType(query.mimeType, query.codecs);

    // 1. Check MSE support first (Preferred delivery mode for adaptive VOD)
    if (this.supportsMse()) {
      try {
        const ms = this._context.MediaSource as { isTypeSupported?: (type: string) => boolean } | undefined;
        if (typeof ms?.isTypeSupported === 'function') {
          const mseSupported = ms.isTypeSupported(fullMime);
          if (mseSupported) {
            return Object.freeze({
              supported: true,
              level: 'PROBABLY',
              mimeType: query.mimeType,
              codecs: query.codecs,
              playbackMode: 'MSE' as PlaybackDeliveryMode,
              queryDurationMs: Date.now() - startTime,
            });
          }
        }
      } catch {
        // Fallthrough to native element check
      }
    }

    // 2. Fallback to native HTMLMediaElement canPlayType
    if (this.supportsMediaElement()) {
      try {
        const doc = this._context.document as { createElement?: (tag: string) => unknown } | undefined;
        const video = doc?.createElement?.('video') as { canPlayType?: (type: string) => string } | undefined;
        if (typeof video?.canPlayType === 'function') {
          const canPlay = video.canPlayType(fullMime);
          if (canPlay === 'probably') {
            return Object.freeze({
              supported: true,
              level: 'PROBABLY' as MediaSupportLevel,
              mimeType: query.mimeType,
              codecs: query.codecs,
              playbackMode: 'NATIVE_ELEMENT' as PlaybackDeliveryMode,
              queryDurationMs: Date.now() - startTime,
            });
          } else if (canPlay === 'maybe') {
            return Object.freeze({
              supported: true,
              level: 'MAYBE' as MediaSupportLevel,
              mimeType: query.mimeType,
              codecs: query.codecs,
              playbackMode: 'NATIVE_ELEMENT' as PlaybackDeliveryMode,
              queryDurationMs: Date.now() - startTime,
            });
          }
        }
      } catch {
        // Safe ignore
      }
    }

    return Object.freeze({
      supported: false,
      level: 'UNSUPPORTED' as MediaSupportLevel,
      mimeType: query.mimeType,
      codecs: query.codecs,
      playbackMode: 'NONE' as PlaybackDeliveryMode,
      queryDurationMs: Date.now() - startTime,
    });
  }

  isMimeTypeSupported(mimeType: string, codecs?: string): boolean {
    const result = this.checkMediaSupport({ mimeType, codecs });
    return result.supported;
  }

  supportsMse(): boolean {
    return this.getSnapshot().supportsMediaSource;
  }

  supportsWebCodecs(): boolean {
    return this.getSnapshot().supportsWebCodecs;
  }

  supportsFrameCallback(): boolean {
    return this.getSnapshot().supportsRequestVideoFrameCallback;
  }

  supportsMediaElement(): boolean {
    return this.getSnapshot().supportsMediaElement;
  }

  // ============================================================================
  // 3. INTERNAL PLATFORM PROBING HELPERS
  // ============================================================================

  private resolveGlobalContext(): BrowserPlatformContext {
    const w = typeof window !== 'undefined' ? window : undefined;
    const d = typeof document !== 'undefined' ? document : undefined;
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    const ms = typeof MediaSource !== 'undefined' ? MediaSource : (w as Record<string, unknown> | undefined)?.MediaSource;
    const mms = (w as Record<string, unknown> | undefined)?.ManagedMediaSource;
    const hve = typeof HTMLVideoElement !== 'undefined' ? HTMLVideoElement : (w as Record<string, unknown> | undefined)?.HTMLVideoElement;
    const vdec = typeof VideoDecoder !== 'undefined' ? VideoDecoder : (w as Record<string, unknown> | undefined)?.VideoDecoder;
    const adec = typeof AudioDecoder !== 'undefined' ? AudioDecoder : (w as Record<string, unknown> | undefined)?.AudioDecoder;

    return {
      window: w,
      document: d,
      navigator: nav,
      MediaSource: ms,
      ManagedMediaSource: mms,
      HTMLVideoElement: hve,
      VideoDecoder: vdec,
      AudioDecoder: adec,
    };
  }

  private detectBrowserEnvironment(): boolean {
    return (
      typeof this._context.window !== 'undefined' &&
      typeof this._context.document !== 'undefined'
    );
  }

  private detectMediaElementSupport(): boolean {
    if (!this.detectBrowserEnvironment()) {
      return false;
    }
    const doc = this._context.document as { createElement?: (tag: string) => unknown } | undefined;
    if (typeof doc?.createElement !== 'function') {
      return false;
    }
    try {
      const el = doc.createElement('video');
      return el !== null && typeof el === 'object';
    } catch {
      return false;
    }
  }

  private detectMediaSourceSupport(): boolean {
    const ms = this._context.MediaSource as { isTypeSupported?: unknown } | undefined;
    return typeof ms !== 'undefined' && ms !== null && typeof ms.isTypeSupported === 'function';
  }

  private detectManagedMediaSourceSupport(): boolean {
    const mms = this._context.ManagedMediaSource as { isTypeSupported?: unknown } | undefined;
    return typeof mms !== 'undefined' && mms !== null && typeof mms.isTypeSupported === 'function';
  }

  private detectVideoDecoderSupport(): boolean {
    const vdec = this._context.VideoDecoder as { isConfigSupported?: unknown } | undefined;
    return typeof vdec !== 'undefined' && vdec !== null && typeof vdec.isConfigSupported === 'function';
  }

  private detectAudioDecoderSupport(): boolean {
    const adec = this._context.AudioDecoder as { isConfigSupported?: unknown } | undefined;
    return typeof adec !== 'undefined' && adec !== null && typeof adec.isConfigSupported === 'function';
  }

  private detectFrameCallbackSupport(): boolean {
    if (!this.detectMediaElementSupport()) {
      return false;
    }
    const hve = this._context.HTMLVideoElement as { prototype?: { requestVideoFrameCallback?: unknown } } | undefined;
    if (typeof hve?.prototype?.requestVideoFrameCallback === 'function') {
      return true;
    }
    const doc = this._context.document as { createElement?: (tag: string) => unknown } | undefined;
    try {
      const video = doc?.createElement?.('video') as { requestVideoFrameCallback?: unknown } | undefined;
      return typeof video?.requestVideoFrameCallback === 'function';
    } catch {
      return false;
    }
  }

  private detectFullscreenSupport(): boolean {
    const doc = this._context.document as { fullscreenEnabled?: boolean; webkitFullscreenEnabled?: boolean } | undefined;
    return Boolean(doc?.fullscreenEnabled || doc?.webkitFullscreenEnabled);
  }

  private detectPictureInPictureSupport(): boolean {
    const doc = this._context.document as { pictureInPictureEnabled?: boolean } | undefined;
    return Boolean(doc?.pictureInPictureEnabled);
  }

  private buildFullMimeType(mimeType: string, codecs?: string): string {
    const trimmed = mimeType.trim();
    if (!codecs || !codecs.trim()) {
      return trimmed;
    }
    if (trimmed.includes('codecs=')) {
      return trimmed;
    }
    return `${trimmed}; codecs="${codecs.trim()}"`;
  }
}
