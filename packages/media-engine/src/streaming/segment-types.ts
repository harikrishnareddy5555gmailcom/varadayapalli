/**
 * Universal Media Engine (VME) - Streaming Segment Types (V2.8)
 * Strongly typed domain contracts for media segments, initialization segments,
 * byte ranges, timeline validation, and segment indexes.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { RepresentationContainer, RepresentationMediaType } from '../representation/representation-types.js';

// ============================================================================
// 1. BYTE RANGE SPECIFICATION
// ============================================================================

/**
 * Byte range with explicit inclusive end index matching HTTP Range header semantics.
 * E.g., start: 0, end: 499 represents a 500-byte chunk.
 */
export interface ByteRange {
  readonly start: number; // Inclusive start byte offset (>= 0)
  readonly end: number;   // Inclusive end byte offset (>= start)
}

// ============================================================================
// 2. MEDIA SEGMENT & INITIALIZATION SEGMENT CONTRACTS
// ============================================================================

export type SegmentCertificationState =
  | 'UNVALIDATED'
  | 'VALIDATED'
  | 'CERTIFIED'
  | 'REJECTED';

export interface MediaSegment {
  readonly segmentId: string;
  readonly canonicalKey: string;
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly representationVersion: number;
  readonly sequenceNumber: number;
  readonly startTimeSeconds: number; // >= 0
  readonly durationSeconds: number;  // > 0
  readonly endTimeSeconds: number;    // > startTimeSeconds
  readonly byteRange?: ByteRange | undefined;
  readonly byteLength?: number | undefined;
  readonly mediaType: RepresentationMediaType;
  readonly container: RepresentationContainer;
  readonly isInitializationSegment: boolean;
  readonly locationUri: string;
  readonly checksum?: string | undefined;
  readonly certificationState: SegmentCertificationState;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface InitializationSegment {
  readonly segmentId: string;
  readonly canonicalKey: string;
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly representationVersion: number;
  readonly byteRange?: ByteRange | undefined;
  readonly byteLength?: number | undefined;
  readonly mediaType: RepresentationMediaType;
  readonly container: RepresentationContainer;
  readonly isInitializationSegment: true;
  readonly locationUri: string;
  readonly checksum?: string | undefined;
  readonly certificationState: SegmentCertificationState;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

// ============================================================================
// 3. TIMELINE CONTINUITY, GAPS & OVERLAPS
// ============================================================================

export interface TimelineGap {
  readonly sequenceBefore: number;
  readonly sequenceAfter: number;
  readonly gapStartSeconds: number;
  readonly gapEndSeconds: number;
  readonly gapDurationSeconds: number;
}

export interface TimelineOverlap {
  readonly sequenceBefore: number;
  readonly sequenceAfter: number;
  readonly overlapStartSeconds: number;
  readonly overlapEndSeconds: number;
  readonly overlapDurationSeconds: number;
}

export interface TimelineValidationResult {
  readonly isValid: boolean;
  readonly errors: readonly string[];
  readonly totalDurationSeconds: number;
  readonly segmentCount: number;
  readonly gaps: readonly TimelineGap[];
  readonly overlaps: readonly TimelineOverlap[];
}
