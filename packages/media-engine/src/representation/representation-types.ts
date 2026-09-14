/**
 * Universal Media Engine (VME) - Media Representation & Packaging Types (V2.4)
 * Framework-independent contracts for multi-representation media assets,
 * lifecycle management, capability matching, and future packaging seams.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaArtifactId, MediaAssetId, RepresentationId } from '../id.js';
import type { StorageLocation, StorageReference } from '../storage.js';
import type { OutputPayload } from '../source.js';
import type { VmeQualityCertificate } from '../quality/contracts/quality-certificate.js';

// ============================================================================
// 1. MEDIA TYPES & CONTAINER FORMATS
// ============================================================================

export type RepresentationMediaType = 'video' | 'audio' | 'image' | 'gif';

export type RepresentationContainer =
  | 'mp4'
  | 'webm'
  | 'm4a'
  | 'aac'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'avif'
  | 'gif'
  | 'unknown';

// ============================================================================
// 2. IDENTITY CONTRACT
// ============================================================================

export interface RepresentationIdentity {
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly version: number; // Positive integer (>= 1)
  readonly label?: string | undefined; // e.g. "1080p High", "Audio English 128k"
  readonly role?: string | undefined;  // e.g. "main", "alternate", "thumbnail"
}

// ============================================================================
// 3. MEDIA CHARACTERISTICS
// ============================================================================

export interface VideoCharacteristics {
  readonly width: number;
  readonly height: number;
  readonly frameRate: number;
  readonly codec: string; // e.g. "avc1.640028", "vp09.00.10.08"
  readonly bitrateBps: number;
  readonly aspectRatio?: string | undefined; // e.g. "16:9"
  readonly colorSpace?: string | undefined; // e.g. "bt709", "bt2020"
  readonly isHdr?: boolean | undefined;
}

export interface AudioCharacteristics {
  readonly codec: string; // e.g. "mp4a.40.2", "opus"
  readonly sampleRate: number; // e.g. 48000
  readonly channels: number; // e.g. 2
  readonly bitrateBps: number;
  readonly language?: string | undefined; // e.g. "en", "es"
}

export interface ImageCharacteristics {
  readonly width: number;
  readonly height: number;
  readonly format: string; // e.g. "image/jpeg"
}

// ============================================================================
// 4. PACKAGING SEAM
// ============================================================================

export type PackagingType =
  | 'standalone'
  | 'fragmented_mp4'
  | 'segmented_hls'
  | 'segmented_dash'
  | 'cmaf';

export interface PackagingDescriptor {
  readonly packagingType: PackagingType;
  readonly segmentDurationSeconds?: number | undefined;
  readonly initializationSegmentUri?: string | undefined;
  readonly manifestRelativeUri?: string | undefined;
  readonly packagingMetadata?: Readonly<Record<string, unknown>> | undefined;
}

// ============================================================================
// 5. LIFECYCLE & CERTIFICATION STATES
// ============================================================================

export type RepresentationLifecycleState =
  | 'CREATED'
  | 'PROCESSING'
  | 'VALIDATING'
  | 'CERTIFIED'
  | 'REJECTED'
  | 'DEPRECATED';

export type RepresentationCertificationState =
  | 'UNVALIDATED'
  | 'VALIDATED'
  | 'CERTIFIED'
  | 'REJECTED';

// ============================================================================
// 6. QUALITY EVIDENCE REFERENCE & SUMMARY
// ============================================================================

export interface RepresentationQualitySummary {
  readonly isIntegrityPreserved: boolean;
  readonly avSyncDeltaMs?: number | undefined;
  readonly averagePsnrDb?: number | undefined;
  readonly averageSsim?: number | undefined;
  readonly compressionPercentage?: number | undefined;
  readonly certifiedAt?: string | undefined;
}

// ============================================================================
// 7. MEDIA REPRESENTATION CONTRACT
// ============================================================================

export interface MediaRepresentation {
  readonly canonicalKey: string; // `${assetId}:${representationId}:v${version}`
  readonly identity: RepresentationIdentity;
  readonly mediaType: RepresentationMediaType;
  readonly container: RepresentationContainer;
  readonly video?: VideoCharacteristics | undefined;
  readonly audio?: AudioCharacteristics | undefined;
  readonly image?: ImageCharacteristics | undefined;
  readonly durationSeconds?: number | undefined;
  readonly sizeBytes?: number | undefined;
  readonly totalBitrateBps?: number | undefined;
  readonly artifactId?: MediaArtifactId | undefined;
  readonly storage?: StorageReference | StorageLocation | OutputPayload | { readonly uri: string } | undefined;
  readonly lifecycleState: RepresentationLifecycleState;
  readonly certificationState: RepresentationCertificationState;
  readonly qualityCertificate?: VmeQualityCertificate | undefined;
  readonly qualitySummary?: RepresentationQualitySummary | undefined;
  readonly packaging?: PackagingDescriptor | undefined;
  readonly segmentIndex?: import('../streaming/segment-index.js').SegmentIndex | undefined;
  readonly initializationSegment?: import('../streaming/segment-types.js').InitializationSegment | undefined;
  readonly createdAt: string;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

// ============================================================================
// 8. CAPABILITY & CONSTRAINT MATCHING
// ============================================================================

export type CompatibilityStatus = 'SUPPORTED' | 'UNSUPPORTED' | 'UNKNOWN';

export interface CompatibilityEvaluation {
  readonly status: CompatibilityStatus;
  readonly reason?: string | undefined;
}

export interface RepresentationCompatibility {
  readonly representation: MediaRepresentation;
  readonly overallStatus: CompatibilityStatus;
  readonly isCompatible: boolean; // true if status === 'SUPPORTED' or status === 'UNKNOWN'
  readonly codecCompatibility: CompatibilityEvaluation;
  readonly containerCompatibility: CompatibilityEvaluation;
  readonly resolutionCompatibility: CompatibilityEvaluation;
  readonly bitrateCompatibility: CompatibilityEvaluation;
  readonly frameRateCompatibility: CompatibilityEvaluation;
  readonly audioCompatibility: CompatibilityEvaluation;
  readonly details: readonly string[];
}

export interface RepresentationConstraints {
  readonly maxWidth?: number | undefined;
  readonly maxHeight?: number | undefined;
  readonly maxBitrateBps?: number | undefined;
  readonly maxFrameRate?: number | undefined;
  readonly supportedCodecs?: readonly string[] | undefined;
  readonly supportedContainers?: readonly RepresentationContainer[] | undefined;
  readonly requireAudio?: boolean | undefined;
  readonly requireVideo?: boolean | undefined;
}

// ============================================================================
// 9. CATALOG CONFIG & POLICIES
// ============================================================================

export type DuplicateRegistrationPolicy = 'reject' | 'replace';

export interface RepresentationCatalogConfig {
  readonly maxCapacity?: number | undefined; // default: 100, max: 1000
  readonly defaultDuplicatePolicy?: DuplicateRegistrationPolicy | undefined;
}

export interface RepresentationFilter {
  readonly assetId?: MediaAssetId | undefined;
  readonly mediaType?: RepresentationMediaType | undefined;
  readonly lifecycleState?: RepresentationLifecycleState | undefined;
  readonly certificationState?: RepresentationCertificationState | undefined;
  readonly minWidth?: number | undefined;
  readonly maxWidth?: number | undefined;
  readonly maxBitrateBps?: number | undefined;
}
