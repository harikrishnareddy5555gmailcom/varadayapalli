/**
 * Universal Media Engine (VME) - Execution Diagnostics Classifier (VME-2M)
 * Extracts and maps quality evaluation failures into structured QualityDiagnostic models.
 */

import type { QualityDiagnostic, QualityEvidence } from '../contracts/quality-evidence.js';
import type { QualityEvaluationResult } from './contracts/quality-evaluation.js';

export class ExecutionDiagnosticsClassifier {
  /**
   * Aggregates diagnostics from quality evidence and evaluation failures.
   */
  static extractDiagnostics(
    evidence: QualityEvidence,
    evaluation: QualityEvaluationResult,
  ): readonly QualityDiagnostic[] {
    const diagnostics: QualityDiagnostic[] = [...evidence.diagnostics];

    // Check Frame Integrity
    if (!evaluation.frameIntegrityCheck.passed) {
      if (!diagnostics.some((d) => d.code === 'FRAME_INTEGRITY_VIOLATED')) {
        diagnostics.push({
          code: 'FRAME_INTEGRITY_VIOLATED',
          severity: 'FATAL',
          message: evaluation.frameIntegrityCheck.message,
          rootCause: 'VME_SAMPLE_DATA',
        });
      }
    }

    // Check A/V Sync
    if (!evaluation.avSyncCheck.passed) {
      if (!diagnostics.some((d) => d.code === 'AV_SYNC_FAILURE')) {
        diagnostics.push({
          code: 'AV_SYNC_FAILURE',
          severity: 'ERROR',
          message: evaluation.avSyncCheck.message,
          rootCause: 'VME_TIMESTAMP',
        });
      }
    }

    // Check Visual Quality
    if (!evaluation.visualQualityCheck.passed) {
      if (!diagnostics.some((d) => d.code.includes('VISUAL_QUALITY'))) {
        diagnostics.push({
          code: 'VISUAL_QUALITY_LOW',
          severity: 'WARNING',
          message: evaluation.visualQualityCheck.message,
          rootCause: 'VME_CODEC',
        });
      }
    }

    // Check Audio Quality
    if (!evaluation.audioQualityCheck.passed) {
      if (!diagnostics.some((d) => d.code.includes('AUDIO'))) {
        diagnostics.push({
          code: 'AUDIO_QUALITY_LOW',
          severity: 'WARNING',
          message: evaluation.audioQualityCheck.message,
          rootCause: 'VME_CODEC',
        });
      }
    }

    // Check Output/Container Integrity
    if (!evaluation.outputIntegrityCheck.passed) {
      if (!diagnostics.some((d) => d.code.includes('CONTAINER'))) {
        diagnostics.push({
          code: 'CONTAINER_INTEGRITY_FAILED',
          severity: 'ERROR',
          message: evaluation.outputIntegrityCheck.message,
          rootCause: 'VME_CONTAINER',
        });
      }
    }

    // Check Playback
    if (!evaluation.playbackCheck.passed) {
      if (!diagnostics.some((d) => d.code.includes('PLAYBACK'))) {
        diagnostics.push({
          code: evaluation.playbackCheck.isVmeDefect ? 'PLAYBACK_CODEC_INCOMPATIBLE' : 'PLAYBACK_STALL_GENERIC',
          severity: 'ERROR',
          message: evaluation.playbackCheck.message,
          rootCause: evaluation.playbackCheck.isVmeDefect ? 'VME_CODEC' : 'UNKNOWN',
        });
      }
    }

    return diagnostics;
  }
}
