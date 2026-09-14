/**
 * Universal Media Engine (VME) - VOD Segmenter (V2.9)
 * Slices certified representations into deterministic MediaSegments aligned to media boundaries.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentIdentityBuilder } from '../streaming/segment-identity.js';
import type { ByteRange, MediaSegment } from '../streaming/segment-types.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { SegmentBoundaryPolicy } from './segment-boundary-policy.js';

export type SegmentSourceType =
  | 'REAL_PHYSICAL_SEGMENTS'
  | 'REFERENCED_EXISTING_BYTES'
  | 'METADATA_ONLY';

export interface SegmenterOptions {
  readonly representation: MediaRepresentation;
  readonly boundaryPolicy: SegmentBoundaryPolicy;
  readonly keyframeTimestampsSeconds?: readonly number[] | undefined;
  readonly locationTemplate?: ((sequenceNumber: number) => string) | undefined;
  readonly byteRanges?: readonly ByteRange[] | undefined;
  readonly physicalSegments?: readonly (Uint8Array | ArrayBuffer)[] | undefined;
}

export interface SegmenterResult {
  readonly segments: readonly MediaSegment[];
  readonly sourceType: SegmentSourceType;
  readonly totalDurationSeconds: number;
}

export class VodSegmenter {
  /**
   * Generates deterministic MediaSegments for a certified representation.
   */
  static segment(options: SegmenterOptions): SegmenterResult {
    const {
      representation,
      boundaryPolicy,
      keyframeTimestampsSeconds,
      locationTemplate,
      byteRanges,
      physicalSegments,
    } = options;

    if (!representation) {
      throw new Error('MediaRepresentation is required for VodSegmenter');
    }

    const { assetId, representationId, version } = representation.identity;
    const totalDuration = representation.durationSeconds ?? 0;

    if (totalDuration <= 0) {
      throw new Error(
        `Cannot segment representation "${representationId}" with non-positive duration: ${totalDuration}s`,
      );
    }

    // Calculate segment boundary intervals
    const intervals = boundaryPolicy.calculateBoundaries(totalDuration, keyframeTimestampsSeconds);

    // Determine segment source type honestly
    let sourceType: SegmentSourceType = 'METADATA_ONLY';
    if (physicalSegments && physicalSegments.length === intervals.length) {
      sourceType = 'REAL_PHYSICAL_SEGMENTS';
    } else if (byteRanges && byteRanges.length === intervals.length) {
      sourceType = 'REFERENCED_EXISTING_BYTES';
    }

    const defaultLocationTemplate = (seq: number) => `${representationId}_seg_${seq}.m4s`;
    const locFn = locationTemplate ?? defaultLocationTemplate;

    const segments: MediaSegment[] = [];

    for (let i = 0; i < intervals.length; i++) {
      const interval = intervals[i];
      if (!interval) continue;

      const seq = interval.sequenceNumber;
      const canonicalKey = SegmentIdentityBuilder.buildMediaSegmentKey(
        assetId,
        representationId,
        version,
        seq,
      );

      const byteRange = byteRanges?.[i];
      const physicalData = physicalSegments?.[i];
      const byteLength = byteRange
        ? byteRange.end - byteRange.start + 1
        : physicalData
          ? physicalData.byteLength
          : undefined;

      const segment: MediaSegment = Object.freeze({
        segmentId: `seg_${seq}`,
        canonicalKey,
        assetId,
        representationId,
        representationVersion: version,
        sequenceNumber: seq,
        startTimeSeconds: interval.startTimeSeconds,
        durationSeconds: interval.durationSeconds,
        endTimeSeconds: interval.endTimeSeconds,
        byteRange: byteRange ? Object.freeze({ ...byteRange }) : undefined,
        byteLength,
        mediaType: representation.mediaType,
        container: representation.container,
        isInitializationSegment: false,
        locationUri: locFn(seq),
        certificationState: representation.certificationState,
        metadata: Object.freeze({
          isKeyframeAligned: interval.isKeyframeAligned,
          sourceType,
        }),
      });

      segments.push(segment);
    }

    return {
      segments: Object.freeze(segments),
      sourceType,
      totalDurationSeconds: totalDuration,
    };
  }
}
