/**
 * Universal Media Engine (VME) - Physical Packaging Types (V3.0)
 * Domain models and capability contracts for physical fMP4/CMAF media packaging.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { RepresentationContainer, RepresentationMediaType } from '../representation/representation-types.js';
import type { ByteRange } from '../streaming/segment-types.js';

export type PhysicalPackagingMode =
  | 'REAL_BYTES'
  | 'REFERENCED_BYTES'
  | 'METADATA_ONLY';

export type PackagingTrackMode =
  | 'VIDEO_ONLY'
  | 'AUDIO_ONLY'
  | 'MUXED_AUDIO_VIDEO';

export interface PhysicalPackagingCapability {
  readonly canReadEncodedSamples: boolean;
  readonly canGenerateInitialization: boolean;
  readonly canGenerateMediaFragments: boolean;
  readonly supportsFmp4: boolean;
  readonly supportsCmaf: boolean;
  readonly supportsVideo: boolean;
  readonly supportsAudio: boolean;
  readonly supportsMuxed: boolean;
  readonly requiresReencoding: false;
  readonly missingCapabilities: readonly string[];
  readonly evidence: string;
}

export interface EncodedMediaSample {
  readonly data: Uint8Array;
  readonly trackId: number;
  readonly dtsTicks: number;
  readonly ptsTicks: number;
  readonly durationTicks: number;
  readonly timescale: number;
  readonly isKeyframe: boolean;
  readonly sampleFlags?: number | undefined;
  readonly compositionTimeOffsetTicks?: number | undefined;
}

export interface TrackInitDescriptor {
  readonly trackId: number;
  readonly mediaType: 'video' | 'audio';
  readonly timescale: number;
  readonly codec: string;
  readonly codecDescription: Uint8Array; // Real avcC or esds/ASC byte payload from source data
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly channelCount?: number | undefined;
  readonly sampleRateHz?: number | undefined;
}

export interface TrackSampleGroup {
  readonly trackId: number;
  readonly mediaType: 'video' | 'audio';
  readonly timescale: number;
  readonly samples: readonly EncodedMediaSample[];
}

export interface PhysicalInitialization {
  readonly segmentId: string;
  readonly canonicalKey: string;
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly representationVersion: number;
  readonly payload?: Uint8Array | undefined;
  readonly byteLength: number;
  readonly mediaType: RepresentationMediaType;
  readonly container: RepresentationContainer;
  readonly timescale: number;
  readonly codec?: string | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly channelCount?: number | undefined;
  readonly sampleRateHz?: number | undefined;
  readonly trackMode?: PackagingTrackMode | undefined;
  readonly tracks?: readonly TrackInitDescriptor[] | undefined;
  readonly sourceType: PhysicalPackagingMode;
  readonly locationUri: string;
  readonly checksum?: string | undefined;
}

export interface PhysicalFragment {
  readonly segmentId: string;
  readonly canonicalKey: string;
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly representationVersion: number;
  readonly sequenceNumber: number;
  readonly startTimeSeconds: number;
  readonly durationSeconds: number;
  readonly endTimeSeconds: number;
  readonly baseMediaDecodeTimeTicks: number;
  readonly timescale: number;
  readonly payload?: Uint8Array | undefined;
  readonly byteRange?: ByteRange | undefined;
  readonly byteLength: number;
  readonly mediaType: RepresentationMediaType;
  readonly container: RepresentationContainer;
  readonly sampleCount: number;
  readonly containsKeyframe: boolean;
  readonly trackMode?: PackagingTrackMode | undefined;
  readonly trackSampleGroups?: readonly TrackSampleGroup[] | undefined;
  readonly sourceType: PhysicalPackagingMode;
  readonly locationUri: string;
  readonly checksum?: string | undefined;
}

