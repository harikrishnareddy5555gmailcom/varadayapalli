/**
 * Universal Media Engine (VME) - Segment Request (V2.8)
 * Immutable request contract for streaming segment delivery.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../../id.js';
import type { ByteRange } from '../segment-types.js';

export interface SegmentRequest {
  readonly requestId: string;
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly sequenceNumber?: number | undefined;
  readonly isInitializationSegment: boolean;
  readonly locationUri: string;
  readonly byteRange?: ByteRange | undefined;
  readonly priority?: number | undefined; // Higher number = higher priority
  readonly timeoutMs?: number | undefined;
}
