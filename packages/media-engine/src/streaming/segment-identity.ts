/**
 * Universal Media Engine (VME) - Segment Identity (V2.8)
 * Deterministic canonical identity builder and parser for streaming media segments.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import {
  createMediaAssetId,
  createRepresentationId,
  type MediaAssetId,
  type RepresentationId,
} from '../id.js';

export interface ParsedSegmentKey {
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly version: number;
  readonly isInitializationSegment: boolean;
  readonly sequenceNumber?: number | undefined;
}

export class SegmentIdentityBuilder {
  /**
   * Builds deterministic canonical key for a media segment.
   * Format: `${assetId}:${representationId}:v${version}:seq_${sequenceNumber}`
   */
  static buildMediaSegmentKey(
    assetId: string,
    representationId: string,
    version: number,
    sequenceNumber: number,
  ): string {
    if (!assetId || typeof assetId !== 'string') {
      throw new Error(`Invalid assetId: "${assetId}"`);
    }
    if (!representationId || typeof representationId !== 'string') {
      throw new Error(`Invalid representationId: "${representationId}"`);
    }
    if (!Number.isInteger(version) || version < 1) {
      throw new Error(`Invalid representation version: ${version}. Must be integer >= 1`);
    }
    if (!Number.isInteger(sequenceNumber) || sequenceNumber < 0) {
      throw new Error(`Invalid sequenceNumber: ${sequenceNumber}. Must be integer >= 0`);
    }

    return `${assetId}:${representationId}:v${version}:seq_${sequenceNumber}`;
  }

  /**
   * Builds deterministic canonical key for an initialization segment.
   * Format: `${assetId}:${representationId}:v${version}:init`
   */
  static buildInitSegmentKey(
    assetId: string,
    representationId: string,
    version: number,
  ): string {
    if (!assetId || typeof assetId !== 'string') {
      throw new Error(`Invalid assetId: "${assetId}"`);
    }
    if (!representationId || typeof representationId !== 'string') {
      throw new Error(`Invalid representationId: "${representationId}"`);
    }
    if (!Number.isInteger(version) || version < 1) {
      throw new Error(`Invalid representation version: ${version}. Must be integer >= 1`);
    }

    return `${assetId}:${representationId}:v${version}:init`;
  }

  /**
   * Parses a canonical segment key into its constituent identifiers.
   */
  static parseCanonicalKey(key: string): ParsedSegmentKey {
    if (!key || typeof key !== 'string') {
      throw new Error(`Invalid canonical key: "${key}"`);
    }

    const parts = key.split(':');
    if (parts.length !== 4) {
      throw new Error(`Malformed canonical segment key: "${key}". Expected format: asset:rep:vN:seq_M or asset:rep:vN:init`);
    }

    const [assetPart, repPart, verPart, seqPart] = parts as [string, string, string, string];

    if (!assetPart || !repPart || !verPart || !seqPart) {
      throw new Error(`Malformed canonical segment key: "${key}"`);
    }

    const versionMatch = /^v(\d+)$/.exec(verPart);
    if (!versionMatch || !versionMatch[1]) {
      throw new Error(`Malformed version component in segment key: "${verPart}"`);
    }
    const version = parseInt(versionMatch[1], 10);

    if (seqPart === 'init') {
      return {
        assetId: createMediaAssetId(assetPart),
        representationId: createRepresentationId(repPart),
        version,
        isInitializationSegment: true,
      };
    }

    const seqMatch = /^seq_(\d+)$/.exec(seqPart);
    if (!seqMatch || !seqMatch[1]) {
      throw new Error(`Malformed sequence component in segment key: "${seqPart}"`);
    }
    const sequenceNumber = parseInt(seqMatch[1], 10);

    return {
      assetId: createMediaAssetId(assetPart),
      representationId: createRepresentationId(repPart),
      version,
      isInitializationSegment: false,
      sequenceNumber,
    };
  }
}
