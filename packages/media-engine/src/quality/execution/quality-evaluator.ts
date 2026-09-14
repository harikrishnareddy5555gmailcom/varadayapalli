/**
 * Universal Media Engine (VME) - Quality Evaluator (VME-2M)
 * Compares measured quality evidence and container validation against the QualityContract.
 * Enforces the non-negotiable quality hierarchy:
 * Frame Integrity > A/V Sync > Smooth Playback > Container Integrity > Visual Quality > Audio Quality > Size > Speed
 */

import type { ValidationResult } from '../../validation.js';
import type { QualityEvidence } from '../contracts/quality-evidence.js';
import type { QualityContract } from '../planning/contracts/quality-contract.js';
import type { QualityEvaluationResult } from './contracts/quality-evaluation.js';

export class QualityEvaluator {
  /**
   * Evaluates quality evidence and validation results against the configured QualityContract.
   */
  static evaluate(
    contract: QualityContract,
    evidence: QualityEvidence,
    validation?: ValidationResult | undefined,
  ): QualityEvaluationResult {
    const failures: string[] = [];
    const warnings: string[] = [];

    // 1. Frame Integrity Gate (Mandatory: Zero Unexplained Delta)
    const frameDelta = evidence.frameIntegrity.unexplainedFrameDelta;
    const isFrameIntegrityPassed = evidence.frameIntegrity.isIntegrityPreserved && frameDelta === 0;
    let frameMessage = 'Frame integrity fully verified (0 unexplained delta)';
    if (!isFrameIntegrityPassed) {
      frameMessage = `Frame integrity failure: ${frameDelta} unexplained frame delta detected`;
      failures.push(frameMessage);
    }

    // 2. A/V Synchronization Gate (Mandatory: <= maxAllowedDurationDeltaMs, default 50.0 ms)
    const maxDeltaLimit = contract.avSyncPolicy.maxAllowedDurationDeltaMs;
    const actualDelta = evidence.avSync.durationDeltaMs;
    const isAvSyncPassed = evidence.avSync.isCompliant && actualDelta <= maxDeltaLimit;
    let avSyncMessage = `A/V sync verified (${actualDelta.toFixed(1)}ms <= ${maxDeltaLimit.toFixed(1)}ms)`;
    if (!isAvSyncPassed) {
      avSyncMessage = `A/V sync failure: delta (${actualDelta.toFixed(1)}ms) exceeds limit (${maxDeltaLimit.toFixed(1)}ms)`;
      failures.push(avSyncMessage);
    } else if (evidence.avSync.operationalBand === 'COMPLIANT') {
      warnings.push(`A/V sync in compliant notice band (${actualDelta.toFixed(1)}ms)`);
    }

    // 3. Output/Container Integrity Gate
    const valStatus = validation?.status ?? 'VALID';
    const isOutputIntegrityPassed = valStatus === 'VALID' || valStatus === 'VALID_WITH_WARNINGS';
    let outputMessage = `Output container integrity: ${valStatus}`;
    if (!isOutputIntegrityPassed) {
      outputMessage = `Output container validation failed with status '${valStatus}'`;
      failures.push(outputMessage);
    }

    // 4. Visual Quality Floor Gate
    let isVisualPassed = true;
    let visualMessage = 'Visual quality verified';
    const minSsim = contract.visualQualityFloor.minRelativeSsim;
    const minPsnr = contract.visualQualityFloor.minPsnrDb;

    if (minSsim !== undefined && evidence.visualQuality.averageSsim !== undefined) {
      if (evidence.visualQuality.averageSsim < minSsim) {
        isVisualPassed = false;
        visualMessage = `Visual SSIM (${evidence.visualQuality.averageSsim.toFixed(4)}) below floor (${minSsim.toFixed(4)})`;
        failures.push(visualMessage);
      }
    }
    if (minPsnr !== undefined && evidence.visualQuality.averagePsnrDb !== undefined) {
      if (evidence.visualQuality.averagePsnrDb < minPsnr) {
        isVisualPassed = false;
        visualMessage = `Visual PSNR (${evidence.visualQuality.averagePsnrDb.toFixed(1)} dB) below floor (${minPsnr.toFixed(1)} dB)`;
        failures.push(visualMessage);
      }
    }
    if (evidence.visualQuality.verdict === 'QUALITY_DEGRADED' && !contract.visualQualityFloor.allowVisualDegradation) {
      isVisualPassed = false;
      visualMessage = 'Visual quality marked DEGRADED';
      failures.push(visualMessage);
    }

    // 5. Audio Quality Floor Gate
    let isAudioPassed = true;
    let audioMessage = 'Audio fidelity verified';
    const maxClipping = contract.audioQualityFloor.maxAllowedClippingEvents;

    if (evidence.audioQuality.clippingEventsCount > maxClipping) {
      isAudioPassed = false;
      audioMessage = `Audio clipping events (${evidence.audioQuality.clippingEventsCount}) exceeded max allowed (${maxClipping})`;
      failures.push(audioMessage);
    }
    if (contract.audioQualityFloor.requireSampleContinuity && evidence.audioQuality.integrityStatus === 'FAIL') {
      isAudioPassed = false;
      audioMessage = 'Audio sample continuity failed';
      failures.push(audioMessage);
    }

    // 6. Playback Gate
    let isPlaybackPassed = true;
    let playbackMessage = `Playback status: ${evidence.playbackQuality.status}`;
    if (contract.playbackRequirement === 'REQUIRED') {
      if (evidence.playbackQuality.isVmeDefect) {
        isPlaybackPassed = false;
        playbackMessage = `Playback defect detected: ${evidence.playbackQuality.faultAttribution}`;
        failures.push(playbackMessage);
      } else if (evidence.playbackQuality.status === 'PLAYBACK_FAIL') {
        isPlaybackPassed = false;
        playbackMessage = 'Playback smoke test failed';
        failures.push(playbackMessage);
      }
    }

    // Overall Certification Decision: All REQUIRED gates must pass
    const isCertified =
      isFrameIntegrityPassed &&
      isAvSyncPassed &&
      isOutputIntegrityPassed &&
      isVisualPassed &&
      isAudioPassed &&
      isPlaybackPassed;

    return {
      isCertified,
      frameIntegrityCheck: {
        passed: isFrameIntegrityPassed,
        unexplainedDelta: frameDelta,
        message: frameMessage,
      },
      avSyncCheck: {
        passed: isAvSyncPassed,
        durationDeltaMs: actualDelta,
        operationalBand: evidence.avSync.operationalBand,
        message: avSyncMessage,
      },
      outputIntegrityCheck: {
        passed: isOutputIntegrityPassed,
        status: valStatus,
        message: outputMessage,
      },
      visualQualityCheck: {
        passed: isVisualPassed,
        ssim: evidence.visualQuality.averageSsim,
        psnrDb: evidence.visualQuality.averagePsnrDb,
        message: visualMessage,
      },
      audioQualityCheck: {
        passed: isAudioPassed,
        clippingEvents: evidence.audioQuality.clippingEventsCount,
        integrityStatus: evidence.audioQuality.integrityStatus,
        message: audioMessage,
      },
      playbackCheck: {
        passed: isPlaybackPassed,
        status: evidence.playbackQuality.status,
        isVmeDefect: evidence.playbackQuality.isVmeDefect,
        message: playbackMessage,
      },
      gateFailures: failures,
      gateWarnings: warnings,
      evaluatedAt: new Date().toISOString(),
    };
  }
}
