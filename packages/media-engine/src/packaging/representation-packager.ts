/**
 * Universal Media Engine (VME) - Representation Packager (V2.9)
 * Packages a single certified MediaRepresentation into InitializationSegment, MediaSegments, Timeline, and Index.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentTimeline } from '../streaming/segment-timeline.js';
import { SegmentIndex } from '../streaming/segment-index.js';
import type { InitializationSegment, MediaSegment } from '../streaming/segment-types.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import { InitializationBuilder, type InitSegmentSourceType } from './initialization-builder.js';
import { VodSegmenter, type SegmentSourceType, type SegmenterOptions } from './segmenter.js';
import type { SegmentBoundaryPolicy } from './segment-boundary-policy.js';

export interface PackagedRepresentationResult {
  readonly representation: MediaRepresentation;
  readonly initializationSegment: InitializationSegment;
  readonly segments: readonly MediaSegment[];
  readonly timeline: SegmentTimeline;
  readonly index: SegmentIndex;
  readonly initSourceType: InitSegmentSourceType;
  readonly segmentSourceType: SegmentSourceType;
}

export interface PackageRepresentationOptions {
  readonly representation: MediaRepresentation;
  readonly boundaryPolicy: SegmentBoundaryPolicy;
  readonly keyframeTimestampsSeconds?: readonly number[] | undefined;
  readonly locationTemplate?: ((sequenceNumber: number) => string) | undefined;
  readonly initLocationUri?: string | undefined;
  readonly byteRanges?: SegmenterOptions['byteRanges'];
  readonly physicalSegments?: SegmenterOptions['physicalSegments'];
  readonly initPhysicalBytes?: Uint8Array | ArrayBuffer | undefined;
  readonly initByteRange?: import('../streaming/segment-types.js').ByteRange | undefined;
}

export class RepresentationPackager {
  /**
   * Packages a single certified representation into an initialized, segmented, indexed stream.
   */
  static package(options: PackageRepresentationOptions): PackagedRepresentationResult {
    const { representation, boundaryPolicy } = options;

    if (!representation) {
      throw new Error('MediaRepresentation is required');
    }

    if (representation.certificationState !== 'CERTIFIED') {
      throw new Error(
        `Cannot package representation "${representation.identity.representationId}" with certificationState "${representation.certificationState}". Only CERTIFIED representations are allowed`,
      );
    }

    // 1. Build Initialization Segment
    const initResult = InitializationBuilder.build({
      representation,
      locationUri: options.initLocationUri,
      byteRange: options.initByteRange,
      physicalBytes: options.initPhysicalBytes,
    });

    // 2. Segment Media
    const segmentResult = VodSegmenter.segment({
      representation,
      boundaryPolicy,
      keyframeTimestampsSeconds: options.keyframeTimestampsSeconds,
      locationTemplate: options.locationTemplate,
      byteRanges: options.byteRanges,
      physicalSegments: options.physicalSegments,
    });

    // 3. Assemble Timeline
    const timeline = new SegmentTimeline();
    for (const seg of segmentResult.segments) {
      timeline.append(seg);
    }

    const timelineValidation = timeline.validate();
    if (!timelineValidation.isValid) {
      throw new Error(
        `Timeline validation failed for representation "${representation.identity.representationId}": ${timelineValidation.errors.join('; ')}`,
      );
    }

    timeline.freeze();

    // 4. Construct Segment Index
    const index = new SegmentIndex(timeline, initResult.segment);

    return Object.freeze({
      representation,
      initializationSegment: initResult.segment,
      segments: segmentResult.segments,
      timeline,
      index,
      initSourceType: initResult.sourceType,
      segmentSourceType: segmentResult.sourceType,
    });
  }
}
