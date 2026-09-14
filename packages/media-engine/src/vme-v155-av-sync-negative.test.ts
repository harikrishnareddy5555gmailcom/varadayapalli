/**
 * Universal Media Engine (VME) - V1.5.5 Negative Fixture Suite
 * Category C: Deep A/V Synchronization Negative Cases
 */

import { describe, expect, it } from 'vitest';
import { AvDriftAnalyzer } from './validation/sync/av-drift-analyzer.js';
import type { SampleTimingEntry } from './validation/timing/timing-signature.js';
import { QualityGateway } from './quality/quality-gateway.js';
import { BoundedReplanPolicy } from './quality/planning/replan-policy.js';

describe('VME V1.5.5 Negative Fixtures: Deep A/V Synchronization', () => {
  it('TEST 1: Final offset exceeding 50ms policy limit triggers AV_SYNC_FAILURE, fails QualityGateway certification, and sets DESYNCHRONIZED', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    // 5-second video (150 frames @ 30fps)
    for (let i = 0; i < 150; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    // 5-second audio ending with +80ms offset
    for (let i = 0; i < 234; i++) {
      const addedDrift = Math.round((i / 234) * 80000);
      audioSamples.push({ sampleIndex: i, ptsUs: (i * 21333) + addedDrift, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples, { toleranceMs: 50 });

    expect(report.synchronizationStatus).toBe('DESYNCHRONIZED');
    expect(report.anomalies.some((a) => a.includes('exceeds hard tolerance'))).toBe(true);

    // Verify QualityGateway evidence rejection
    const cert = QualityGateway.issueCertificate({
      operationId: 'op-neg-avsync-1',
      evidenceLevel: 'REAL_PHYSICAL_PROVEN',
      sourceMedia: { name: 'test.mp4', byteSize: 2000000, durationSeconds: 5.0 },
      outputMedia: {
        byteSize: 1000000,
        durationSeconds: 5.08,
        videoCodec: 'avc1.42e01e',
        audioCodec: 'mp4a.40.2',
        resolution: { width: 1280, height: 720 },
        fps: 30,
        bitrateBps: 1500000,
      },
      frameCounts: { sourceDecodedFrames: 150, encodedFrames: 150, muxedSamples: 150, explicitlyDroppedFrames: 0 },
      timing: {
        videoTrack: { totalTicks: 450000, timescale: 90000 },
        audioTrack: { totalTicks: 243840, timescale: 48000 }, // 5080ms vs 5000ms (+80ms)
      },
      performance: { engineTranscodeDurationMs: 80, certificationDurationMs: 15 },
    });

    expect(cert.overallEvidenceStatus).toBe('INTEGRITY_VIOLATION');
    expect(cert.avSyncCheck.passed).toBe(false);
  });

  it('TEST 2: Progressive continuous drift exceeding 25ms advisory threshold triggers WARNING status and reports accurate driftRateUsPerSecond', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    // 10-second stream with +40ms drift
    for (let i = 0; i < 300; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 468; i++) {
      const addedDrift = Math.round((i / 468) * 40000);
      audioSamples.push({ sampleIndex: i, ptsUs: (i * 21333) + addedDrift, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples, { warningToleranceMs: 25, toleranceMs: 50 });

    expect(report.synchronizationStatus).toBe('WARNING');
    expect(report.accumulatedDriftUs).toBeGreaterThan(15000);
    expect(report.driftRateUsPerSecond).toBeGreaterThan(0);
  });

  it('TEST 3: Sudden localized A/V discontinuity (>30ms jump) is isolated and diagnosed in report', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    // Video stream jumps forward by 45ms at i=50
    for (let i = 0; i < 100; i++) {
      const jump = i >= 50 ? 45000 : 0;
      videoSamples.push({ sampleIndex: i, ptsUs: (i * 33333) + jump, durationUs: 33333 });
    }
    for (let i = 0; i < 156; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: i * 21333, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.discontinuityCount).toBeGreaterThan(0);
    expect(report.anomalies.some((a) => a.includes('discontinuity'))).toBe(true);
  });

  it('TEST 4: Replan policy on AV_SYNC_FAILURE rejects timing strategy without arbitrary timeline offsets', () => {
    const dummyPlan: any = {
      planId: 'plan-neg-avsync',
      attemptIndex: 0,
      targetVideo: { bitrateRange: { minBps: 800000, targetBps: 1000000, maxBps: 1200000 } },
      targetAudio: { bitrateBps: 128000 },
    };

    const directive = BoundedReplanPolicy.evaluateReplan(dummyPlan, [
      {
        code: 'AV_SYNC_FAILURE',
        severity: 'ERROR',
        message: 'A/V sync delta (75ms) exceeds approved hard limit (50.0ms)',
        rootCause: 'VME_TIMESTAMP',
      },
    ]);

    expect(directive.failureCategory).toBe('AV_SYNC_FAILURE');
    expect(directive.planningReasons.some((r) => r.code === 'REPLAN_REASON_REJECT_TIMING_STRATEGY')).toBe(true);
    expect(directive.videoModifications).toBeUndefined();
    expect(directive.audioModifications).toBeUndefined();
  });

  it('TEST 5: Engine analyzer never mutates input sample PTS to force synthetic synchronization', () => {
    const videoSamples: readonly SampleTimingEntry[] = Object.freeze([
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333 },
    ]);
    const audioSamples: readonly SampleTimingEntry[] = Object.freeze([
      { sampleIndex: 0, ptsUs: 100000, durationUs: 21333 }, // 100ms offset
      { sampleIndex: 1, ptsUs: 121333, durationUs: 21333 },
    ]);

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples, { toleranceMs: 50 });

    expect(report.synchronizationStatus).toBe('DESYNCHRONIZED');
    expect(audioSamples[0]!.ptsUs).toBe(100000);
  });
});
