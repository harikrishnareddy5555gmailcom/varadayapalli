/**
 * Universal Media Engine (VME) - Adaptive Playback Port & Capabilities (V3.2 Stage 3)
 * Framework-independent boundary between platform-neutral V3.2 orchestration
 * and concrete playback platforms (HTMLMediaElement, MSE, WebCodecs, Mobile, Test Stubs).
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { RepresentationId } from '../id.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';

// ============================================================================
// 1. PLAYBACK CAPABILITIES
// ============================================================================

export interface PlaybackCapabilities {
  readonly canPlay: boolean;
  readonly canSeek: boolean;
  readonly canPause: boolean;
  readonly canResume: boolean;
  readonly canSwitchRepresentation: boolean;
  readonly supportsMse: boolean;
  readonly supportsWebCodecs: boolean;
  readonly supportsSeamlessSwitch: boolean;
}

export const DEFAULT_PLAYBACK_CAPABILITIES: PlaybackCapabilities = Object.freeze({
  canPlay: true,
  canSeek: true,
  canPause: true,
  canResume: true,
  canSwitchRepresentation: true,
  supportsMse: true,
  supportsWebCodecs: false,
  supportsSeamlessSwitch: true,
});

// ============================================================================
// 2. PLAYBACK BUFFERED RANGE & SNAPSHOT
// ============================================================================

export interface PlaybackBufferedRange {
  readonly startSeconds: number;
  readonly endSeconds: number;
}

export function validatePlaybackBufferedRange(range: PlaybackBufferedRange): void {
  if (
    typeof range.startSeconds !== 'number' ||
    typeof range.endSeconds !== 'number' ||
    !Number.isFinite(range.startSeconds) ||
    !Number.isFinite(range.endSeconds)
  ) {
    throw new AdaptiveVodError({
      code: 'INITIALIZATION_FAILED',
      message: 'PlaybackBufferedRange coordinates must be finite numbers.',
      context: { range },
    });
  }

  if (range.startSeconds < 0) {
    throw new AdaptiveVodError({
      code: 'INITIALIZATION_FAILED',
      message: `PlaybackBufferedRange startSeconds cannot be negative (${range.startSeconds}).`,
      context: { range },
    });
  }

  if (range.endSeconds < range.startSeconds) {
    throw new AdaptiveVodError({
      code: 'INITIALIZATION_FAILED',
      message: `PlaybackBufferedRange endSeconds (${range.endSeconds}) cannot precede startSeconds (${range.startSeconds}).`,
      context: { range },
    });
  }
}

export interface PlaybackStateSnapshot {
  readonly currentTimeSeconds: number;
  readonly durationSeconds: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly bufferedRanges: readonly PlaybackBufferedRange[];
  readonly playbackRate: number;
  readonly currentRepresentationId?: RepresentationId | undefined;
  readonly timestamp: number;
}

// ============================================================================
// 3. PLATFORM-NEUTRAL PLAYBACK PORT CONTRACT
// ============================================================================

export type { AdaptivePlaybackPort } from './adaptive-vod-types.js';

