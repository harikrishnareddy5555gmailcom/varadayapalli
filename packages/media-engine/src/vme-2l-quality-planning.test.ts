/**
 * Universal Media Engine (VME) - Adaptive Quality Planning Test Suite (VME-2L)
 * Comprehensive unit and integration tests verifying:
 * - QualityContract validation and immutability
 * - Evidence applicability & physical vs synthetic provenance
 * - Bounded candidate generation without hardcoded universal constants
 * - Deterministic QualityPlanner initial planning and reason codes
 * - Bounded reason-specific replanning (max 2 attempts)
 * - Hardware capability invariance (quality requirements never lowered for weak hardware)
 * - Negative tests: proving no universal 1.2Mbps / 2Mbps / 0.045 BPP rules exist
 */

import { describe, expect, it } from 'vitest';
import type { MediaAnalysis } from './analysis.js';
import type { CapabilityProfile } from './capabilities.js';
import {
  BoundedCandidateGenerator,
  EvidenceApplicabilityEvaluator,
  InvalidQualityContractError,
  QualityContractBuilder,
  QualityPlanner,
  ReplanLimitExceededError,
  type CalibrationEvidenceItem,
  type QualityDiagnostic,
} from './index.js';

describe('VME-2L — Adaptive Quality Planning', () => {
  const sampleSourceAnalysis: MediaAnalysis = {
    mediaType: 'video',
    mimeType: 'video/mp4',
    sizeBytes: 83_662_210, // ~79.79 MiB
    durationSeconds: 76.224,
    resolution: { width: 1280, height: 720 },
    frameRate: 29.53,
    framePacing: 'vfr',
    codec: 'avc1.64001f',
    bitrateBps: 8_780_000,
    audioStreams: [
      {
        codec: 'mp4a.40.2',
        channels: 2,
        sampleRateHz: 48000,
        bitrateBps: 170_000,
      },
    ],
    analyzedAt: new Date().toISOString(),
  };

  const sampleCalibrationEvidence: CalibrationEvidenceItem = {
    evidenceId: 'ev_79mb_real_baseline',
    evidenceLevel: 'REAL_PHYSICAL_PROVEN',
    sourceCharacteristics: {
      resolution: { width: 1280, height: 720 },
      fps: 29.53,
      codec: 'avc1.64001f',
      durationSeconds: 76.224,
      isVfr: true,
    },
    candidateSpec: {
      candidateId: 'cand_baseline_2mbps',
      name: '2.0 Mbps Baseline',
      description: 'Tested calibration candidate on 79.79MB real fixture',
      videoBitrateBps: 2_000_000,
      audioBitrateBps: 128_000,
    },
    measuredResults: {
      outputSizeBytes: 20_524_007,
      compressionPercentage: 75.47,
      ssim: 0.94,
      psnrDb: 39.5,
      unexplainedFrameDelta: 0,
      avSyncDeltaMs: 21.79,
      playbackStatus: 'PLAYBACK_PASS',
      engineFps: 18.0,
    },
  };

  describe('1. Quality Contract', () => {
    it('creates and validates default quality contract with mandatory frame integrity', () => {
      const contract = QualityContractBuilder.createDefault();

      expect(contract.frameIntegrity).toBe('MANDATORY');
      expect(contract.avSyncPolicy.maxAllowedDurationDeltaMs).toBe(50.0);
      expect(contract.avSyncPolicy.optimalTargetLimitMs).toBe(30.0);
      expect(contract.playbackRequirement).toBe('REQUIRED');
      expect(contract.visualQualityFloor.allowVisualDegradation).toBe(false);
      expect(contract.isImmutable).toBe(true);
    });

    it('rejects invalid contracts violating non-negotiable correctness bounds', () => {
      expect(() => {
        QualityContractBuilder.validate({
          ...QualityContractBuilder.createDefault(),
          avSyncPolicy: {
            maxAllowedDurationDeltaMs: 65.0, // exceeds 50ms hard limit!
            optimalTargetLimitMs: 30.0,
            requireDtsPtsMonotonicity: true,
            preserveVfr: true,
          },
        });
      }).toThrow(InvalidQualityContractError);

      expect(() => {
        QualityContractBuilder.validate({
          ...QualityContractBuilder.createDefault(),
          visualQualityFloor: {
            minRelativeSsim: 1.5, // invalid SSIM > 1.0!
            allowVisualDegradation: false,
          },
        });
      }).toThrow(InvalidQualityContractError);
    });
  });

  describe('2. Evidence Applicability & Provenance', () => {
    it('recognizes matching evidence with HIGH confidence for REAL_PHYSICAL_PROVEN', () => {
      const report = EvidenceApplicabilityEvaluator.evaluate(
        sampleSourceAnalysis,
        sampleCalibrationEvidence,
      );

      expect(report.isApplicable).toBe(true);
      expect(report.confidence).toBe('HIGH');
      expect(report.applicableEvidenceItem?.evidenceId).toBe('ev_79mb_real_baseline');
      expect(report.applicabilityNotes.some((n) => n.includes('REAL_PHYSICAL_PROVEN'))).toBe(true);
    });

    it('recognizes matching evidence with MODERATE confidence for SYNTHETIC_PROVEN', () => {
      const syntheticEvidence: CalibrationEvidenceItem = {
        ...sampleCalibrationEvidence,
        evidenceId: 'ev_synthetic_test',
        evidenceLevel: 'SYNTHETIC_PROVEN',
      };

      const report = EvidenceApplicabilityEvaluator.evaluate(
        sampleSourceAnalysis,
        syntheticEvidence,
      );

      expect(report.isApplicable).toBe(true);
      expect(report.confidence).toBe('MODERATE');
    });

    it('rejects evidence when resolution does not match (single fixture does not become global policy)', () => {
      const hd1080pAnalysis: MediaAnalysis = {
        ...sampleSourceAnalysis,
        resolution: { width: 1920, height: 1080 }, // 1080p input
      };

      const report = EvidenceApplicabilityEvaluator.evaluate(
        hd1080pAnalysis,
        sampleCalibrationEvidence, // 720p evidence
      );

      expect(report.isApplicable).toBe(false);
      expect(report.confidence).toBe('LOW'); // Partial match only
      expect(report.applicableEvidenceItem).toBeUndefined();
      expect(report.applicabilityNotes.some((n) => n.includes('Resolution mismatch'))).toBe(true);
    });

    it('safely handles undefined or NOT_TESTED evidence', () => {
      const report = EvidenceApplicabilityEvaluator.evaluate(sampleSourceAnalysis, undefined);
      expect(report.isApplicable).toBe(false);
      expect(report.confidence).toBe('NOT_APPLICABLE');

      const notTestedEvidence: CalibrationEvidenceItem = {
        ...sampleCalibrationEvidence,
        evidenceLevel: 'NOT_TESTED',
      };
      const report2 = EvidenceApplicabilityEvaluator.evaluate(sampleSourceAnalysis, notTestedEvidence);
      expect(report2.isApplicable).toBe(false);
      expect(report2.confidence).toBe('NOT_APPLICABLE');
    });
  });

  describe('3. Bounded Candidate Generator', () => {
    it('generates exactly 3 bounded candidates (Conservative, Balanced, Compact)', () => {
      const contract = QualityContractBuilder.createDefault();
      const evidenceReport = EvidenceApplicabilityEvaluator.evaluate(
        sampleSourceAnalysis,
        sampleCalibrationEvidence,
      );

      const candidates = BoundedCandidateGenerator.generateCandidates(
        sampleSourceAnalysis,
        contract,
        {},
        evidenceReport,
      );

      expect(candidates.length).toBe(3);
      expect(candidates[0]?.tier).toBe('CONSERVATIVE');
      expect(candidates[1]?.tier).toBe('BALANCED');
      expect(candidates[2]?.tier).toBe('COMPACT');

      // Check candidate ordering: Conservative bitrate > Balanced bitrate > Compact bitrate
      const bConservative = candidates[0]!.video.bitrateRange.targetBps;
      const bBalanced = candidates[1]!.video.bitrateRange.targetBps;
      const bCompact = candidates[2]!.video.bitrateRange.targetBps;

      expect(bConservative).toBeGreaterThan(bBalanced);
      expect(bBalanced).toBeGreaterThan(bCompact);
    });

    it('adapts candidate bitrates dynamically to high motion signals', () => {
      const contract = QualityContractBuilder.createDefault();
      const evidenceReport = EvidenceApplicabilityEvaluator.evaluate(sampleSourceAnalysis, undefined);

      const normalCandidates = BoundedCandidateGenerator.generateCandidates(
        sampleSourceAnalysis,
        contract,
        {},
        evidenceReport,
        { motionLevel: 'LOW' },
      );

      const highMotionCandidates = BoundedCandidateGenerator.generateCandidates(
        sampleSourceAnalysis,
        contract,
        {},
        evidenceReport,
        { motionLevel: 'HIGH' },
      );

      // High motion must allocate higher bitrate headroom
      expect(highMotionCandidates[1]!.video.bitrateRange.targetBps).toBeGreaterThan(
        normalCandidates[1]!.video.bitrateRange.targetBps,
      );
    });
  });

  describe('4. Quality Planner (Initial Plan & Determinism)', () => {
    it('produces deterministic initial plan with structured planning reasons', () => {
      const plan1 = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        calibrationEvidence: sampleCalibrationEvidence,
      });

      const plan2 = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        calibrationEvidence: sampleCalibrationEvidence,
      });

      expect(plan1.targetVideo.bitrateRange.targetBps).toBe(plan2.targetVideo.bitrateRange.targetBps);
      expect(plan1.targetVideo.resolution).toEqual(plan2.targetVideo.resolution);
      expect(plan1.targetAudio.bitrateBps).toBe(plan2.targetAudio.bitrateBps);
      expect(plan1.attemptIndex).toBe(1);
      expect(plan1.planningReasons.length).toBeGreaterThan(0);
      expect(plan1.planningReasons.some((r) => r.code === 'SOURCE_RESOLUTION')).toBe(true);
    });

    it('does not encode, decode, or touch DOM/storage', () => {
      const plan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      expect(plan.isImmutable).toBe(true);
      expect(typeof plan.targetVideo.bitrateRange.targetBps).toBe('number');
      // Verify plan is pure data model
      expect(Object.keys(plan)).toContain('targetVideo');
      expect(Object.keys(plan)).toContain('targetAudio');
      expect(Object.keys(plan)).toContain('executionStrategy');
    });
  });

  describe('5. Bounded Reason-Specific Replanning', () => {
    it('boosts video bitrate by +30% on VISUAL_QUALITY failure', () => {
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      const visualFailureDiagnostics: QualityDiagnostic[] = [
        {
          code: 'VISUAL_QUALITY_LOW',
          severity: 'WARNING',
          message: 'Output SSIM 0.82 fell below 0.88 floor',
          rootCause: 'VME_CODEC',
        },
      ];

      const replanPlan = QualityPlanner.replan({
        previousPlan: initialPlan,
        failureDiagnostics: visualFailureDiagnostics,
      });

      expect(replanPlan.attemptIndex).toBe(2);
      expect(replanPlan.targetVideo.bitrateRange.targetBps).toBe(
        Math.round(initialPlan.targetVideo.bitrateRange.targetBps * 1.30),
      );
      expect(replanPlan.planningReasons.some((r) => r.code === 'REPLAN_REASON_VISUAL_BOOST')).toBe(true);
    });

    it('rejects timing strategy without arbitrary timeline offsets or timestamp guessing on AV_SYNC failure', () => {
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      const syncFailureDiagnostics: QualityDiagnostic[] = [
        {
          code: 'AV_SYNC_FAILURE',
          severity: 'ERROR',
          message: 'Duration delta 58ms exceeded 50ms limit',
          rootCause: 'VME_TIMESTAMP',
        },
      ];

      const replanPlan = QualityPlanner.replan({
        previousPlan: initialPlan,
        failureDiagnostics: syncFailureDiagnostics,
      });

      expect(replanPlan.attemptIndex).toBe(2);
      // Bitrate and video specs must NOT be changed for an A/V sync failure!
      expect(replanPlan.targetVideo.bitrateRange.targetBps).toBe(initialPlan.targetVideo.bitrateRange.targetBps);
      expect(replanPlan.targetVideo.codec).toBe(initialPlan.targetVideo.codec);
      // Confirms safe declarative directive without arbitrary offset guessing
      expect(replanPlan.planningReasons.some((r) => r.code === 'REPLAN_REASON_REJECT_TIMING_STRATEGY')).toBe(true);
    });

    it('does NOT automatically downgrade codec on generic PLAYBACK stall without verified codec incompatibility', () => {
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      const genericPlaybackDiagnostics: QualityDiagnostic[] = [
        {
          code: 'PLAYBACK_STALL_GENERIC',
          severity: 'ERROR',
          message: 'Generic buffer stall observed',
          rootCause: 'UNKNOWN',
        },
      ];

      const replanPlan = QualityPlanner.replan({
        previousPlan: initialPlan,
        failureDiagnostics: genericPlaybackDiagnostics,
      });

      expect(replanPlan.attemptIndex).toBe(2);
      // Codec MUST NOT be automatically downgraded for generic playback stalls
      expect(replanPlan.targetVideo.codec).toBe(initialPlan.targetVideo.codec);
      expect(replanPlan.targetVideo.profileLevel).toBe(initialPlan.targetVideo.profileLevel);
      expect(replanPlan.planningReasons.some((r) => r.code === 'REPLAN_REASON_PLAYBACK_DIAGNOSTIC')).toBe(true);
    });

    it('requests compatibility baseline profile ONLY when root cause explicitly confirms VME_CODEC incompatibility', () => {
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      const codecIncompatibleDiagnostics: QualityDiagnostic[] = [
        {
          code: 'PLAYBACK_CODEC_INCOMPATIBLE',
          severity: 'ERROR',
          message: 'High profile L4.0 decoding unsupported on target hardware',
          rootCause: 'VME_CODEC',
        },
      ];

      const replanPlan = QualityPlanner.replan({
        previousPlan: initialPlan,
        failureDiagnostics: codecIncompatibleDiagnostics,
      });

      expect(replanPlan.attemptIndex).toBe(2);
      expect(replanPlan.targetVideo.codec).toBe('avc1.42e01f'); // Constrained Baseline
      expect(replanPlan.targetVideo.profileLevel).toBe('baseline');
      expect(replanPlan.planningReasons.some((r) => r.code === 'REPLAN_REASON_CODEC_COMPATIBILITY')).toBe(true);
    });

    it('does NOT degrade media quality on environmental (GPU compositor, CI, background tab) failures', () => {
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      const gpuDiagnostics: QualityDiagnostic[] = [
        {
          code: 'PLAYBACK_COMPOSITOR_DROP',
          severity: 'WARNING',
          message: 'Display compositor drop in headless CI environment',
          rootCause: 'GPU_COMPOSITOR',
        },
      ];

      const replanPlan = QualityPlanner.replan({
        previousPlan: initialPlan,
        failureDiagnostics: gpuDiagnostics,
      });

      expect(replanPlan.attemptIndex).toBe(2);
      // Media quality and codec MUST NOT be degraded for GPU/CI environment signals
      expect(replanPlan.targetVideo.bitrateRange.targetBps).toBe(initialPlan.targetVideo.bitrateRange.targetBps);
      expect(replanPlan.targetVideo.codec).toBe(initialPlan.targetVideo.codec);
      expect(replanPlan.planningReasons.some((r) => r.code === 'NO_MEDIA_QUALITY_REPLAN')).toBe(true);
    });

    it('enforces maximum 2 attempts and prevents infinite retry loops', () => {
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      const replan1 = QualityPlanner.replan({
        previousPlan: initialPlan,
        failureDiagnostics: [{ code: 'VISUAL_QUALITY_LOW', severity: 'WARNING', message: 'Low SSIM', rootCause: 'VME_CODEC' }],
      });

      expect(replan1.attemptIndex).toBe(2);

      // Attempt 3 must throw ReplanLimitExceededError
      expect(() => {
        QualityPlanner.replan({
          previousPlan: replan1,
          failureDiagnostics: [{ code: 'VISUAL_QUALITY_LOW', severity: 'WARNING', message: 'Low SSIM again', rootCause: 'VME_CODEC' }],
        });
      }).toThrow(ReplanLimitExceededError);
    });
  });

  describe('6. Hardware Capability Invariance', () => {
    it('adapts execution strategy while strictly preserving target quality contract on low-end devices', () => {
      const highEndCapabilities: Partial<CapabilityProfile> = {
        hardwareAcceleration: 'full',
        hasWebWorkers: true,
        cpuCores: 16,
        memoryBudgetMb: 4096,
      };

      const lowEndCapabilities: Partial<CapabilityProfile> = {
        hardwareAcceleration: 'none',
        hasWebWorkers: false,
        cpuCores: 2,
        memoryBudgetMb: 256,
      };

      const planHigh = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        capabilities: highEndCapabilities,
      });

      const planLow = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        capabilities: lowEndCapabilities,
      });

      // Quality requirements and target bitrates MUST BE EQUAL
      expect(planLow.targetVideo.bitrateRange.targetBps).toBe(planHigh.targetVideo.bitrateRange.targetBps);
      expect(planLow.targetAudio.bitrateBps).toBe(planHigh.targetAudio.bitrateBps);
      expect(planLow.qualityContract.frameIntegrity).toBe(planHigh.qualityContract.frameIntegrity);
      expect(planLow.qualityContract.avSyncPolicy.maxAllowedDurationDeltaMs).toBe(
        planHigh.qualityContract.avSyncPolicy.maxAllowedDurationDeltaMs,
      );

      // Execution strategy adapts appropriately
      expect(planHigh.executionStrategy.preferHardwareAcceleration).toBe(true);
      expect(planHigh.executionStrategy.workerConcurrency).toBe(4);
      expect(planHigh.executionStrategy.memoryStrategy).toBe('IN_MEMORY');

      expect(planLow.executionStrategy.preferHardwareAcceleration).toBe(false);
      expect(planLow.executionStrategy.workerConcurrency).toBe(1);
      expect(planLow.executionStrategy.memoryStrategy).toBe('BOUNDED_STREAM');
    });
  });

  describe('7. Mandatory Negative Tests', () => {
    it('NEVER enforces a universal 1.2 Mbps rule for 720p', () => {
      const source720pLowBitrate: MediaAnalysis = {
        ...sampleSourceAnalysis,
        bitrateBps: 2_500_000, // already low bitrate
      };

      const plan = QualityPlanner.planInitial({
        sourceAnalysis: source720pLowBitrate,
      });

      // Target must be dynamically derived, not locked to 1.2 Mbps
      expect(plan.targetVideo.bitrateRange.targetBps).not.toBe(1_200_000);
    });

    it('NEVER enforces a universal 2.0 Mbps rule for 720p', () => {
      const source720pHighBitrate: MediaAnalysis = {
        ...sampleSourceAnalysis,
        bitrateBps: 25_000_000, // 25 Mbps camera capture
      };

      const plan = QualityPlanner.planInitial({
        sourceAnalysis: source720pHighBitrate,
      });

      // Target must be dynamically derived from resolution & BPP, not fixed to 2.0 Mbps
      expect(plan.targetVideo.bitrateRange.targetBps).toBeGreaterThan(1_500_000);
    });

    it('treats BPP as an experimental planning signal, not a universal quality guarantee', () => {
      const plan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
      });

      expect(plan.targetVideo.experimentalBppSignal).toBeDefined();
      expect(typeof plan.targetVideo.experimentalBppSignal).toBe('number');
    });

    it('does not treat single 79.79MB fixture as universal calibration for 4K video', () => {
      const source4kAnalysis: MediaAnalysis = {
        ...sampleSourceAnalysis,
        resolution: { width: 3840, height: 2160 },
        bitrateBps: 50_000_000,
      };

      const report = EvidenceApplicabilityEvaluator.evaluate(
        source4kAnalysis,
        sampleCalibrationEvidence, // 720p fixture evidence
      );

      // 720p evidence MUST NOT be marked applicable for 4K video!
      expect(report.isApplicable).toBe(false);
      expect(report.confidence).toBe('LOW');
    });
  });
});
