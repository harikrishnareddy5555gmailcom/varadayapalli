/**
 * Universal Media Engine (VME) - Throughput Estimator (V2.2)
 * Bounded, outlier-resistant network throughput estimator.
 * Framework-independent with zero external or DOM dependencies.
 */

export interface ThroughputSample {
  readonly bytes: number;
  readonly durationMs: number;
  readonly timestamp: number;
  readonly bps: number;
}

export interface ThroughputEstimatorConfig {
  readonly maxSamples?: number | undefined;
  readonly minDurationMs?: number | undefined;
  readonly minBytes?: number | undefined;
}

export class ThroughputEstimator {
  private readonly _maxSamples: number;
  private readonly _minDurationMs: number;
  private readonly _minBytes: number;
  private readonly _samples: ThroughputSample[] = [];

  constructor(config?: ThroughputEstimatorConfig) {
    this._maxSamples = config?.maxSamples ?? 20;
    this._minDurationMs = config?.minDurationMs ?? 20; // Ignore sub-20ms bursts that distort TCP warm-up
    this._minBytes = config?.minBytes ?? 1024; // Ignore tiny packets (< 1KB)
  }

  /**
   * Records a completed network transfer sample.
   * Returns true if sample was valid and accepted.
   */
  addSample(bytes: number, durationMs: number): boolean {
    if (bytes < this._minBytes || durationMs < this._minDurationMs || !Number.isFinite(bytes) || !Number.isFinite(durationMs)) {
      return false;
    }

    const durationSeconds = durationMs / 1000;
    const bps = (bytes * 8) / durationSeconds;

    if (!Number.isFinite(bps) || bps <= 0) {
      return false;
    }

    this._samples.push({
      bytes,
      durationMs,
      timestamp: Date.now(),
      bps,
    });

    if (this._samples.length > this._maxSamples) {
      this._samples.shift();
    }

    return true;
  }

  /**
   * Returns current estimated throughput in bits per second (bps).
   * Applies trimmed outlier rejection and exponential weighting.
   */
  getEstimatedBps(): number {
    if (this._samples.length === 0) {
      return 0;
    }

    if (this._samples.length === 1) {
      return this._samples[0]!.bps;
    }

    if (this._samples.length === 2) {
      return (this._samples[0]!.bps + this._samples[1]!.bps) / 2;
    }

    // When sample count >= 5, trim the highest and lowest 10% outliers
    let candidateSamples = [...this._samples];
    if (candidateSamples.length >= 5) {
      const sorted = [...candidateSamples].sort((a, b) => a.bps - b.bps);
      // Remove 1 lowest and 1 highest outlier
      const trimmed = sorted.slice(1, sorted.length - 1);
      if (trimmed.length > 0) {
        candidateSamples = trimmed;
      }
    }

    // Weighted average where newer samples have higher weights
    let totalWeight = 0;
    let weightedBpsSum = 0;

    for (let i = 0; i < candidateSamples.length; i++) {
      const weight = i + 1; // 1, 2, 3...
      totalWeight += weight;
      weightedBpsSum += candidateSamples[i]!.bps * weight;
    }

    return totalWeight > 0 ? Math.round(weightedBpsSum / totalWeight) : 0;
  }

  /**
   * Returns confidence score between 0.0 (no data) and 1.0 (statistically reliable).
   */
  getConfidence(): number {
    if (this._samples.length === 0) {
      return 0.0;
    }
    // Scales linearly with sample count up to 10 samples
    const countScore = Math.min(1.0, this._samples.length / 10);
    return Math.round(countScore * 100) / 100;
  }

  getSampleCount(): number {
    return this._samples.length;
  }

  getSamples(): readonly ThroughputSample[] {
    return [...this._samples];
  }

  reset(): void {
    this._samples.length = 0;
  }
}
