/**
 * Universal Media Engine (VME) - Fragment Boundary Planner (V3.0)
 * Deterministically groups encoded media samples into keyframe-aligned fragment groups.
 * Preserves original sample order, PTS, DTS, durations, and flags without modification.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { EncodedMediaSample } from './physical-packaging-types.js';

export interface SampleFragmentGroup {
  readonly sequenceNumber: number;
  readonly samples: readonly EncodedMediaSample[];
  readonly startTimeSeconds: number;
  readonly durationSeconds: number;
  readonly endTimeSeconds: number;
  readonly startDtsTicks: number;
  readonly containsKeyframe: boolean;
}

export interface FragmentBoundaryPlannerOptions {
  readonly targetDurationSeconds: number; // e.g. 2, 4, 6
  readonly minDurationSeconds?: number | undefined;
  readonly maxDurationSeconds?: number | undefined;
}

export class FragmentBoundaryPlanner {
  readonly targetDurationSeconds: number;
  readonly minDurationSeconds: number;
  readonly maxDurationSeconds: number;

  constructor(options: FragmentBoundaryPlannerOptions) {
    if (!options || !Number.isFinite(options.targetDurationSeconds) || options.targetDurationSeconds <= 0) {
      throw new Error(
        `Invalid targetDurationSeconds: ${options?.targetDurationSeconds}. Must be a finite number > 0`,
      );
    }

    this.targetDurationSeconds = options.targetDurationSeconds;
    this.minDurationSeconds = options.minDurationSeconds ?? Math.max(0.5, options.targetDurationSeconds * 0.5);
    this.maxDurationSeconds = options.maxDurationSeconds ?? options.targetDurationSeconds * 1.5;
  }

  /**
   * Plans fragment boundaries across a sequence of encoded media samples.
   * Aligns fragment boundaries to keyframes where present.
   */
  plan(samples: readonly EncodedMediaSample[]): readonly SampleFragmentGroup[] {
    if (!samples || samples.length === 0) {
      return [];
    }

    const groups: SampleFragmentGroup[] = [];
    let currentBatch: EncodedMediaSample[] = [];
    let currentBatchDurationTicks = 0;
    let sequenceNumber = 0;

    const timescale = samples[0]!.timescale;
    const targetTicks = this.targetDurationSeconds * timescale;
    const minTicks = this.minDurationSeconds * timescale;
    const maxTicks = this.maxDurationSeconds * timescale;

    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i]!;

      // Check if we should cut a new fragment at this sample:
      // Condition: currentBatch has samples, duration >= minTicks, and (sample is keyframe or duration >= maxTicks)
      const shouldCut =
        currentBatch.length > 0 &&
        currentBatchDurationTicks >= minTicks &&
        (sample.isKeyframe || currentBatchDurationTicks >= targetTicks || currentBatchDurationTicks >= maxTicks);

      if (shouldCut) {
        const firstSample = currentBatch[0]!;
        const startPts = firstSample.ptsTicks / timescale;
        const durationSec = currentBatchDurationTicks / timescale;

        groups.push(
          Object.freeze({
            sequenceNumber,
            samples: Object.freeze(currentBatch),
            startTimeSeconds: startPts,
            durationSeconds: durationSec,
            endTimeSeconds: startPts + durationSec,
            startDtsTicks: firstSample.dtsTicks,
            containsKeyframe: currentBatch.some((s) => s.isKeyframe),
          }),
        );

        currentBatch = [];
        currentBatchDurationTicks = 0;
        sequenceNumber++;
      }

      currentBatch.push(sample);
      currentBatchDurationTicks += sample.durationTicks;
    }

    // Flush remaining samples in the final fragment
    if (currentBatch.length > 0) {
      const firstSample = currentBatch[0]!;
      const startPts = firstSample.ptsTicks / timescale;
      const durationSec = currentBatchDurationTicks / timescale;

      groups.push(
        Object.freeze({
          sequenceNumber,
          samples: Object.freeze(currentBatch),
          startTimeSeconds: startPts,
          durationSeconds: durationSec,
          endTimeSeconds: startPts + durationSec,
          startDtsTicks: firstSample.dtsTicks,
          containsKeyframe: currentBatch.some((s) => s.isKeyframe),
        }),
      );
    }

    return Object.freeze(groups);
  }
}
