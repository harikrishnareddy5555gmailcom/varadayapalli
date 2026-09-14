/**
 * Universal Media Engine (VME) - Bounded Candidate Generator (VME-2L)
 * Generates a bounded set of candidate encoding configurations derived from source analysis,
 * quality contract constraints, content signals, and applicable calibration evidence.
 *
 * Invariants:
 * - Deterministic output.
 * - Bounded candidate count (maximum 3: Conservative, Balanced, Compact).
 * - NO hardcoded universal bitrate constants (e.g. NO universal 1.2 Mbps or 2.0 Mbps for 720p).
 * - BPP is evaluated as an experimental/heuristic planning signal, NOT a universal quality guarantee.
 */

import type { MediaAnalysis } from '../../analysis.js';
import type { CapabilityProfile } from '../../capabilities.js';
import { VideoOrientationAuthority } from '../../orientation/video-orientation.js';
import type { CandidateTier, TargetAudioPlan, TargetVideoPlan } from './contracts/processing-plan.js';
import type { EvidenceApplicabilityReport } from './contracts/planning-evidence.js';
import type { QualityContract } from './contracts/quality-contract.js';
import type { PlanningReason } from './planning-reasons.js';

export interface ContentComplexitySignals {
  readonly motionLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
  readonly spatialComplexity?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
  readonly isScreenContent?: boolean | undefined;
  readonly isDarkOrNoisy?: boolean | undefined;
}

export interface CandidatePlanSpec {
  readonly tier: CandidateTier;
  readonly video: TargetVideoPlan;
  readonly audio: TargetAudioPlan;
  readonly reasons: readonly PlanningReason[];
}

export class BoundedCandidateGenerator {
  /**
   * Generates bounded candidate specifications derived from source media properties and constraints.
   */
  static generateCandidates(
    sourceAnalysis: MediaAnalysis,
    contract: QualityContract,
    _capabilities: Partial<CapabilityProfile>,
    evidenceReport: EvidenceApplicabilityReport,
    contentSignals?: ContentComplexitySignals | undefined,
  ): readonly CandidatePlanSpec[] {
    const orientation = VideoOrientationAuthority.normalize(sourceAnalysis.orientationDegrees);
    const displayDims = VideoOrientationAuthority.getDisplayDimensions(
      sourceAnalysis.resolution?.width ?? 1280,
      sourceAnalysis.resolution?.height ?? 720,
      orientation,
    );
    const width = displayDims.width;
    const height = displayDims.height;
    const fps = sourceAnalysis.frameRate ?? 30;
    const sourceBitrate = sourceAnalysis.bitrateBps ?? 8_000_000;

    // Determine target resolution based on contract policy
    let targetWidth = width;
    let targetHeight = height;
    if (contract.resolutionPolicy.mode === 'ALLOW_DOWNSCALE' && contract.resolutionPolicy.maxDimension) {
      const maxDim = contract.resolutionPolicy.maxDimension;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          targetWidth = maxDim;
          targetHeight = Math.round((height * maxDim) / width / 2) * 2; // preserve even dimensions
        } else {
          targetHeight = maxDim;
          targetWidth = Math.round((width * maxDim) / height / 2) * 2;
        }
      }
    }

    // Determine target FPS based on contract policy
    let targetFps = fps;
    if (contract.frameRatePolicy.mode === 'ALLOW_DECIMATION' && contract.frameRatePolicy.maxFps) {
      targetFps = Math.min(fps, contract.frameRatePolicy.maxFps);
    }

    // Baseline BPP heuristics (experimental planning signals)
    // Motion multiplier
    let motionMultiplier = 1.0;
    if (contentSignals?.motionLevel === 'HIGH') {
      motionMultiplier = 1.25;
    } else if (contentSignals?.motionLevel === 'LOW' || contentSignals?.isScreenContent) {
      motionMultiplier = 0.85;
    }

    // Base BPP tiers (heuristic starting estimates derived from pixels per second)
    const baseBppBalanced = 0.070 * motionMultiplier;
    const baseBppConservative = 0.100 * motionMultiplier;
    const baseBppCompact = 0.050 * motionMultiplier;

    // Calculate raw bitrates from BPP signals
    const pixelsPerSec = targetWidth * targetHeight * targetFps;
    let calcBalancedBps = Math.round(pixelsPerSec * baseBppBalanced);
    let calcConservativeBps = Math.round(pixelsPerSec * baseBppConservative);
    let calcCompactBps = Math.round(pixelsPerSec * baseBppCompact);

    // Apply evidence calibration if HIGH or MODERATE confidence evidence is applicable
    const commonReasons: PlanningReason[] = [];
    if (evidenceReport.isApplicable && evidenceReport.applicableEvidenceItem) {
      const ev = evidenceReport.applicableEvidenceItem;
      commonReasons.push({
        code: 'CALIBRATION_EVIDENCE_APPLIED',
        description: `Applicable evidence '${ev.evidenceId}' (${ev.evidenceLevel}) informed candidate baseline.`,
      });
      // Adjust balanced candidate toward proven calibration evidence
      calcBalancedBps = Math.round((calcBalancedBps + ev.candidateSpec.videoBitrateBps) / 2);
    } else {
      commonReasons.push({
        code: 'CALIBRATION_EVIDENCE_NOT_APPLICABLE',
        description: 'No matching calibration evidence; generated candidates from dynamic source heuristics.',
      });
    }

    // Ensure bitrates do not exceed source bitrate or fall below contract sanity floors
    const clampBps = (bps: number): number => {
      const minFloor = Math.round(pixelsPerSec * 0.035); // absolute minimum sanity floor
      const maxCeiling = Math.round(sourceBitrate * 0.90); // avoid exceeding source
      return Math.max(minFloor, Math.min(maxCeiling, bps));
    };

    const finalConservativeBps = clampBps(calcConservativeBps);
    const finalBalancedBps = clampBps(calcBalancedBps);
    const finalCompactBps = clampBps(calcCompactBps);

    // Audio planning
    const srcAudio = sourceAnalysis.audioStreams?.[0];
    const audioSampleRate = srcAudio?.sampleRateHz ?? 48000;
    const audioChannels = srcAudio?.channels ?? 2;
    const minAudioBitrate = contract.audioQualityFloor.minAudioBitrateBps ?? 96000;

    const audioConservative: TargetAudioPlan = {
      codec: 'mp4a.40.2',
      bitrateBps: Math.max(minAudioBitrate, 160_000),
      sampleRateHz: audioSampleRate,
      channels: audioChannels,
    };
    const audioBalanced: TargetAudioPlan = {
      codec: 'mp4a.40.2',
      bitrateBps: Math.max(minAudioBitrate, 128_000),
      sampleRateHz: audioSampleRate,
      channels: audioChannels,
    };
    const audioCompact: TargetAudioPlan = {
      codec: 'mp4a.40.2',
      bitrateBps: Math.max(minAudioBitrate, 96_000),
      sampleRateHz: audioSampleRate,
      channels: audioChannels,
    };

    // Construct 3 bounded candidate tiers
    const candidates: CandidatePlanSpec[] = [
      // 1. Conservative Tier
      {
        tier: 'CONSERVATIVE',
        video: {
          codec: 'avc1.640028', // High Profile L4.0
          bitrateRange: {
            minBps: Math.round(finalConservativeBps * 0.85),
            targetBps: finalConservativeBps,
            maxBps: Math.round(finalConservativeBps * 1.20),
          },
          resolution: { width: targetWidth, height: targetHeight },
          fpsPolicy: { mode: 'PRESERVE', targetFps },
          keyframeIntervalSeconds: 2.0,
          profileLevel: 'high',
          experimentalBppSignal: Number((finalConservativeBps / pixelsPerSec).toFixed(5)),
        },
        audio: audioConservative,
        reasons: [
          ...commonReasons,
          {
            code: 'QUALITY_CONTRACT',
            description: 'Conservative candidate prioritizing visual and acoustic fidelity headroom.',
          },
        ],
      },
      // 2. Balanced Tier
      {
        tier: 'BALANCED',
        video: {
          codec: 'avc1.42e01f', // Baseline L3.1
          bitrateRange: {
            minBps: Math.round(finalBalancedBps * 0.80),
            targetBps: finalBalancedBps,
            maxBps: Math.round(finalBalancedBps * 1.20),
          },
          resolution: { width: targetWidth, height: targetHeight },
          fpsPolicy: { mode: 'PRESERVE', targetFps },
          keyframeIntervalSeconds: 2.0,
          profileLevel: 'baseline',
          experimentalBppSignal: Number((finalBalancedBps / pixelsPerSec).toFixed(5)),
        },
        audio: audioBalanced,
        reasons: [
          ...commonReasons,
          {
            code: 'CONTENT_COMPLEXITY',
            description: 'Balanced candidate optimizing compression efficiency while satisfying quality contract.',
          },
        ],
      },
      // 3. Compact Tier
      {
        tier: 'COMPACT',
        video: {
          codec: 'avc1.42e01f',
          bitrateRange: {
            minBps: Math.round(finalCompactBps * 0.75),
            targetBps: finalCompactBps,
            maxBps: Math.round(finalCompactBps * 1.25),
          },
          resolution: { width: targetWidth, height: targetHeight },
          fpsPolicy: { mode: 'PRESERVE', targetFps },
          keyframeIntervalSeconds: 2.0,
          profileLevel: 'baseline',
          experimentalBppSignal: Number((finalCompactBps / pixelsPerSec).toFixed(5)),
        },
        audio: audioCompact,
        reasons: [
          ...commonReasons,
          {
            code: 'SOURCE_BITRATE',
            description: 'Compact candidate minimizing file size within safe contract boundaries.',
          },
        ],
      },
    ];

    return candidates;
  }
}
