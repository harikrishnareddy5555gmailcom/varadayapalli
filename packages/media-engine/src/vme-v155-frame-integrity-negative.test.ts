/**
 * Universal Media Engine (VME) - V1.5.5 Negative Fixture Suite
 * Category A: Frame Integrity (Loss, Duplication, Reordering, Pacing)
 */

import { describe, expect, it } from 'vitest';
import { ForensicFrameTracker, TransformationInvariant } from './backends/frame/forensic-accounting.js';
import { FrameIntegrityMeasurer } from './quality/measurement/frame-integrity-measurer.js';
import { QualityGateway } from './quality/quality-gateway.js';
import { BoundedReplanPolicy } from './quality/planning/replan-policy.js';
import { TimestampForensicsAnalyzer } from './validation/timing/timestamp-forensics.js';

describe('VME V1.5.5 Negative Fixtures: Frame Integrity', () => {
  it('TEST 1: Missing video frame (unexplained loss) is detected, classified as FRAME_INTEGRITY_VIOLATED, and denied certification', () => {
    const tracker = new ForensicFrameTracker('op-neg-loss-1');

    for (let i = 0; i < 100; i++) {
      tracker.onSourceVideoSample(i, i * 33333, i * 33333);
    }
    for (let i = 0; i < 100; i++) {
      const id = `frame-${i}`;
      tracker.onDecodedVideoFrame(id, i * 33333, i * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      if (i < 99) {
        tracker.onEncodedVideoSample(id, i * 33333);
        tracker.onMuxedVideoSample(i * 33333);
      }
    }

    const invariant = TransformationInvariant.createNoOpTranscode(100, 0);
    const report = tracker.generateReport(invariant);
    expect(report.isReconciled).toBe(false);
    expect(report.video.unexplainedLoss).toBe(1);

    const evidence = QualityGateway.gatherEvidence({
      operationId: 'op-neg-loss-1',
      evidenceLevel: 'REAL_PHYSICAL_PROVEN',
      sourceMedia: { name: 'test.mp4', byteSize: 1000000, durationSeconds: 3.33 },
      outputMedia: {
        byteSize: 500000,
        durationSeconds: 3.30,
        videoCodec: 'avc1.42e01e',
        audioCodec: 'mp4a.40.2',
        resolution: { width: 1280, height: 720 },
        fps: 30,
        bitrateBps: 1200000,
      },
      frameCounts: {
        sourceDecodedFrames: 100,
        encodedFrames: 99,
        muxedSamples: 99,
        explicitlyDroppedFrames: 0,
      },
      timing: {
        videoTrack: { totalTicks: 297000, timescale: 90000 },
        audioTrack: { totalTicks: 158400, timescale: 48000 },
      },
      performance: { engineTranscodeDurationMs: 50, certificationDurationMs: 10 },
    });

    expect(evidence.frameIntegrity.isIntegrityPreserved).toBe(false);
    expect(evidence.frameIntegrity.unexplainedFrameDelta).toBe(1);
    expect(evidence.diagnostics.some((d) => d.code === 'FRAME_INTEGRITY_VIOLATED')).toBe(true);

    const cert = QualityGateway.issueCertificate({
      operationId: 'op-neg-loss-1',
      evidenceLevel: 'REAL_PHYSICAL_PROVEN',
      sourceMedia: { name: 'test.mp4', byteSize: 1000000, durationSeconds: 3.33 },
      outputMedia: {
        byteSize: 500000,
        durationSeconds: 3.30,
        videoCodec: 'avc1.42e01e',
        audioCodec: 'mp4a.40.2',
        resolution: { width: 1280, height: 720 },
        fps: 30,
        bitrateBps: 1200000,
      },
      frameCounts: {
        sourceDecodedFrames: 100,
        encodedFrames: 99,
        muxedSamples: 99,
        explicitlyDroppedFrames: 0,
      },
      timing: {
        videoTrack: { totalTicks: 297000, timescale: 90000 },
        audioTrack: { totalTicks: 158400, timescale: 48000 },
      },
      performance: { engineTranscodeDurationMs: 50, certificationDurationMs: 10 },
    });

    expect(cert.overallEvidenceStatus).toBe('INTEGRITY_VIOLATION');
    expect(cert.frameIntegrityCheck.passed).toBe(false);
  });

  it('TEST 2: Duplicated processing frame (unexplained duplication) is detected and denied certification', () => {
    const tracker = new ForensicFrameTracker('op-neg-dup-1');

    for (let i = 0; i < 50; i++) {
      tracker.onSourceVideoSample(i, i * 33333, i * 33333);
    }
    for (let i = 0; i < 50; i++) {
      const id = `frame-${i}`;
      tracker.onDecodedVideoFrame(id, i * 33333, i * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      tracker.onEncodedVideoSample(id, i * 33333);
      tracker.onMuxedVideoSample(i * 33333);
    }
    // Rogue duplicate frame decoded with duplicate ID and duplicate PTS
    tracker.onDecodedVideoFrame('frame-0', 0, 0);

    const invariant = TransformationInvariant.createNoOpTranscode(50, 0);
    const report = tracker.generateReport(invariant);
    expect(report.isReconciled).toBe(false);
    expect(report.video.unexplainedDuplication).toBeGreaterThanOrEqual(1);

    const measurerResult = FrameIntegrityMeasurer.evaluate({
      sourceDecodedFrames: 50,
      encodedFrames: 51,
      muxedSamples: 51,
      explicitlyDroppedFrames: 0,
    });
    expect(measurerResult.isIntegrityPreserved).toBe(false);
    expect(measurerResult.unexplainedFrameDelta).toBe(1);
  });

  it('TEST 3: Legitimate repeated visual content (freeze frame) is NOT falsely classified as duplicate identity defect', () => {
    const tracker = new ForensicFrameTracker('op-neg-freeze-1');

    for (let i = 0; i < 50; i++) {
      tracker.onSourceVideoSample(i, i * 33333, i * 33333);
    }
    for (let i = 0; i < 50; i++) {
      const id = `frame-${i}`;
      tracker.onDecodedVideoFrame(id, i * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      tracker.onEncodedVideoSample(id, i * 33333);
      tracker.onMuxedVideoSample(i * 33333);
    }

    tracker.markCompleted();
    const invariant = TransformationInvariant.createNoOpTranscode(50, 0);
    const report = tracker.generateReport(invariant);
    expect(report.video.unexplainedLoss).toBe(0);
    expect(report.video.unexplainedDuplication).toBe(0);
    expect(report.isReconciled).toBe(true);
  });

  it('TEST 4: Unexplained non-B-frame presentation timestamp reversal is detected by timestamp forensics', () => {
    const samples = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 66666, dtsUs: 33333, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 33333, dtsUs: 66666, durationUs: 33333 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);
    expect(result.status).toBe('INVALID');
    expect(result.ptsRegressionCount).toBeGreaterThan(0);
  });

  it('TEST 5: Legitimate B-frame decode/presentation reordering with CTTS is preserved and validated', () => {
    const samples = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333, cttsOffsetUs: 0 },
      { sampleIndex: 1, ptsUs: 66666, dtsUs: 33333, durationUs: 33333, cttsOffsetUs: 33333 },
      { sampleIndex: 2, ptsUs: 33333, dtsUs: 66666, durationUs: 33333, cttsOffsetUs: -33333 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000, { declaredCttsVersion: 1 });
    expect(result.dtsRegressionCount).toBe(0);
  });

  it('TEST 6: Frame integrity failure triggers bounded replan with queue pacing directive', () => {
    const dummyPlan: any = {
      planId: 'plan-neg-1',
      attemptIndex: 0,
      targetVideo: { bitrateRange: { minBps: 800000, targetBps: 1000000, maxBps: 1200000 } },
      targetAudio: { bitrateBps: 128000 },
    };

    const directive = BoundedReplanPolicy.evaluateReplan(dummyPlan, [
      {
        code: 'FRAME_INTEGRITY_VIOLATED',
        severity: 'FATAL',
        message: 'Frame integrity violated: unexplained delta is 1',
        rootCause: 'VME_SAMPLE_DATA',
      },
    ]);

    expect(directive.failureCategory).toBe('FRAME_INTEGRITY_FAILURE');
    expect(directive.planningReasons.some((r) => r.code === 'REPLAN_REASON_CONTAINER_ADJUST')).toBe(true);
  });

  it('TEST 7: Intentional downsampling transformation (60fps -> 30fps) does not trigger false frame loss', () => {
    const tracker = new ForensicFrameTracker('op-neg-downsample-1');
    const sourceFrames = 60;
    const targetFrames = 30;

    for (let i = 0; i < sourceFrames; i++) {
      tracker.onSourceVideoSample(i, i * 16666, i * 16666);
    }
    for (let i = 0; i < targetFrames; i++) {
      const id = `frame-${i}`;
      tracker.onDecodedVideoFrame(id, i * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      tracker.onEncodedVideoSample(id, i * 33333);
      tracker.onMuxedVideoSample(i * 33333);
    }

    tracker.markCompleted();
    const invariant = TransformationInvariant.createFrameRateConversion(sourceFrames, targetFrames);
    const report = tracker.generateReport(invariant);
    expect(report.video.unexplainedLoss).toBe(0);
    expect(report.isReconciled).toBe(true);
  });
});
