import { describe, expect, it } from 'vitest';
import {
  ForensicFrameTracker,
  TransformationInvariant,
} from './backends/frame/forensic-accounting.js';

describe('VME V1.5.1: Forensic Frame Accounting & Transformation Invariants', () => {
  it('TEST 1: No-Op Transcode preserves exact 1:1 temporal cardinality and reconciles cleanly', () => {
    const tracker = new ForensicFrameTracker('op_noop_test');
    const totalFrames = 120;
    const totalAudio = 175;

    // Simulate Demux
    for (let i = 0; i < totalFrames; i++) {
      tracker.onSourceVideoSample(i, i * 33333, i * 33333);
    }
    for (let i = 0; i < totalAudio; i++) {
      tracker.onSourceAudioSample(i, i * 21333);
    }

    // Simulate Decode, Queue, Process, Encode, Mux
    for (let i = 0; i < totalFrames; i++) {
      const id = `f_${i}`;
      tracker.onDecodedVideoFrame(id, i * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      tracker.onEncodedVideoSample(id, i * 33333);
      tracker.onMuxedVideoSample(i * 33333);
    }

    for (let i = 0; i < totalAudio; i++) {
      tracker.onDecodedAudioUnit(i * 21333);
      tracker.onProcessedAudioUnit(i * 21333);
      tracker.onEncodedAudioSample(i * 21333);
      tracker.onMuxedAudioSample(i * 21333);
    }

    tracker.markCompleted();
    const invariant = TransformationInvariant.createNoOpTranscode(totalFrames, totalAudio);
    const report = tracker.generateReport(invariant);

    expect(report.isReconciled).toBe(true);
    expect(report.reconciliationDetails.length).toBe(0);
    expect(report.transformation).toBe('NO_OP_TRANSCODE');
    expect(report.video.sourceSamples).toBe(120);
    expect(report.video.decodedFrames).toBe(120);
    expect(report.video.processedFrames).toBe(120);
    expect(report.video.encodedSamples).toBe(120);
    expect(report.video.muxedSamples).toBe(120);
    expect(report.video.unexplainedLoss).toBe(0);
    expect(report.video.unexplainedDuplication).toBe(0);
    expect(report.video.unexplainedReordering).toBe(0);
    expect(report.audio.sourceSamples).toBe(175);
    expect(report.audio.muxedSamples).toBe(175);
    expect(report.lastSuccessfulStage).toBe('COMPLETED');
    expect(report.isCompleted).toBe(true);
    expect(report.isCancelled).toBe(false);
  });

  it('TEST 2: Spatial Rescale preserves temporal frame cardinality across dimensions', () => {
    const tracker = new ForensicFrameTracker('op_rescale_test');
    const totalFrames = 60;

    for (let i = 0; i < totalFrames; i++) {
      tracker.onSourceVideoSample(i, i * 33333, i * 33333);
      const id = `f_${i}`;
      tracker.onDecodedVideoFrame(id, i * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      tracker.onEncodedVideoSample(id, i * 33333);
      tracker.onMuxedVideoSample(i * 33333);
    }

    tracker.markCompleted();
    const invariant = TransformationInvariant.createSpatialRescale(totalFrames, 0, {
      from: { width: 1920, height: 1080 },
      to: { width: 1280, height: 720 },
    });
    const report = tracker.generateReport(invariant);

    expect(report.isReconciled).toBe(true);
    expect(report.transformation).toBe('SPATIAL_RESCALE');
    expect(report.video.muxedSamples).toBe(60);
    expect(report.video.unexplainedLoss).toBe(0);
  });

  it('TEST 3: Segment Trim reconciles intentional temporal reduction without reporting corruption', () => {
    const tracker = new ForensicFrameTracker('op_trim_test');
    const sourceFrames = 100;
    const trimmedFrames = 30; // 1 second segment out of ~3.3 seconds

    // 100 source samples demuxed
    for (let i = 0; i < sourceFrames; i++) {
      tracker.onSourceVideoSample(i, i * 33333, i * 33333);
    }

    // Only 30 frames within segment decoded, processed, encoded, muxed
    for (let i = 0; i < trimmedFrames; i++) {
      const id = `f_${i}`;
      tracker.onDecodedVideoFrame(id, (i + 10) * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      tracker.onEncodedVideoSample(id, (i + 10) * 33333);
      tracker.onMuxedVideoSample((i + 10) * 33333);
    }

    tracker.markCompleted();
    const invariant = TransformationInvariant.createTrim(sourceFrames, trimmedFrames);
    const report = tracker.generateReport(invariant);

    expect(report.isReconciled).toBe(true);
    expect(report.transformation).toBe('TRIM');
    expect(report.video.sourceSamples).toBe(100);
    expect(report.video.muxedSamples).toBe(30);
    expect(report.video.unexplainedLoss).toBe(0);
  });

  it('TEST 4: Frame Rate Conversion handles legitimate 60 -> 30 FPS ratio', () => {
    const tracker = new ForensicFrameTracker('op_fps_conv_test');
    const sourceFrames = 60;
    const targetFrames = 30;

    for (let i = 0; i < sourceFrames; i++) {
      tracker.onSourceVideoSample(i, i * 16666, i * 16666);
    }

    for (let i = 0; i < targetFrames; i++) {
      const id = `f_${i}`;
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

    expect(report.isReconciled).toBe(true);
    expect(report.transformation).toBe('FRAME_RATE_CONVERSION');
    expect(report.video.sourceSamples).toBe(60);
    expect(report.video.muxedSamples).toBe(30);
  });

  it('TEST 5: Unexplained Frame Loss fails reconciliation and identifies lost frames', () => {
    const tracker = new ForensicFrameTracker('op_loss_test');
    const totalFrames = 50;

    for (let i = 0; i < totalFrames; i++) {
      tracker.onSourceVideoSample(i, i * 33333, i * 33333);
      const id = `f_${i}`;
      tracker.onDecodedVideoFrame(id, i * 33333);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);

      // Frame 42 dropped before encode
      if (i !== 42) {
        tracker.onEncodedVideoSample(id, i * 33333);
        tracker.onMuxedVideoSample(i * 33333);
      }
    }

    tracker.markCompleted();
    const invariant = TransformationInvariant.createNoOpTranscode(totalFrames);
    const report = tracker.generateReport(invariant);

    expect(report.isReconciled).toBe(false);
    expect(report.video.unexplainedLoss).toBe(1);
    expect(report.reconciliationDetails.some((d) => d.includes('lost frame'))).toBe(true);
  });

  it('TEST 6: Unexplained Duplicate Frame ID and PTS triggers duplication violation', () => {
    const tracker = new ForensicFrameTracker('op_dup_test');

    tracker.onSourceVideoSample(0, 0, 0);
    tracker.onSourceVideoSample(1, 33333, 33333);

    tracker.onDecodedVideoFrame('f_0', 0);
    // Duplicate decode of f_0 at 0us
    tracker.onDecodedVideoFrame('f_0', 0);

    tracker.markCompleted();
    const invariant = TransformationInvariant.createNoOpTranscode(2);
    const report = tracker.generateReport(invariant);

    expect(report.video.unexplainedDuplication).toBeGreaterThan(0);
    expect(report.isReconciled).toBe(false);
  });

  it('TEST 7: Unexplained DTS Non-Monotonicity records reordering violation', () => {
    const tracker = new ForensicFrameTracker('op_reorder_test');

    // DTS regresses from 66666us down to 33333us
    tracker.onSourceVideoSample(0, 0, 0);
    tracker.onSourceVideoSample(1, 66666, 66666);
    tracker.onSourceVideoSample(2, 33333, 33333);

    tracker.markCompleted();
    const invariant = TransformationInvariant.createNoOpTranscode(3);
    const report = tracker.generateReport(invariant);

    expect(report.video.unexplainedReordering).toBe(1);
    expect(report.isReconciled).toBe(false);
  });

  it('TEST 8: Cancellation records incomplete status and last successful stage', () => {
    const tracker = new ForensicFrameTracker('op_cancel_test');

    tracker.onSourceVideoSample(0, 0, 0);
    tracker.onDecodedVideoFrame('f_0', 0);
    tracker.onQueuedVideoFrame('f_0');
    tracker.onDequeuedVideoFrame('f_0');

    // Abort signaled
    tracker.onCancelled('FRAME_DEQUEUE');
    const invariant = TransformationInvariant.createNoOpTranscode(10);
    const report = tracker.generateReport(invariant);

    expect(report.isCancelled).toBe(true);
    expect(report.isCompleted).toBe(false);
    expect(report.isReconciled).toBe(false);
    expect(report.lastSuccessfulStage).toBe('FRAME_DEQUEUE');
  });

  it('TEST 9: Error recording identifies last successful failure boundary', () => {
    const tracker = new ForensicFrameTracker('op_error_test');

    tracker.onSourceVideoSample(0, 0, 0);
    tracker.onDecodedVideoFrame('f_0', 0);
    tracker.onError('VIDEO_DECODE', new Error('Hardware decode exception'));

    const invariant = TransformationInvariant.createNoOpTranscode(10);
    const report = tracker.generateReport(invariant);

    expect(report.isCompleted).toBe(false);
    expect(report.isReconciled).toBe(false);
    expect(report.lastSuccessfulStage).toBe('VIDEO_DECODE');
  });

  it('TEST 10: Repeated identical visual content is NOT flagged as duplicate if frame IDs & PTS are distinct', () => {
    const tracker = new ForensicFrameTracker('op_slide_freeze_test');
    const totalFrames = 30;

    // Simulate slide presentation where visual pixels are identical, but timestamps & IDs advance monotonically
    for (let i = 0; i < totalFrames; i++) {
      const pts = i * 33333;
      tracker.onSourceVideoSample(i, pts, pts);
      const id = `f_${i}`;
      tracker.onDecodedVideoFrame(id, pts);
      tracker.onQueuedVideoFrame(id);
      tracker.onDequeuedVideoFrame(id);
      tracker.onProcessedVideoFrame(id);
      tracker.onEncodedVideoSample(id, pts);
      tracker.onMuxedVideoSample(pts);
    }

    tracker.markCompleted();
    const invariant = TransformationInvariant.createNoOpTranscode(totalFrames);
    const report = tracker.generateReport(invariant);

    expect(report.video.unexplainedDuplication).toBe(0);
    expect(report.isReconciled).toBe(true);
  });
});
