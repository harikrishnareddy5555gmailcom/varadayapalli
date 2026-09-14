/**
 * Universal Media Engine (VME) - V1.5.5 Negative Fixture Suite
 * Category D: Boundary & Flush Integrity Negative Cases
 */

import { describe, expect, it } from 'vitest';
import { StreamBoundaryValidator } from './validation/boundary/stream-boundary-validator.js';

describe('VME V1.5.5 Negative Fixtures: Boundary & Flush Integrity', () => {
  it('TEST 1: First video sample is non-IDR/delta frame triggers FIRST_FRAME_NOT_IDR and fails validation', () => {
    const videoSamples = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333, isKeyframe: false },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333, isKeyframe: false },
    ];
    const audioSamples = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
    ];

    const result = StreamBoundaryValidator.validate(videoSamples, audioSamples, { codec: 'avc1.42e01e' });

    expect(result.status).toBe('INVALID');
    expect(result.firstSampleIsKeyframe).toBe(false);
    expect(result.isStartBoundaryValid).toBe(false);
    expect(result.anomalies.some((a) => a.includes('not an IDR/keyframe'))).toBe(true);
  });

  it('TEST 2: Negative start PTS triggers start boundary error', () => {
    const videoSamples = [
      { sampleIndex: 0, ptsUs: -100000, durationUs: 33333, isKeyframe: true },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333, isKeyframe: false },
    ];
    const audioSamples = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
    ];

    const result = StreamBoundaryValidator.validate(videoSamples, audioSamples);

    expect(result.status).toBe('INVALID');
    expect(result.isStartBoundaryValid).toBe(false);
    expect(result.anomalies.some((a) => a.includes('negative presentation timestamp'))).toBe(true);
  });

  it('TEST 3: Non-positive final sample duration triggers end boundary defect', () => {
    const videoSamples = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333, isKeyframe: true },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 0, isKeyframe: false }, // Non-positive final duration
    ];
    const audioSamples = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
    ];

    const result = StreamBoundaryValidator.validate(videoSamples, audioSamples);

    expect(result.status).toBe('INVALID');
    expect(result.isEndBoundaryValid).toBe(false);
    expect(result.anomalies.some((a) => a.includes('non-positive duration'))).toBe(true);
  });

  it('TEST 4: Last sample PTS preceding first sample PTS is rejected', () => {
    const videoSamples = [
      { sampleIndex: 0, ptsUs: 100000, durationUs: 33333, isKeyframe: true },
      { sampleIndex: 1, ptsUs: 50000, durationUs: 33333, isKeyframe: false }, // Reversal
    ];
    const audioSamples = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
    ];

    const result = StreamBoundaryValidator.validate(videoSamples, audioSamples);

    expect(result.status).toBe('INVALID');
    expect(result.isEndBoundaryValid).toBe(false);
    expect(result.anomalies.some((a) => a.includes('precedes first video sample PTS'))).toBe(true);
  });

  it('TEST 5: Empty output (0 video and 0 audio samples generated) triggers rejection and denied certification', () => {
    const result = StreamBoundaryValidator.validate([], []);

    expect(result.status).toBe('INVALID');
    expect(result.isStartBoundaryValid).toBe(false);
    expect(result.anomalies.some((a) => a.includes('empty output'))).toBe(true);
  });

  it('TEST 6: Stream boundary validator preserves forensic boundary details in report', () => {
    const videoSamples = [
      { sampleIndex: 0, ptsUs: 50000, durationUs: 33333, isKeyframe: false },
    ];
    const audioSamples = [
      { sampleIndex: 0, ptsUs: 50000, durationUs: 21333 },
    ];

    const result = StreamBoundaryValidator.validate(videoSamples, audioSamples, { codec: 'avc1.42e01e' });

    expect(result.firstVideoPtsUs).toBe(50000);
    expect(result.lastVideoPtsUs).toBe(50000);
    expect(result.totalVideoSamples).toBe(1);
    expect(result.totalAudioSamples).toBe(1);
    expect(result.anomalies.length).toBeGreaterThan(0);
  });
});
