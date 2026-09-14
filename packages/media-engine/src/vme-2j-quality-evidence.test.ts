/**
 * Universal Media Engine (VME) - Quality Measurement & Evidence Foundation Test Suite (VME-2J)
 * Comprehensive unit and integration tests covering:
 * - Deterministic frame sampling
 * - Source/output frame alignment
 * - Frame integrity accounting (zero delta invariant)
 * - A/V synchronization operational bands (30ms / 50ms)
 * - Rational timestamp arithmetic & VFR preservation
 * - Visual quality metrics (SSIM, PSNR, Sobel edge preservation, BPP)
 * - Audio quality metrics (packet accounting, clipping, peak/RMS, spectral energy)
 * - Playback telemetry & root-cause attribution
 * - Performance measurement separation
 * - Quality gateway and auditable VmeQualityCertificate generation
 */

import { describe, expect, it } from 'vitest';
import {
  AudioQualityMeasurer,
  AvSyncMeasurer,
  FrameIntegrityMeasurer,
  PlaybackTelemetryProbe,
  QualityCertificateBuilder,
  QualityGateway,
  QualityPerformanceProfiler,
  StrategicFrameSampler,
  VisualQualityMeasurer,
  type AudioPcmBuffer,
  type AudioTrackDescriptor,
  type FramePixelData,
  type QualityMeasurementParams,
  type RawPlaybackTelemetry,
} from './index.js';

describe('VME-2J — Quality Measurement & Evidence Foundation', () => {
  // Helper to create synthetic RGBA pixel buffer
  function createSyntheticFrame(
    width: number,
    height: number,
    timestampUs: number,
    fillValue = 128,
  ): FramePixelData {
    const rgbaData = new Uint8Array(width * height * 4);
    for (let i = 0; i < rgbaData.length; i += 4) {
      rgbaData[i] = fillValue; // R
      rgbaData[i + 1] = fillValue; // G
      rgbaData[i + 2] = fillValue; // B
      rgbaData[i + 3] = 255; // A
    }
    return { width, height, timestampUs, rgbaData };
  }

  describe('1. Strategic Frame Sampler & Alignment', () => {
    it('generates deterministic sampling plan covering mandatory temporal anchors', () => {
      const plan = StrategicFrameSampler.generateSamplingPlan(10.0, [2_000_000], [5_000_000], [8_000_000]);

      expect(plan.targetTimestampsUs.length).toBe(8);
      expect(plan.targetTimestampsUs[0]).toEqual({ positionType: 'FIRST_FRAME', timestampUs: 0 });
      expect(plan.targetTimestampsUs[1]).toEqual({ positionType: 'QUARTER_25', timestampUs: 2_500_000 });
      expect(plan.targetTimestampsUs[2]).toEqual({ positionType: 'MIDPOINT_50', timestampUs: 5_000_000 });
      expect(plan.targetTimestampsUs[3]).toEqual({ positionType: 'THREE_QUARTERS_75', timestampUs: 7_500_000 });
      expect(plan.targetTimestampsUs[4]?.positionType).toBe('FINAL_FRAME');
      expect(plan.targetTimestampsUs[5]).toEqual({ positionType: 'SCENE_CHANGE', timestampUs: 2_000_000 });
      expect(plan.targetTimestampsUs[6]).toEqual({ positionType: 'HIGH_MOTION', timestampUs: 5_000_000 });
      expect(plan.targetTimestampsUs[7]).toEqual({ positionType: 'DARK_NOISE', timestampUs: 8_000_000 });
    });

    it('aligns source and target frames within acceptable timestamp delta', () => {
      const plan = StrategicFrameSampler.generateSamplingPlan(4.0);

      const sourceFrames = [
        createSyntheticFrame(64, 64, 0),
        createSyntheticFrame(64, 64, 1_000_000),
        createSyntheticFrame(64, 64, 2_000_000),
        createSyntheticFrame(64, 64, 3_000_000),
        createSyntheticFrame(64, 64, 3_966_667),
      ];

      const targetFrames = [
        createSyntheticFrame(64, 64, 1_000), // ~1ms delta
        createSyntheticFrame(64, 64, 1_002_000),
        createSyntheticFrame(64, 64, 2_001_000),
        createSyntheticFrame(64, 64, 3_001_500),
        createSyntheticFrame(64, 64, 3_967_000),
      ];

      const aligned = StrategicFrameSampler.alignFramePairs(plan, sourceFrames, targetFrames, 50_000);
      expect(aligned.length).toBeGreaterThanOrEqual(4);
      expect(aligned[0]?.positionType).toBe('FIRST_FRAME');
      expect(aligned[0]?.timestampDeltaUs).toBe(1_000);
    });
  });

  describe('2. Visual Quality Measurer (SSIM, PSNR, Edge, BPP)', () => {
    it('calculates PSNR and SSIM for identical frames', () => {
      const frameA = createSyntheticFrame(32, 32, 0, 150);
      const frameB = createSyntheticFrame(32, 32, 0, 150);

      const psnr = VisualQualityMeasurer.calculatePsnr(frameA, frameB);
      const ssim = VisualQualityMeasurer.calculateSsim(frameA, frameB);
      const edge = VisualQualityMeasurer.calculateEdgePreservationRatio(frameA, frameB);

      expect(psnr).toBe(100.0); // capped max for exact match
      expect(ssim).toBeCloseTo(1.0, 4);
      expect(edge).toBeCloseTo(1.0, 2);
    });

    it('calculates PSNR and SSIM degradation on perturbed frames', () => {
      const frameA = createSyntheticFrame(32, 32, 0, 150);
      const frameB = createSyntheticFrame(32, 32, 0, 160); // slightly brighter

      const psnr = VisualQualityMeasurer.calculatePsnr(frameA, frameB);
      const ssim = VisualQualityMeasurer.calculateSsim(frameA, frameB);

      expect(psnr).toBeDefined();
      expect(psnr!).toBeLessThan(100.0);
      expect(psnr!).toBeGreaterThan(20.0);
      expect(ssim).toBeDefined();
      expect(ssim!).toBeLessThan(1.0);
      expect(ssim!).toBeGreaterThan(0.8);
    });

    it('evaluates visual quality evidence across aligned frame pairs', () => {
      const frameA = createSyntheticFrame(32, 32, 0, 120);
      const frameB = createSyntheticFrame(32, 32, 0, 122);

      const alignedPairs = [
        {
          positionType: 'FIRST_FRAME' as const,
          sourceFrame: frameA,
          targetFrame: frameB,
          timestampDeltaUs: 0,
        },
        {
          positionType: 'MIDPOINT_50' as const,
          sourceFrame: frameA,
          targetFrame: frameB,
          timestampDeltaUs: 0,
        },
      ];

      const evidence = VisualQualityMeasurer.evaluate(
        alignedPairs,
        2_000_000, // 2 Mbps
        { width: 1280, height: 720 },
        30,
      );

      expect(evidence.sampledFrames.length).toBe(2);
      expect(evidence.averageSsim).toBeDefined();
      expect(evidence.averageSsim!).toBeGreaterThan(0.9);
      expect(evidence.verdict).toBe('QUALITY_GOOD');
      expect(evidence.observedBitsPerPixel).toBe(0.07234);
    });
  });

  describe('3. Audio Quality Measurer (Packet Continuity, Clipping, Spectrum)', () => {
    it('evaluates clean audio track without clipping', () => {
      const sourceDesc: AudioTrackDescriptor = {
        packetCount: 100,
        sampleCount: 102400,
        sampleRateHz: 48000,
        channelCount: 2,
        durationSeconds: 2.133,
      };
      const targetDesc: AudioTrackDescriptor = {
        packetCount: 100,
        sampleCount: 102400,
        sampleRateHz: 48000,
        channelCount: 2,
        durationSeconds: 2.133,
      };

      // Generate sine wave PCM @ 0.5 amplitude (-6 dBFS)
      const floatSamples = new Float32Array(4800);
      for (let i = 0; i < floatSamples.length; i++) {
        floatSamples[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
      }
      const pcm: AudioPcmBuffer = { float32Samples: floatSamples, sampleRateHz: 48000, channelCount: 2 };

      const evidence = AudioQualityMeasurer.evaluate(sourceDesc, targetDesc, pcm, pcm);

      expect(evidence.integrityStatus).toBe('PASS');
      expect(evidence.clippingEventsCount).toBe(0);
      expect(evidence.peakLevelDbfs).toBeCloseTo(-6.02, 1);
      expect(evidence.fidelityVerdict).toBe('HIGH_FIDELITY');
    });

    it('detects audio clipping events when samples reach 0 dBFS', () => {
      const sourceDesc: AudioTrackDescriptor = {
        packetCount: 50,
        sampleCount: 51200,
        sampleRateHz: 48000,
        channelCount: 2,
        durationSeconds: 1.066,
      };
      const targetDesc = { ...sourceDesc };

      const floatSamples = new Float32Array(1000);
      for (let i = 0; i < floatSamples.length; i++) {
        floatSamples[i] = i % 10 === 0 ? 1.0 : 0.5; // clipping on every 10th sample
      }
      const pcm: AudioPcmBuffer = { float32Samples: floatSamples, sampleRateHz: 48000, channelCount: 2 };

      const evidence = AudioQualityMeasurer.evaluate(sourceDesc, targetDesc, pcm, pcm);

      expect(evidence.clippingEventsCount).toBe(100);
      expect(evidence.peakLevelDbfs).toBe(0.0);
      expect(evidence.fidelityVerdict).toBe('DEGRADED');
    });
  });

  describe('4. Frame Integrity Measurer (Strict Accounting & Zero Delta)', () => {
    it('confirms integrity when decoded == encoded == muxed == re-decoded', () => {
      const evidence = FrameIntegrityMeasurer.evaluate({
        sourceDecodedFrames: 2251,
        encodedFrames: 2251,
        muxedSamples: 2251,
        canaryReDecodedFrames: 2251,
      });

      expect(evidence.unexplainedFrameDelta).toBe(0);
      expect(evidence.isIntegrityPreserved).toBe(true);
    });

    it('accounts for intentional dropped frames without violating integrity', () => {
      const evidence = FrameIntegrityMeasurer.evaluate({
        sourceDecodedFrames: 60,
        explicitlyDroppedFrames: 30, // 60fps -> 30fps intentional drop
        encodedFrames: 30,
        muxedSamples: 30,
        canaryReDecodedFrames: 30,
      });

      expect(evidence.unexplainedFrameDelta).toBe(0);
      expect(evidence.isIntegrityPreserved).toBe(true);
    });

    it('flags unexplained frame delta when frames are dropped unexpectedly', () => {
      const evidence = FrameIntegrityMeasurer.evaluate({
        sourceDecodedFrames: 100,
        encodedFrames: 98, // 2 frames lost in encoder
        muxedSamples: 98,
        canaryReDecodedFrames: 98,
      });

      expect(evidence.unexplainedFrameDelta).toBe(2);
      expect(evidence.isIntegrityPreserved).toBe(false);
    });
  });

  describe('5. A/V Synchronization Measurer (50ms Standard & Rational Math)', () => {
    it('classifies delta <= 30ms as OPTIMAL band', () => {
      const videoTrack = {
        totalTicks: 900000n, // 10.000s @ 90kHz
        timescale: 90000,
        sampleDeltas: [3000, 3000, 3000],
        dtsTimestamps: [0, 3000, 6000],
        ptsTimestamps: [0, 3000, 6000],
      };
      const audioTrack = {
        totalTicks: 480960n, // 10.020s @ 48kHz (20ms delta)
        timescale: 48000,
      };

      const evidence = AvSyncMeasurer.evaluate(videoTrack, audioTrack);

      expect(evidence.durationDeltaMs).toBe(20.0);
      expect(evidence.operationalBand).toBe('OPTIMAL');
      expect(evidence.isCompliant).toBe(true);
      expect(evidence.isDtsMonotonic).toBe(true);
      expect(evidence.isPtsMonotonic).toBe(true);
    });

    it('classifies delta 30ms to 50ms as COMPLIANT band', () => {
      const videoTrack = {
        totalTicks: 900000n, // 10.000s
        timescale: 90000,
      };
      const audioTrack = {
        totalTicks: 481920n, // 10.040s (40ms delta)
        timescale: 48000,
      };

      const evidence = AvSyncMeasurer.evaluate(videoTrack, audioTrack);

      expect(evidence.durationDeltaMs).toBe(40.0);
      expect(evidence.operationalBand).toBe('COMPLIANT');
      expect(evidence.isCompliant).toBe(true);
    });

    it('classifies delta > 50ms as FAILURE band', () => {
      const videoTrack = {
        totalTicks: 900000n, // 10.000s
        timescale: 90000,
      };
      const audioTrack = {
        totalTicks: 483000n, // 10.0625s (62.5ms delta)
        timescale: 48000,
      };

      const evidence = AvSyncMeasurer.evaluate(videoTrack, audioTrack);

      expect(evidence.durationDeltaMs).toBeGreaterThan(50.0);
      expect(evidence.operationalBand).toBe('FAILURE');
      expect(evidence.isCompliant).toBe(false);
    });

    it('preserves Variable Frame Rate (VFR) timestamps', () => {
      const videoTrack = {
        totalTicks: 90000n,
        timescale: 90000,
        sampleDeltas: [3000, 6000, 1500, 4500], // naturally varying VFR deltas
      };
      const audioTrack = {
        totalTicks: 48000n,
        timescale: 48000,
      };

      const evidence = AvSyncMeasurer.evaluate(videoTrack, audioTrack);
      expect(evidence.isVfrPreserved).toBe(true);
    });
  });

  describe('6. Playback Telemetry Probe & Root Cause Attribution', () => {
    it('reports PLAYBACK_PASS with zero faults on smooth playback', () => {
      const telemetry: RawPlaybackTelemetry = {
        metadataLoadDurationMs: 12,
        startupLatencyMs: 45,
        firstPlayableFrameLatencyMs: 50,
        presentedFrames: 300,
        renderDroppedFrames: 0,
        totalVideoFrames: 300,
        stallEventsCount: 0,
        totalStallDurationMs: 0,
        maxContinuousStallMs: 0,
        seekRecoveryDurationMs: 80,
        isPlaybackProgressedCleanly: true,
        isContainerStructurallyValid: true,
        isCanaryReDecodePassed: true,
      };

      const evidence = PlaybackTelemetryProbe.evaluate(telemetry);

      expect(evidence.status).toBe('PLAYBACK_PASS');
      expect(evidence.faultAttribution).toBe('NONE');
      expect(evidence.isVmeDefect).toBe(false);
    });

    it('attributes VME container defect on structurally invalid container', () => {
      const telemetry: RawPlaybackTelemetry = {
        metadataLoadDurationMs: 50,
        startupLatencyMs: 200,
        firstPlayableFrameLatencyMs: 300,
        presentedFrames: 10,
        renderDroppedFrames: 5,
        totalVideoFrames: 300,
        stallEventsCount: 2,
        totalStallDurationMs: 500,
        maxContinuousStallMs: 400,
        seekRecoveryDurationMs: 0,
        isPlaybackProgressedCleanly: false,
        isContainerStructurallyValid: false, // container corrupted
        isCanaryReDecodePassed: false,
      };

      const evidence = PlaybackTelemetryProbe.evaluate(telemetry);

      expect(evidence.status).toBe('PLAYBACK_FAIL');
      expect(evidence.faultAttribution).toBe('VME_CONTAINER');
      expect(evidence.isVmeDefect).toBe(true);
    });

    it('attributes CI/Headless environmental limitations without falsely blaming VME', () => {
      const telemetry: RawPlaybackTelemetry = {
        metadataLoadDurationMs: 30,
        startupLatencyMs: 120,
        firstPlayableFrameLatencyMs: 150,
        presentedFrames: 280,
        renderDroppedFrames: 20, // compositor dropped 20 frames in headless CI
        totalVideoFrames: 300,
        stallEventsCount: 1,
        totalStallDurationMs: 60,
        maxContinuousStallMs: 60,
        seekRecoveryDurationMs: 90,
        isPlaybackProgressedCleanly: true,
        isContainerStructurallyValid: true, // container is valid
        isCanaryReDecodePassed: true, // canary passed
        isHeadlessEnvironment: true,
      };

      const evidence = PlaybackTelemetryProbe.evaluate(telemetry);

      expect(evidence.status).toBe('PLAYBACK_WARNING');
      expect(evidence.faultAttribution).toBe('CI_ENVIRONMENT');
      expect(evidence.isVmeDefect).toBe(false);
    });
  });

  describe('7. Performance Measurement Separation', () => {
    it('isolates engine throughput FPS from certification overhead', () => {
      const engineMs = 2000; // 2 seconds transcode
      const certMs = 1500; // 1.5 seconds SSIM & playback certification
      const frames = 60;
      const durationSeconds = 2.0;

      const performance = QualityPerformanceProfiler.evaluate(
        engineMs,
        certMs,
        frames,
        durationSeconds,
      );

      expect(performance.engineTranscodeDurationMs).toBe(2000);
      expect(performance.certificationDurationMs).toBe(1500);
      expect(performance.totalWallClockDurationMs).toBe(3500);
      // Engine throughput FPS must be 60 frames / 2.0s = 30.00 FPS (not 60 / 3.5s = 17.14 FPS)
      expect(performance.engineThroughputFps).toBe(30.0);
      expect(performance.engineRealtimeFactor).toBe(1.0);
    });
  });

  describe('8. Quality Gateway & VmeQualityCertificate Foundation', () => {
    it('gathers full quality evidence and creates an auditable certificate', () => {
      const params: QualityMeasurementParams = {
        operationId: 'op_test_12345',
        evidenceLevel: 'SYNTHETIC_PROVEN',
        sourceMedia: {
          name: 'test_synthetic.mp4',
          byteSize: 10_000_000,
          durationSeconds: 5.0,
          videoCodec: 'avc1.640028',
          audioCodec: 'mp4a.40.2',
          resolution: { width: 1280, height: 720 },
          fps: 30,
        },
        outputMedia: {
          byteSize: 2_500_000, // 75% reduction
          durationSeconds: 5.0,
          videoCodec: 'avc1.42e01f',
          audioCodec: 'mp4a.40.2',
          resolution: { width: 1280, height: 720 },
          fps: 30,
          bitrateBps: 4_000_000,
        },
        frameCounts: {
          sourceDecodedFrames: 150,
          encodedFrames: 150,
          muxedSamples: 150,
          canaryReDecodedFrames: 150,
        },
        timing: {
          videoTrack: { totalTicks: 450000n, timescale: 90000 },
          audioTrack: { totalTicks: 240000n, timescale: 48000 },
        },
        performance: {
          engineTranscodeDurationMs: 2500,
          certificationDurationMs: 400,
        },
      };

      const certificate = QualityGateway.issueCertificate(params);

      expect(certificate.version).toBe('1.0.0');
      expect(certificate.operationId).toBe('op_test_12345');
      expect(certificate.evidenceLevel).toBe('SYNTHETIC_PROVEN');
      expect(certificate.outputSummary.compressionPercentage).toBe(75.0);
      expect(certificate.frameIntegrityCheck.passed).toBe(true);
      expect(certificate.frameIntegrityCheck.unexplainedDelta).toBe(0);
      expect(certificate.avSyncCheck.passed).toBe(true);
      expect(certificate.avSyncCheck.operationalBand).toBe('OPTIMAL');
      expect(certificate.overallEvidenceStatus).toBe('CERTIFIED_EVIDENCE_GATHERED');
      expect(certificate.performanceSummary.engineThroughputFps).toBe(60.0);

      // Verify QualityCertificateBuilder direct invocation
      const evidence = QualityGateway.gatherEvidence(params);
      const directCert = QualityCertificateBuilder.createFromEvidence(evidence);
      expect(directCert.operationId).toBe('op_test_12345');
      expect(directCert.overallEvidenceStatus).toBe('CERTIFIED_EVIDENCE_GATHERED');
    });

    it('flags INTEGRITY_VIOLATION on broken frame accounting or desync', () => {
      const params: QualityMeasurementParams = {
        operationId: 'op_test_fail',
        evidenceLevel: 'SYNTHETIC_PROVEN',
        sourceMedia: {
          name: 'broken.mp4',
          byteSize: 10_000_000,
          durationSeconds: 5.0,
        },
        outputMedia: {
          byteSize: 3_000_000,
          durationSeconds: 5.0,
          videoCodec: 'avc1.42e01f',
          audioCodec: 'mp4a.40.2',
          resolution: { width: 1280, height: 720 },
          fps: 30,
          bitrateBps: 2_000_000,
        },
        frameCounts: {
          sourceDecodedFrames: 150,
          encodedFrames: 140, // 10 frames lost!
          muxedSamples: 140,
        },
        timing: {
          videoTrack: { totalTicks: 450000n, timescale: 90000 },
          audioTrack: { totalTicks: 250000n, timescale: 48000 }, // > 200ms desync!
        },
        performance: {
          engineTranscodeDurationMs: 3000,
          certificationDurationMs: 200,
        },
      };

      const certificate = QualityGateway.issueCertificate(params);

      expect(certificate.overallEvidenceStatus).toBe('INTEGRITY_VIOLATION');
      expect(certificate.frameIntegrityCheck.passed).toBe(false);
      expect(certificate.frameIntegrityCheck.unexplainedDelta).toBe(10);
      expect(certificate.avSyncCheck.passed).toBe(false);
    });
  });
});
