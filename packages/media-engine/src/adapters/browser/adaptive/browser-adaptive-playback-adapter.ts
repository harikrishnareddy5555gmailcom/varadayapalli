/**
 * Universal Media Engine (VME) - Browser Adaptive Playback Adapter (V3.2 Stage 6D)
 * Concrete browser implementation of AdaptivePlaybackPort.
 * Composes BrowserCapabilityProbe, MediaSourceManager, SourceBufferAppender,
 * MediaElementBridge, and FramePresentationObserver with zero DOM type leaks into VME core.
 * Pure platform-agnostic TypeScript with dependency injection support for 100% headless testability.
 */

import type {
  AdaptivePlaybackPort,
  PlaybackCapabilities,
  PlaybackStateSnapshot,
} from '../../../adaptive-vod/adaptive-playback-port.js';
import { AdaptiveVodError } from '../../../adaptive-vod/adaptive-vod-errors.js';

import type {
  BrowserPlatformContext,
  IBrowserCapabilityProbe,
} from './browser-capability-types.js';
import { BrowserCapabilityProbe } from './browser-capability-probe.js';

import type {
  MsePlatformContext,
  SourceBufferLike,
} from './source-buffer-types.js';
import { SourceBufferAppender } from './source-buffer-appender.js';
import { MediaSourceManager } from './media-source-manager.js';

import type {
  HTMLMediaElementLike,
  MediaBridgeEvent,
} from './media-element-types.js';
import { MediaElementBridge } from './media-element-bridge.js';
import { FramePresentationObserver } from './frame-presentation-observer.js';

export interface BrowserAdaptivePlaybackAdapterOptions {
  readonly element?: HTMLMediaElementLike | undefined;
  readonly context?: (BrowserPlatformContext & MsePlatformContext) | undefined;
  readonly probe?: IBrowserCapabilityProbe | undefined;
  readonly autoCreateElement?: boolean | undefined;
}

export class BrowserAdaptivePlaybackAdapter implements AdaptivePlaybackPort {
  private readonly _probe: IBrowserCapabilityProbe;
  private readonly _mediaSourceManager: MediaSourceManager;
  private readonly _mediaElementBridge: MediaElementBridge;
  private readonly _frameObserver: FramePresentationObserver;

  private _sourceBufferAppender: SourceBufferAppender | null = null;
  private _eventListener: ((event: string, data?: unknown) => void) | null = null;
  private _isDisposed = false;

  constructor(options: BrowserAdaptivePlaybackAdapterOptions = {}) {
    // 1. Resolve Capability Probe
    if (options.probe) {
      this._probe = options.probe;
    } else {
      this._probe = BrowserCapabilityProbe.create(options.context);
    }

    // 2. Resolve HTMLMediaElement
    let element = options.element;
    if (!element) {
      if (options.autoCreateElement && typeof document !== 'undefined' && typeof document.createElement === 'function') {
        element = document.createElement('video') as unknown as HTMLMediaElementLike;
      } else {
        throw new AdaptiveVodError({
          code: 'INITIALIZATION_FAILED',
          message: 'BrowserAdaptivePlaybackAdapter requires a valid HTMLMediaElement or autoCreateElement: true in a browser environment.',
        });
      }
    }

    // 3. Initialize Subsystems
    this._mediaSourceManager = MediaSourceManager.create(options.context);
    this._mediaElementBridge = MediaElementBridge.create(element);
    this._frameObserver = FramePresentationObserver.create(element);

    // 4. Wire MediaElementBridge events to port listener
    this._mediaElementBridge.setEventListener((evt: MediaBridgeEvent) => {
      this.handleBridgeEvent(evt);
    });
  }

  /**
   * Factory method to instantiate BrowserAdaptivePlaybackAdapter.
   */
  static create(options: BrowserAdaptivePlaybackAdapterOptions = {}): BrowserAdaptivePlaybackAdapter {
    return new BrowserAdaptivePlaybackAdapter(options);
  }

  // ============================================================================
  // 1. PUBLIC ADAPTER GETTERS & PROPERTIES
  // ============================================================================

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  get element(): HTMLMediaElementLike {
    return this._mediaElementBridge.element;
  }

  get probe(): IBrowserCapabilityProbe {
    return this._probe;
  }

  get mediaSourceManager(): MediaSourceManager {
    return this._mediaSourceManager;
  }

  get sourceBufferAppender(): SourceBufferAppender | null {
    return this._sourceBufferAppender;
  }

  get frameObserver(): FramePresentationObserver {
    return this._frameObserver;
  }

  // ============================================================================
  // 2. ADAPTIVE PLAYBACK PORT: SOURCE LOADING & SEGMENT APPEND
  // ============================================================================

  async loadSource(initPayload: Uint8Array, mimeType: string): Promise<void> {
    this.throwIfDisposed();

    if (!initPayload || initPayload.byteLength === 0) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'Valid initialization segment payload is required for loadSource().',
      });
    }

    if (!mimeType || typeof mimeType !== 'string') {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'Valid MIME type is required for loadSource().',
      });
    }

    // 1. Validate Codec Support via Probe
    const supportResult = this._probe.checkMediaSupport({ mimeType });
    if (!supportResult.supported) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: `MIME type '${mimeType}' is not supported by this browser platform.`,
        context: { mimeType, supportResult },
      });
    }

    // 2. Clean up previous SourceBufferAppender if replacing source
    if (this._sourceBufferAppender) {
      await this._sourceBufferAppender.dispose();
      this._sourceBufferAppender = null;
    }

    // 3. Initialize MediaSource & Object URL
    const objectUrl = await this._mediaSourceManager.initSource();

    // 4. Bind Object URL to HTMLMediaElement
    this._mediaElementBridge.setSourceUrl(objectUrl);

    // 5. Create SourceBuffer (awaits sourceopen automatically)
    let sourceBuffer: SourceBufferLike;
    try {
      sourceBuffer = await this._mediaSourceManager.createSourceBuffer(mimeType);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: `Failed to create SourceBuffer for '${mimeType}': ${msg}`,
        cause: msg,
      });
    }

    // 6. Initialize SourceBufferAppender FIFO Queue
    this._sourceBufferAppender = SourceBufferAppender.create(sourceBuffer);

    // 7. Append Init Segment (Sequence 0)
    const appendResult = await this._sourceBufferAppender.append(initPayload, 0);
    if (appendResult.outcome !== 'APPENDED') {
      throw new AdaptiveVodError({
        code: 'INIT_SEGMENT_DELIVERY_FAILED',
        message: `Failed to append initialization segment: ${appendResult.outcome} (${appendResult.error ?? 'Unknown append error'}).`,
        context: { appendResult },
      });
    }

    // 8. Start Frame Presentation Observation
    this._frameObserver.start();
  }

  async appendSegment(mediaPayload: Uint8Array, sequenceNumber: number): Promise<void> {
    this.throwIfDisposed();

    if (!this._sourceBufferAppender) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'SourceBuffer is not initialized. Call loadSource() before appending media segments.',
      });
    }

    const appendResult = await this._sourceBufferAppender.append(mediaPayload, sequenceNumber);

    if (appendResult.outcome === 'QUOTA_EXCEEDED') {
      throw new AdaptiveVodError({
        code: 'INIT_SEGMENT_DELIVERY_FAILED',
        message: `SourceBuffer quota exceeded during segment ${sequenceNumber}: ${appendResult.error ?? 'QuotaExceededError'}.`,
        context: { sequenceNumber, appendResult },
      });
    }

    if (appendResult.outcome !== 'APPENDED') {
      throw new AdaptiveVodError({
        code: 'INIT_SEGMENT_DELIVERY_FAILED',
        message: `Segment ${sequenceNumber} append failed with outcome '${appendResult.outcome}': ${appendResult.error ?? 'Append failure'}.`,
        context: { sequenceNumber, appendResult },
      });
    }
  }


  // ============================================================================
  // 3. ADAPTIVE PLAYBACK PORT: PLAYBACK CONTROLS
  // ============================================================================

  async play(): Promise<void> {
    this.throwIfDisposed();
    await this._mediaElementBridge.play();
  }

  async pause(): Promise<void> {
    if (this._isDisposed) {
      return;
    }
    this._mediaElementBridge.pause();
  }

  async seek(timeSeconds: number): Promise<void> {
    this.throwIfDisposed();
    await this._mediaElementBridge.seek(timeSeconds);
  }

  getCurrentTime(): number {
    if (this._isDisposed) {
      return 0;
    }
    return this._mediaElementBridge.getSnapshot().currentTimeSeconds;
  }

  getBufferedAhead(): number {
    if (this._isDisposed) {
      return 0;
    }
    return this._mediaElementBridge.getBufferedAhead();
  }

  isPaused(): boolean {
    if (this._isDisposed) {
      return true;
    }
    return this._mediaElementBridge.getSnapshot().paused;
  }

  isEnded(): boolean {
    if (this._isDisposed) {
      return false;
    }
    return this._mediaElementBridge.getSnapshot().ended;
  }

  // ============================================================================
  // 4. ADAPTIVE PLAYBACK PORT: STATE & CAPABILITIES
  // ============================================================================

  getSnapshot(): PlaybackStateSnapshot {
    return this._mediaElementBridge.getSnapshot();
  }

  getCapabilities(): PlaybackCapabilities {
    const probeSnapshot = this._probe.getSnapshot();

    return Object.freeze({
      canPlay: probeSnapshot.supportsMediaElement,
      canSeek: probeSnapshot.supportsMediaElement,
      canPause: probeSnapshot.supportsMediaElement,
      canResume: probeSnapshot.supportsMediaElement,
      canSwitchRepresentation: probeSnapshot.supportsSeamlessSwitching,
      supportsMse: probeSnapshot.supportsMediaSource,
      supportsWebCodecs: probeSnapshot.supportsWebCodecs,
      supportsSeamlessSwitch: probeSnapshot.supportsSeamlessSwitching,
    });
  }

  supportsSeamlessSwitching(): boolean {
    return this._probe.getSnapshot().supportsSeamlessSwitching;
  }

  // ============================================================================
  // 5. ADAPTIVE PLAYBACK PORT: EVENT SUBSCRIPTION
  // ============================================================================

  setEventListener(listener: (event: string, data?: unknown) => void): void {
    this._eventListener = listener;
  }

  // ============================================================================
  // 6. TEARDOWN & DISPOSAL
  // ============================================================================

  async dispose(): Promise<void> {
    if (this._isDisposed) {
      return;
    }

    this._isDisposed = true;

    // 1. Stop Frame Observation
    this._frameObserver.dispose();

    // 2. Dispose SourceBuffer Appender (drains FIFO queue)
    if (this._sourceBufferAppender) {
      await this._sourceBufferAppender.dispose();
      this._sourceBufferAppender = null;
    }

    // 3. Dispose MediaElementBridge (detaches all DOM listeners)
    await this._mediaElementBridge.dispose();

    // 4. Dispose MediaSourceManager (revokes object URL and releases MediaSource)
    await this._mediaSourceManager.dispose();

    // 5. Clear event listener
    this._eventListener = null;
  }

  // ============================================================================
  // 7. INTERNAL EVENT FORWARDING
  // ============================================================================

  private handleBridgeEvent(evt: MediaBridgeEvent): void {
    if (this._isDisposed || !this._eventListener) {
      return;
    }

    try {
      this._eventListener(evt.type, evt);
    } catch {
      // Listener errors must not crash the adapter
    }
  }

  private throwIfDisposed(): void {
    if (this._isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: 'BrowserAdaptivePlaybackAdapter has been disposed.',
      });
    }
  }
}
