/**
 * Universal Media Engine (VME) - Segment Request Validator (V3.1)
 * Validates that segment requests belong to the active certified representation and adhere to timeline bounds.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaSegment } from '../../streaming/segment-types.js';
import type { MediaRepresentation } from '../../representation.js';

export interface ValidateSegmentRequestOptions {
  readonly segment: MediaSegment;
  readonly activeRepresentation: MediaRepresentation;
  readonly expectedAssetId?: string | undefined;
  readonly expectedVersion?: number | undefined;
}

export class SegmentRequestValidator {
  static validate(options: ValidateSegmentRequestOptions): void {
    const { segment, activeRepresentation, expectedAssetId, expectedVersion } = options;

    if (!segment) {
      throw new Error('Segment is required for request validation');
    }

    if (!activeRepresentation) {
      throw new Error('Active MediaRepresentation is required for request validation');
    }

    // 1. Validate Representation Matching
    const activeRepId = activeRepresentation.identity.representationId;
    if (segment.representationId !== activeRepId) {
      throw new Error(
        `Cross-representation injection rejected: segment representationId '${segment.representationId}' does not match active representationId '${activeRepId}'`,
      );
    }

    // 2. Validate Asset Matching if provided
    const activeAssetId = expectedAssetId ?? activeRepresentation.identity.assetId;
    if (activeAssetId && segment.assetId !== activeAssetId) {
      throw new Error(
        `Cross-asset injection rejected: segment assetId '${segment.assetId}' does not match active assetId '${activeAssetId}'`,
      );
    }

    // 3. Validate Representation Version if provided
    const activeVersion = expectedVersion ?? activeRepresentation.identity.version;
    if (activeVersion !== undefined && segment.representationVersion !== activeVersion) {
      throw new Error(
        `Representation version mismatch: segment version ${segment.representationVersion} does not match expected version ${activeVersion}`,
      );
    }


    // 4. Validate Sequence Number
    if (!Number.isInteger(segment.sequenceNumber) || segment.sequenceNumber < 0) {
      throw new Error(
        `Invalid segment sequence number: ${segment.sequenceNumber}. Must be a non-negative integer.`,
      );
    }

    // 5. Validate Timestamps
    if (!Number.isFinite(segment.startTimeSeconds) || segment.startTimeSeconds < 0) {
      throw new Error(
        `Invalid segment startTimeSeconds: ${segment.startTimeSeconds}. Must be non-negative finite.`,
      );
    }

    if (
      !Number.isFinite(segment.endTimeSeconds) ||
      segment.endTimeSeconds <= segment.startTimeSeconds
    ) {
      throw new Error(
        `Invalid segment endTimeSeconds: ${segment.endTimeSeconds}. Must be > startTimeSeconds (${segment.startTimeSeconds}).`,
      );
    }

    // 6. Validate Canonical Key
    if (!segment.canonicalKey || typeof segment.canonicalKey !== 'string') {
      throw new Error('Segment is missing valid canonicalKey');
    }
  }
}
