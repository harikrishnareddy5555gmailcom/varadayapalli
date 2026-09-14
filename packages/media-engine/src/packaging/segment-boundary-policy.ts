/**
 * Universal Media Engine (VME) - Segment Boundary Policy (V2.9)
 * Computes deterministic segment boundaries respecting keyframe/sample boundaries without timestamp rewriting.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

export interface SegmentInterval {
  readonly sequenceNumber: number;
  readonly startTimeSeconds: number;
  readonly endTimeSeconds: number;
  readonly durationSeconds: number;
  readonly isKeyframeAligned: boolean;
}

export interface SegmentBoundaryPolicyOptions {
  readonly targetDurationSeconds: number; // e.g. 2, 4, 6
  readonly minDurationSeconds?: number | undefined;
  readonly maxDurationSeconds?: number | undefined;
}

export class SegmentBoundaryPolicy {
  readonly targetDurationSeconds: number;
  readonly minDurationSeconds: number;
  readonly maxDurationSeconds: number;

  constructor(options: SegmentBoundaryPolicyOptions) {
    if (!options || !Number.isFinite(options.targetDurationSeconds) || options.targetDurationSeconds <= 0) {
      throw new Error(`Invalid targetDurationSeconds: ${options?.targetDurationSeconds}. Must be a finite number > 0`);
    }

    this.targetDurationSeconds = options.targetDurationSeconds;
    this.minDurationSeconds = options.minDurationSeconds ?? Math.max(0.5, options.targetDurationSeconds * 0.5);
    this.maxDurationSeconds = options.maxDurationSeconds ?? options.targetDurationSeconds * 1.5;
  }

  /**
   * Calculates segment intervals across a media timeline.
   * If keyframe timestamps are supplied, cuts are aligned to the nearest preceding/following keyframe.
   * Never invents or mutates media sample timestamps.
   */
  calculateBoundaries(
    totalDurationSeconds: number,
    keyframeTimestampsSeconds?: readonly number[] | undefined,
  ): readonly SegmentInterval[] {
    if (!Number.isFinite(totalDurationSeconds) || totalDurationSeconds <= 0) {
      return [];
    }

    // If media is shorter than target duration, produce a single segment
    if (totalDurationSeconds <= this.targetDurationSeconds) {
      return [
        Object.freeze({
          sequenceNumber: 0,
          startTimeSeconds: 0.0,
          endTimeSeconds: totalDurationSeconds,
          durationSeconds: totalDurationSeconds,
          isKeyframeAligned: true,
        }),
      ];
    }

    const intervals: SegmentInterval[] = [];

    if (keyframeTimestampsSeconds && keyframeTimestampsSeconds.length > 0) {
      // Sort & filter valid keyframe timestamps
      const sortedKeyframes = Array.from(
        new Set(
          keyframeTimestampsSeconds.filter(
            (t) => Number.isFinite(t) && t >= 0 && t <= totalDurationSeconds,
          ),
        ),
      ).sort((a, b) => a - b);

      let currentStart = 0.0;
      let seq = 0;

      while (currentStart < totalDurationSeconds) {
        const idealCut = currentStart + this.targetDurationSeconds;

        if (idealCut >= totalDurationSeconds) {
          intervals.push(
            Object.freeze({
              sequenceNumber: seq,
              startTimeSeconds: currentStart,
              endTimeSeconds: totalDurationSeconds,
              durationSeconds: totalDurationSeconds - currentStart,
              isKeyframeAligned: true,
            }),
          );
          break;
        }

        // Find best keyframe near idealCut within [minDuration, maxDuration]
        let bestKeyframe: number | null = null;
        let minDiff = Number.POSITIVE_INFINITY;

        for (const kf of sortedKeyframes) {
          if (kf <= currentStart) continue;
          const segDur = kf - currentStart;
          if (segDur < this.minDurationSeconds) continue;
          if (segDur > this.maxDurationSeconds && bestKeyframe !== null) break;

          const diff = Math.abs(kf - idealCut);
          if (diff < minDiff) {
            minDiff = diff;
            bestKeyframe = kf;
          }
        }

        const cutPoint = bestKeyframe ?? idealCut;
        const duration = cutPoint - currentStart;

        intervals.push(
          Object.freeze({
            sequenceNumber: seq,
            startTimeSeconds: currentStart,
            endTimeSeconds: cutPoint,
            durationSeconds: duration,
            isKeyframeAligned: bestKeyframe !== null,
          }),
        );

        currentStart = cutPoint;
        seq++;
      }
    } else {
      // Uniform mathematical intervals when no keyframe timing table is supplied
      let currentStart = 0.0;
      let seq = 0;

      while (currentStart < totalDurationSeconds) {
        const nextEnd = Math.min(totalDurationSeconds, currentStart + this.targetDurationSeconds);
        const duration = nextEnd - currentStart;

        intervals.push(
          Object.freeze({
            sequenceNumber: seq,
            startTimeSeconds: currentStart,
            endTimeSeconds: nextEnd,
            durationSeconds: duration,
            isKeyframeAligned: false,
          }),
        );

        currentStart = nextEnd;
        seq++;
      }
    }

    return Object.freeze(intervals);
  }
}
