/**
 * Universal Media Engine (VME) - Physical Package Result (V3.0)
 * Immutable result model representing the outcome of physical fMP4 / CMAF media packaging.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { SegmentTimeline } from '../streaming/segment-timeline.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import type { GeneratedManifests } from '../../src/packaging/manifest/manifest-serializer.js';
import type { PackagingStatus } from '../packaging/packaging-result.js';
import type {
  PhysicalFragment,
  PhysicalInitialization,
  PhysicalPackagingMode,
} from './physical-packaging-types.js';
import type { PhysicalValidationResult } from './validators/physical-packaging-validator.js';

export interface PhysicalPackageResult {
  readonly packageId: string;
  readonly assetId: MediaAssetId;
  readonly status: PackagingStatus;
  readonly mode: PhysicalPackagingMode;
  readonly isCertified: boolean;
  readonly isCmafCompliant: boolean;
  readonly representations: readonly MediaRepresentation[];
  readonly initializationSegments: readonly PhysicalInitialization[];
  readonly fragments: readonly PhysicalFragment[];
  readonly timelines: ReadonlyMap<string, SegmentTimeline>;
  readonly indexes: ReadonlyMap<string, SegmentIndex>;
  readonly manifests: GeneratedManifests;
  readonly outputDirectoryUri: string;
  readonly validationResult: PhysicalValidationResult;
  readonly totalBytesProcessed: number;
  readonly fragmentCount: number;
  readonly packagingDurationMs: number;
  readonly createdAt: string;
}
