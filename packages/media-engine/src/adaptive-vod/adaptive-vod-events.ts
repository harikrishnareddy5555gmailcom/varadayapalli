/**
 * Universal Media Engine (VME) - Adaptive VOD Events (V3.2)
 * Strongly typed event contracts for the adaptive VOD playback integration runtime.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { RepresentationSelectionDecision } from '../adaptive/selection-types.js';
import type { SwitchVerificationResult, RepresentationSwitchRequest } from '../switching/switching-types.js';
import type { QoSSnapshot } from '../playback/qos/qos-types.js';
import type { AdaptiveVodState, GenerationToken } from './adaptive-vod-types.js';
import type { AdaptiveVodError } from './adaptive-vod-errors.js';

// ============================================================================
// 1. AUTHORITATIVE 22-EVENT TYPE UNION
// ============================================================================

export type AdaptiveVodEventType =
  | 'sessioninitialized'
  | 'initialrepresentationselected'
  | 'initsegmentloaded'
  | 'startupbuffering'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'bufferlow'
  | 'buffercritical'
  | 'rebufferstarted'
  | 'rebufferended'
  | 'selectionevaluated'
  | 'switchrequested'
  | 'switchcompleted'
  | 'switchfailed'
  | 'seekstarted'
  | 'seekcompleted'
  | 'qosupdated'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'disposed';

export const ADAPTIVE_VOD_EVENT_TYPES: readonly AdaptiveVodEventType[] = Object.freeze([
  'sessioninitialized',
  'initialrepresentationselected',
  'initsegmentloaded',
  'startupbuffering',
  'ready',
  'playing',
  'paused',
  'bufferlow',
  'buffercritical',
  'rebufferstarted',
  'rebufferended',
  'selectionevaluated',
  'switchrequested',
  'switchcompleted',
  'switchfailed',
  'seekstarted',
  'seekcompleted',
  'qosupdated',
  'completed',
  'failed',
  'cancelled',
  'disposed',
]);

// ============================================================================
// 2. STRONGLY TYPED EVENT PAYLOAD DEFINITIONS
// ============================================================================

export interface SessionInitializedEvent {
  readonly sessionId: string;
  readonly assetId: MediaAssetId;
  readonly generation: number;
  readonly timestamp: number;
}

export interface InitialRepresentationSelectedEvent {
  readonly sessionId: string;
  readonly representation: MediaRepresentation;
  readonly decision: RepresentationSelectionDecision;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface InitSegmentLoadedEvent {
  readonly sessionId: string;
  readonly representationId: RepresentationId;
  readonly byteLength: number;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface StartupBufferingEvent {
  readonly sessionId: string;
  readonly bufferedAheadSeconds: number;
  readonly targetBufferSeconds: number;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface ReadyEvent {
  readonly sessionId: string;
  readonly activeRepresentation: MediaRepresentation;
  readonly bufferedAheadSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface PlayingEvent {
  readonly sessionId: string;
  readonly playheadSeconds: number;
  readonly activeRepresentationId: RepresentationId;
  readonly generation: number;
  readonly timestamp: number;
}

export interface PausedEvent {
  readonly sessionId: string;
  readonly playheadSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface BufferLowEvent {
  readonly sessionId: string;
  readonly bufferedAheadSeconds: number;
  readonly minBufferSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface BufferCriticalEvent {
  readonly sessionId: string;
  readonly bufferedAheadSeconds: number;
  readonly criticalThresholdSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface RebufferStartedEvent {
  readonly sessionId: string;
  readonly playheadSeconds: number;
  readonly bufferedAheadSeconds: number;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface RebufferEndedEvent {
  readonly sessionId: string;
  readonly playheadSeconds: number;
  readonly rebufferDurationMs: number;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface SelectionEvaluatedEvent {
  readonly sessionId: string;
  readonly decision: RepresentationSelectionDecision;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface SwitchRequestedEvent {
  readonly sessionId: string;
  readonly request: RepresentationSwitchRequest;
  readonly targetRepresentation: MediaRepresentation;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface SwitchCompletedEvent {
  readonly sessionId: string;
  readonly result: SwitchVerificationResult;
  readonly newRepresentation: MediaRepresentation;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface SwitchFailedEvent {
  readonly sessionId: string;
  readonly request: RepresentationSwitchRequest;
  readonly reason: string;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface SeekStartedEvent {
  readonly sessionId: string;
  readonly targetTimeSeconds: number;
  readonly previousTimeSeconds: number;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface SeekCompletedEvent {
  readonly sessionId: string;
  readonly targetTimeSeconds: number;
  readonly durationMs: number;
  readonly generation: GenerationToken;
  readonly timestamp: number;
}

export interface QoSUpdatedEvent {
  readonly sessionId: string;
  readonly snapshot: QoSSnapshot;
  readonly timestamp: number;
}

export interface CompletedEvent {
  readonly sessionId: string;
  readonly totalPlayDurationSeconds: number;
  readonly timestamp: number;
}

export interface FailedEvent {
  readonly sessionId: string;
  readonly error: AdaptiveVodError;
  readonly stateBeforeFailure: AdaptiveVodState;
  readonly generation: number;
  readonly timestamp: number;
}

export interface CancelledEvent {
  readonly sessionId: string;
  readonly reason: string;
  readonly generation: number;
  readonly timestamp: number;
}

export interface DisposedEvent {
  readonly sessionId: string;
  readonly timestamp: number;
}

// ============================================================================
// 3. EVENT MAP & EVENT EMITTER CONTRACT
// ============================================================================

export interface AdaptiveVodEventMap {
  sessioninitialized: SessionInitializedEvent;
  initialrepresentationselected: InitialRepresentationSelectedEvent;
  initsegmentloaded: InitSegmentLoadedEvent;
  startupbuffering: StartupBufferingEvent;
  ready: ReadyEvent;
  playing: PlayingEvent;
  paused: PausedEvent;
  bufferlow: BufferLowEvent;
  buffercritical: BufferCriticalEvent;
  rebufferstarted: RebufferStartedEvent;
  rebufferended: RebufferEndedEvent;
  selectionevaluated: SelectionEvaluatedEvent;
  switchrequested: SwitchRequestedEvent;
  switchcompleted: SwitchCompletedEvent;
  switchfailed: SwitchFailedEvent;
  seekstarted: SeekStartedEvent;
  seekcompleted: SeekCompletedEvent;
  qosupdated: QoSUpdatedEvent;
  completed: CompletedEvent;
  failed: FailedEvent;
  cancelled: CancelledEvent;
  disposed: DisposedEvent;
}

export type AdaptiveVodEventListener<T extends AdaptiveVodEventType> = (
  payload: AdaptiveVodEventMap[T],
) => void | Promise<void>;

export interface AdaptiveVodEventSubscription {
  unsubscribe(): void;
}

export class AdaptiveVodEventEmitter {
  private readonly _listeners = new Map<
    AdaptiveVodEventType,
    Set<(payload: unknown) => void | Promise<void>>
  >();

  on<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): AdaptiveVodEventSubscription {
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    const fn = listener as (payload: unknown) => void | Promise<void>;
    set.add(fn);
    return {
      unsubscribe: () => {
        set?.delete(fn);
      },
    };
  }

  once<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): AdaptiveVodEventSubscription {
    const sub = this.on(type, (payload) => {
      sub.unsubscribe();
      return listener(payload);
    });
    return sub;
  }

  off<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): void {
    const set = this._listeners.get(type);
    if (set) {
      set.delete(listener as (payload: unknown) => void | Promise<void>);
    }
  }

  emit<T extends AdaptiveVodEventType>(type: T, payload: AdaptiveVodEventMap[T]): void {
    const set = this._listeners.get(type);
    if (set) {
      for (const listener of set) {
        try {
          const res = listener(payload);
          if (res instanceof Promise) {
            res.catch((err) => {
              console.error(`[AdaptiveVodEventEmitter] Unhandled listener error on '${type}':`, err);
            });
          }
        } catch (err) {
          console.error(`[AdaptiveVodEventEmitter] Listener thrown on '${type}':`, err);
        }
      }
    }
  }

  removeAllListeners(): void {
    this._listeners.clear();
  }
}
