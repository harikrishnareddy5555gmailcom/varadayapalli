/**
 * Universal Media Engine (VME) - Evidence Applicability Evaluator (VME-2L)
 * Evaluates whether calibration evidence is relevant to current source media analysis.
 * Explicitly avoids converting single-fixture evidence into universal policy.
 */

import type { MediaAnalysis } from '../../analysis.js';
import type {
  CalibrationEvidenceItem,
  EvidenceApplicabilityReport,
} from './contracts/planning-evidence.js';

export class EvidenceApplicabilityEvaluator {
  /**
   * Evaluates if a known calibration evidence item is applicable to a given source media analysis.
   */
  static evaluate(
    sourceAnalysis: MediaAnalysis,
    evidenceItem?: CalibrationEvidenceItem | undefined,
  ): EvidenceApplicabilityReport {
    if (!evidenceItem) {
      return {
        isApplicable: false,
        confidence: 'NOT_APPLICABLE',
        applicabilityNotes: ['No calibration evidence provided.'],
      };
    }

    if (evidenceItem.evidenceLevel === 'NOT_TESTED') {
      return {
        isApplicable: false,
        confidence: 'NOT_APPLICABLE',
        applicabilityNotes: ['Evidence is marked NOT_TESTED; cannot inform production planning.'],
      };
    }

    const notes: string[] = [];
    let isMatchingResolution = false;
    let isMatchingFps = false;
    let isMatchingCodec = false;

    // 1. Resolution match check
    const srcRes = sourceAnalysis.resolution ?? { width: 1280, height: 720 };
    const evRes = evidenceItem.sourceCharacteristics.resolution;

    const widthRatio = srcRes.width / Math.max(1, evRes.width);
    const heightRatio = srcRes.height / Math.max(1, evRes.height);

    // Matching within +/- 15% dimension tolerance or identical tier
    if (widthRatio >= 0.85 && widthRatio <= 1.15 && heightRatio >= 0.85 && heightRatio <= 1.15) {
      isMatchingResolution = true;
      notes.push(`Resolution matches evidence baseline (${evRes.width}x${evRes.height}).`);
    } else {
      notes.push(
        `Resolution mismatch: source (${srcRes.width}x${srcRes.height}) differs from evidence (${evRes.width}x${evRes.height}).`,
      );
    }

    // 2. Framerate match check
    const srcFps = sourceAnalysis.frameRate ?? 30;
    const evFps = evidenceItem.sourceCharacteristics.fps;
    if (Math.abs(srcFps - evFps) <= 5.0 || (sourceAnalysis.framePacing === 'vfr' && evidenceItem.sourceCharacteristics.isVfr)) {
      isMatchingFps = true;
      notes.push(`Framerate matches evidence baseline (~${evFps.toFixed(1)} FPS).`);
    } else {
      notes.push(`Framerate differs: source (${srcFps.toFixed(1)}) vs evidence (${evFps.toFixed(1)}).`);
    }

    // 3. Codec match check
    if (!sourceAnalysis.codec || sourceAnalysis.codec.toLowerCase().includes('avc') || sourceAnalysis.codec.toLowerCase().includes('h264')) {
      isMatchingCodec = true;
      notes.push('Video codec aligns with AVC/H.264 baseline.');
    } else {
      notes.push(`Source codec (${sourceAnalysis.codec}) differs from H.264 evidence.`);
    }

    const isFullyApplicable = isMatchingResolution && isMatchingFps && isMatchingCodec;

    // Confidence assignment preserving physical vs synthetic distinction
    let confidence: EvidenceApplicabilityReport['confidence'] = 'NOT_APPLICABLE';
    if (isFullyApplicable) {
      if (evidenceItem.evidenceLevel === 'REAL_PHYSICAL_PROVEN') {
        confidence = 'HIGH';
        notes.push('Applicable with HIGH confidence based on REAL_PHYSICAL_PROVEN fixture evidence.');
      } else {
        confidence = 'MODERATE';
        notes.push('Applicable with MODERATE confidence based on SYNTHETIC_PROVEN evidence.');
      }
    } else if (isMatchingResolution || isMatchingCodec) {
      confidence = 'LOW';
      notes.push('Partial match; evidence may only provide weak heuristic guidance.');
    }

    return {
      isApplicable: isFullyApplicable,
      confidence,
      applicabilityNotes: notes,
      applicableEvidenceItem: isFullyApplicable ? evidenceItem : undefined,
    };
  }
}
