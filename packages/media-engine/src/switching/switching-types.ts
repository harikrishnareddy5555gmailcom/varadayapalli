/**
 * Universal Media Engine (VME) - Representation Switching Types (V2.7)
 * Strongly typed models for runtime representation switching, safety gates,
 * execution modes, verification contracts, and history snapshots.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../id.js';
import type { CapabilityProfile } from '../capabilities.js';
import type { MediaRepresentation, RepresentationConstraints } from '../representation/representation-types.js';
import type {
  RepresentationSelectionDecision,
  SelectionEvidence,
  ThroughputSignal,
  BufferSignal,
  QoSSignal,
} from '../adaptive/selection-types.js';
import type { SwitchPolicy } from './switching-policy.js';

// ============================================================================
// 1. STATES, MODES, TRIGGERS & BLOCK REASONS
// ============================================================================

export type SwitchState =
  | 'REQUESTED'
  | 'APPROVED'
  | 'BLOCKED'
  | 'EXECUTING'
  | 'VERIFIED'
  | 'FAILED'
  | 'CANCELLED'
  | 'DEFERRED';

export type SwitchMode = 'SEAMLESS' | 'SAFE_RESTART' | 'DEFERRED';

export type SwitchTrigger =
  | 'ADAPTIVE_SELECTION'
  | 'MANUAL_USER'
  | 'NETWORK_RECOVERY'
  | 'CRITICAL_BUFFER'
  | 'QOS_REMEDY';

export type SwitchBlockReason =
  | 'UNCERTIFIED_TARGET'
  | 'INCOMPATIBLE_TARGET'
  | 'CROSS_ASSET_TARGET'
  | 'SAME_REPRESENTATION'
  | 'INSUFFICIENT_BUFFER'
  | 'INSUFFICIENT_CONFIDENCE'
  | 'COOLDOWN_ACTIVE'
  | 'ADAPTER_UNSUPPORTED'
  | 'DISPOSED';

// ============================================================================
// 2. SWITCH REQUEST & DECISION CONTRACTS
// ============================================================================

export interface RepresentationSwitchRequest {
  readonly requestId: string;
  readonly assetId: MediaAssetId;
  readonly fromRepresentation?: MediaRepresentation | undefined;
  readonly toRepresentation: MediaRepresentation;
  readonly trigger: SwitchTrigger;
  readonly reason: string;
  readonly requestedAt: string;
  readonly mode: SwitchMode;
  readonly decisionEvidence?: SelectionEvidence | undefined;
  readonly policy?: SwitchPolicy | undefined;
}

export interface SwitchDecision {
  readonly requestId: string;
  readonly state: SwitchState;
  readonly isApproved: boolean;
  readonly blockReason?: SwitchBlockReason | undefined;
  readonly reason: string;
  readonly mode: SwitchMode;
  readonly decidedAt: string;
}

// ============================================================================
// 3. VERIFICATION RESULTS
// ============================================================================

export interface SwitchVerificationResult {
  readonly requestId: string;
  readonly isVerified: boolean;
  readonly state: SwitchState;
  readonly targetCanonicalKey: string;
  readonly playbackPositionSeconds: number;
  readonly avSyncDeltaMs?: number | undefined;
  readonly frameIntegrityEvidence?: string | undefined;
  readonly verifiedAt: string;
  readonly error?: string | undefined;
}

// ============================================================================
// 4. PLATFORM-NEUTRAL SWITCHABLE ADAPTER PORT
// ============================================================================

export interface SwitchablePlaybackPort {
  canSwitchSeamlessly?(target: MediaRepresentation): boolean;
  switchRepresentation?(request: RepresentationSwitchRequest): Promise<SwitchVerificationResult>;
  loadRepresentation?(representation: MediaRepresentation, positionSeconds?: number): Promise<void>;
  getCurrentTime?(): number;
  isPlaying?(): boolean;
  getDuration?(): number;
}

// ============================================================================
// 5. COORDINATOR CONTEXT
// ============================================================================

export interface SwitchCoordinatorContext {
  readonly assetId: MediaAssetId;
  readonly currentRepresentation?: MediaRepresentation | undefined;
  readonly runtimeCapabilities?: CapabilityProfile | undefined;
  readonly constraints?: RepresentationConstraints | undefined;
  readonly bufferState?: BufferSignal | undefined;
  readonly throughputEstimate?: ThroughputSignal | undefined;
  readonly playbackQoS?: QoSSignal | undefined;
  readonly selectionDecision?: RepresentationSelectionDecision | undefined;
}
