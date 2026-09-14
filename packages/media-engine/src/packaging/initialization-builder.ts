/**
 * Universal Media Engine (VME) - Initialization Builder (V2.9)
 * Generates and validates initialization segment metadata for fragmented MP4, CMAF, and HLS/DASH VOD.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentIdentityBuilder } from '../streaming/segment-identity.js';
import type { ByteRange, InitializationSegment } from '../streaming/segment-types.js';
import type { MediaRepresentation } from '../representation/representation-types.js';

export type InitSegmentSourceType =
  | 'PHYSICALLY_GENERATED_INIT'
  | 'REFERENCE_TO_EXISTING_INIT'
  | 'METADATA_ONLY_INIT';

export interface InitBuildResult {
  readonly segment: InitializationSegment;
  readonly sourceType: InitSegmentSourceType;
  readonly physicalBytes?: Uint8Array | ArrayBuffer | undefined;
}

export interface BuildInitOptions {
  readonly representation: MediaRepresentation;
  readonly locationUri?: string | undefined;
  readonly byteRange?: ByteRange | undefined;
  readonly physicalBytes?: Uint8Array | ArrayBuffer | undefined;
}

export class InitializationBuilder {
  /**
   * Builds an InitializationSegment from a certified MediaRepresentation.
   */
  static build(options: BuildInitOptions): InitBuildResult {
    const { representation, locationUri, byteRange, physicalBytes } = options;

    if (!representation) {
      throw new Error('MediaRepresentation is required to build InitializationSegment');
    }

    const { assetId, representationId, version } = representation.identity;

    const canonicalKey = SegmentIdentityBuilder.buildInitSegmentKey(assetId, representationId, version);

    // Determine source type honestly
    let sourceType: InitSegmentSourceType = 'METADATA_ONLY_INIT';
    if (physicalBytes && physicalBytes.byteLength > 0) {
      sourceType = 'PHYSICALLY_GENERATED_INIT';
    } else if (representation.initializationSegment || locationUri) {
      sourceType = 'REFERENCE_TO_EXISTING_INIT';
    }

    const resolvedLocationUri =
      locationUri ??
      representation.initializationSegment?.locationUri ??
      (typeof representation.storage === 'object' && representation.storage && 'uri' in representation.storage
        ? `${representation.storage.uri}#init`
        : `init_${representationId}.mp4`);

    const byteLength = byteRange
      ? byteRange.end - byteRange.start + 1
      : physicalBytes
        ? physicalBytes.byteLength
        : representation.initializationSegment?.byteLength;

    const segment: InitializationSegment = Object.freeze({
      segmentId: `init_${representationId}`,
      canonicalKey,
      assetId,
      representationId,
      representationVersion: version,
      byteRange: byteRange ? Object.freeze({ ...byteRange }) : undefined,
      byteLength,
      mediaType: representation.mediaType,
      container: representation.container,
      isInitializationSegment: true,
      locationUri: resolvedLocationUri,
      checksum: representation.initializationSegment?.checksum,
      certificationState: representation.certificationState,
      metadata: Object.freeze({
        sourceType,
        codec: representation.video?.codec ?? representation.audio?.codec,
        width: representation.video?.width,
        height: representation.video?.height,
        sampleRate: representation.audio?.sampleRate,
        channels: representation.audio?.channels,
      }),
    });

    return {
      segment,
      sourceType,
      physicalBytes,
    };
  }
}
