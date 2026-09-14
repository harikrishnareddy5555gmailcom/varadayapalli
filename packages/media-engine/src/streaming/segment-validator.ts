/**
 * Universal Media Engine (VME) - Segment Validator (V2.8)
 * Strict, deterministic validation for streaming media segments, byte ranges, and timeline continuity.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentIdentityBuilder } from './segment-identity.js';
import type {
  ByteRange,
  InitializationSegment,
  MediaSegment,
  TimelineGap,
  TimelineOverlap,
} from './segment-types.js';

export class SegmentValidator {
  /**
   * Validates a MediaSegment model. Throws descriptive Error on validation failure.
   */
  static validateSegment(segment: MediaSegment): void {
    if (!segment) {
      throw new Error('MediaSegment is required');
    }

    if (!segment.segmentId || typeof segment.segmentId !== 'string') {
      throw new Error(`Invalid segmentId: "${segment.segmentId}"`);
    }

    if (!segment.assetId || typeof segment.assetId !== 'string') {
      throw new Error(`Invalid assetId: "${segment.assetId}" in segment ${segment.segmentId}`);
    }

    if (!segment.representationId || typeof segment.representationId !== 'string') {
      throw new Error(`Invalid representationId: "${segment.representationId}" in segment ${segment.segmentId}`);
    }

    if (!Number.isInteger(segment.representationVersion) || segment.representationVersion < 1) {
      throw new Error(`Invalid representationVersion: ${segment.representationVersion}. Must be integer >= 1`);
    }

    if (!Number.isInteger(segment.sequenceNumber) || segment.sequenceNumber < 0) {
      throw new Error(`Invalid sequenceNumber: ${segment.sequenceNumber}. Must be integer >= 0`);
    }

    // Start time, duration, end time validation
    if (!Number.isFinite(segment.startTimeSeconds) || segment.startTimeSeconds < 0) {
      throw new Error(
        `Invalid startTimeSeconds: ${segment.startTimeSeconds} in segment ${segment.segmentId}. Must be a finite number >= 0`,
      );
    }

    if (!Number.isFinite(segment.durationSeconds) || segment.durationSeconds <= 0) {
      throw new Error(
        `Invalid durationSeconds: ${segment.durationSeconds} in segment ${segment.segmentId}. Must be a finite number > 0`,
      );
    }

    if (!Number.isFinite(segment.endTimeSeconds) || segment.endTimeSeconds <= segment.startTimeSeconds) {
      throw new Error(
        `Invalid endTimeSeconds: ${segment.endTimeSeconds} (start: ${segment.startTimeSeconds}) in segment ${segment.segmentId}. End time must be > start time`,
      );
    }

    const expectedEndTime = segment.startTimeSeconds + segment.durationSeconds;
    if (Math.abs(segment.endTimeSeconds - expectedEndTime) > 0.001) {
      throw new Error(
        `Inconsistent timing: endTimeSeconds (${segment.endTimeSeconds}) does not equal startTimeSeconds + durationSeconds (${expectedEndTime}) in segment ${segment.segmentId}`,
      );
    }

    // Canonical key check
    const expectedCanonicalKey = SegmentIdentityBuilder.buildMediaSegmentKey(
      segment.assetId,
      segment.representationId,
      segment.representationVersion,
      segment.sequenceNumber,
    );
    if (segment.canonicalKey !== expectedCanonicalKey) {
      throw new Error(
        `Canonical key mismatch in segment ${segment.segmentId}: expected "${expectedCanonicalKey}", received "${segment.canonicalKey}"`,
      );
    }

    // Byte range & byte length check
    if (segment.byteRange) {
      SegmentValidator.validateByteRange(segment.byteRange);
      const computedLength = segment.byteRange.end - segment.byteRange.start + 1;
      if (segment.byteLength !== undefined && segment.byteLength !== computedLength) {
        throw new Error(
          `Byte length mismatch: byteLength is ${segment.byteLength}, but byteRange (${segment.byteRange.start}-${segment.byteRange.end}) indicates ${computedLength} bytes`,
        );
      }
    }

    if (segment.byteLength !== undefined && (!Number.isInteger(segment.byteLength) || segment.byteLength <= 0)) {
      throw new Error(`Invalid byteLength: ${segment.byteLength}. Must be integer > 0`);
    }

    if (!segment.locationUri || typeof segment.locationUri !== 'string') {
      throw new Error(`Invalid locationUri: "${segment.locationUri}" in segment ${segment.segmentId}`);
    }

    if (!['UNVALIDATED', 'VALIDATED', 'CERTIFIED', 'REJECTED'].includes(segment.certificationState)) {
      throw new Error(`Invalid certificationState: "${segment.certificationState}" in segment ${segment.segmentId}`);
    }
  }

  /**
   * Validates an InitializationSegment model.
   */
  static validateInitializationSegment(segment: InitializationSegment): void {
    if (!segment) {
      throw new Error('InitializationSegment is required');
    }

    if (!segment.isInitializationSegment) {
      throw new Error('isInitializationSegment must be true for InitializationSegment');
    }

    if (!segment.assetId || typeof segment.assetId !== 'string') {
      throw new Error(`Invalid assetId: "${segment.assetId}"`);
    }

    if (!segment.representationId || typeof segment.representationId !== 'string') {
      throw new Error(`Invalid representationId: "${segment.representationId}"`);
    }

    if (!Number.isInteger(segment.representationVersion) || segment.representationVersion < 1) {
      throw new Error(`Invalid representationVersion: ${segment.representationVersion}`);
    }

    const expectedKey = SegmentIdentityBuilder.buildInitSegmentKey(
      segment.assetId,
      segment.representationId,
      segment.representationVersion,
    );
    if (segment.canonicalKey !== expectedKey) {
      throw new Error(`Canonical key mismatch for init segment: expected "${expectedKey}", received "${segment.canonicalKey}"`);
    }

    if (segment.byteRange) {
      SegmentValidator.validateByteRange(segment.byteRange);
    }

    if (!segment.locationUri || typeof segment.locationUri !== 'string') {
      throw new Error(`Invalid locationUri: "${segment.locationUri}" in init segment`);
    }
  }

  /**
   * Validates a ByteRange. End is inclusive: start >= 0 and end >= start.
   */
  static validateByteRange(range: ByteRange): void {
    if (!range) {
      throw new Error('ByteRange is required');
    }
    if (!Number.isInteger(range.start) || range.start < 0) {
      throw new Error(`Invalid ByteRange start offset: ${range.start}. Must be an integer >= 0`);
    }
    if (!Number.isInteger(range.end) || range.end < range.start) {
      throw new Error(
        `Invalid ByteRange end offset: ${range.end} (start is ${range.start}). End must be an integer >= start (inclusive)`,
      );
    }
  }

  /**
   * Validates sequential pair continuity on a timeline.
   */
  static validatePair(
    prev: MediaSegment,
    next: MediaSegment,
    toleranceSeconds = 0.001,
  ): { readonly gap?: TimelineGap | undefined; readonly overlap?: TimelineOverlap | undefined; readonly error?: string | undefined } {
    if (prev.assetId !== next.assetId) {
      return { error: `Cross-asset segment transition: ${prev.assetId} -> ${next.assetId}` };
    }
    if (prev.representationId !== next.representationId) {
      return { error: `Cross-representation segment transition: ${prev.representationId} -> ${next.representationId}` };
    }
    if (prev.representationVersion !== next.representationVersion) {
      return { error: `Representation version mismatch: v${prev.representationVersion} -> v${next.representationVersion}` };
    }
    if (next.sequenceNumber !== prev.sequenceNumber + 1) {
      return {
        error: `Non-sequential sequence numbers: ${prev.sequenceNumber} followed by ${next.sequenceNumber}`,
      };
    }

    // Gap check: next starts after prev ends
    const timeDelta = next.startTimeSeconds - prev.endTimeSeconds;
    if (timeDelta > toleranceSeconds) {
      return {
        gap: {
          sequenceBefore: prev.sequenceNumber,
          sequenceAfter: next.sequenceNumber,
          gapStartSeconds: prev.endTimeSeconds,
          gapEndSeconds: next.startTimeSeconds,
          gapDurationSeconds: timeDelta,
        },
      };
    }

    // Overlap check: next starts before prev ends
    if (timeDelta < -toleranceSeconds) {
      const overlapDuration = -timeDelta;
      return {
        overlap: {
          sequenceBefore: prev.sequenceNumber,
          sequenceAfter: next.sequenceNumber,
          overlapStartSeconds: next.startTimeSeconds,
          overlapEndSeconds: prev.endTimeSeconds,
          overlapDurationSeconds: overlapDuration,
        },
      };
    }

    return {};
  }
}
