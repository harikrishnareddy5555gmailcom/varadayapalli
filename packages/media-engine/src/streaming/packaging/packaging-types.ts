/**
 * Universal Media Engine (VME) - Packaging Types (V2.8)
 * Neutral packaging abstractions for future progressive, fragmented, CMAF, HLS, and DASH formats.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../../id.js';
import type { SegmentIndex } from '../segment-index.js';

export type PackagingFormat =
  | 'standalone'
  | 'fragmented_mp4'
  | 'cmaf'
  | 'segmented_hls'
  | 'segmented_dash';

export interface PackagingCapabilities {
  readonly supportedFormats: readonly PackagingFormat[];
  readonly supportsSegmentDurationTargeting: boolean;
  readonly supportsByteRangeSplitting: boolean;
  readonly supportsMultiTrackMuxing: boolean;
}

export interface PackagingRequest {
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly targetFormat: PackagingFormat;
  readonly segmentDurationSeconds?: number | undefined;
  readonly outputDirectoryUri?: string | undefined;
  readonly options?: Readonly<Record<string, unknown>> | undefined;
}

export interface PackagingResult {
  readonly isSuccessful: boolean;
  readonly packagingType: PackagingFormat;
  readonly segmentCount: number;
  readonly totalDurationSeconds: number;
  readonly manifestUri?: string | undefined;
  readonly initializationSegmentUri?: string | undefined;
  readonly segmentIndex?: SegmentIndex | undefined;
  readonly error?: string | undefined;
}
