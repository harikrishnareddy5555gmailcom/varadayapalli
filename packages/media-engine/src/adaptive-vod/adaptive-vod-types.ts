/**
 * Universal Media Engine (VME) - Adaptive VOD Types & Domain Contracts (V3.2)
 * Pure platform-agnostic TypeScript contracts with zero DOM/Browser dependencies.
 * Defines the 15-state integration model, generation safety tokens, session input,
 * operation contexts, and playback port.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import type { DeliverySourceAdapter } from '../delivery/ports/delivery-source.port.js';
import type {
  RepresentationSelectionDecision,
  ThroughputSignal,
  BufferSignal,
  QoSSignal,
} from '../adaptive/selection-types.js';
import type {
  RepresentationSwitchRequest,
  SwitchMode,
} from '../switching/switching-types.js';

import type { AdaptiveVodPolicy } from './adaptive-vod-policy.js';

// ============================================================================
// 1. AUTHORITATIVE 15-STATE RUNTIME STATE MODEL
// ============================================================================

export type AdaptiveVodState =
  | 'IDLE'
  | 'INITIALIZING'
  | 'SELECTING_INITIAL'
  | 'LOADING_INIT'
  | 'BUFFERING_STARTUP'
  | 'READY'
  | 'PLAYING'
  | 'PAUSED'
  | 'EVALUATING_SELECTION'
  | 'SWITCHING'
  | 'SEEKING'
  | 'REBUFFERING'
  | 'COMPLETED'
  | 'FAILED'
  | 'DISPOSED';

export const ADAPTIVE_VOD_STATES: readonly AdaptiveVodState[] = Object.freeze([
  'IDLE',
  'INITIALIZING',
  'SELECTING_INITIAL',
  'LOADING_INIT',
  'BUFFERING_STARTUP',
  'READY',
  'PLAYING',
  'PAUSED',
  'EVALUATING_SELECTION',
  'SWITCHING',
  'SEEKING',
  'REBUFFERING',
  'COMPLETED',
  'FAILED',
  'DISPOSED',
]);

export interface AdaptiveVodStateTransition {
  readonly from: AdaptiveVodState;
  readonly to: AdaptiveVodState;
  readonly trigger: string;
  readonly timestamp: number;
  readonly generation: number;
}

// ============================================================================
// 2. OPERATION EPOCH / GENERATION SAFETY CONTRACT
// ============================================================================

export type GenerationOperationType =
  | 'STARTUP'
  | 'SELECTION'
  | 'SWITCH'
  | 'SEEK'
  | 'REBUFFER';

export const GENERATION_OPERATION_TYPES: readonly GenerationOperationType[] = Object.freeze([
  'STARTUP',
  'SELECTION',
  'SWITCH',
  'SEEK',
  'REBUFFER',
]);

/**
 * Monotonically increasing generation token protecting asynchronous workflows.
 *
 * CRITICAL ARCHITECTURAL INVARIANT:
 * `capturedGeneration === currentGeneration`
 * An asynchronous operation callback is ONLY allowed to mutate session state if its
 * captured generation token matches the active session generation at resolution time.
 * If the generation has changed (e.g. due to user seek, cancellation, or disposal),
 * the callback result MUST be discarded immediately with zero state mutation.
 */
export interface GenerationToken {
  readonly epoch: number;
  readonly operationType: GenerationOperationType;
  readonly initiatedAt: number;
  readonly description?: string | undefined;
}

// ============================================================================
// 3. PLATFORM-NEUTRAL PLAYBACK PORT
// ============================================================================

/**
 * Framework-independent playback port bridging the platform-neutral V3.2 core
 * to concrete player implementations (HTMLMediaElement / MSE / Test Stubs).
 * Contains strictly zero DOM / browser dependencies.
 */
export interface AdaptivePlaybackPort {
  loadSource(initPayload: Uint8Array, mimeType: string): Promise<void>;
  appendSegment(mediaPayload: Uint8Array, sequenceNumber: number): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(timeSeconds: number): Promise<void>;
  getSnapshot?(): unknown;
  getCapabilities?(): unknown;
  getCurrentTime(): number;
  getBufferedAhead(): number;
  isPaused(): boolean;
  isEnded(): boolean;
  supportsSeamlessSwitching(): boolean;
  setEventListener(listener: (event: string, data?: unknown) => void): void;
  dispose(): Promise<void>;
}


// ============================================================================
// 4. CANONICAL SESSION INPUT BOUNDARY
// ============================================================================

/**
 * Pre-validated domain input for initializing an Adaptive VOD playback session.
 * Consumes existing certified domain objects without raw HLS/DASH manifest parsing.
 */
export interface AdaptiveVodSessionInput {
  readonly assetId: MediaAssetId;
  readonly catalog: RepresentationCatalog;
  readonly segmentIndices: ReadonlyMap<RepresentationId, SegmentIndex>;
  readonly sourceAdapter?: DeliverySourceAdapter | undefined;
  readonly playbackAdapter?: AdaptivePlaybackPort | undefined;
  readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
}

// ============================================================================
// 5. IMMUTABLE OPERATION CONTEXTS
// ============================================================================

export interface StartupContext {
  readonly sessionId: string;
  readonly generation: GenerationToken;
  readonly assetId: MediaAssetId;
  readonly catalog: RepresentationCatalog;
  readonly initialEvidence?: ThroughputSignal | undefined;
}

export type SelectionTriggerType =
  | 'PERIODIC_TIMER'
  | 'BUFFER_THRESHOLD'
  | 'NETWORK_CHANGE'
  | 'REBUFFER_RECOVERY';

export interface RepresentationSelectionContext {
  readonly sessionId: string;
  readonly generation: GenerationToken;
  readonly currentRepresentation: MediaRepresentation;
  readonly playheadSeconds: number;
  readonly bufferState: BufferSignal;
  readonly networkEvidence: ThroughputSignal;
  readonly qosEvidence?: QoSSignal | undefined;
  readonly trigger: SelectionTriggerType;
}

export interface SwitchOperationContext {
  readonly sessionId: string;
  readonly generation: GenerationToken;
  readonly currentRepresentation: MediaRepresentation;
  readonly targetRepresentation: MediaRepresentation;
  readonly decision: RepresentationSelectionDecision;
  readonly switchRequest: RepresentationSwitchRequest;
  readonly switchMode: SwitchMode;
}

export interface SeekOperationContext {
  readonly sessionId: string;
  readonly generation: GenerationToken;
  readonly targetTimeSeconds: number;
  readonly currentRepresentation: MediaRepresentation;
  readonly previousState: AdaptiveVodState;
}

export interface RebufferOperationContext {
  readonly sessionId: string;
  readonly generation: GenerationToken;
  readonly playheadSeconds: number;
  readonly bufferState: BufferSignal;
  readonly currentRepresentation: MediaRepresentation;
  readonly recoveryReason: string;
}

// ============================================================================
// 6. SESSION DESCRIPTOR & TELEMETRY SNAPSHOT
// ============================================================================

export interface AdaptiveVodSessionDescriptor {
  readonly sessionId: string;
  readonly assetId: MediaAssetId;
  readonly createdAt: string;
  readonly state: AdaptiveVodState;
  readonly generation: number;
  readonly currentRepresentation: MediaRepresentation | null;
  readonly policy: AdaptiveVodPolicy;
}


export interface AdaptiveVodTelemetrySnapshot {
  readonly sessionId: string;
  readonly assetId: MediaAssetId;
  readonly createdAt: string;
  readonly state: AdaptiveVodState;
  readonly generation: number;
  readonly currentPlayheadSeconds: number;
  readonly initialRepresentationId?: RepresentationId | undefined;
  readonly currentRepresentationId?: RepresentationId | undefined;
  readonly startupDurationMs?: number | undefined;
  readonly switchCount: number;
  readonly successfulSwitches: number;
  readonly failedSwitches: number;
  readonly rejectedSwitches: number;
  readonly totalSegmentsDelivered: number;
  readonly totalBytesDelivered: number;
  readonly totalCacheHits: number;
  readonly totalCacheMisses: number;
  readonly averageSegmentLatencyMs: number;
  readonly integrityFailures: number;
  readonly totalPlayDurationSeconds: number;
  readonly totalRebufferDurationSeconds: number;
  readonly rebufferCount: number;
  readonly stallCount: number;
  readonly evaluationCount: number;
  readonly upswitchCount: number;
  readonly downswitchCount: number;
  readonly lastDecisionReason?: string | undefined;
  readonly latestThroughputBps: number;
  readonly latestQoSScore?: number | undefined;
  readonly latestQoSClassification?: string | undefined;
  readonly totalErrors: number;
  readonly initializationErrors?: number | undefined;
  readonly deliveryErrors?: number | undefined;
  readonly switchErrors?: number | undefined;
  readonly seekErrors?: number | undefined;
  readonly rebufferErrors?: number | undefined;
}

