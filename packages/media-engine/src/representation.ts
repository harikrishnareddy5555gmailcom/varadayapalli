/**
 * Universal Media Engine (VME) - Representation Model & Subsystem (V2.4)
 * Multi-representation media asset contracts, cataloging, capability matching,
 * and packaging foundation with full backward compatibility.
 */

import type { MediaArtifactId, MediaAssetId, RepresentationId, RepresentationSetId } from './id.js';

// ============================================================================
// LEGACY COMPATIBILITY CONTRACTS (V1)
// ============================================================================

export interface Representation {
  readonly id: RepresentationId;
  readonly role: string;
  readonly format: string;
  readonly resolution?: {
    readonly width: number;
    readonly height: number;
  };
  readonly bitrateBps?: number;
  readonly frameRate?: number;
  readonly artifactId?: MediaArtifactId;
}

export interface RepresentationSet {
  readonly id: RepresentationSetId;
  readonly assetId: MediaAssetId;
  readonly representations: readonly Representation[];
  readonly defaultRepresentationId?: RepresentationId;
}

// ============================================================================
// V2.4 ADVANCED REPRESENTATION SUBSYSTEM
// ============================================================================

export * from './representation/index.js';
