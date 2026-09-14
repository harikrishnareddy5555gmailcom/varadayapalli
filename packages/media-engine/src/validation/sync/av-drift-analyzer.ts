/**
 * Universal Media Engine (VME) - Deep Audio/Video Synchronization & Continuous Drift Analyzer
 * Evaluates continuous A/V alignment, timeline drift rates, intermediate checkpoints,
 * local sync discontinuities, and multi-timescale normalization.
 */

import type { TransformationCategory } from '../../backends/frame/forensic-accounting.js';
import type { SampleTimingEntry } from '../timing/timing-signature.js';

export interface AvSyncCheckpoint {
  readonly positionFraction: number; // 0.0 to 1.0
  readonly mediaTimeUs: number;
  readonly videoPtsUs: number;
  readonly audioPtsUs: number;
  readonly offsetUs: number; // audioPts - videoPts
  readonly isWithinTolerance: boolean;
}

export interface AvDriftOptions {
  readonly toleranceMs?: number;
  readonly warningToleranceMs?: number;
  readonly checkpointCount?: number;
  readonly transformation?: TransformationCategory;
  readonly sourceVideoSamples?: readonly SampleTimingEntry[];
  readonly sourceAudioSamples?: readonly SampleTimingEntry[];
}

export interface AvDriftReport {
  readonly startOffsetUs: number;
  readonly endOffsetUs: number;
  readonly maxAbsoluteOffsetUs: number;
  readonly minOffsetUs: number;
  readonly accumulatedDriftUs: number;
  readonly driftRateUsPerSecond: number;
  readonly sampleCount: number;
  readonly thresholdCrossings: number;
  readonly discontinuityCount: number;
  readonly checkpoints: readonly AvSyncCheckpoint[];
  readonly synchronizationStatus: 'SYNCHRONIZED' | 'WARNING' | 'DESYNCHRONIZED';
  readonly anomalies: readonly string[];
  readonly details: readonly string[];
}

export class AvDriftAnalyzer {
  /**
   * Analyzes continuous A/V synchronization and drift across media timelines in O(N).
   */
  static analyze(
    videoSamples: readonly SampleTimingEntry[],
    audioSamples: readonly SampleTimingEntry[],
    options?: AvDriftOptions,
  ): AvDriftReport {
    const anomalies: string[] = [];
    const details: string[] = [];
    const toleranceMs = options?.toleranceMs ?? 50; // Hard 50ms quality contract
    const warningToleranceMs = options?.warningToleranceMs ?? 25; // 25ms advisory warning
    const toleranceUs = toleranceMs * 1000;
    const warningToleranceUs = warningToleranceMs * 1000;
    const checkpointSteps = options?.checkpointCount ?? 10; // 0%, 10%, 20%, ..., 100%

    if (videoSamples.length === 0 || audioSamples.length === 0) {
      return {
        startOffsetUs: 0,
        endOffsetUs: 0,
        maxAbsoluteOffsetUs: 0,
        minOffsetUs: 0,
        accumulatedDriftUs: 0,
        driftRateUsPerSecond: 0,
        sampleCount: 0,
        thresholdCrossings: 0,
        discontinuityCount: 0,
        checkpoints: [],
        synchronizationStatus: videoSamples.length === 0 && audioSamples.length === 0 ? 'SYNCHRONIZED' : 'WARNING',
        anomalies: ['Cannot compute continuous drift: stream lacks either video or audio samples'],
        details: [],
      };
    }

    const firstVideo = videoSamples[0]!;
    const lastVideo = videoSamples[videoSamples.length - 1]!;
    const firstAudio = audioSamples[0]!;
    const lastAudio = audioSamples[audioSamples.length - 1]!;

    const videoStartUs = firstVideo.ptsUs;
    const audioStartUs = firstAudio.ptsUs;
    const startOffsetUs = audioStartUs - videoStartUs;

    const videoLastDuration = firstVideo.durationUs ?? 33333;
    const audioLastDuration = firstAudio.durationUs ?? 21333;

    const videoEndUs = lastVideo.ptsUs + (lastVideo.durationUs ?? videoLastDuration);
    const audioEndUs = lastAudio.ptsUs + (lastAudio.durationUs ?? audioLastDuration);
    const endOffsetUs = audioEndUs - videoEndUs;

    const mediaDurationUs = Math.min(videoEndUs - videoStartUs, audioEndUs - audioStartUs);
    const durationSeconds = mediaDurationUs > 0 ? mediaDurationUs / 1_000_000 : 1;

    // Sample continuous checkpoints through the timeline
    const checkpoints: AvSyncCheckpoint[] = [];
    let thresholdCrossings = 0;
    let discontinuityCount = 0;
    let maxAbsoluteOffsetUs = 0;
    let minOffsetUs = Infinity;
    let lastCheckpointOffset: number | undefined;

    for (let step = 0; step <= checkpointSteps; step++) {
      const fraction = step / checkpointSteps;
      const targetTimeUs = Math.round(fraction * mediaDurationUs);

      // Find nearest video sample PTS around targetTimeUs
      const videoPts = this.findInterpolatedPts(videoSamples, videoStartUs + targetTimeUs);
      const audioPts = this.findInterpolatedPts(audioSamples, audioStartUs + targetTimeUs);

      const offsetUs = audioPts - videoPts;
      const absOffset = Math.abs(offsetUs);

      const relativeDriftUs = Math.abs(offsetUs - startOffsetUs);

      if (absOffset > maxAbsoluteOffsetUs) maxAbsoluteOffsetUs = absOffset;
      if (offsetUs < minOffsetUs) minOffsetUs = offsetUs;

      if (relativeDriftUs > warningToleranceUs) {
        thresholdCrossings += 1;
      }

      // Check for sudden local discontinuity (> 30ms jump between adjacent checkpoints)
      if (lastCheckpointOffset !== undefined) {
        const stepDelta = Math.abs(offsetUs - lastCheckpointOffset);
        if (stepDelta > 30000) {
          discontinuityCount += 1;
          anomalies.push(`Local A/V discontinuity of ${stepDelta}us at timeline ${(fraction * 100).toFixed(0)}%`);
        }
      }
      lastCheckpointOffset = offsetUs;

      checkpoints.push({
        positionFraction: fraction,
        mediaTimeUs: targetTimeUs,
        videoPtsUs: videoPts,
        audioPtsUs: audioPts,
        offsetUs,
        isWithinTolerance: absOffset <= toleranceUs,
      });
    }

    const accumulatedDriftUs = endOffsetUs - startOffsetUs;
    const driftRateUsPerSecond = Math.round(accumulatedDriftUs / durationSeconds);

    // Evaluate overall synchronization status
    let synchronizationStatus: 'SYNCHRONIZED' | 'WARNING' | 'DESYNCHRONIZED' = 'SYNCHRONIZED';
    if (Math.abs(endOffsetUs) > toleranceUs || maxAbsoluteOffsetUs > toleranceUs) {
      synchronizationStatus = 'DESYNCHRONIZED';
      anomalies.push(`A/V sync drift (${(maxAbsoluteOffsetUs / 1000).toFixed(1)}ms) exceeds hard tolerance (${toleranceMs}ms)`);
    } else if (Math.abs(endOffsetUs) > warningToleranceUs || thresholdCrossings > 0 || discontinuityCount > 0) {
      synchronizationStatus = 'WARNING';
      if (thresholdCrossings > 0) {
        anomalies.push(`A/V sync exceeded advisory warning threshold (${warningToleranceMs}ms) at ${thresholdCrossings} checkpoints`);
      }
    }

    details.push(`Initial A/V offset: ${(startOffsetUs / 1000).toFixed(2)}ms`);
    details.push(`Final A/V offset: ${(endOffsetUs / 1000).toFixed(2)}ms`);
    details.push(`Max absolute offset: ${(maxAbsoluteOffsetUs / 1000).toFixed(2)}ms`);
    details.push(`Accumulated drift: ${(accumulatedDriftUs / 1000).toFixed(2)}ms (${driftRateUsPerSecond}us/s)`);

    return {
      startOffsetUs,
      endOffsetUs,
      maxAbsoluteOffsetUs,
      minOffsetUs: minOffsetUs === Infinity ? 0 : minOffsetUs,
      accumulatedDriftUs,
      driftRateUsPerSecond,
      sampleCount: videoSamples.length + audioSamples.length,
      thresholdCrossings,
      discontinuityCount,
      checkpoints,
      synchronizationStatus,
      anomalies,
      details,
    };
  }

  /**
   * Binary search for nearest presentation timestamp corresponding to a target time.
   */
  private static findInterpolatedPts(samples: readonly SampleTimingEntry[], targetUs: number): number {
    if (samples.length === 0) return targetUs;
    if (samples.length === 1) return samples[0]!.ptsUs;

    let low = 0;
    let high = samples.length - 1;

    while (low <= high) {
      const mid = (low + high) >> 1;
      const sample = samples[mid]!;
      if (sample.ptsUs === targetUs) {
        return sample.ptsUs;
      }
      if (sample.ptsUs < targetUs) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    const idx1 = Math.max(0, Math.min(samples.length - 1, high));
    const idx2 = Math.max(0, Math.min(samples.length - 1, low));

    const pts1 = samples[idx1]!.ptsUs;
    const pts2 = samples[idx2]!.ptsUs;

    return Math.abs(pts1 - targetUs) <= Math.abs(pts2 - targetUs) ? pts1 : pts2;
  }
}
