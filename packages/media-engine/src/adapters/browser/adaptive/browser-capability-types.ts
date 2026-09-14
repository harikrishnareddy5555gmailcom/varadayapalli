/**
 * Universal Media Engine (VME) - Browser Capability Detection Types (V3.2 Stage 6A)
 * Strongly typed capability contracts for browser media subsystems, MSE, WebCodecs,
 * and presentation timing APIs.
 * Pure platform-agnostic TypeScript definitions.
 */

// ============================================================================
// 1. MEDIA SUPPORT LEVEL & QUERY
// ============================================================================

export type MediaSupportLevel = 'PROBABLY' | 'MAYBE' | 'UNSUPPORTED';

export type PlaybackDeliveryMode = 'MSE' | 'NATIVE_ELEMENT' | 'NONE';

export interface MediaSupportQuery {
  readonly mimeType: string;
  readonly codecs?: string | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly bitrateBps?: number | undefined;
  readonly frameRate?: number | undefined;
}

export interface MediaSupportResult {
  readonly supported: boolean;
  readonly level: MediaSupportLevel;
  readonly mimeType: string;
  readonly codecs?: string | undefined;
  readonly playbackMode: PlaybackDeliveryMode;
  readonly queryDurationMs: number;
}

// ============================================================================
// 2. BROWSER CAPABILITY SNAPSHOT
// ============================================================================

export interface BrowserCapabilitySnapshot {
  readonly isBrowserEnvironment: boolean;
  readonly supportsMediaElement: boolean;
  readonly supportsMediaSource: boolean;
  readonly supportsManagedMediaSource: boolean;
  readonly supportsWebCodecs: boolean;
  readonly supportsVideoDecoder: boolean;
  readonly supportsAudioDecoder: boolean;
  readonly supportsRequestVideoFrameCallback: boolean;
  readonly supportsFullscreen: boolean;
  readonly supportsPictureInPicture: boolean;
  readonly supportsSeamlessSwitching: boolean;
  readonly probedAt: number;
}

// ============================================================================
// 3. INJECTABLE BROWSER PLATFORM CONTEXT (Testability & DI)
// ============================================================================

export interface BrowserPlatformContext {
  readonly window?: unknown | undefined;
  readonly document?: unknown | undefined;
  readonly navigator?: unknown | undefined;
  readonly MediaSource?: unknown | undefined;
  readonly ManagedMediaSource?: unknown | undefined;
  readonly HTMLVideoElement?: unknown | undefined;
  readonly VideoDecoder?: unknown | undefined;
  readonly AudioDecoder?: unknown | undefined;
}

// ============================================================================
// 4. CAPABILITY PROBE CONTRACT
// ============================================================================

export interface IBrowserCapabilityProbe {
  getSnapshot(): BrowserCapabilitySnapshot;
  checkMediaSupport(query: MediaSupportQuery): MediaSupportResult;
  isMimeTypeSupported(mimeType: string, codecs?: string): boolean;
  supportsMse(): boolean;
  supportsWebCodecs(): boolean;
  supportsFrameCallback(): boolean;
}
