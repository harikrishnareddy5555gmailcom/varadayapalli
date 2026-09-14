/**
 * Universal Media Engine (VME) - Frame Integrity Measurer (VME-2J)
 * Evaluates strict frame accounting from source demux/decode through encode, mux, and canary re-decode.
 * Invariant: unexplainedFrameDelta === 0
 */

import type { FrameIntegrityEvidence } from '../contracts/quality-evidence.js';

export interface FrameAccountingCounts {
  readonly sourceDecodedFrames: number;
  readonly explicitlyDroppedFrames?: number | undefined;
  readonly encodedFrames: number;
  readonly muxedSamples: number;
  readonly canaryReDecodedFrames?: number | undefined;
}

export class FrameIntegrityMeasurer {
  /**
   * Evaluates frame accounting and calculates unexplained frame delta.
   */
  static evaluate(counts: FrameAccountingCounts): FrameIntegrityEvidence {
    const explicitlyDropped = counts.explicitlyDroppedFrames ?? 0;
    const expectedEncoded = counts.sourceDecodedFrames - explicitlyDropped;

    // Delta between what should have been encoded and what was actually encoded
    const encodeDelta = Math.abs(expectedEncoded - counts.encodedFrames);
    // Delta between encoded frames and muxed samples
    const muxDelta = Math.abs(counts.encodedFrames - counts.muxedSamples);
    // Delta between muxed samples and canary re-decoded frames if canary executed
    const canaryDelta =
      counts.canaryReDecodedFrames !== undefined
        ? Math.abs(counts.muxedSamples - counts.canaryReDecodedFrames)
        : 0;

    const unexplainedFrameDelta = encodeDelta + muxDelta + canaryDelta;
    const isIntegrityPreserved = unexplainedFrameDelta === 0;

    return {
      sourceDecodedFrames: counts.sourceDecodedFrames,
      explicitlyDroppedFrames: explicitlyDropped,
      encodedFrames: counts.encodedFrames,
      muxedSamples: counts.muxedSamples,
      canaryReDecodedFrames: counts.canaryReDecodedFrames,
      unexplainedFrameDelta,
      isIntegrityPreserved,
    };
  }
}
