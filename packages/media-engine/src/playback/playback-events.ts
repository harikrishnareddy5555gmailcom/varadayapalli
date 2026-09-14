/**
 * Universal Media Engine (VME) - Playback Event System (V2.1)
 * Strongly typed, framework-independent event emitter for playback lifecycle.
 */

import type { VmeError } from '../errors.js';
import type { PlaybackState } from './playback-state.js';
import type { PlaybackMediaSource } from './playback-source.js';

export interface PlaybackTimePayload {
  readonly currentTime: number;
  readonly duration: number;
}

export interface PlaybackMetadataPayload {
  readonly duration: number;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly videoCodec?: string | undefined;
  readonly audioCodec?: string | undefined;
}

export interface PlaybackBufferingPayload {
  readonly bufferedAheadSeconds: number;
  readonly bufferedRanges: readonly { start: number; end: number }[];
}

export interface PlaybackSeekPayload {
  readonly targetTime: number;
  readonly previousTime: number;
}

export interface PlaybackStallPayload {
  readonly stallDurationMs: number;
  readonly stallCount: number;
  readonly currentPosition: number;
  readonly attribution: 'MEDIA_STALL' | 'BACKGROUND_TAB' | 'CI_ENVIRONMENT' | 'GPU_COMPOSITOR';
}

export interface PlaybackRecoveryPayload {
  readonly strategy: 'WAIT_FOR_BUFFER' | 'RETRY_PLAY' | 'RESEEK_POSITION' | 'RELOAD_SOURCE';
  readonly attemptIndex: number;
  readonly maxAttempts: number;
  readonly isSuccessful: boolean;
}

import type { QoSDiagnostic, QoSSnapshot, QoSClassification } from './qos/qos-types.js';

export interface PlaybackEventMap {
  loadstart: { source: PlaybackMediaSource; timestamp: number };
  loadedmetadata: PlaybackMetadataPayload;
  ready: { duration: number; timestamp: number };
  play: { currentTime: number; timestamp: number };
  pause: { currentTime: number; timestamp: number };
  bufferingstart: PlaybackBufferingPayload;
  bufferingend: PlaybackBufferingPayload;
  seeking: PlaybackSeekPayload;
  seeked: PlaybackSeekPayload;
  timeupdate: PlaybackTimePayload;
  ended: { duration: number; totalPlaybackTimeMs: number; timestamp: number };
  stall: PlaybackStallPayload;
  recovery: PlaybackRecoveryPayload;
  statechange: { previousState: PlaybackState; currentState: PlaybackState; timestamp: number };
  error: { error: VmeError; state: PlaybackState; timestamp: number };
  qosupdate: { snapshot: QoSSnapshot };
  qosdegraded: { snapshot: QoSSnapshot; previousClassification: QoSClassification; currentClassification: QoSClassification };
  qosrecovered: { snapshot: QoSSnapshot; previousClassification: QoSClassification; currentClassification: QoSClassification };
  diagnostic: { diagnostic: QoSDiagnostic };
  disposed: { timestamp: number };
}

export type PlaybackEventType = keyof PlaybackEventMap;

export type PlaybackEventListener<T extends PlaybackEventType> = (event: PlaybackEventMap[T]) => void;

export interface PlaybackEventSubscription {
  unsubscribe(): void;
}

export class PlaybackEventEmitter {
  private readonly _listeners = new Map<PlaybackEventType, Set<(payload: any) => void>>();
  private _isDisposed = false;

  on<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription {
    if (this._isDisposed) {
      return { unsubscribe: () => {} };
    }

    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(listener as (payload: any) => void);

    return {
      unsubscribe: () => {
        set?.delete(listener as (payload: any) => void);
        if (set?.size === 0) {
          this._listeners.delete(type);
        }
      },
    };
  }

  once<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription {
    const sub = this.on(type, (payload) => {
      sub.unsubscribe();
      listener(payload);
    });
    return sub;
  }

  emit<T extends PlaybackEventType>(type: T, payload: PlaybackEventMap[T]): void {
    if (this._isDisposed) {
      return;
    }

    const set = this._listeners.get(type);
    if (set) {
      for (const listener of Array.from(set)) {
        try {
          listener(payload);
        } catch (err) {
          console.error(`Error in playback event listener for ${type}:`, err);
        }
      }
    }
  }

  removeAllListeners(): void {
    this._listeners.clear();
  }

  dispose(): void {
    this._isDisposed = true;
    this._listeners.clear();
  }
}
