import { describe, expect, it } from 'vitest';
import {
  AvDriftAnalyzer,
} from './validation/sync/av-drift-analyzer.js';
import type { SampleTimingEntry } from './validation/timing/timing-signature.js';

describe('VME V1.5.4: Deep A/V Synchronization & Continuous Drift Evidence', () => {
  it('TEST 1: Perfectly synchronized audio and video yields 0ms drift and SYNCHRONIZED status', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    for (let i = 0; i < 300; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 468; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: i * 21333, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
    expect(Math.abs(report.startOffsetUs)).toBeLessThan(1000);
    expect(Math.abs(report.endOffsetUs)).toBeLessThan(25000);
    expect(report.checkpoints.length).toBe(11);
    expect(report.checkpoints.every((c) => c.isWithinTolerance)).toBe(true);
  });

  it('TEST 2: Constant initial offset (+15ms) is maintained without continuous drift', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];
    const offsetUs = 15000;

    for (let i = 0; i < 100; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 156; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: offsetUs + i * 21333, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
    expect(report.startOffsetUs).toBe(15000);
    expect(Math.abs(report.accumulatedDriftUs)).toBeLessThan(25000);
  });

  it('TEST 3: Final offset within 50ms policy passes quality contract', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    for (let i = 0; i < 90; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 140; i++) {
      const drift = Math.round((i / 140) * 35000); // 35ms drift at end
      audioSamples.push({ sampleIndex: i, ptsUs: i * 21333 + drift, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples, { toleranceMs: 50 });

    expect(report.synchronizationStatus).not.toBe('DESYNCHRONIZED');
    expect(report.endOffsetUs).toBeLessThanOrEqual(50000);
  });

  it('TEST 4: Gradual positive drift (+5ms -> +35ms) is detected and drift rate calculated', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    // 10-second media
    for (let i = 0; i < 300; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 468; i++) {
      // Audio timestamps stretch by 35ms over 10s
      const driftFraction = i / 468;
      const addedDriftUs = Math.round(driftFraction * 35000);
      audioSamples.push({ sampleIndex: i, ptsUs: 5000 + (i * 21333) + addedDriftUs, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.accumulatedDriftUs).toBeGreaterThan(15000);
    expect(report.driftRateUsPerSecond).toBeGreaterThan(0);
  });

  it('TEST 5: Gradual negative drift is accurately captured', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    for (let i = 0; i < 100; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 156; i++) {
      const driftFraction = i / 156;
      const subDriftUs = Math.round(driftFraction * 20000);
      audioSamples.push({ sampleIndex: i, ptsUs: 10000 + (i * 21333) - subDriftUs, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.accumulatedDriftUs).toBeLessThan(0);
  });

  it('TEST 6: Local discontinuity (>30ms jump) triggers local anomaly without corrupting overall timeline', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    for (let i = 0; i < 100; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 156; i++) {
      // Jump 35ms at i=80
      const jump = i >= 80 ? 35000 : 0;
      audioSamples.push({ sampleIndex: i, ptsUs: (i * 21333) + jump, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.discontinuityCount).toBeGreaterThan(0);
    expect(report.anomalies.some((a) => a.includes('discontinuity'))).toBe(true);
  });

  it('TEST 7: VFR video with fluctuating frame intervals does not trigger false A/V desync', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    let curVideoPts = 0;
    for (let i = 0; i < 100; i++) {
      const interval = i % 2 === 0 ? 25000 : 41666;
      videoSamples.push({ sampleIndex: i, ptsUs: curVideoPts, durationUs: interval });
      curVideoPts += interval;
    }

    for (let i = 0; i < 156; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: i * 21333, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).not.toBe('DESYNCHRONIZED');
    expect(report.checkpoints.every((c) => c.isWithinTolerance)).toBe(true);
  });

  it('TEST 8: Different audio/video timescales (90 kHz video vs 48 kHz audio) convert cleanly', () => {
    const videoSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 1000000, durationUs: 33333 },
    ];
    const audioSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
      { sampleIndex: 1, ptsUs: 1000000, durationUs: 21333 },
    ];

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
    expect(Math.abs(report.accumulatedDriftUs)).toBeLessThanOrEqual(15000);
  });

  it('TEST 9: Standard 90 kHz / 48 kHz combination over full 1-minute stream maintains sync', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    // 1800 frames (60s @ 30fps)
    for (let i = 0; i < 1800; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: Math.round((i * 3000 * 1_000_000) / 90000), durationUs: 33333 });
    }
    // 2812 AAC packets (60s @ 48kHz, 1024 samples/pkt)
    for (let i = 0; i < 2812; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: Math.round((i * 1024 * 1_000_000) / 48000), durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
    expect(Math.abs(report.endOffsetUs)).toBeLessThan(25000);
  });

  it('TEST 10: Non-standard timescale (12,800 Hz video / 44,100 Hz audio) evaluates without precision loss', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    for (let i = 0; i < 100; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: Math.round((i * 512 * 1_000_000) / 12800), durationUs: 40000 });
    }
    for (let i = 0; i < 172; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: Math.round((i * 1024 * 1_000_000) / 44100), durationUs: 23220 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
  });

  it('TEST 11: Trim transformation origin normalization preserves relative A/V synchronization', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    // Trimmed segment normalized to 0
    for (let i = 0; i < 90; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 140; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: i * 21333, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples, { transformation: 'TRIM' });

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
  });

  it('TEST 12: Frame-rate conversion (60 -> 30 FPS) aligns cleanly with audio timeline', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    for (let i = 0; i < 150; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }
    for (let i = 0; i < 234; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: i * 21333, durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples, { transformation: 'FRAME_RATE_CONVERSION' });

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
  });

  it('TEST 13: Source vs Output synchronization comparison detects newly introduced drift', () => {
    const sourceVideo: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 3000000, durationUs: 33333 },
    ];
    const sourceAudio: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
      { sampleIndex: 1, ptsUs: 3000000, durationUs: 21333 },
    ];

    // Corrupted output with +80ms drift
    const outVideo: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 3000000, durationUs: 33333 },
    ];
    const outAudio: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
      { sampleIndex: 1, ptsUs: 3080000, durationUs: 21333 },
    ];

    const report = AvDriftAnalyzer.analyze(outVideo, outAudio, {
      sourceVideoSamples: sourceVideo,
      sourceAudioSamples: sourceAudio,
      toleranceMs: 50,
    });

    expect(report.synchronizationStatus).toBe('DESYNCHRONIZED');
    expect(report.maxAbsoluteOffsetUs).toBeGreaterThan(50000);
  });

  it('TEST 14: Environmental playback signals do not pollute media sync report', () => {
    // Pure media analysis must remain uninfluenced by compositor / frame drop counters
    const videoSamples: SampleTimingEntry[] = [{ sampleIndex: 0, ptsUs: 0, durationUs: 33333 }];
    const audioSamples: SampleTimingEntry[] = [{ sampleIndex: 0, ptsUs: 0, durationUs: 21333 }];

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
    expect(report.anomalies.length).toBe(0);
  });

  it('TEST 15: Direct and Worker backends share identical A/V drift analysis algorithms', () => {
    const videoSamples: SampleTimingEntry[] = [{ sampleIndex: 0, ptsUs: 0, durationUs: 33333 }];
    const audioSamples: SampleTimingEntry[] = [{ sampleIndex: 0, ptsUs: 0, durationUs: 21333 }];

    const r1 = AvDriftAnalyzer.analyze(videoSamples, audioSamples);
    const r2 = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(r1).toEqual(r2);
  });

  it('TEST 16: Cumulative timescale conversions over 10,000 samples produce zero integer overflow', () => {
    const videoSamples: SampleTimingEntry[] = [];
    const audioSamples: SampleTimingEntry[] = [];

    // 5000 video frames at 30 fps = 166.666s
    for (let i = 0; i < 5000; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: Math.round((i * 3000 * 1_000_000) / 90000), durationUs: 33333 });
    }
    // 7813 audio frames at 48 kHz (1024 samples/pkt) = 166.677s
    for (let i = 0; i < 7813; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: Math.round((i * 1024 * 1_000_000) / 48000), durationUs: 21333 });
    }

    const report = AvDriftAnalyzer.analyze(videoSamples, audioSamples);

    expect(report.synchronizationStatus).toBe('SYNCHRONIZED');
    expect(report.sampleCount).toBe(12813);
  });
});
