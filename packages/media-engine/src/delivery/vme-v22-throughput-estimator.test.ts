import { describe, expect, it } from 'vitest';
import { ThroughputEstimator } from './throughput-estimator.js';

describe('VME V2.2: ThroughputEstimator Suite', () => {
  it('TEST 1: handles initial empty state, single sample, and small sample calculations', () => {
    const estimator = new ThroughputEstimator({ minDurationMs: 10, minBytes: 100 });

    expect(estimator.getEstimatedBps()).toBe(0);
    expect(estimator.getConfidence()).toBe(0);

    // 100,000 bytes in 100ms = 8,000,000 bps (8 Mbps)
    const added1 = estimator.addSample(100_000, 100);
    expect(added1).toBe(true);
    expect(estimator.getEstimatedBps()).toBe(8_000_000);
    expect(estimator.getConfidence()).toBe(0.1);

    // Second sample: 200,000 bytes in 100ms = 16,000,000 bps (16 Mbps)
    const added2 = estimator.addSample(200_000, 100);
    expect(added2).toBe(true);
    // Average of 8M and 16M = 12M
    expect(estimator.getEstimatedBps()).toBe(12_000_000);
    expect(estimator.getConfidence()).toBe(0.2);
  });

  it('TEST 2: filters out invalid samples, 0ms durations, and tiny packets', () => {
    const estimator = new ThroughputEstimator({ minDurationMs: 20, minBytes: 1024 });

    expect(estimator.addSample(0, 100)).toBe(false);
    expect(estimator.addSample(5000, 0)).toBe(false);
    expect(estimator.addSample(5000, -10)).toBe(false);
    expect(estimator.addSample(500, 100)).toBe(false); // Sub-1KB
    expect(estimator.addSample(NaN, 100)).toBe(false);
    expect(estimator.getSampleCount()).toBe(0);
  });

  it('TEST 3: trims extreme outliers and applies exponential weighting on larger sample sets', () => {
    const estimator = new ThroughputEstimator({ maxSamples: 10, minDurationMs: 10, minBytes: 100 });

    // Add 6 samples: 4 standard samples (around 10 Mbps), 1 crazy high spike (100 Mbps), 1 low dip (1 Mbps)
    estimator.addSample(125_000, 100); // 10 Mbps
    estimator.addSample(125_000, 100); // 10 Mbps
    estimator.addSample(1_250_000, 100); // 100 Mbps (High outlier)
    estimator.addSample(12_500, 100); // 1 Mbps (Low outlier)
    estimator.addSample(125_000, 100); // 10 Mbps
    estimator.addSample(125_000, 100); // 10 Mbps

    expect(estimator.getSampleCount()).toBe(6);
    const estimated = estimator.getEstimatedBps();

    // Outlier rejection trimmed the 100 Mbps spike and 1 Mbps dip
    // The resulting estimated bps should be close to 10 Mbps (10,000,000), not 25+ Mbps
    expect(estimated).toBeGreaterThanOrEqual(9_000_000);
    expect(estimated).toBeLessThanOrEqual(12_000_000);
    expect(estimator.getConfidence()).toBe(0.6);
  });

  it('TEST 4: strictly enforces maxSamples sliding window bounds and reset', () => {
    const estimator = new ThroughputEstimator({ maxSamples: 5, minDurationMs: 10, minBytes: 100 });

    for (let i = 0; i < 15; i++) {
      estimator.addSample(100_000, 100);
    }

    expect(estimator.getSampleCount()).toBe(5);
    expect(estimator.getConfidence()).toBe(0.5);

    estimator.reset();
    expect(estimator.getSampleCount()).toBe(0);
    expect(estimator.getEstimatedBps()).toBe(0);
  });
});
