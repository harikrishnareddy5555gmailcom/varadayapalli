import type { MediaAssetId, RepresentationId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { DeliverySourceAdapter } from '../delivery/ports/delivery-source.port.js';
import type { SelectionEngine } from '../adaptive/selection-engine.js';
import type { SwitchingCoordinator } from '../switching/switching-coordinator.js';
import type { ThroughputSignal, QoSSignal } from '../adaptive/selection-types.js';
import type {
  AdaptiveVodState,
  GenerationToken,
  AdaptiveVodSessionInput,
  AdaptiveVodTelemetrySnapshot,
} from './adaptive-vod-types.js';
import type { AdaptiveVodPolicy } from './adaptive-vod-policy.js';
import type {
  AdaptiveVodEventType,
  AdaptiveVodEventListener,
  AdaptiveVodEventSubscription,
  AdaptiveVodEventEmitter,
} from './adaptive-vod-events.js';
import type { AdaptiveVodTelemetryCollector } from './adaptive-vod-telemetry.js';
import type { PlaybackStateSnapshot } from './adaptive-playback-port.js';
import type { SeekOrchestrationOutcome } from './adaptive-seek-coordinator.js';
import type { SwitchOrchestrationOutcome } from './adaptive-switch-orchestrator.js';


// ============================================================================
// 1. SESSION SNAPSHOT CONTRACT
// ============================================================================

/**
 * Immutable snapshot of the public state of an active Adaptive VOD session.
 */
export interface AdaptiveVodSessionSnapshot {
  readonly sessionId: string;
  readonly assetId: MediaAssetId;
  readonly createdAt: string;
  readonly state: AdaptiveVodState;
  readonly generationEpoch: number;
  readonly activeRepresentation: MediaRepresentation | null;
  readonly currentPlayheadSeconds: number;
  readonly durationSeconds: number;
  readonly bufferedAheadSeconds: number;
  readonly isPaused: boolean;
  readonly isEnded: boolean;
  readonly isRebuffering: boolean;
  readonly isDisposed: boolean;
  readonly policy: AdaptiveVodPolicy;
}

// ============================================================================
// 2. SESSION CONFIGURATION & OPTIONS
// ============================================================================

/**
 * Configuration options for creating an Adaptive VOD Session.
 */
export interface AdaptiveVodSessionOptions extends AdaptiveVodSessionInput {
  /** Optional custom session identifier. If omitted, a unique one is generated. */
  readonly sessionId?: string | undefined;

  /** Whether playback should start automatically upon startup completion. Defaults to true. */
  readonly autoPlay?: boolean | undefined;

  /** Optional domain SelectionEngine (defaults to standard V2.6 engine). */
  readonly selectionEngine?: SelectionEngine | undefined;

  /** Optional domain SwitchingCoordinator (defaults to standard V2.7 coordinator). */
  readonly switchingCoordinator?: SwitchingCoordinator | undefined;

  /** Optional shared telemetry collector. */
  readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;

  /** Optional shared event emitter. */
  readonly events?: AdaptiveVodEventEmitter | undefined;

  /** Optional dynamic throughput provider function for continuous feedback. */
  readonly getThroughputEstimate?: (() => ThroughputSignal | undefined) | undefined;

  /** Optional dynamic QoS signal provider function for continuous feedback. */
  readonly getQoSSignal?: (() => QoSSignal | undefined) | undefined;
}

// ============================================================================
// 3. SESSION COMMAND OPTIONS & RESULTS
// ============================================================================

/**
 * General command outcome classification.
 */
export type SessionCommandOutcome =
  | 'COMPLETED'
  | 'NO_OP'
  | 'REJECTED'
  | 'STALE'
  | 'CANCELLED'
  | 'FAILED';

/**
 * Options for initiating the session startup pipeline.
 */
export interface SessionStartupOptions {
  /** Optional custom source adapter override for segment fetching. */
  readonly sourceAdapter?: DeliverySourceAdapter | undefined;
}

/**
 * Result of the session startup operation.
 */
export interface SessionStartupResult {
  readonly outcome: SessionCommandOutcome;
  readonly activeRepresentation: MediaRepresentation | null;
  readonly startupDurationMs: number;
  readonly isPlaying: boolean;
  readonly generation: GenerationToken;
  readonly error?: string | undefined;
}

/**
 * Options for requesting a timeline seek.
 */
export interface SessionSeekOptions {
  /** Optional reason for the seek operation. */
  readonly reason?: string | undefined;

  /** Optional explicit playback intent after seek completes (defaults to pre-seek intent). */
  readonly resumePlayback?: boolean | undefined;
}

/**
 * Result of a session seek operation.
 */
export interface SessionSeekResult {
  readonly outcome: SeekOrchestrationOutcome;
  readonly requestedPositionSeconds: number;
  readonly actualPositionSeconds: number;
  readonly seekDurationMs: number;
  readonly generation: GenerationToken;
  readonly isPlaying: boolean;
  readonly error?: string | undefined;
}

/**
 * Options for requesting a manual representation switch.
 */
export interface SessionSwitchOptions {
  /** Reason for the representation switch request. */
  readonly reason?: string | undefined;

  /** Force switch bypassing upswitch buffer threshold if supported. */
  readonly force?: boolean | undefined;
}

/**
 * Result of a representation switch request.
 */
export interface SessionSwitchResult {
  readonly outcome: SwitchOrchestrationOutcome;
  readonly targetRepresentationId: RepresentationId;
  readonly activeRepresentation: MediaRepresentation;
  readonly isSeamless: boolean;
  readonly generation: GenerationToken;
  readonly error?: string | undefined;
}

// ============================================================================
// 4. PUBLIC SESSION INTERFACE CONTRACT
// ============================================================================

/**
 * Authoritative public interface for the Adaptive VOD Playback Session facade.
 * Provides framework-independent lifecycle control, playback commands,
 * immutable inspection snapshots, strongly typed events, and teardown.
 */
export interface IAdaptiveVodSession {
  /** Unique session identifier. */
  readonly sessionId: string;

  /** Media asset identifier bound to this session. */
  readonly assetId: MediaAssetId;

  /** ISO 8601 creation timestamp. */
  readonly createdAt: string;

  /** Active runtime policy. */
  readonly policy: AdaptiveVodPolicy;

  /** Current state of the 15-state deterministic state machine. */
  readonly state: AdaptiveVodState;

  /** Current monotonic generation token. */
  readonly generation: GenerationToken;

  /** Currently active media representation, or null before startup completion. */
  readonly activeRepresentation: MediaRepresentation | null;

  /** Whether the session has been disposed. */
  readonly isDisposed: boolean;

  /**
   * Retrieves an immutable snapshot of current session state and playback properties.
   */
  getSnapshot(): AdaptiveVodSessionSnapshot;

  /**
   * Retrieves an immutable snapshot of aggregated telemetry metrics.
   */
  getTelemetrySnapshot(): AdaptiveVodTelemetrySnapshot;

  /**
   * Retrieves an immutable snapshot from the underlying playback port.
   */
  getPlaybackSnapshot(): PlaybackStateSnapshot;

  /**
   * Initiates the certified startup pipeline (initial representation selection,
   * init segment loading, startup buffering, and initial playback).
   */
  start(options?: SessionStartupOptions): Promise<SessionStartupResult>;

  /**
   * Requests media playback resumption.
   */
  play(): Promise<void>;

  /**
   * Requests media playback pause.
   */
  pause(): Promise<void>;

  /**
   * Requests a timeline seek to the specified position in seconds.
   */
  seek(targetTimeSeconds: number, options?: SessionSeekOptions): Promise<SessionSeekResult>;

  /**
   * Requests a manual representation switch to the specified representation ID.
   */
  requestSwitch(
    targetRepresentationId: RepresentationId,
    options?: SessionSwitchOptions,
  ): Promise<SessionSwitchResult>;

  /**
   * Subscribes a listener to a strongly typed session domain event.
   */
  on<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): AdaptiveVodEventSubscription;

  /**
   * Unsubscribes a listener from a session domain event.
   */
  off<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): void;

  /**
   * Subscribes a one-time listener to a session domain event.
   */
  once<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): void;

  /**
   * Disposes the session, canceling all background tasks, timers, and port allocations.
   */
  dispose(): Promise<void>;
}
