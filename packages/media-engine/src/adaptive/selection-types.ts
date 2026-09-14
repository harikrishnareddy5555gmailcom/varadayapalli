/**
 * Universal Media Engine (VME) - Adaptive Selection Types & Contracts (V2.6)
 * Strongly typed models for deterministic, explainable representation selection.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../id.js';
import type { CapabilityProfile } from '../capabilities.js';
import type {
  MediaRepresentation,
  RepresentationCompatibility,
  RepresentationConstraints,
} from '../representation/representation-types.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';
import type {
  QoSClassification,
  QoSConfidence,
  QoSRootCause,
} from '../playback/qos/qos-types.js';
import type { SelectionPolicy } from './selection-policy.js';

// ============================================================================
// 1. REASON CODES & DECISION TYPES
// ============================================================================

export type SelectionReasonCode =
  | 'DECODER_COMPATIBLE'
  | 'DECODER_UNSUPPORTED'
  | 'DECODER_LIMITATION'
  | 'THROUGHPUT_SUSTAINABLE'
  | 'THROUGHPUT_INSUFFICIENT'
  | 'THROUGHPUT_LOW_CONFIDENCE'
  | 'BUFFER_HEALTHY'
  | 'BUFFER_LOW'
  | 'BUFFER_CRITICAL'
  | 'QOS_STABLE'
  | 'QOS_DEGRADED'
  | 'NETWORK_LIMITATION'
  | 'RESOURCE_PRESSURE'
  | 'CURRENT_REPRESENTATION_SAFE'
  | 'UPSWITCH_HEADROOM_INSUFFICIENT'
  | 'UPSWITCH_BUFFER_INSUFFICIENT'
  | 'HYSTERESIS_ACTIVE'
  | 'CERTIFIED_ONLY'
  | 'NO_SAFE_CANDIDATE'
  | 'INSUFFICIENT_EVIDENCE';

export type SelectionDecisionType =
  | 'SELECT'
  | 'KEEP_CURRENT'
  | 'NO_SAFE_REPRESENTATION'
  | 'INSUFFICIENT_EVIDENCE';

export type RecommendedAction =
  | 'SWITCH'
  | 'MAINTAIN'
  | 'FALLBACK_LOWEST'
  | 'WAIT_FOR_EVIDENCE'
  | 'HALT';

// ============================================================================
// 2. INPUT SIGNALS
// ============================================================================

export interface ThroughputSignal {
  readonly estimatedBps: number;
  readonly confidence: number; // 0.0 to 1.0
  readonly sampleCount?: number | undefined;
}

export interface BufferSignal {
  readonly bufferedAheadSeconds: number;
  readonly targetBufferSeconds?: number | undefined;
  readonly isBufferLow?: boolean | undefined;
  readonly isBufferCritical?: boolean | undefined;
  readonly isStartup?: boolean | undefined;
  readonly stallCount?: number | undefined;
}

export interface QoSSignal {
  readonly score: number; // 0 to 100
  readonly classification: QoSClassification;
  readonly rootCauses?: readonly QoSRootCause[] | undefined;
  readonly confidence?: QoSConfidence | undefined;
}

export interface AdaptiveConstraints extends RepresentationConstraints {
  readonly minQualityTier?: 'high' | 'medium' | 'low' | undefined;
  readonly maxInitialBitrateBps?: number | undefined;
}

// ============================================================================
// 3. SELECTION CONTEXT
// ============================================================================

export interface SelectionContext {
  readonly assetId: MediaAssetId;
  readonly catalog?: RepresentationCatalog | undefined;
  readonly certifiedRepresentations?: readonly MediaRepresentation[] | undefined;
  readonly runtimeCapabilities?: CapabilityProfile | undefined;
  readonly throughputEstimate?: ThroughputSignal | undefined;
  readonly bufferState?: BufferSignal | undefined;
  readonly playbackQoS?: QoSSignal | undefined;
  readonly currentRepresentation?: MediaRepresentation | undefined;
  readonly constraints?: AdaptiveConstraints | undefined;
  readonly policy?: SelectionPolicy | undefined;
  readonly evaluationTimeMs?: number | undefined;
}

// ============================================================================
// 4. CANDIDATE EVALUATION & EVIDENCE
// ============================================================================

export interface SelectionCandidate {
  readonly representation: MediaRepresentation;
  readonly compatibility: RepresentationCompatibility;
  readonly isSustainable: boolean;
  readonly isBufferSafe: boolean;
  readonly isQoSSafe: boolean;
  readonly score: number; // 0 to 100
  readonly reasons: readonly SelectionReasonCode[];
  readonly details: string;
}

export interface SelectionEvidence {
  readonly throughputBps: number;
  readonly throughputConfidence: number;
  readonly bufferAheadSeconds: number;
  readonly qosScore?: number | undefined;
  readonly qosClassification?: QoSClassification | undefined;
  readonly totalCandidateCount: number;
  readonly certifiedCandidateCount: number;
  readonly compatibleCandidateCount: number;
  readonly sustainableCandidateCount: number;
}

// ============================================================================
// 5. SELECTION DECISION (IMMUTABLE OUTPUT)
// ============================================================================

export interface RepresentationSelectionDecision {
  readonly decision: SelectionDecisionType;
  readonly selectedRepresentation?: MediaRepresentation | undefined;
  readonly currentRepresentation?: MediaRepresentation | undefined;
  readonly recommendedAction: RecommendedAction;
  readonly reason: string;
  readonly reasonCodes: readonly SelectionReasonCode[];
  readonly confidence: number; // 0.0 to 1.0
  readonly candidates: readonly SelectionCandidate[];
  readonly evidence: SelectionEvidence;
  readonly evaluatedAt: string;
}
