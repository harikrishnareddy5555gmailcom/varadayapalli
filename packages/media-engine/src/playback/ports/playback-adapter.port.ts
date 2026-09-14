/**
 * Universal Media Engine (VME) - Playback Adapter Port (V2.1)
 * Platform-neutral SPI for playback engine backends (Browser, Node, Android, iOS, WASM).
 */

import type { PlaybackMediaSource } from '../playback-source.js';
import type { BufferedTimeRange } from '../buffering/buffering-tracker.js';

export interface PlaybackAdapterEventListener {
  onLoadedMetadata?(metadata: { duration: number; width?: number; height?: number }): void;
  onCanPlay?(): void;
  onPlaying?(): void;
  onPaused?(): void;
  onWaiting?(): void;
  onSeeking?(): void;
  onSeeked?(): void;
  onTimeUpdate?(currentTime: number, duration: number): void;
  onProgress?(bufferedRanges: readonly BufferedTimeRange[]): void;
  onEnded?(): void;
  onError?(error: Error): void;
}

export interface PlaybackEngineAdapter {
  readonly id: string;

  /**
   * Binds adapter event listener callbacks.
   */
  setEventListener(listener: PlaybackAdapterEventListener): void;

  /**
   * Loads a media source into the playback engine.
   */
  load(source: PlaybackMediaSource): Promise<void>;

  /**
   * Starts or resumes playback.
   */
  play(): Promise<void>;

  /**
   * Pauses active playback.
   */
  pause(): Promise<void>;

  /**
   * Seeks to a target playback position in seconds.
   */
  seek(timeSeconds: number): Promise<void>;

  /**
   * Stops playback and resets position.
   */
  stop(): Promise<void>;

  /**
   * Returns current playback position in seconds.
   */
  getCurrentTime(): number;

  /**
   * Returns total media duration in seconds.
   */
  getDuration(): number;

  /**
   * Returns currently buffered time ranges.
   */
  getBuffered(): readonly BufferedTimeRange[];

  /**
   * Idempotently releases all underlying adapter resources.
   */
  dispose(): Promise<void> | void;
}
