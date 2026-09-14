/**
 * Universal Media Engine (VME) - Segment Integrity Checker (V3.1)
 * Coordinates request and delivery integrity checks before caching or delivering segments.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaSegment } from '../streaming/segment-types.js';
import type { MediaRepresentation } from '../representation.js';
import { SegmentRequestValidator } from './validators/segment-request-validator.js';
import { DeliveryIntegrityValidator } from './validators/delivery-integrity-validator.js';

export interface CheckSegmentRequestOptions {
  readonly segment: MediaSegment;
  readonly activeRepresentation: MediaRepresentation;
  readonly expectedAssetId?: string | undefined;
  readonly expectedVersion?: number | undefined;
}

export interface CheckDeliveredDataOptions {
  readonly segment: MediaSegment;
  readonly data: ArrayBuffer | Uint8Array;
  readonly byteLength?: number | undefined;
  readonly strictChecksum?: boolean | undefined;
}

export class SegmentIntegrityChecker {
  static checkRequest(options: CheckSegmentRequestOptions): void {
    SegmentRequestValidator.validate(options);
  }

  static checkDeliveredData(options: CheckDeliveredDataOptions): void {
    DeliveryIntegrityValidator.validate(options);
  }
}
