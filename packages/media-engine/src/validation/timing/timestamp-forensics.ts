/**
 * Universal Media Engine (VME) - Advanced Timestamp Forensics
 * Forensic analyzer for PTS/DTS timelines, signed CTTS composition offsets,
 * timescale conversions, timeline gaps/overlaps, and VFR preservation.
 */

import type { TransformationCategory } from '../../backends/frame/forensic-accounting.js';
import {
  TimingSignatureExtractor,
  type SampleTimingEntry,
  type TimingSignature,
} from './timing-signature.js';

export type TimelineIssueSeverity = 'VALID' | 'WARNING' | 'INVALID';

export type TimestampAnomalyType =
  | 'PTS_REGRESSION'
  | 'DTS_REGRESSION'
  | 'INVALID_DURATION'
  | 'TIMELINE_GAP'
  | 'TIMELINE_OVERLAP'
  | 'CTTS_INCONSISTENCY'
  | 'DURATION_MISMATCH'
  | 'VFR_UNINTENDED_FLATTENING';

export interface TimestampAnomaly {
  readonly type: TimestampAnomalyType;
  readonly sampleIndex: number;
  readonly timestampUs: number;
  readonly message: string;
  readonly severity: TimelineIssueSeverity;
}

export interface TimestampForensicsResult {
  readonly sourceSignature?: TimingSignature | undefined;
  readonly outputSignature: TimingSignature;
  readonly isVfrPreserved: boolean;
  readonly ptsRegressionCount: number;
  readonly dtsRegressionCount: number;
  readonly invalidDurationCount: number;
  readonly timelineGapCount: number;
  readonly timelineOverlapCount: number;
  readonly cttsInconsistencyCount: number;
  readonly timingDriftUs: number;
  readonly status: TimelineIssueSeverity;
  readonly anomalies: readonly TimestampAnomaly[];
  readonly details: readonly string[];
}

export class TimestampForensicsAnalyzer {
  /**
   * Analyzes an output timeline and compares against source timeline where applicable in O(N).
   */
  static analyze(
    outputSamples: readonly SampleTimingEntry[],
    outputTimescale: number,
    options?: {
      readonly sourceSamples?: readonly SampleTimingEntry[];
      readonly sourceTimescale?: number;
      readonly transformation?: TransformationCategory;
      readonly declaredCttsVersion?: number;
    },
  ): TimestampForensicsResult {
    const anomalies: TimestampAnomaly[] = [];
    const details: string[] = [];

    const outputSignature = TimingSignatureExtractor.extract(outputSamples, outputTimescale);
    let sourceSignature: TimingSignature | undefined;

    if (options?.sourceSamples && options?.sourceTimescale) {
      sourceSignature = TimingSignatureExtractor.extract(options.sourceSamples, options.sourceTimescale);
    }

    let ptsRegressionCount = 0;
    let dtsRegressionCount = 0;
    let invalidDurationCount = 0;
    let timelineGapCount = 0;
    let timelineOverlapCount = 0;
    let cttsInconsistencyCount = 0;

    let lastPts = -Infinity;
    let lastDts = -Infinity;

    // 1. Evaluate Output Timeline
    for (let i = 0; i < outputSamples.length; i++) {
      const sample = outputSamples[i]!;

      // A. PTS Monotonicity Check (Presentation Order)
      if (i > 0 && sample.ptsUs < lastPts) {
        ptsRegressionCount += 1;
        anomalies.push({
          type: 'PTS_REGRESSION',
          sampleIndex: i,
          timestampUs: sample.ptsUs,
          message: `Sample ${i} presentation timestamp (${sample.ptsUs}us) regressed from previous (${lastPts}us)`,
          severity: 'INVALID',
        });
      }
      lastPts = sample.ptsUs;

      // B. DTS Monotonicity Check (Decode Order if present)
      if (sample.dtsUs !== undefined) {
        if (i > 0 && sample.dtsUs < lastDts) {
          dtsRegressionCount += 1;
          anomalies.push({
            type: 'DTS_REGRESSION',
            sampleIndex: i,
            timestampUs: sample.dtsUs,
            message: `Sample ${i} decode timestamp (${sample.dtsUs}us) regressed from previous (${lastDts}us)`,
            severity: 'INVALID',
          });
        }
        lastDts = sample.dtsUs;

        // C. CTTS Consistency Check: PTS = DTS + compositionOffset (within 10us tolerance)
        if (sample.compositionOffset !== undefined) {
          const expectedPts = sample.dtsUs + sample.compositionOffset;
          const delta = Math.abs(sample.ptsUs - expectedPts);
          if (delta > 10) {
            cttsInconsistencyCount += 1;
            anomalies.push({
              type: 'CTTS_INCONSISTENCY',
              sampleIndex: i,
              timestampUs: sample.ptsUs,
              message: `Sample ${i} composition offset calculation (DTS ${sample.dtsUs}us + offset ${sample.compositionOffset}us = ${expectedPts}us) does not match PTS (${sample.ptsUs}us)`,
              severity: 'INVALID',
            });
          }
        }
      }

      // D. Sample Duration Validity
      if (sample.durationUs !== undefined && sample.durationUs <= 0) {
        invalidDurationCount += 1;
        anomalies.push({
          type: 'INVALID_DURATION',
          sampleIndex: i,
          timestampUs: sample.ptsUs,
          message: `Sample ${i} has invalid non-positive duration (${sample.durationUs}us)`,
          severity: 'INVALID',
        });
      }

      // E. Timeline Gap / Overlap Check
      if (i > 0) {
        const prev = outputSamples[i - 1]!;
        if (prev.durationUs !== undefined && prev.durationUs > 0) {
          const expectedNextPts = prev.ptsUs + prev.durationUs;
          const diff = sample.ptsUs - expectedNextPts;
          const sampleDuration = prev.durationUs > 0 ? prev.durationUs : 33333;

          // Gap threshold: > 3x sample duration and > 50ms
          if (diff > Math.max(50000, sampleDuration * 3)) {
            timelineGapCount += 1;
            anomalies.push({
              type: 'TIMELINE_GAP',
              sampleIndex: i,
              timestampUs: sample.ptsUs,
              message: `Suspicious timeline gap of ${diff}us detected between sample ${i - 1} and ${i}`,
              severity: 'WARNING',
            });
          } else if (diff < -1000) {
            timelineOverlapCount += 1;
            anomalies.push({
              type: 'TIMELINE_OVERLAP',
              sampleIndex: i,
              timestampUs: sample.ptsUs,
              message: `Suspicious timeline overlap of ${Math.abs(diff)}us detected between sample ${i - 1} and ${i}`,
              severity: 'WARNING',
            });
          }
        }
      }
    }

    // 2. VFR Preservation & Source/Output Signature Comparison
    let isVfrPreserved = true;
    let timingDriftUs = 0;

    if (sourceSignature) {
      timingDriftUs = Math.abs(Math.round((outputSignature.durationSeconds - sourceSignature.durationSeconds) * 1_000_000));
      const transformation = options?.transformation ?? 'NO_OP_TRANSCODE';

      if (transformation === 'NO_OP_TRANSCODE' || transformation === 'SPATIAL_RESCALE') {
        // Source is VFR (non-zero variance) -> output must preserve VFR structure
        if (sourceSignature.mode === 'VFR' && outputSignature.mode === 'CFR') {
          isVfrPreserved = false;
          anomalies.push({
            type: 'VFR_UNINTENDED_FLATTENING',
            sampleIndex: 0,
            timestampUs: 0,
            message: `Source media is VFR (interval variance ${sourceSignature.intervalVarianceUs2}us^2), but output was unexpectedly flattened to CFR`,
            severity: 'WARNING',
          });
        }
      }
    }

    // 3. Overall Status Determination
    const hasFatal = anomalies.some((a) => a.severity === 'INVALID');
    const hasWarning = anomalies.some((a) => a.severity === 'WARNING');

    let status: TimelineIssueSeverity = 'VALID';
    if (hasFatal) {
      status = 'INVALID';
    } else if (hasWarning) {
      status = 'WARNING';
    }

    if (ptsRegressionCount === 0) {
      details.push('PTS presentation timeline is strictly monotonic');
    }
    if (dtsRegressionCount === 0) {
      details.push('DTS decode timeline is strictly monotonic');
    }
    if (sourceSignature) {
      details.push(`Source timing mode: ${sourceSignature.mode} (${sourceSignature.nominalFps} nominal FPS, variance ${sourceSignature.intervalVarianceUs2}us^2)`);
      details.push(`Output timing mode: ${outputSignature.mode} (${outputSignature.nominalFps} nominal FPS, variance ${outputSignature.intervalVarianceUs2}us^2)`);
      details.push(`Cumulative duration drift: ${timingDriftUs}us`);
    }

    return {
      sourceSignature,
      outputSignature,
      isVfrPreserved,
      ptsRegressionCount,
      dtsRegressionCount,
      invalidDurationCount,
      timelineGapCount,
      timelineOverlapCount,
      cttsInconsistencyCount,
      timingDriftUs,
      status,
      anomalies,
      details,
    };
  }
}
