/**
 * Universal Media Engine (VME) - V1.5.5 Negative Fixture Suite
 * Category B: Timing & Timestamp Forensics (PTS/DTS Regression, Duration, CTTS, Gaps/Overlaps)
 */

import { describe, expect, it } from 'vitest';
import { TimestampForensicsAnalyzer } from './validation/timing/timestamp-forensics.js';
import { TimingSignatureExtractor, type SampleTimingEntry } from './validation/timing/timing-signature.js';

describe('VME V1.5.5 Negative Fixtures: Timing & Timestamp Forensics', () => {
  it('TEST 1: Non-monotonic PTS without CTTS is detected and classified as PTS_REGRESSION', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 66666, dtsUs: 33333, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 50000, dtsUs: 66666, durationUs: 33333 }, // PTS regression
      { sampleIndex: 3, ptsUs: 100000, dtsUs: 100000, durationUs: 33333 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.status).toBe('INVALID');
    expect(result.ptsRegressionCount).toBeGreaterThan(0);
    expect(result.anomalies.some((a) => a.type === 'PTS_REGRESSION')).toBe(true);
  });

  it('TEST 2: DTS stepping backwards is detected and classified as DTS_REGRESSION', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, dtsUs: 33333, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 50000, dtsUs: 16666, durationUs: 33333 }, // DTS regression backwards
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.status).toBe('INVALID');
    expect(result.dtsRegressionCount).toBeGreaterThan(0);
    expect(result.anomalies.some((a) => a.type === 'DTS_REGRESSION')).toBe(true);
  });

  it('TEST 3: Zero or negative sample duration in non-last sample triggers diagnostic defect', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, dtsUs: 33333, durationUs: 0 }, // Invalid zero duration
      { sampleIndex: 2, ptsUs: 66666, dtsUs: 66666, durationUs: 33333 },
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.status).toBe('INVALID');
    expect(result.invalidDurationCount).toBeGreaterThan(0);
    expect(result.anomalies.some((a) => a.type === 'INVALID_DURATION')).toBe(true);
  });

  it('TEST 4: Inconsistent CTTS composition offset calculation triggers CTTS_INCONSISTENCY', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333, compositionOffset: 0 },
      { sampleIndex: 1, ptsUs: 50000, dtsUs: 33333, durationUs: 33333, compositionOffset: 5000 }, // DTS 33333 + offset 5000 != PTS 50000
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.status).toBe('INVALID');
    expect(result.cttsInconsistencyCount).toBeGreaterThan(0);
    expect(result.anomalies.some((a) => a.type === 'CTTS_INCONSISTENCY')).toBe(true);
  });

  it('TEST 5: Large unexplained timeline gap (>500ms) between consecutive video frames is detected', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, dtsUs: 33333, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 600000, dtsUs: 600000, durationUs: 33333 }, // >500ms gap
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.timelineGapCount).toBeGreaterThan(0);
    expect(result.anomalies.some((a) => a.type === 'TIMELINE_GAP')).toBe(true);
  });

  it('TEST 6: Timeline overlap (DTS collision between consecutive samples) is detected', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 20000, dtsUs: 20000, durationUs: 33333 }, // Overlaps sample 0
    ];

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(result.timelineOverlapCount).toBeGreaterThan(0);
    expect(result.anomalies.some((a) => a.type === 'TIMELINE_OVERLAP')).toBe(true);
  });

  it('TEST 7: Forensics analyzer never silently normalizes or alters input timestamps', () => {
    const samples: readonly SampleTimingEntry[] = Object.freeze([
      { sampleIndex: 0, ptsUs: 0, dtsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 10000, dtsUs: 10000, durationUs: 33333 },
    ]);

    const result = TimestampForensicsAnalyzer.analyze(samples, 90000);

    expect(samples[1]!.ptsUs).toBe(10000);
    expect(result.anomalies.length).toBeGreaterThan(0);
  });

  it('TEST 8: Timing signature extractor correctly flags high jitter without false classification', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 100000 },
      { sampleIndex: 2, ptsUs: 133333, durationUs: 16666 },
      { sampleIndex: 3, ptsUs: 150000, durationUs: 83333 },
      { sampleIndex: 4, ptsUs: 233333, durationUs: 20000 },
    ];
    const sig = TimingSignatureExtractor.extract(samples, 90000);

    expect(sig.mode).toBe('VFR');
    expect(sig.intervalVarianceUs2).toBeGreaterThan(1000);
    expect(sig.isStrictCfr).toBe(false);
  });
});
