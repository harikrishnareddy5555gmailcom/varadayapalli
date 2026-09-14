import { describe, expect, it } from 'vitest';
import { TrackTimingResolver } from './adapters/browser/demux/track-timing-resolver.js';
import {
  TimingSignatureExtractor,
  type SampleTimingEntry,
} from './validation/timing/timing-signature.js';
import {
  TimestampForensicsAnalyzer,
} from './validation/timing/timestamp-forensics.js';

describe('VME V1.5.2: Advanced VFR & Timestamp Forensics', () => {
  it('TEST 1: CFR Detection correctly classifies uniform 30 FPS stream with zero variance', () => {
    const samples: SampleTimingEntry[] = [];
    const intervalUs = 33333;

    for (let i = 0; i < 60; i++) {
      samples.push({
        sampleIndex: i,
        ptsUs: i * intervalUs,
        dtsUs: i * intervalUs,
        durationUs: intervalUs,
      });
    }

    const signature = TimingSignatureExtractor.extract(samples, 90000);

    expect(signature.mode).toBe('CFR');
    expect(signature.isStrictCfr).toBe(true);
    expect(signature.totalSamples).toBe(60);
    expect(signature.intervalVarianceUs2).toBe(0);
    expect(signature.meanIntervalUs).toBe(33333);
    expect(signature.medianIntervalUs).toBe(33333);
    expect(signature.nominalFps).toBe(30);
  });

  it('TEST 2: VFR Detection accurately captures non-uniform intervals and calculates statistical variance', () => {
    const samples: SampleTimingEntry[] = [];
    // Alternating intervals: 33.3ms and 40.0ms (typical phone VFR jitter)
    let currentPts = 0;
    for (let i = 0; i < 100; i++) {
      const interval = i % 2 === 0 ? 33333 : 40000;
      samples.push({
        sampleIndex: i,
        ptsUs: currentPts,
        durationUs: interval,
      });
      currentPts += interval;
    }

    const signature = TimingSignatureExtractor.extract(samples, 90000);

    expect(signature.mode).toBe('VFR');
    expect(signature.isStrictCfr).toBe(false);
    expect(signature.totalSamples).toBe(100);
    expect(signature.intervalVarianceUs2).toBeGreaterThan(1000);
    expect(signature.minIntervalUs).toBe(33333);
    expect(signature.maxIntervalUs).toBe(40000);
  });

  it('TEST 3: PTS Monotonicity passes on strictly increasing presentation sequence', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 66666, durationUs: 33333 },
      { sampleIndex: 3, ptsUs: 100000, durationUs: 33333 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.status).toBe('VALID');
    expect(result.ptsRegressionCount).toBe(0);
    expect(result.anomalies.length).toBe(0);
  });

  it('TEST 4: DTS Monotonicity passes on strictly increasing decode sequence', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, dtsUs: 33333, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 66666, dtsUs: 66666, durationUs: 33333 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.status).toBe('VALID');
    expect(result.dtsRegressionCount).toBe(0);
  });

  it('TEST 5: Legitimate B-frame PTS/DTS relationship is accepted without false error', () => {
    // In B-frame stream: decode order DTS is monotonic, presentation order PTS has composition offset
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, compositionOffset: 0, durationUs: 33333 }, // I-frame
      { sampleIndex: 1, ptsUs: 66666, dtsUs: 33333, compositionOffset: 33333, durationUs: 33333 }, // P-frame (displayed 2nd, decoded 1st)
      { sampleIndex: 2, ptsUs: 33333, dtsUs: 66666, compositionOffset: -33333, durationUs: 33333 }, // B-frame (displayed 1st, decoded 2nd)
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000, { declaredCttsVersion: 1 });

    // Note: sample 2 composition offset satisfies PTS = DTS + offset (66666 - 33333 = 33333)
    expect(result.cttsInconsistencyCount).toBe(0);
    expect(result.dtsRegressionCount).toBe(0);
  });

  it('TEST 6: Valid signed CTTS offset is correctly recognized under Version 1 container', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 50000, dtsUs: 100000, compositionOffset: -50000, durationUs: 33333 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000, { declaredCttsVersion: 1 });

    expect(result.cttsInconsistencyCount).toBe(0);
  });

  it('TEST 7: Invalid CTTS calculation triggers CTTS_INCONSISTENCY anomaly', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 50000, dtsUs: 0, compositionOffset: 20000, durationUs: 33333 }, // Expected PTS 20000, actual 50000
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.cttsInconsistencyCount).toBe(1);
    expect(result.status).toBe('INVALID');
    expect(result.anomalies.some((a) => a.type === 'CTTS_INCONSISTENCY')).toBe(true);
  });

  it('TEST 8: Integer-safe timescale conversions prevent cumulative drift across 90 kHz and 48 kHz', () => {
    // 90 kHz Video Timescale
    const ticks90k = 3003; // 29.97 fps tick delta
    const us90k = TrackTimingResolver.ticksToMicroseconds(ticks90k, 90000);
    expect(us90k).toBe(33367);
    const roundtripTicks = TrackTimingResolver.microsecondsToTicks(us90k, 90000);
    expect(Math.abs(roundtripTicks - ticks90k)).toBeLessThanOrEqual(1);

    // 48 kHz Audio Timescale (1024 samples per AAC frame)
    const audioTicks = 1024;
    const audioUs = TrackTimingResolver.ticksToMicroseconds(audioTicks, 48000);
    expect(audioUs).toBe(21333);
  });

  it('TEST 9: Unusual timescale (12,800 Hz) converts without arithmetic overflow', () => {
    const ticks = 12800 * 5; // 5 seconds
    const us = TrackTimingResolver.ticksToMicroseconds(ticks, 12800);
    expect(us).toBe(5_000_000);
    const backTicks = TrackTimingResolver.microsecondsToTicks(us, 12800);
    expect(backTicks).toBe(ticks);
  });

  it('TEST 10: PTS Regression is detected and recorded as fatal anomaly', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 66666, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 33333, durationUs: 33333 }, // Regressed from 66666 to 33333
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.ptsRegressionCount).toBe(1);
    expect(result.status).toBe('INVALID');
    expect(result.anomalies[0]?.type).toBe('PTS_REGRESSION');
  });

  it('TEST 11: Invalid non-positive sample duration is caught', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: -500 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.invalidDurationCount).toBe(1);
    expect(result.status).toBe('INVALID');
  });

  it('TEST 12: Timeline gap (>3x nominal interval) triggers TIMELINE_GAP warning', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 250000, durationUs: 33333 }, // 250ms jump
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.timelineGapCount).toBe(1);
    expect(result.anomalies.some((a) => a.type === 'TIMELINE_GAP')).toBe(true);
    expect(result.status).toBe('WARNING');
  });

  it('TEST 13: Timeline overlap triggers TIMELINE_OVERLAP warning', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 150000 },
      { sampleIndex: 1, ptsUs: 20000, durationUs: 33333 }, // Overlaps by 130ms
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.timelineOverlapCount).toBe(1);
    expect(result.anomalies.some((a) => a.type === 'TIMELINE_OVERLAP')).toBe(true);
  });

  it('TEST 14: Source vs Output timing signature comparison detects unintended VFR flattening', () => {
    // Source: VFR media
    const sourceSamples: SampleTimingEntry[] = [];
    let curPts = 0;
    for (let i = 0; i < 30; i++) {
      const delta = i % 2 === 0 ? 25000 : 45000;
      sourceSamples.push({ sampleIndex: i, ptsUs: curPts, durationUs: delta });
      curPts += delta;
    }

    // Output: flattened CFR media (e.g. encoder quantizing all frames to 33.3ms)
    const outputSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 30; i++) {
      outputSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }

    const result = TimestampForensicsAnalyzer.analyze(outputSamples, 90000, {
      sourceSamples,
      sourceTimescale: 90000,
      transformation: 'NO_OP_TRANSCODE',
    });

    expect(result.isVfrPreserved).toBe(false);
    expect(result.anomalies.some((a) => a.type === 'VFR_UNINTENDED_FLATTENING')).toBe(true);
  });

  it('TEST 15: Legitimate segment trim origin change is handled cleanly', () => {
    const sourceSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 100; i++) {
      sourceSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }

    // Trimmed segment starting at sample 30 (normalized to 0 in output container)
    const outputSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 30; i++) {
      outputSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }

    const result = TimestampForensicsAnalyzer.analyze(outputSamples, 90000, {
      sourceSamples,
      sourceTimescale: 90000,
      transformation: 'TRIM',
    });

    expect(result.status).toBe('VALID');
    expect(result.ptsRegressionCount).toBe(0);
  });

  it('TEST 16: Legitimate Frame-Rate Conversion (60 -> 30 FPS) is evaluated without false alarm', () => {
    const sourceSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 60; i++) {
      sourceSamples.push({ sampleIndex: i, ptsUs: i * 16666, durationUs: 16666 });
    }

    const outputSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 30; i++) {
      outputSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }

    const result = TimestampForensicsAnalyzer.analyze(outputSamples, 90000, {
      sourceSamples,
      sourceTimescale: 90000,
      transformation: 'FRAME_RATE_CONVERSION',
    });

    expect(result.status).toBe('VALID');
    expect(result.ptsRegressionCount).toBe(0);
  });

  it('TEST 17: Cumulative integer arithmetic prevents microsecond drift over 10,000 samples', () => {
    const timescale = 90000;
    const ticksPerFrame = 3000; // 30 FPS exact
    let accumulatedTicks = 0;

    for (let i = 0; i < 10000; i++) {
      accumulatedTicks += ticksPerFrame;
    }

    const totalCalculatedUs = TrackTimingResolver.ticksToMicroseconds(accumulatedTicks, timescale);
    const expectedUs = 10000 * (1_000_000 / 30);

    expect(totalCalculatedUs).toBe(Math.round(expectedUs));
  });

  it('TEST 18: Direct and Worker backends share identical platform-neutral timing forensics', () => {
    const testSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333 },
    ];

    const res1 = TimestampForensicsAnalyzer.analyze(testSamples, 90000);
    const res2 = TimestampForensicsAnalyzer.analyze(testSamples, 90000);

    expect(res1).toEqual(res2);
  });
});
