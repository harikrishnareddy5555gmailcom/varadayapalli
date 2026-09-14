/**
 * Universal Media Engine (VME) - Timing Signature & VFR Detection
 * Computes descriptive statistical timing signatures and classifies CFR vs VFR media.
 */

export type TimingMode = 'CFR' | 'VFR';

export interface TimingSignature {
  readonly mode: TimingMode;
  readonly timescale: number;
  readonly totalSamples: number;
  readonly durationSeconds: number;
  readonly minIntervalUs: number;
  readonly maxIntervalUs: number;
  readonly meanIntervalUs: number;
  readonly medianIntervalUs: number;
  readonly intervalVarianceUs2: number;
  readonly nominalFps: number;
  readonly isStrictCfr: boolean;
}

export interface SampleTimingEntry {
  readonly sampleIndex: number;
  readonly ptsUs: number;
  readonly dtsUs?: number | undefined;
  readonly durationUs?: number | undefined;
  readonly compositionOffset?: number | undefined;
}

export class TimingSignatureExtractor {
  /**
   * Computes a statistical timing signature in O(N) from an array of sample timestamps.
   */
  static extract(
    samples: readonly SampleTimingEntry[],
    timescale: number,
  ): TimingSignature {
    if (samples.length === 0) {
      return {
        mode: 'CFR',
        timescale,
        totalSamples: 0,
        durationSeconds: 0,
        minIntervalUs: 0,
        maxIntervalUs: 0,
        meanIntervalUs: 0,
        medianIntervalUs: 0,
        intervalVarianceUs2: 0,
        nominalFps: 0,
        isStrictCfr: true,
      };
    }

    if (samples.length === 1) {
      const singleDurationUs = samples[0]?.durationUs ?? 33333;
      return {
        mode: 'CFR',
        timescale,
        totalSamples: 1,
        durationSeconds: singleDurationUs / 1_000_000,
        minIntervalUs: singleDurationUs,
        maxIntervalUs: singleDurationUs,
        meanIntervalUs: singleDurationUs,
        medianIntervalUs: singleDurationUs,
        intervalVarianceUs2: 0,
        nominalFps: singleDurationUs > 0 ? 1_000_000 / singleDurationUs : 30,
        isStrictCfr: true,
      };
    }

    const intervalsUs: number[] = [];
    let minInterval = Infinity;
    let maxInterval = -Infinity;
    let sumIntervals = 0;

    for (let i = 0; i < samples.length - 1; i++) {
      const current = samples[i]!;
      const next = samples[i + 1]!;
      const delta = next.ptsUs - current.ptsUs;
      const interval = delta > 0 ? delta : (current.durationUs ?? 33333);

      intervalsUs.push(interval);
      if (interval < minInterval) minInterval = interval;
      if (interval > maxInterval) maxInterval = interval;
      sumIntervals += interval;
    }

    // Include last sample duration if available
    const lastSample = samples[samples.length - 1]!;
    if (lastSample.durationUs && lastSample.durationUs > 0) {
      sumIntervals += lastSample.durationUs;
    }

    const meanInterval = intervalsUs.length > 0 ? sumIntervals / samples.length : 33333;

    // Calculate variance: sigma^2 = (1 / N) * sum((x_i - mean)^2)
    let varianceSum = 0;
    for (const interval of intervalsUs) {
      const diff = interval - meanInterval;
      varianceSum += diff * diff;
    }
    const intervalVariance = intervalsUs.length > 0 ? varianceSum / intervalsUs.length : 0;

    // Calculate median interval
    const sortedIntervals = [...intervalsUs].sort((a, b) => a - b);
    const mid = Math.floor(sortedIntervals.length / 2);
    const medianInterval =
      sortedIntervals.length % 2 !== 0
        ? (sortedIntervals[mid] ?? meanInterval)
        : ((sortedIntervals[mid - 1] ?? meanInterval) + (sortedIntervals[mid] ?? meanInterval)) / 2;

    const totalDurationSeconds = sumIntervals / 1_000_000;
    const nominalFps = meanInterval > 0 ? 1_000_000 / meanInterval : 30;

    // CFR vs VFR Classification:
    // Strict CFR: variance < 100 us^2 and (max - min) < 200 us
    const isStrictCfr = intervalVariance < 100 && (maxInterval - minInterval) < 200;
    const mode: TimingMode = isStrictCfr ? 'CFR' : 'VFR';

    return {
      mode,
      timescale,
      totalSamples: samples.length,
      durationSeconds: totalDurationSeconds,
      minIntervalUs: minInterval === Infinity ? 0 : minInterval,
      maxIntervalUs: maxInterval === -Infinity ? 0 : maxInterval,
      meanIntervalUs: Math.round(meanInterval),
      medianIntervalUs: Math.round(medianInterval),
      intervalVarianceUs2: Math.round(intervalVariance),
      nominalFps: Math.round(nominalFps * 100) / 100,
      isStrictCfr,
    };
  }
}
