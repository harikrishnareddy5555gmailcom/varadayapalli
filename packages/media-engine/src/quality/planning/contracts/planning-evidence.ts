/**
 * Universal Media Engine (VME) - Planning Evidence Contracts (VME-2L)
 * Calibration evidence representation consumed by the quality planner.
 * Preserves the distinction between REAL_PHYSICAL_PROVEN, SYNTHETIC_PROVEN, and NOT_TESTED.
 */

import type { EvidenceLevel } from '../../contracts/quality-evidence.js';
import type { CandidateEncodingSpec } from '../../experiments/contracts/quality-experiment.js';

export interface CalibrationEvidenceSourceCharacteristics {
  readonly resolution: { readonly width: number; readonly height: number };
  readonly fps: number;
  readonly codec: string;
  readonly durationSeconds: number;
  readonly bitrateBps?: number | undefined;
  readonly isVfr?: boolean | undefined;
}

export interface CalibrationEvidenceContentCharacteristics {
  readonly motionLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
  readonly spatialComplexity?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
  readonly sceneChangesCount?: number | undefined;
}

export interface CalibrationEvidenceMeasuredResults {
  readonly outputSizeBytes: number;
  readonly compressionPercentage: number;
  readonly ssim?: number | undefined;
  readonly psnrDb?: number | undefined;
  readonly unexplainedFrameDelta: number;
  readonly avSyncDeltaMs: number;
  readonly playbackStatus: string;
  readonly engineFps: number;
}

export interface CalibrationEvidenceScope {
  readonly minResolution?: { readonly width: number; readonly height: number } | undefined;
  readonly maxResolution?: { readonly width: number; readonly height: number } | undefined;
  readonly minFps?: number | undefined;
  readonly maxFps?: number | undefined;
  readonly supportedCodecs?: readonly string[] | undefined;
}

export interface CalibrationEvidenceItem {
  readonly evidenceId: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly sourceCharacteristics: CalibrationEvidenceSourceCharacteristics;
  readonly contentCharacteristics?: CalibrationEvidenceContentCharacteristics | undefined;
  readonly candidateSpec: CandidateEncodingSpec;
  readonly measuredResults: CalibrationEvidenceMeasuredResults;
  readonly scope?: CalibrationEvidenceScope | undefined;
}

export interface EvidenceApplicabilityReport {
  readonly isApplicable: boolean;
  readonly confidence: 'HIGH' | 'MODERATE' | 'LOW' | 'NOT_APPLICABLE';
  readonly applicabilityNotes: readonly string[];
  readonly applicableEvidenceItem?: CalibrationEvidenceItem | undefined;
}
