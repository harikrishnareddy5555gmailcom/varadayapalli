/**
 * Universal Media Engine (VME) - Deterministic A/V Synchronization Validator (V3.0)
 * Evaluates audio/video presentation timeline alignment, start/end offsets, and maximum sync delta.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { EncodedMediaSample } from '../physical-packaging-types.js';

export interface AvSyncTrackTimeline {
  readonly trackId: number;
  readonly mediaType: 'video' | 'audio';
  readonly timescale: number;
  readonly samples: readonly EncodedMediaSample[];
}

export interface AvSyncValidationOptions {
  readonly maxDesyncThresholdMs?: number | undefined; // Default 50ms
}

export interface AvSyncValidationResult {
  readonly isValid: boolean;
  readonly status: 'PASS' | 'FAIL' | 'NOT_APPLICABLE';
  readonly videoTrackId?: number | undefined;
  readonly audioTrackId?: number | undefined;
  readonly videoStartSeconds?: number | undefined;
  readonly audioStartSeconds?: number | undefined;
  readonly videoEndSeconds?: number | undefined;
  readonly audioEndSeconds?: number | undefined;
  readonly startOffsetMs: number;
  readonly endOffsetMs: number;
  readonly maxObservedDeltaMs: number;
  readonly thresholdMs: number;
  readonly evidence: string;
  readonly errors: readonly string[];
}

export class AvSyncValidator {
  /**
   * Deterministically validates presentation timeline synchronization between video and audio tracks.
   * Never repairs, shifts, or synthesizes timestamps.
   */
  static validate(
    videoTimeline: AvSyncTrackTimeline | undefined,
    audioTimeline: AvSyncTrackTimeline | undefined,
    options?: AvSyncValidationOptions,
  ): AvSyncValidationResult {
    const thresholdMs = options?.maxDesyncThresholdMs ?? 50.0;
    const errors: string[] = [];

    if (!videoTimeline || !audioTimeline) {
      return Object.freeze({
        isValid: true,
        status: 'NOT_APPLICABLE',
        startOffsetMs: 0,
        endOffsetMs: 0,
        maxObservedDeltaMs: 0,
        thresholdMs,
        evidence: 'Single-track or missing track: A/V sync validation not applicable',
        errors: Object.freeze([]),
      });
    }

    if (videoTimeline.samples.length === 0 || audioTimeline.samples.length === 0) {
      errors.push('Cannot validate A/V sync with empty sample set in one or both tracks');
      return Object.freeze({
        isValid: false,
        status: 'FAIL',
        videoTrackId: videoTimeline.trackId,
        audioTrackId: audioTimeline.trackId,
        startOffsetMs: 0,
        endOffsetMs: 0,
        maxObservedDeltaMs: 0,
        thresholdMs,
        evidence: 'Empty sample set in video or audio track',
        errors: Object.freeze(errors),
      });
    }

    const vFirst = videoTimeline.samples[0]!;
    const vLast = videoTimeline.samples[videoTimeline.samples.length - 1]!;
    const aFirst = audioTimeline.samples[0]!;
    const aLast = audioTimeline.samples[audioTimeline.samples.length - 1]!;

    const vTimescale = videoTimeline.timescale;
    const aTimescale = audioTimeline.timescale;

    const vStartSeconds = vFirst.ptsTicks / vTimescale;
    const vEndSeconds = (vLast.ptsTicks + vLast.durationTicks) / vTimescale;

    const aStartSeconds = aFirst.ptsTicks / aTimescale;
    const aEndSeconds = (aLast.ptsTicks + aLast.durationTicks) / aTimescale;

    const startOffsetMs = Math.abs(vStartSeconds - aStartSeconds) * 1000.0;
    const endOffsetMs = Math.abs(vEndSeconds - aEndSeconds) * 1000.0;

    // Calculate maximum delta across start and end boundaries
    const maxObservedDeltaMs = Math.max(startOffsetMs, endOffsetMs);

    const isWithinThreshold = maxObservedDeltaMs <= thresholdMs;
    if (!isWithinThreshold) {
      errors.push(
        `A/V synchronization exceeded threshold: max delta ${maxObservedDeltaMs.toFixed(2)}ms > threshold ${thresholdMs.toFixed(2)}ms (start offset: ${startOffsetMs.toFixed(2)}ms, end offset: ${endOffsetMs.toFixed(2)}ms)`,
      );
    }

    const evidence = `[A/V SYNC] Video Track ${videoTimeline.trackId} [${vStartSeconds.toFixed(3)}s - ${vEndSeconds.toFixed(3)}s] vs Audio Track ${audioTimeline.trackId} [${aStartSeconds.toFixed(3)}s - ${aEndSeconds.toFixed(3)}s]. Start Delta: ${startOffsetMs.toFixed(2)}ms, End Delta: ${endOffsetMs.toFixed(2)}ms, Max Delta: ${maxObservedDeltaMs.toFixed(2)}ms, Threshold: ${thresholdMs.toFixed(2)}ms. Verdict: ${isWithinThreshold ? 'PASS' : 'FAIL'}`;

    return Object.freeze({
      isValid: isWithinThreshold && errors.length === 0,
      status: isWithinThreshold && errors.length === 0 ? 'PASS' : 'FAIL',
      videoTrackId: videoTimeline.trackId,
      audioTrackId: audioTimeline.trackId,
      videoStartSeconds: vStartSeconds,
      audioStartSeconds: aStartSeconds,
      videoEndSeconds: vEndSeconds,
      audioEndSeconds: aEndSeconds,
      startOffsetMs,
      endOffsetMs,
      maxObservedDeltaMs,
      thresholdMs,
      evidence,
      errors: Object.freeze(errors),
    });
  }
}
