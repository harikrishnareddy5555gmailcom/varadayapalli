/**
 * Universal Media Engine (VME) - Representation Generation & Rendition Types (V2.4 / V2.5)
 * Strongly typed contracts for multi-rendition planning, target derivation,
 * bounded execution policies, and rendition orchestration lifecycle.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { MediaAnalysis } from '../analysis.js';
import type { MediaArtifact } from '../artifact.js';
import type { MediaSource, OutputPayload } from '../source.js';
import type {
  MediaRepresentation,
  PackagingDescriptor,
  RepresentationContainer,
  RepresentationMediaType,
} from '../representation/representation-types.js';
import type { VmeQualityCertificate } from '../quality/contracts/quality-certificate.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';

// ============================================================================
// 1. LADDER PRESETS & EXECUTION POLICIES
// ============================================================================

export type LadderPreset = 'standard_vod' | 'low_latency' | 'high_fidelity' | 'audio_only' | 'custom';

export type RenditionExecutionMode = 'SEQUENTIAL' | 'BOUNDED_PARALLEL';

export interface RenditionExecutionPolicy {
  readonly mode?: RenditionExecutionMode | undefined; // default: 'BOUNDED_PARALLEL'
  readonly maxConcurrency?: number | undefined;       // default: 2, max: 4
  readonly stopOnFirstFailure?: boolean | undefined;  // default: false
}

// ============================================================================
// 2. CONSTRAINTS & SPECIFICATIONS
// ============================================================================

export interface RenditionConstraints {
  readonly maxRenditions?: number | undefined;        // default: 6
  readonly minWidth?: number | undefined;
  readonly maxWidth?: number | undefined;
  readonly minHeight?: number | undefined;
  readonly maxHeight?: number | undefined;
  readonly minBitrateBps?: number | undefined;
  readonly maxBitrateBps?: number | undefined;
  readonly maxFrameRate?: number | undefined;
  readonly allowUpscaling?: boolean | undefined;       // default: false (STRICT)
  readonly preferredCodec?: string | undefined;       // e.g. "avc1.640028"
  readonly preferredContainer?: RepresentationContainer | undefined;
  readonly audioBitrateBps?: number | undefined;
}

export interface RequestedRenditionSpec {
  readonly representationId?: RepresentationId | undefined;
  readonly label?: string | undefined;
  readonly targetHeight: number; // e.g. 1080, 720, 480, 360, 240
  readonly targetWidth?: number | undefined;
  readonly frameRate?: number | undefined;
  readonly codec?: string | undefined;
  readonly container?: RepresentationContainer | undefined;
  readonly bitrateBps?: number | undefined;
  readonly audioBitrateBps?: number | undefined;
  readonly qualityTier?: 'high' | 'medium' | 'low' | undefined;
  readonly priority?: number | undefined;
}

// ============================================================================
// 3. RENDITION TARGET (DERIVED CONCRETE OUTPUT TARGET)
// ============================================================================

export interface RenditionTarget {
  readonly targetId: string;
  readonly representationId: RepresentationId;
  readonly label: string;
  readonly mediaType: RepresentationMediaType;
  readonly container: RepresentationContainer;
  readonly width: number;
  readonly height: number;
  readonly frameRate: number;
  readonly codec: string;
  readonly videoBitrateBps: number;
  readonly audioBitrateBps: number;
  readonly totalBitrateBps: number;
  readonly qualityTier: 'high' | 'medium' | 'low';
  readonly priority: number;
  readonly isUpscaling: boolean;
  readonly isAlreadyCertified?: boolean | undefined;
  readonly existingRepresentation?: MediaRepresentation | undefined;
}

// ============================================================================
// 4. RENDITION PLAN
// ============================================================================

export interface RenditionPlan {
  readonly planId: string;
  readonly assetId: MediaAssetId;
  readonly sourceMedia?: MediaSource | undefined;
  readonly sourceAnalysis?: MediaAnalysis | undefined;
  readonly ladderPreset?: LadderPreset | undefined;
  readonly requestedTargets?: readonly RequestedRenditionSpec[] | undefined;
  readonly constraints?: RenditionConstraints | undefined;
  readonly executionPolicy?: RenditionExecutionPolicy | undefined;
  readonly packaging?: PackagingDescriptor | undefined;
  readonly createdAt: string;
}

// ============================================================================
// 5. LIFECYCLE & EXECUTION RESULTS
// ============================================================================

export type RenditionExecutionStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'VALIDATING'
  | 'CERTIFIED'
  | 'FAILED'
  | 'CANCELLED'
  | 'SKIPPED';

export interface RenditionExecutionItem {
  readonly target: RenditionTarget;
  readonly status: RenditionExecutionStatus;
  readonly representation?: MediaRepresentation | undefined;
  readonly artifact?: MediaArtifact | undefined;
  readonly certificate?: VmeQualityCertificate | undefined;
  readonly durationMs?: number | undefined;
  readonly error?: string | undefined;
}

export type RenditionOrchestrationStatus =
  | 'SUCCESS'
  | 'PARTIAL_SUCCESS'
  | 'FAILED'
  | 'CANCELLED';

export interface RenditionResult {
  readonly planId: string;
  readonly assetId: MediaAssetId;
  readonly overallStatus: RenditionOrchestrationStatus;
  readonly renditions: readonly RenditionExecutionItem[];
  readonly certifiedRepresentations: readonly MediaRepresentation[];
  readonly totalDurationMs: number;
  readonly errors: readonly string[];
}

// ============================================================================
// 6. DEPENDENCY INJECTED PROCESSOR PORT
// ============================================================================

export interface RenditionProcessorContext {
  readonly planId: string;
  readonly assetId: MediaAssetId;
  readonly isCancelled: () => boolean;
}

export interface RenditionProcessorOutput {
  readonly artifact: MediaArtifact;
  readonly payload?: OutputPayload | undefined;
  readonly certificate?: VmeQualityCertificate | undefined;
  readonly isCertified: boolean;
  readonly durationSeconds?: number | undefined;
  readonly metrics?: Readonly<Record<string, unknown>> | undefined;
}

export interface RenditionProcessorPort {
  processRendition(
    target: RenditionTarget,
    source: MediaSource | undefined,
    context: RenditionProcessorContext,
  ): Promise<RenditionProcessorOutput>;
}

// ============================================================================
// 7. ORCHESTRATOR OPTIONS
// ============================================================================

export interface RenditionOrchestratorOptions {
  readonly catalog?: RepresentationCatalog | undefined;
  readonly processor?: RenditionProcessorPort | undefined;
  readonly defaultExecutionPolicy?: RenditionExecutionPolicy | undefined;
}
