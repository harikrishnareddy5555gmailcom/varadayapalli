/**
 * Universal Media Engine (VME) - Quality Calibration Experiment Contracts (VME-2K)
 * Standardized data models for multi-candidate quality calibration experiments.
 *
 * Primary Objective:
 * Find the smallest safe output that satisfies the configured quality contract.
 */

import type { VmeQualityCertificate } from '../../contracts/quality-certificate.js';
import type { QualityEvidence } from '../../contracts/quality-evidence.js';

export type CandidateClassification =
  | 'QUALITY_PASS'
  | 'QUALITY_WARNING'
  | 'QUALITY_FAIL'
  | 'INTEGRITY_FAIL'
  | 'PLAYBACK_FAIL'
  | 'NOT_TESTED';

export interface CandidateEncodingSpec {
  readonly candidateId: string;
  readonly name: string;
  readonly description: string;
  readonly videoBitrateBps: number;
  readonly audioBitrateBps: number;
  readonly targetResolution?: { readonly width: number; readonly height: number } | undefined;
  readonly targetFps?: number | undefined;
  readonly keyframeIntervalSeconds?: number | undefined;
  readonly audioChannels?: number | undefined;
  readonly audioSampleRate?: number | undefined;
}

export interface ExperimentCandidateResult {
  readonly candidateSpec: CandidateEncodingSpec;
  readonly outputSizeBytes: number;
  readonly durationSeconds: number;
  readonly compressionRatio: number;
  readonly compressionPercentage: number;
  readonly evidence: QualityEvidence;
  readonly certificate: VmeQualityCertificate;
  readonly classification: CandidateClassification;
  readonly classificationReasons: readonly string[];
}

export interface ComparativeMetricRow {
  readonly metricName: string;
  readonly unit: string;
  readonly sourceValue: string | number;
  readonly candidateValues: Readonly<Record<string, string | number>>;
  readonly evaluationNotes?: string | undefined;
}

export interface QualityCalibrationExperiment {
  readonly experimentId: string;
  readonly experimentName: string;
  readonly description: string;
  readonly executedAt: string;
  readonly sourceMedia: {
    readonly name: string;
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly videoCodec?: string | undefined;
    readonly audioCodec?: string | undefined;
    readonly resolution?: { readonly width: number; readonly height: number } | undefined;
    readonly fps?: number | undefined;
    readonly bitrateBps?: number | undefined;
  };
  readonly candidates: readonly ExperimentCandidateResult[];
  readonly comparativeTable: readonly ComparativeMetricRow[];
  readonly recommendedCandidateId?: string | undefined;
  readonly calibrationInsights: readonly string[];
}
