/**
 * Universal Media Engine (VME) - Quality-Controlled Execution Loop Test Suite (VME-2M)
 * Comprehensive unit and integration tests verifying:
 * - Execution state machine transitions and terminal state enforcement
 * - Single-attempt success immediately certifies and STOPS
 * - Bounded 2-attempt replanning (Attempt 1 fail -> Replan -> Attempt 2 pass -> CERTIFIED)
 * - Hard attempt bound (Attempt 1 fail -> Attempt 2 fail -> FAILED, NO Attempt 3)
 * - Reason-specific replanning execution (Visual boost, Timing reject without offset guessing, Frame pacing)
 * - Playback root-cause discrimination & environmental signal non-degradation
 * - Smallest-safe-output priority enforcement (correctness always beats compression)
 * - Separation of engine transcode time from certification overhead
 * - Evidence provenance preservation (REAL_PHYSICAL_PROVEN vs SYNTHETIC_PROVEN)
 */

import { describe, expect, it } from 'vitest';
import type { MediaAnalysis } from './analysis.js';
import { createMediaArtifactId, createMediaAssetId } from './id.js';
import {
  ExecutionOrchestrator,
  ExecutionStateMachine,
  InvalidStateTransitionError,
  QualityContractBuilder,
  QualityPlanner,
  type AttemptExecutionInput,
  type AttemptExecutionOutput,
  type CalibrationEvidenceItem,
} from './index.js';

describe('VME-2M — Quality-Controlled Execution Loop', () => {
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

  describe('1. Execution State Machine', () => {
    it('executes valid state transitions through full lifecycle to CERTIFIED', () => {
      const sm = new ExecutionStateMachine();
      expect(sm.getState()).toBe('CREATED');

      sm.transition('PLAN_READY');
      sm.transition('EXECUTING');
      sm.transition('OUTPUT_READY');
      sm.transition('VALIDATING');
      sm.transition('MEASURING');
      sm.transition('EVALUATING');
      sm.transition('CERTIFIED');

      expect(sm.getState()).toBe('CERTIFIED');
      expect(sm.isTerminal()).toBe(true);
      expect(sm.getHistory()).toEqual([
        'CREATED',
        'PLAN_READY',
        'EXECUTING',
        'OUTPUT_READY',
        'VALIDATING',
        'MEASURING',
        'EVALUATING',
        'CERTIFIED',
      ]);
    });

    it('rejects illegal state transitions and transitions from terminal states', () => {
      const sm = new ExecutionStateMachine();
      sm.transition('PLAN_READY');

      // Illegal skip transition: PLAN_READY directly to CERTIFIED
      expect(() => sm.transition('CERTIFIED')).toThrow(InvalidStateTransitionError);

      sm.transition('EXECUTING');
      sm.transition('OUTPUT_READY');
      sm.transition('VALIDATING');
      sm.transition('MEASURING');
      sm.transition('EVALUATING');
      sm.transition('CERTIFIED');

      // Terminal state cannot transition to EXECUTING
      expect(() => sm.transition('EXECUTING')).toThrow(InvalidStateTransitionError);
    });
  });

  describe('2. Single-Attempt Success & Immediate Stop', () => {
    it('immediately certifies and stops when Attempt 1 passes (no second attempt)', async () => {
      const contract = QualityContractBuilder.createDefault();
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        qualityContract: contract,
        calibrationEvidence: sampleCalibrationEvidence,
      });

      let invocationCount = 0;

      const mockProcessor = (input: AttemptExecutionInput): AttemptExecutionOutput => {
        invocationCount++;
        return {
          outputArtifact: {
            id: createMediaArtifactId('art_123'),
            role: 'processed',
            mimeType: 'video/mp4',
            sizeBytes: 20_524_007,
            provenance: {
              assetId: createMediaAssetId('asset_79mb'),
              createdAt: new Date().toISOString(),
              version: 1,
            },
          },
          measurementParams: {
            operationId: `op_${input.attemptIndex}`,
            evidenceLevel: 'REAL_PHYSICAL_PROVEN',
            sourceMedia: {
              name: '79_79mb_reference.mp4',
              byteSize: 83_662_210,
              durationSeconds: 76.224,
            },
            outputMedia: {
              byteSize: 20_524_007,
              durationSeconds: 76.224,
              videoCodec: input.plan.targetVideo.codec,
              audioCodec: input.plan.targetAudio.codec,
              resolution: input.plan.targetVideo.resolution,
              fps: input.plan.targetVideo.fpsPolicy.targetFps,
              bitrateBps: input.plan.targetVideo.bitrateRange.targetBps,
            },
            frameCounts: {
              sourceDecodedFrames: 2251,
              encodedFrames: 2251,
              muxedSamples: 2251,
              canaryReDecodedFrames: 2251,
            },
            timing: {
              videoTrack: { totalTicks: 6860160n, timescale: 90000 },
              audioTrack: { totalTicks: 3657728n, timescale: 48000 },
            },
            performance: {
              engineTranscodeDurationMs: 124000,
              certificationDurationMs: 3000,
            },
          },
          validationResult: {
            status: 'VALID',
            checks: [{ category: 'codec_container', passed: true }],
            validatedAt: new Date().toISOString(),
          },
        };
      };

      const result = await ExecutionOrchestrator.execute({
        initialPlan,
        processor: mockProcessor,
      });

      expect(result.status).toBe('CERTIFIED');
      expect(result.attemptCount).toBe(1);
      expect(invocationCount).toBe(1); // Verified: NO Attempt 2 occurred!
      expect(result.qualityCertificate).toBeDefined();
      expect(result.qualityCertificate?.evidenceLevel).toBe('REAL_PHYSICAL_PROVEN');
      expect(result.qualityCertificate?.frameIntegrityCheck.unexplainedDelta).toBe(0);
      expect(result.totalEngineTranscodeDurationMs).toBe(124000);
      expect(result.totalCertificationDurationMs).toBeGreaterThan(0);
    });
  });

  describe('3. Bounded 2-Attempt Replanning Loop', () => {
    it('executes Attempt 2 with +30% video bitrate boost when Attempt 1 fails visual quality floor', async () => {
      const contract = QualityContractBuilder.createDefault({
        visualQualityFloor: {
          minRelativeSsim: 0.90,
          allowVisualDegradation: false,
        },
      });

      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        qualityContract: contract,
      });

      const bitratesUsed: number[] = [];

      const mockProcessor = (input: AttemptExecutionInput): AttemptExecutionOutput => {
        bitratesUsed.push(input.plan.targetVideo.bitrateRange.targetBps);

        if (input.attemptIndex === 1) {
          // Attempt 1: Simulates low visual quality below contract floor
          return {
            measurementParams: {
              operationId: 'op_att1',
              evidenceLevel: 'REAL_PHYSICAL_PROVEN',
              sourceMedia: { name: 'source.mp4', byteSize: 83_662_210, durationSeconds: 76.224 },
              outputMedia: {
                byteSize: 15_000_000,
                durationSeconds: 76.224,
                videoCodec: input.plan.targetVideo.codec,
                audioCodec: input.plan.targetAudio.codec,
                resolution: input.plan.targetVideo.resolution,
                fps: 30,
                bitrateBps: input.plan.targetVideo.bitrateRange.targetBps,
              },
              frameCounts: { sourceDecodedFrames: 2251, encodedFrames: 2251, muxedSamples: 2251 },
              timing: {
                videoTrack: { totalTicks: 6860160n, timescale: 90000 },
                audioTrack: { totalTicks: 3657728n, timescale: 48000 },
              },
              // Inject sampled frame metrics showing low SSIM (0.82 < 0.90)
              visualSampling: {
                sourceFrames: [{ width: 2, height: 2, rgbaData: new Uint8Array([200, 200, 200, 255, 200, 200, 200, 255, 200, 200, 200, 255, 200, 200, 200, 255]), timestampUs: 100000 }],
                targetFrames: [{ width: 2, height: 2, rgbaData: new Uint8Array([100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255]), timestampUs: 100000 }],
              },
              performance: { engineTranscodeDurationMs: 100000, certificationDurationMs: 2000 },
            },
          };
        } else {
          // Attempt 2: Visual quality passes with boosted bitrate
          return {
            measurementParams: {
              operationId: 'op_att2',
              evidenceLevel: 'REAL_PHYSICAL_PROVEN',
              sourceMedia: { name: 'source.mp4', byteSize: 83_662_210, durationSeconds: 76.224 },
              outputMedia: {
                byteSize: 19_500_000,
                durationSeconds: 76.224,
                videoCodec: input.plan.targetVideo.codec,
                audioCodec: input.plan.targetAudio.codec,
                resolution: input.plan.targetVideo.resolution,
                fps: 30,
                bitrateBps: input.plan.targetVideo.bitrateRange.targetBps,
              },
              frameCounts: { sourceDecodedFrames: 2251, encodedFrames: 2251, muxedSamples: 2251 },
              timing: {
                videoTrack: { totalTicks: 6860160n, timescale: 90000 },
                audioTrack: { totalTicks: 3657728n, timescale: 48000 },
              },
              // High SSIM
              visualSampling: {
                sourceFrames: [{ width: 2, height: 2, rgbaData: new Uint8Array([200, 200, 200, 255, 200, 200, 200, 255, 200, 200, 200, 255, 200, 200, 200, 255]), timestampUs: 100000 }],
                targetFrames: [{ width: 2, height: 2, rgbaData: new Uint8Array([198, 198, 198, 255, 198, 198, 198, 255, 198, 198, 198, 255, 198, 198, 198, 255]), timestampUs: 100000 }],
              },
              performance: { engineTranscodeDurationMs: 120000, certificationDurationMs: 2500 },
            },
          };
        }
      };

      const result = await ExecutionOrchestrator.execute({
        initialPlan,
        processor: mockProcessor,
      });

      expect(result.status).toBe('CERTIFIED');
      expect(result.attemptCount).toBe(2);
      expect(bitratesUsed.length).toBe(2);
      // Verify Attempt 2 received +30% video bitrate boost from VME-2L Replan Policy
      expect(bitratesUsed[1]).toBe(Math.round(bitratesUsed[0]! * 1.30));
      expect(result.attempts[0]?.status).toBe('REPLAN_REQUESTED');
      expect(result.attempts[1]?.status).toBe('SUCCESS');
      expect(result.attempts[1]?.processingPlan.planningReasons.some((r) => r.code === 'REPLAN_REASON_VISUAL_BOOST')).toBe(true);
    });

    it('enforces hard attempt bound: Attempt 1 fail -> Attempt 2 fail -> FAILED (NO Attempt 3)', async () => {
      const contract = QualityContractBuilder.createDefault();
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        qualityContract: contract,
      });

      let invocationCount = 0;

      // Processor that continuously produces frame loss
      const failingProcessor = (input: AttemptExecutionInput): AttemptExecutionOutput => {
        invocationCount++;
        return {
          measurementParams: {
            operationId: `op_fail_${input.attemptIndex}`,
            evidenceLevel: 'SYNTHETIC_PROVEN',
            sourceMedia: { name: 'source.mp4', byteSize: 83_662_210, durationSeconds: 76.224 },
            outputMedia: {
              byteSize: 15_000_000,
              durationSeconds: 76.224,
              videoCodec: input.plan.targetVideo.codec,
              audioCodec: input.plan.targetAudio.codec,
              resolution: input.plan.targetVideo.resolution,
              fps: 30,
              bitrateBps: input.plan.targetVideo.bitrateRange.targetBps,
            },
            frameCounts: {
              sourceDecodedFrames: 100,
              encodedFrames: 92, // Frame loss!
              muxedSamples: 92,
            },
            timing: {
              videoTrack: { totalTicks: 300000n, timescale: 90000 },
              audioTrack: { totalTicks: 160000n, timescale: 48000 },
            },
            performance: { engineTranscodeDurationMs: 5000, certificationDurationMs: 200 },
          },
        };
      };

      const result = await ExecutionOrchestrator.execute({
        initialPlan,
        processor: failingProcessor,
      });

      expect(result.status).toBe('FAILED');
      expect(result.attemptCount).toBe(2);
      expect(invocationCount).toBe(2); // Hard invariant: NO Attempt 3 was run
      expect(result.failureReason).toContain('unexplained frame delta detected');
      expect(result.attempts[0]?.status).toBe('REPLAN_REQUESTED');
      expect(result.attempts[1]?.status).toBe('FAILED');
    });
  });

  describe('4. Reason-Specific Replanning Directives', () => {
    it('executes REPLAN_REASON_REJECT_TIMING_STRATEGY on A/V sync failure without modifying timestamps or bitrate', async () => {
      const contract = QualityContractBuilder.createDefault();
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        qualityContract: contract,
      });

      let planInAttempt2: any = null;

      const mockProcessor = (input: AttemptExecutionInput): AttemptExecutionOutput => {
        if (input.attemptIndex === 1) {
          return {
            measurementParams: {
              operationId: 'op_sync_fail',
              evidenceLevel: 'SYNTHETIC_PROVEN',
              sourceMedia: { name: 'source.mp4', byteSize: 83_662_210, durationSeconds: 76.224 },
              outputMedia: {
                byteSize: 20_000_000,
                durationSeconds: 76.224,
                videoCodec: input.plan.targetVideo.codec,
                audioCodec: input.plan.targetAudio.codec,
                resolution: input.plan.targetVideo.resolution,
                fps: 30,
                bitrateBps: input.plan.targetVideo.bitrateRange.targetBps,
              },
              frameCounts: { sourceDecodedFrames: 100, encodedFrames: 100, muxedSamples: 100 },
              timing: {
                videoTrack: { totalTicks: 300000n, timescale: 90000 }, // ~3.333s
                audioTrack: { totalTicks: 170000n, timescale: 48000 }, // ~3.541s (delta ~208ms > 50ms!)
              },
              performance: { engineTranscodeDurationMs: 4000, certificationDurationMs: 150 },
            },
          };
        } else {
          planInAttempt2 = input.plan;
          // Attempt 2 succeeds with synchronized timing
          return {
            measurementParams: {
              operationId: 'op_sync_pass',
              evidenceLevel: 'SYNTHETIC_PROVEN',
              sourceMedia: { name: 'source.mp4', byteSize: 83_662_210, durationSeconds: 76.224 },
              outputMedia: {
                byteSize: 20_000_000,
                durationSeconds: 76.224,
                videoCodec: input.plan.targetVideo.codec,
                audioCodec: input.plan.targetAudio.codec,
                resolution: input.plan.targetVideo.resolution,
                fps: 30,
                bitrateBps: input.plan.targetVideo.bitrateRange.targetBps,
              },
              frameCounts: { sourceDecodedFrames: 100, encodedFrames: 100, muxedSamples: 100 },
              timing: {
                videoTrack: { totalTicks: 300000n, timescale: 90000 },
                audioTrack: { totalTicks: 160000n, timescale: 48000 },
              },
              performance: { engineTranscodeDurationMs: 4000, certificationDurationMs: 150 },
            },
          };
        }
      };

      const result = await ExecutionOrchestrator.execute({
        initialPlan,
        processor: mockProcessor,
      });

      expect(result.status).toBe('CERTIFIED');
      expect(result.attemptCount).toBe(2);
      // Bitrate must NOT be changed for an A/V sync failure!
      expect(planInAttempt2.targetVideo.bitrateRange.targetBps).toBe(initialPlan.targetVideo.bitrateRange.targetBps);
      expect(planInAttempt2.planningReasons.some((r: any) => r.code === 'REPLAN_REASON_REJECT_TIMING_STRATEGY')).toBe(true);
    });
  });

  describe('5. Playback & Environmental Signal Safety', () => {
    it('does NOT degrade media quality on environmental (GPU compositor / CI / background tab) signals', async () => {
      const contract = QualityContractBuilder.createDefault();
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        qualityContract: contract,
      });

      const mockProcessor = (input: AttemptExecutionInput): AttemptExecutionOutput => {
        return {
          measurementParams: {
            operationId: 'op_gpu_env',
            evidenceLevel: 'REAL_PHYSICAL_PROVEN',
            sourceMedia: { name: 'source.mp4', byteSize: 83_662_210, durationSeconds: 76.224 },
            outputMedia: {
              byteSize: 20_524_007,
              durationSeconds: 76.224,
              videoCodec: input.plan.targetVideo.codec,
              audioCodec: input.plan.targetAudio.codec,
              resolution: input.plan.targetVideo.resolution,
              fps: 30,
              bitrateBps: input.plan.targetVideo.bitrateRange.targetBps,
            },
            frameCounts: { sourceDecodedFrames: 2251, encodedFrames: 2251, muxedSamples: 2251 },
            timing: {
              videoTrack: { totalTicks: 6860160n, timescale: 90000 },
              audioTrack: { totalTicks: 3657728n, timescale: 48000 },
            },
            playbackTelemetry: {
              metadataLoadDurationMs: 50,
              startupLatencyMs: 120,
              firstPlayableFrameLatencyMs: 140,
              presentedFrames: 2200,
              renderDroppedFrames: 51, // Display compositor drop in headless CI
              totalVideoFrames: 2251,
              stallEventsCount: 0,
              totalStallDurationMs: 0,
              maxContinuousStallMs: 0,
              seekRecoveryDurationMs: 40,
              isPlaybackProgressedCleanly: true,
              isContainerStructurallyValid: true,
              isCanaryReDecodePassed: true,
              isHeadlessEnvironment: true, // Environmental signal!
            },
            performance: { engineTranscodeDurationMs: 120000, certificationDurationMs: 3000 },
          },
        };
      };

      const result = await ExecutionOrchestrator.execute({
        initialPlan,
        processor: mockProcessor,
      });

      // Environmental display drops must NOT fail certification or trigger re-encodes
      expect(result.status).toBe('CERTIFIED');
      expect(result.attemptCount).toBe(1);
      expect(result.qualityEvidence?.playbackQuality.faultAttribution).toBe('CI_ENVIRONMENT');
      expect(result.qualityEvidence?.playbackQuality.isVmeDefect).toBe(false);
    });
  });

  describe('6. Smallest-Safe-Output Priority Enforcement', () => {
    it('prefers safe output with 0 frame delta over smaller unsafe output', async () => {
      // Invariant: Correctness (Frame Integrity & A/V sync) > Compression Efficiency
      const contract = QualityContractBuilder.createDefault();
      const initialPlan = QualityPlanner.planInitial({
        sourceAnalysis: sampleSourceAnalysis,
        qualityContract: contract,
      });

      const unsafeSmallerInput: AttemptExecutionOutput = {
        measurementParams: {
          operationId: 'op_unsafe_small',
          evidenceLevel: 'SYNTHETIC_PROVEN',
          sourceMedia: { name: 'source.mp4', byteSize: 80_000_000, durationSeconds: 60.0 },
          outputMedia: {
            byteSize: 5_000_000, // Very small (-93.75%)
            durationSeconds: 60.0,
            videoCodec: 'avc1.42e01f',
            audioCodec: 'mp4a.40.2',
            resolution: { width: 1280, height: 720 },
            fps: 30,
            bitrateBps: 600_000,
          },
          frameCounts: {
            sourceDecodedFrames: 1800,
            encodedFrames: 1750, // 50 frames lost! Unsafe!
            muxedSamples: 1750,
          },
          timing: {
            videoTrack: { totalTicks: 5400000n, timescale: 90000 },
            audioTrack: { totalTicks: 2880000n, timescale: 48000 },
          },
          performance: { engineTranscodeDurationMs: 50000, certificationDurationMs: 1000 },
        },
      };

      const safeLargerInput: AttemptExecutionOutput = {
        measurementParams: {
          operationId: 'op_safe_large',
          evidenceLevel: 'SYNTHETIC_PROVEN',
          sourceMedia: { name: 'source.mp4', byteSize: 80_000_000, durationSeconds: 60.0 },
          outputMedia: {
            byteSize: 18_000_000, // Larger (-77.5%)
            durationSeconds: 60.0,
            videoCodec: 'avc1.42e01f',
            audioCodec: 'mp4a.40.2',
            resolution: { width: 1280, height: 720 },
            fps: 30,
            bitrateBps: 2_400_000,
          },
          frameCounts: {
            sourceDecodedFrames: 1800,
            encodedFrames: 1800, // 0 frame delta! Safe!
            muxedSamples: 1800,
          },
          timing: {
            videoTrack: { totalTicks: 5400000n, timescale: 90000 },
            audioTrack: { totalTicks: 2880000n, timescale: 48000 },
          },
          performance: { engineTranscodeDurationMs: 60000, certificationDurationMs: 1200 },
        },
      };

      let currentAttempt = 0;
      const processor = (input: AttemptExecutionInput): AttemptExecutionOutput => {
        currentAttempt++;
        return input.attemptIndex === 1 ? unsafeSmallerInput : safeLargerInput;
      };

      const result = await ExecutionOrchestrator.execute({
        initialPlan,
        processor,
      });

      // Attempt 1 (5MB unsafe) failed, Attempt 2 (18MB safe) succeeded
      expect(result.status).toBe('CERTIFIED');
      expect(result.attemptCount).toBe(2);
      expect(result.attempts[0]?.status).toBe('REPLAN_REQUESTED');
      expect(result.attempts[1]?.status).toBe('SUCCESS');
      expect(result.outputArtifact?.sizeBytes ?? result.qualityEvidence?.outputIdentity.byteSize).toBe(18_000_000);
    });
  });
});
