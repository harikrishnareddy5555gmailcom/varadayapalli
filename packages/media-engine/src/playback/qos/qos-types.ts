/**
 * Universal Media Engine (VME) - QoS Engine Types & Contracts (V2.3)
 * Strongly typed models for Quality of Service (QoS) intelligence,
 * dimension evaluation, deterministic classification, root-cause diagnostics,
 * declarative recommendations, and immutable state snapshots.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { StallAttribution, StallEnvironmentContext } from '../stall/stall-detector.js';
import type { CapabilityProfile, HardwareAccelerationSupport, NetworkType } from '../../capabilities.js';
import type { PlaybackTelemetry } from '../telemetry/playback-telemetry.js';
import type { DeliveryTelemetrySnapshot } from '../../delivery/delivery-telemetry.js';
import type { BufferingSnapshot } from '../buffering/buffering-tracker.js';
import type { NetworkConditionSnapshot } from '../../delivery/network-observer.js';

// ============================================================================
// 1. DIMENSIONS & CLASSIFICATIONS
// ============================================================================

export type QoSDimension =
  | 'STARTUP'
  | 'BUFFERING'
  | 'PLAYBACK_STABILITY'
  | 'SEEKING'
  | 'DELIVERY'
  | 'NETWORK'
  | 'DECODER'
  | 'RESOURCE'
  | 'COMPLETION';

export type QoSClassification =
  | 'EXCELLENT'
  | 'GOOD'
  | 'DEGRADED'
  | 'POOR'
  | 'FAILED'
  | 'UNKNOWN';

export type QoSRootCause =
  | 'NETWORK_LIMITATION'
  | 'DELIVERY_FAILURE'
  | 'BUFFER_STARVATION'
  | 'PLAYBACK_STALL'
  | 'DECODER_LIMITATION'
  | 'ENVIRONMENT_LIMITATION'
  | 'RESOURCE_PRESSURE'
  | 'SOURCE_FAILURE'
  | 'UNKNOWN';

export type QoSConfidence =
  | 'HIGH'
  | 'MEDIUM'
  | 'LOW'
  | 'UNKNOWN';

export type QoSRecommendation =
  | 'WAIT_FOR_BUFFER'
  | 'RETRY_DELIVERY'
  | 'CHECK_NETWORK'
  | 'REDUCE_CONCURRENCY'
  | 'USE_COMPATIBLE_DECODER'
  | 'CHECK_ENVIRONMENT'
  | 'NO_ACTION'
  | 'INSUFFICIENT_EVIDENCE';

export type QoSDiagnosticSeverity = 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';

export type ResourceAvailability = 'AVAILABLE' | 'UNAVAILABLE' | 'UNKNOWN';

// ============================================================================
// 2. STRUCTURED DIAGNOSTICS & RECOMMENDATIONS
// ============================================================================

export interface QoSDiagnostic {
  readonly id: string;
  readonly category: QoSDimension;
  readonly severity: QoSDiagnosticSeverity;
  readonly message: string;
  readonly rootCause: QoSRootCause;
  readonly confidence: QoSConfidence;
  readonly recommendation: QoSRecommendation;
  readonly evidence: Readonly<Record<string, unknown>>;
  readonly timestamp: number;
}

// ============================================================================
// 3. DIMENSION-SPECIFIC EVALUATIONS
// ============================================================================

export interface DimensionEvaluation {
  readonly dimension: QoSDimension;
  readonly classification: QoSClassification;
  readonly score: number; // 0.0 to 100.0
  readonly confidence: QoSConfidence;
  readonly reasons: readonly string[];
  readonly metrics: Readonly<Record<string, unknown>>;
}

// ============================================================================
// 4. NORMALIZED OBSERVATION SIGNALS
// ============================================================================

export interface NormalizedPlaybackSignals {
  readonly startupLatencyMs: number;
  readonly firstPlayableLatencyMs: number;
  readonly currentPositionSeconds: number;
  readonly totalDurationSeconds: number;
  readonly bufferedAheadSeconds: number;
  readonly presentedFrames: number;
  readonly renderDroppedFrames: number;
  readonly droppedFrameRatio: number; // 0.0 to 1.0
  readonly totalStallEvents: number;
  readonly totalStallDurationMs: number;
  readonly maxContinuousStallMs: number;
  readonly stallRatio: number; // stallDuration / (playbackDuration + stallDuration)
  readonly rebufferFrequencyPerMinute: number;
  readonly totalSeeks: number;
  readonly averageSeekLatencyMs: number;
  readonly hasEndedNormally: boolean;
  readonly errorCount: number;
  readonly lastError?: string | undefined;
  readonly faultAttribution: StallAttribution | 'NONE';
  readonly isVmeDefect: boolean;
}

export interface NormalizedDeliverySignals {
  readonly totalBytesRequested: number;
  readonly totalBytesReceived: number;
  readonly totalRequests: number;
  readonly failedRequests: number;
  readonly requestFailureRate: number; // failed / total
  readonly averageRequestDurationMs: number;
  readonly estimatedThroughputBps: number;
  readonly throughputConfidence: number; // 0.0 to 1.0
  readonly bufferLowEvents: number;
  readonly bufferCriticalEvents: number;
  readonly startupWaitDurationMs: number;
  readonly totalRebuffers: number;
  readonly recoveryCount: number;
  readonly isOnline: boolean;
  readonly networkType: NetworkType;
  readonly lastDeliveryError?: string | undefined;
}

export interface NormalizedRuntimeSignals {
  readonly hasWebCodecs: ResourceAvailability;
  readonly hasWebWorkers: ResourceAvailability;
  readonly hasOffscreenCanvas: ResourceAvailability;
  readonly hasWasm: ResourceAvailability;
  readonly hardwareAcceleration: HardwareAccelerationSupport;
  readonly cpuCores: number | 'UNKNOWN';
  readonly memoryBudgetMb: number | 'UNKNOWN';
  readonly isThermalThrottled: boolean | 'UNKNOWN';
  readonly environment: 'BROWSER' | 'NODE' | 'WORKER' | 'CI_TEST' | 'UNKNOWN';
}

// ============================================================================
// 5. UNIFIED IMMUTABLE QOS SNAPSHOT
// ============================================================================

export interface QoSSnapshot {
  readonly snapshotId: string;
  readonly sessionId: string;
  readonly timestamp: number;
  readonly overallClassification: QoSClassification;
  readonly qosScore: number; // Deterministic 0.0 - 100.0 score
  readonly primaryRootCause: QoSRootCause;
  readonly rootCauseConfidence: QoSConfidence;
  readonly activeRecommendations: readonly QoSRecommendation[];
  readonly dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>;
  readonly diagnostics: readonly QoSDiagnostic[];
  readonly playback: NormalizedPlaybackSignals;
  readonly delivery: NormalizedDeliverySignals;
  readonly runtime: NormalizedRuntimeSignals;
  readonly hasFatalFailure: boolean;
  readonly isEnvironmentDegraded: boolean;
}

// ============================================================================
// 6. QOS CONFIGURATION
// ============================================================================

export interface DimensionThresholds {
  readonly maxStartupLatencyMs?: number | undefined; // default: 3000ms
  readonly maxAcceptableSeekLatencyMs?: number | undefined; // default: 1500ms
  readonly maxStallRatio?: number | undefined; // default: 0.05 (5%)
  readonly maxDroppedFrameRatio?: number | undefined; // default: 0.08 (8%)
  readonly minThroughputBpsForBitrateRatio?: number | undefined; // default: 1.2x
}

export interface DimensionWeights {
  readonly STARTUP?: number | undefined; // default: 0.15
  readonly BUFFERING?: number | undefined; // default: 0.15
  readonly PLAYBACK_STABILITY?: number | undefined; // default: 0.25
  readonly SEEKING?: number | undefined; // default: 0.10
  readonly DELIVERY?: number | undefined; // default: 0.10
  readonly NETWORK?: number | undefined; // default: 0.05
  readonly DECODER?: number | undefined; // default: 0.10
  readonly RESOURCE?: number | undefined; // default: 0.05
  readonly COMPLETION?: number | undefined; // default: 0.05
}

export interface QoSConfig {
  readonly maxHistorySize?: number | undefined; // default: 50, max: 200
  readonly thresholds?: DimensionThresholds | undefined;
  readonly weights?: DimensionWeights | undefined;
  readonly customEnvironment?: ('BROWSER' | 'NODE' | 'WORKER' | 'CI_TEST' | 'UNKNOWN') | undefined;
}

// ============================================================================
// 7. OBSERVATION RAW INPUT INPUT
// ============================================================================

export interface QoSObservationInput {
  readonly sessionId?: string | undefined;
  readonly playbackTelemetry?: PlaybackTelemetry | undefined;
  readonly deliveryTelemetry?: DeliveryTelemetrySnapshot | undefined;
  readonly bufferingSnapshot?: BufferingSnapshot | undefined;
  readonly networkSnapshot?: NetworkConditionSnapshot | undefined;
  readonly capabilityProfile?: CapabilityProfile | undefined;
  readonly environmentContext?: StallEnvironmentContext | undefined;
}
