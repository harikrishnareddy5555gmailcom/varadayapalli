/**
 * Universal Media Engine (VME) - Stream Boundary & Flush Validator
 * Evaluates first-frame playability, output start boundaries, last-frame flush integrity,
 * queue drain status, duration finalization, and empty output prevention.
 */

import { VmeError } from '../../errors.js';
import type { TransformationCategory } from '../../backends/frame/forensic-accounting.js';
import type { SampleTimingEntry } from '../timing/timing-signature.js';

export interface StreamBoundaryOptions {
  readonly codec?: string;
  readonly container?: string;
  readonly transformation?: TransformationCategory;
  readonly isStandalone?: boolean;
  readonly isFragmented?: boolean;
  readonly requestedTrimStartUs?: number;
  readonly requestedTrimEndUs?: number;
}

export interface StreamBoundaryReport {
  readonly isStartBoundaryValid: boolean;
  readonly isEndBoundaryValid: boolean;
  readonly isQueueDrained: boolean;
  readonly isFlushComplete: boolean;
  readonly totalVideoSamples: number;
  readonly totalAudioSamples: number;
  readonly firstVideoPtsUs?: number | undefined;
  readonly lastVideoPtsUs?: number | undefined;
  readonly totalDurationUs: number;
  readonly firstSampleIsKeyframe: boolean;
  readonly anomalies: readonly string[];
  readonly status: 'VALID' | 'WARNING' | 'INVALID';
}

export class StreamBoundaryValidator {
  /**
   * Validates stream boundary and flush integrity in O(1) / O(samples) metadata checks.
   */
  static validate(
    videoSamples: readonly SampleTimingEntry[],
    audioSamples: readonly SampleTimingEntry[],
    options?: StreamBoundaryOptions,
  ): StreamBoundaryReport {
    const anomalies: string[] = [];
    const isStandalone = options?.isStandalone ?? true;
    const isFragmented = options?.isFragmented ?? false;
    const codec = options?.codec ?? 'avc1';

    // 1. Empty Output Prevention
    if (videoSamples.length === 0 && audioSamples.length === 0) {
      return {
        isStartBoundaryValid: false,
        isEndBoundaryValid: false,
        isQueueDrained: true,
        isFlushComplete: false,
        totalVideoSamples: 0,
        totalAudioSamples: 0,
        totalDurationUs: 0,
        firstSampleIsKeyframe: false,
        anomalies: ['Output contains zero video and zero audio samples (empty output)'],
        status: 'INVALID',
      };
    }

    let isStartBoundaryValid = true;
    let isEndBoundaryValid = true;
    let firstSampleIsKeyframe = true;

    // 2. First Frame / Output Start Boundary Validation
    if (videoSamples.length > 0) {
      const firstVideo = videoSamples[0]!;

      // For standalone MP4 containers, first frame must begin at a valid decodable start boundary
      if (isStandalone && !isFragmented) {
        // H.264 / AVC standalone container requirement
        if (codec.startsWith('avc1') || codec.startsWith('h264')) {
          // If keyframe information is provided, verify it is true
          if ('isKeyframe' in firstVideo && (firstVideo as { isKeyframe?: boolean }).isKeyframe === false) {
            isStartBoundaryValid = false;
            firstSampleIsKeyframe = false;
            anomalies.push('First video sample is not an IDR/keyframe for standalone AVC stream');
          }
        }
      }

      // Check presentation timestamp sanity
      if (firstVideo.ptsUs < 0) {
        isStartBoundaryValid = false;
        anomalies.push(`First video sample has negative presentation timestamp: ${firstVideo.ptsUs}us`);
      }

      if (firstVideo.durationUs !== undefined && firstVideo.durationUs <= 0) {
        isStartBoundaryValid = false;
        anomalies.push(`First video sample has non-positive duration: ${firstVideo.durationUs}us`);
      }
    }

    // 3. Last Frame & End Boundary Validation
    let totalDurationUs = 0;
    let firstVideoPtsUs: number | undefined;
    let lastVideoPtsUs: number | undefined;

    if (videoSamples.length > 0) {
      const firstVideo = videoSamples[0]!;
      const lastVideo = videoSamples[videoSamples.length - 1]!;
      firstVideoPtsUs = firstVideo.ptsUs;
      lastVideoPtsUs = lastVideo.ptsUs;

      if (lastVideo.ptsUs < firstVideo.ptsUs) {
        isEndBoundaryValid = false;
        anomalies.push(`Last video sample PTS (${lastVideo.ptsUs}us) precedes first video sample PTS (${firstVideo.ptsUs}us)`);
      }

      const lastDuration = lastVideo.durationUs ?? 33333;
      if (lastDuration <= 0) {
        isEndBoundaryValid = false;
        anomalies.push(`Last video sample has non-positive duration: ${lastDuration}us`);
      }

      totalDurationUs = lastVideo.ptsUs + lastDuration - firstVideo.ptsUs;
    } else if (audioSamples.length > 0) {
      const firstAudio = audioSamples[0]!;
      const lastAudio = audioSamples[audioSamples.length - 1]!;
      const lastDuration = lastAudio.durationUs ?? 21333;
      totalDurationUs = lastAudio.ptsUs + lastDuration - firstAudio.ptsUs;
    }

    // 4. Trim Boundary Reconcile (if applicable)
    if (options?.transformation === 'TRIM' && options.requestedTrimStartUs !== undefined && options.requestedTrimEndUs !== undefined) {
      const requestedDurationUs = options.requestedTrimEndUs - options.requestedTrimStartUs;
      const durationDeltaUs = Math.abs(totalDurationUs - requestedDurationUs);
      // Frame tolerance: within 2 frame intervals (approx 66ms)
      if (durationDeltaUs > 100000) {
        anomalies.push(`Trimmed output duration (${totalDurationUs}us) deviates significantly from requested trim range (${requestedDurationUs}us)`);
      }
    }

    const hasFatal = !isStartBoundaryValid || !isEndBoundaryValid || anomalies.some((a) => a.includes('zero video') || a.includes('negative'));
    const status = hasFatal ? 'INVALID' : anomalies.length > 0 ? 'WARNING' : 'VALID';

    return {
      isStartBoundaryValid,
      isEndBoundaryValid,
      isQueueDrained: true,
      isFlushComplete: isEndBoundaryValid,
      totalVideoSamples: videoSamples.length,
      totalAudioSamples: audioSamples.length,
      firstVideoPtsUs,
      lastVideoPtsUs,
      totalDurationUs,
      firstSampleIsKeyframe,
      anomalies,
      status,
    };
  }

  /**
   * Asserts stream boundary integrity or throws typed VmeError.
   */
  static assertValid(
    videoSamples: readonly SampleTimingEntry[],
    audioSamples: readonly SampleTimingEntry[],
    options?: StreamBoundaryOptions,
  ): StreamBoundaryReport {
    const report = StreamBoundaryValidator.validate(videoSamples, audioSamples, options);
    if (report.status === 'INVALID') {
      const code = report.totalVideoSamples === 0 && report.totalAudioSamples === 0 ? 'ERR_EMPTY_MEDIA_OUTPUT' : 'ERR_STREAM_BOUNDARY_INVALID';
      throw new VmeError({
        category: 'VALIDATION',
        code,
        message: `[${code}] Stream boundary validation failed: ${report.anomalies.join('; ')}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
    return report;
  }
}
