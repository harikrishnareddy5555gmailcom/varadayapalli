/**
 * Universal Media Engine (VME) - Strategic Frame Sampler (VME-2J)
 * Deterministic frame sampling and source/output frame alignment.
 */

import type { SampledFrameMetrics } from '../contracts/quality-evidence.js';

export interface FramePixelData {
  readonly timestampUs: number;
  readonly width: number;
  readonly height: number;
  readonly rgbaData: Uint8Array | Uint8ClampedArray;
}

export interface StrategicSamplingPlan {
  readonly targetTimestampsUs: readonly {
    readonly positionType: SampledFrameMetrics['positionType'];
    readonly timestampUs: number;
  }[];
}

export interface AlignedFramePair {
  readonly positionType: SampledFrameMetrics['positionType'];
  readonly sourceFrame: FramePixelData;
  readonly targetFrame: FramePixelData;
  readonly timestampDeltaUs: number;
}

export class StrategicFrameSampler {
  /**
   * Generates deterministic timestamp targets for strategic frame sampling.
   */
  static generateSamplingPlan(
    durationSeconds: number,
    sceneChangeTimestampsUs: readonly number[] = [],
    highMotionTimestampsUs: readonly number[] = [],
    darkNoiseTimestampsUs: readonly number[] = [],
  ): StrategicSamplingPlan {
    const durationUs = Math.max(0, Math.floor(durationSeconds * 1_000_000));
    const targets: { positionType: SampledFrameMetrics['positionType']; timestampUs: number }[] = [];

    // 1. Mandatory temporal anchor points
    targets.push({ positionType: 'FIRST_FRAME', timestampUs: 0 });

    if (durationUs > 0) {
      targets.push({
        positionType: 'QUARTER_25',
        timestampUs: Math.floor(durationUs * 0.25),
      });
      targets.push({
        positionType: 'MIDPOINT_50',
        timestampUs: Math.floor(durationUs * 0.50),
      });
      targets.push({
        positionType: 'THREE_QUARTERS_75',
        timestampUs: Math.floor(durationUs * 0.75),
      });
      targets.push({
        positionType: 'FINAL_FRAME',
        timestampUs: Math.max(0, durationUs - 33_333), // ~1 frame before EOF
      });
    }

    // 2. Scene changes (up to 3)
    for (let i = 0; i < Math.min(3, sceneChangeTimestampsUs.length); i++) {
      targets.push({
        positionType: 'SCENE_CHANGE',
        timestampUs: sceneChangeTimestampsUs[i]!,
      });
    }

    // 3. High motion points (up to 2)
    for (let i = 0; i < Math.min(2, highMotionTimestampsUs.length); i++) {
      targets.push({
        positionType: 'HIGH_MOTION',
        timestampUs: highMotionTimestampsUs[i]!,
      });
    }

    // 4. Dark noise points (up to 2)
    for (let i = 0; i < Math.min(2, darkNoiseTimestampsUs.length); i++) {
      targets.push({
        positionType: 'DARK_NOISE',
        timestampUs: darkNoiseTimestampsUs[i]!,
      });
    }

    return { targetTimestampsUs: targets };
  }

  /**
   * Aligns source frames with target frames by closest timestamp matching within tolerance.
   */
  static alignFramePairs(
    plan: StrategicSamplingPlan,
    sourceFrames: readonly FramePixelData[],
    targetFrames: readonly FramePixelData[],
    maxAlignmentToleranceUs = 100_000, // 100ms tolerance
  ): readonly AlignedFramePair[] {
    const alignedPairs: AlignedFramePair[] = [];

    for (const target of plan.targetTimestampsUs) {
      const source = this.findClosestFrame(sourceFrames, target.timestampUs);
      const output = this.findClosestFrame(targetFrames, target.timestampUs);

      if (source && output) {
        const deltaUs = Math.abs(source.timestampUs - output.timestampUs);
        if (deltaUs <= maxAlignmentToleranceUs) {
          alignedPairs.push({
            positionType: target.positionType,
            sourceFrame: source,
            targetFrame: output,
            timestampDeltaUs: deltaUs,
          });
        }
      }
    }

    return alignedPairs;
  }

  private static findClosestFrame(
    frames: readonly FramePixelData[],
    targetUs: number,
  ): FramePixelData | undefined {
    if (frames.length === 0) return undefined;
    let closest = frames[0]!;
    let minDiff = Math.abs(closest.timestampUs - targetUs);

    for (let i = 1; i < frames.length; i++) {
      const diff = Math.abs(frames[i]!.timestampUs - targetUs);
      if (diff < minDiff) {
        minDiff = diff;
        closest = frames[i]!;
      }
    }

    return closest;
  }
}
