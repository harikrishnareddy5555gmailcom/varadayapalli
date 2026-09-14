/**
 * Universal Media Engine (VME) - Packaging Result (V2.9)
 * Immutable result model representing the outcome of a VOD packaging operation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { InitializationSegment, MediaSegment } from '../streaming/segment-types.js';
import type { SegmentTimeline } from '../streaming/segment-timeline.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import type { GeneratedManifests } from './manifest/manifest-serializer.js';
import type { PackagingValidationResult } from './validators/packaging-validator.js';
import type { PackagedRepresentationResult } from './representation-packager.js';

export type PackagingStatus = 'SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED';

export interface PackagingResult {
  readonly packageId: string;
  readonly assetId: MediaAssetId;
  readonly status: PackagingStatus;
  readonly isCertified: boolean;
  readonly representations: readonly MediaRepresentation[];
  readonly packagedRepresentations: readonly PackagedRepresentationResult[];
  readonly initializationSegments: readonly InitializationSegment[];
  readonly mediaSegments: readonly MediaSegment[];
  readonly timelines: ReadonlyMap<string, SegmentTimeline>;
  readonly indexes: ReadonlyMap<string, SegmentIndex>;
  readonly manifests: GeneratedManifests;
  readonly outputDirectoryUri: string;
  readonly validationResult: PackagingValidationResult;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly packagingDurationMs: number;
  readonly createdAt: string;
}

export type VodPackagingResult = PackagingResult;

