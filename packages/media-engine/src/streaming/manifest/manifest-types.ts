/**
 * Universal Media Engine (VME) - Manifest Types (V2.8)
 * Neutral manifest domain models representing multi-representation streaming assets without protocol-specific syntax.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../../id.js';
import type { RepresentationContainer, RepresentationMediaType } from '../../representation/representation-types.js';
import type { PackagingFormat } from '../packaging/packaging-types.js';
import type { SegmentIndex } from '../segment-index.js';

export interface ManifestRepresentationSummary {
  readonly representationId: RepresentationId;
  readonly canonicalKey: string;
  readonly mediaType: RepresentationMediaType;
  readonly container: RepresentationContainer;
  readonly packagingType: PackagingFormat;
  readonly segmentCount: number;
  readonly bitrateBps: number;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly codec?: string | undefined;
  readonly segmentIndex?: SegmentIndex | undefined;
}

export interface StreamingManifest {
  readonly manifestId: string;
  readonly assetId: MediaAssetId;
  readonly durationSeconds: number;
  readonly representations: readonly ManifestRepresentationSummary[];
  readonly createdAt: string;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
