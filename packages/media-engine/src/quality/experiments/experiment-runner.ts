/**
 * Universal Media Engine (VME) - Quality Experiment Runner (VME-2K)
 * Orchestrates multi-candidate calibration experiments and builds comparative metrics.
 */

import {
  QualityGateway,
  type QualityMeasurementParams,
} from '../quality-gateway.js';
import type {
  CandidateClassification,
  CandidateEncodingSpec,
  ComparativeMetricRow,
  ExperimentCandidateResult,
  QualityCalibrationExperiment,
} from './contracts/quality-experiment.js';

export interface SourceMediaDescriptor {
  readonly name: string;
  readonly byteSize: number;
  readonly durationSeconds: number;
  readonly videoCodec?: string | undefined;
  readonly audioCodec?: string | undefined;
  readonly resolution?: { readonly width: number; readonly height: number } | undefined;
  readonly fps?: number | undefined;
  readonly bitrateBps?: number | undefined;
}

export interface CandidateEvaluationInput {
  readonly candidateSpec: CandidateEncodingSpec;
  readonly outputSizeBytes: number;
  readonly outputBitrateBps: number;
  readonly measurementParams: Omit<
    QualityMeasurementParams,
    'operationId' | 'sourceMedia' | 'outputMedia'
  >;
}

export class QualityExperimentRunner {
  /**
   * Executes or processes calibration evaluation across multiple candidate encoding specifications.
   */
  static runExperiment(
    experimentId: string,
    experimentName: string,
    description: string,
    sourceMedia: SourceMediaDescriptor,
    candidateInputs: readonly CandidateEvaluationInput[],
  ): QualityCalibrationExperiment {
    const candidateResults: ExperimentCandidateResult[] = [];

    for (const input of candidateInputs) {
      const spec = input.candidateSpec;
      const targetRes = spec.targetResolution ?? sourceMedia.resolution ?? { width: 1280, height: 720 };
      const targetFps = spec.targetFps ?? sourceMedia.fps ?? 30;

      const measurementParams: QualityMeasurementParams = {
        operationId: `${experimentId}_${spec.candidateId}`,
        evidenceLevel: input.measurementParams.evidenceLevel,
        sourceMedia: {
          name: sourceMedia.name,
          byteSize: sourceMedia.byteSize,
          durationSeconds: sourceMedia.durationSeconds,
          videoCodec: sourceMedia.videoCodec,
          audioCodec: sourceMedia.audioCodec,
          resolution: sourceMedia.resolution,
          fps: sourceMedia.fps,
        },
        outputMedia: {
          byteSize: input.outputSizeBytes,
          durationSeconds: sourceMedia.durationSeconds,
          videoCodec: 'avc1.42e01f',
          audioCodec: 'mp4a.40.2',
          resolution: targetRes,
          fps: targetFps,
          bitrateBps: input.outputBitrateBps,
        },
        frameCounts: input.measurementParams.frameCounts,
        timing: input.measurementParams.timing,
        visualSampling: input.measurementParams.visualSampling,
        audioAnalysis: input.measurementParams.audioAnalysis,
        playbackTelemetry: input.measurementParams.playbackTelemetry,
        performance: input.measurementParams.performance,
      };

      const evidence = QualityGateway.gatherEvidence(measurementParams);
      const certificate = QualityGateway.issueCertificate(measurementParams);

      const reasons: string[] = [];
      let classification: CandidateClassification = 'QUALITY_PASS';

      // 1. Frame integrity & container invariants (Non-negotiable)
      if (!evidence.frameIntegrity.isIntegrityPreserved) {
        classification = 'INTEGRITY_FAIL';
        reasons.push(`Frame loss detected: delta = ${evidence.frameIntegrity.unexplainedFrameDelta}`);
      } else if (!evidence.avSync.isCompliant) {
        classification = 'INTEGRITY_FAIL';
        reasons.push(`A/V sync delta (${evidence.avSync.durationDeltaMs}ms) exceeds approved 50.0ms limit`);
      } else if (evidence.playbackQuality.isVmeDefect) {
        classification = 'PLAYBACK_FAIL';
        reasons.push(`Playback defect detected: ${evidence.playbackQuality.faultAttribution}`);
      } else if (evidence.visualQuality.verdict === 'QUALITY_DEGRADED') {
        classification = 'QUALITY_FAIL';
        reasons.push(`Visual quality degraded (SSIM = ${evidence.visualQuality.averageSsim ?? 'N/A'})`);
      } else if (evidence.audioQuality.integrityStatus === 'FAIL') {
        classification = 'QUALITY_FAIL';
        reasons.push('Audio packet/sample integrity violated');
      } else if (
        evidence.visualQuality.verdict === 'QUALITY_ACCEPTABLE' ||
        evidence.avSync.operationalBand === 'COMPLIANT' ||
        evidence.audioQuality.clippingEventsCount > 0
      ) {
        classification = 'QUALITY_WARNING';
        if (evidence.visualQuality.verdict === 'QUALITY_ACCEPTABLE') {
          reasons.push('Visual quality is in acceptable/softened band');
        }
        if (evidence.avSync.operationalBand === 'COMPLIANT') {
          reasons.push(`A/V sync is in 30-50ms notice band (${evidence.avSync.durationDeltaMs}ms)`);
        }
        if (evidence.audioQuality.clippingEventsCount > 0) {
          reasons.push(`Audio clipping events detected (${evidence.audioQuality.clippingEventsCount})`);
        }
      }

      if (reasons.length === 0) {
        reasons.push('All quality, integrity, and playback gates passed optimal standards');
      }

      const compressionRatio =
        sourceMedia.byteSize > 0
          ? Number((input.outputSizeBytes / sourceMedia.byteSize).toFixed(4))
          : 1;
      const compressionPercentage = Number(((1 - compressionRatio) * 100).toFixed(2));

      candidateResults.push({
        candidateSpec: spec,
        outputSizeBytes: input.outputSizeBytes,
        durationSeconds: sourceMedia.durationSeconds,
        compressionRatio,
        compressionPercentage,
        evidence,
        certificate,
        classification,
        classificationReasons: reasons,
      });
    }

    // 2. Build Comparative Table
    const comparativeTable = this.buildComparativeTable(sourceMedia, candidateResults);

    // 3. Find smallest safe candidate with QUALITY_PASS
    let recommendedCandidateId: string | undefined = undefined;
    let smallestPassingSize = Infinity;

    for (const cand of candidateResults) {
      if (cand.classification === 'QUALITY_PASS' && cand.outputSizeBytes < smallestPassingSize) {
        smallestPassingSize = cand.outputSizeBytes;
        recommendedCandidateId = cand.candidateSpec.candidateId;
      }
    }

    // If no candidate achieved QUALITY_PASS, check QUALITY_WARNING as fallback
    if (!recommendedCandidateId) {
      for (const cand of candidateResults) {
        if (cand.classification === 'QUALITY_WARNING' && cand.outputSizeBytes < smallestPassingSize) {
          smallestPassingSize = cand.outputSizeBytes;
          recommendedCandidateId = cand.candidateSpec.candidateId;
        }
      }
    }

    const insights: string[] = [];
    if (recommendedCandidateId) {
      const best = candidateResults.find((c) => c.candidateSpec.candidateId === recommendedCandidateId)!;
      insights.push(
        `Recommended Candidate: '${best.candidateSpec.name}' (${(best.outputSizeBytes / (1024 * 1024)).toFixed(2)} MB, -${best.compressionPercentage}% reduction) preserves target quality and zero frame delta.`,
      );
    } else {
      insights.push('No candidate achieved acceptable quality without integrity/playback violations.');
    }

    return {
      experimentId,
      experimentName,
      description,
      executedAt: new Date().toISOString(),
      sourceMedia,
      candidates: candidateResults,
      comparativeTable,
      recommendedCandidateId,
      calibrationInsights: insights,
    };
  }

  private static buildComparativeTable(
    source: SourceMediaDescriptor,
    candidates: readonly ExperimentCandidateResult[],
  ): readonly ComparativeMetricRow[] {
    const rows: ComparativeMetricRow[] = [];

    // Helper to format candidate map
    const makeValues = (
      fn: (c: ExperimentCandidateResult) => string | number,
    ): Record<string, string | number> => {
      const map: Record<string, string | number> = {};
      for (const c of candidates) {
        map[c.candidateSpec.candidateId] = fn(c);
      }
      return map;
    };

    // 1. Output Size
    rows.push({
      metricName: 'File Size',
      unit: 'MB',
      sourceValue: `${(source.byteSize / (1024 * 1024)).toFixed(2)} MB`,
      candidateValues: makeValues((c) => `${(c.outputSizeBytes / (1024 * 1024)).toFixed(2)} MB`),
    });

    // 2. Compression %
    rows.push({
      metricName: 'Size Reduction',
      unit: '%',
      sourceValue: 'Baseline (0%)',
      candidateValues: makeValues((c) => `-${c.compressionPercentage.toFixed(1)}%`),
    });

    // 3. Bitrate
    rows.push({
      metricName: 'Bitrate',
      unit: 'kbps',
      sourceValue: source.bitrateBps ? `${Math.round(source.bitrateBps / 1000)} kbps` : 'Unknown',
      candidateValues: makeValues((c) => `${Math.round(c.candidateSpec.videoBitrateBps / 1000)} kbps`),
    });

    // 4. SSIM
    rows.push({
      metricName: 'Average SSIM',
      unit: 'index (0-1)',
      sourceValue: '1.0000',
      candidateValues: makeValues((c) => c.evidence.visualQuality.averageSsim?.toFixed(4) ?? 'N/A'),
    });

    // 5. PSNR
    rows.push({
      metricName: 'Average PSNR',
      unit: 'dB',
      sourceValue: 'Inf (Source)',
      candidateValues: makeValues((c) =>
        c.evidence.visualQuality.averagePsnrDb !== undefined
          ? `${c.evidence.visualQuality.averagePsnrDb.toFixed(1)} dB`
          : 'N/A',
      ),
    });

    // 6. BPP
    rows.push({
      metricName: 'Bits Per Pixel (BPP)',
      unit: 'bpp',
      sourceValue: '-',
      candidateValues: makeValues((c) => c.evidence.visualQuality.observedBitsPerPixel.toFixed(4)),
    });

    // 7. Edge Preservation
    rows.push({
      metricName: 'Edge Preservation',
      unit: 'ratio',
      sourceValue: '1.000',
      candidateValues: makeValues((c) =>
        c.evidence.visualQuality.averageEdgePreservation?.toFixed(3) ?? 'N/A',
      ),
    });

    // 8. Frame Integrity Delta
    rows.push({
      metricName: 'Unexplained Frame Delta',
      unit: 'frames',
      sourceValue: '0',
      candidateValues: makeValues((c) => c.evidence.frameIntegrity.unexplainedFrameDelta),
    });

    // 9. A/V Sync Delta
    rows.push({
      metricName: 'A/V Sync Delta',
      unit: 'ms',
      sourceValue: '0.0 ms',
      candidateValues: makeValues((c) => `${c.evidence.avSync.durationDeltaMs.toFixed(1)} ms`),
    });

    // 10. Playback Telemetry Status
    rows.push({
      metricName: 'Playback Telemetry',
      unit: 'status',
      sourceValue: 'Reference',
      candidateValues: makeValues((c) => c.evidence.playbackQuality.status),
    });

    // 11. Throughput FPS
    rows.push({
      metricName: 'Engine Throughput',
      unit: 'FPS',
      sourceValue: '-',
      candidateValues: makeValues((c) => `${c.evidence.performance.engineThroughputFps.toFixed(1)} FPS`),
    });

    // 12. Classification Verdict
    rows.push({
      metricName: 'Classification Verdict',
      unit: 'verdict',
      sourceValue: 'REFERENCE',
      candidateValues: makeValues((c) => c.classification),
    });

    return rows;
  }
}
