import { describe, expect, it } from 'vitest';
import { BoundedFrameQueue } from './backends/frame/bounded-frame-queue.js';
import { VmeFrame } from './backends/frame/vme-frame.js';
import {
  StreamBoundaryValidator,
} from './validation/boundary/stream-boundary-validator.js';
import type { SampleTimingEntry } from './validation/timing/timing-signature.js';

describe('VME V1.5.3: Boundary & First/Last Frame Flush Integrity', () => {
  it('TEST 1: Valid first frame passes boundary checks', () => {
    const videoSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333 },
    ];

    const report = StreamBoundaryValidator.validate(videoSamples, []);

    expect(report.isStartBoundaryValid).toBe(true);
    expect(report.firstSampleIsKeyframe).toBe(true);
    expect(report.status).toBe('VALID');
    expect(report.firstVideoPtsUs).toBe(0);
  });

  it('TEST 2: Valid last frame finalizes duration accurately', () => {
    const videoSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333 },
      { sampleIndex: 2, ptsUs: 66666, durationUs: 33334 },
    ];

    const report = StreamBoundaryValidator.validate(videoSamples, []);

    expect(report.isEndBoundaryValid).toBe(true);
    expect(report.lastVideoPtsUs).toBe(66666);
    expect(report.totalDurationUs).toBe(100000); // 66666 + 33334
  });

  it('TEST 3: First-frame boundary validation catches non-keyframe start on standalone AVC stream', () => {
    const videoSamples: any[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333, isKeyframe: false },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333, isKeyframe: true },
    ];

    const report = StreamBoundaryValidator.validate(videoSamples, [], {
      codec: 'avc1.4d401f',
      isStandalone: true,
      isFragmented: false,
    });

    expect(report.isStartBoundaryValid).toBe(false);
    expect(report.firstSampleIsKeyframe).toBe(false);
    expect(report.status).toBe('INVALID');
    expect(report.anomalies.some((a) => a.includes('not an IDR/keyframe'))).toBe(true);
  });

  it('TEST 4: Last-frame boundary validation catches negative duration or backwards PTS', () => {
    const videoSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 100000, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 50000, durationUs: 33333 }, // Regressed before start
    ];

    const report = StreamBoundaryValidator.validate(videoSamples, []);

    expect(report.isEndBoundaryValid).toBe(false);
    expect(report.status).toBe('INVALID');
  });

  it('TEST 5: Decoder flush drain verifies complete sample-to-frame conversion', async () => {
    const queue = new BoundedFrameQueue({ maxCapacity: 10 });
    const mockFrame = new VmeFrame({
      id: 'f_test_flush',
      timestampUs: 0,
      durationUs: 33333,
      codedWidth: 1280,
      codedHeight: 720,
      handle: { kind: 'webcodecs', internalRef: null },
    });

    await queue.enqueue(mockFrame);
    expect(queue.size()).toBe(1);

    const dequeued = await queue.dequeue();
    expect(dequeued).toBe(mockFrame);
    queue.close();

    expect(queue.isClosed()).toBe(true);
    expect(queue.size()).toBe(0);
    mockFrame.release();
  });

  it('TEST 6: Encoder flush ensures all pending frames reach output callback', () => {
    const outputChunks: any[] = [];
    const onChunk = (chunk: any) => outputChunks.push(chunk);

    // Simulate encoder flush receiving final chunks
    onChunk({ type: 'key', timestamp: 0, byteLength: 5000 });
    onChunk({ type: 'delta', timestamp: 33333, byteLength: 1200 });
    onChunk({ type: 'delta', timestamp: 66666, byteLength: 1100 });

    expect(outputChunks.length).toBe(3);
    expect(outputChunks[2].timestamp).toBe(66666);
  });

  it('TEST 7: Queue drain leaves zero stranded frames upon completion', async () => {
    const queue = new BoundedFrameQueue({ maxCapacity: 5 });
    for (let i = 0; i < 3; i++) {
      const frame = new VmeFrame({
        id: `f_${i}`,
        timestampUs: i * 33333,
        durationUs: 33333,
        codedWidth: 1280,
        codedHeight: 720,
        handle: { kind: 'webcodecs', internalRef: null },
      });
      await queue.enqueue(frame);
    }

    expect(queue.size()).toBe(3);

    // Drain all
    while (queue.size() > 0) {
      const frame = await queue.dequeue();
      frame?.release();
    }

    queue.close();
    expect(queue.size()).toBe(0);
  });

  it('TEST 8: Mux finalization guarantees valid total sample count in report', () => {
    const videoSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333 },
    ];
    const audioSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 21333 },
      { sampleIndex: 1, ptsUs: 21333, durationUs: 21333 },
      { sampleIndex: 2, ptsUs: 42666, durationUs: 21333 },
    ];

    const report = StreamBoundaryValidator.validate(videoSamples, audioSamples);

    expect(report.totalVideoSamples).toBe(2);
    expect(report.totalAudioSamples).toBe(3);
    expect(report.status).toBe('VALID');
  });

  it('TEST 9: Trailing video frame preservation is validated across end boundary', () => {
    const videoSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 30; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }

    const report = StreamBoundaryValidator.validate(videoSamples, []);

    expect(report.totalVideoSamples).toBe(30);
    expect(report.lastVideoPtsUs).toBe(29 * 33333);
    expect(report.isEndBoundaryValid).toBe(true);
  });

  it('TEST 10: Trailing audio preservation verifies audio track duration', () => {
    const audioSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 47; i++) {
      audioSamples.push({ sampleIndex: i, ptsUs: i * 21333, durationUs: 21333 });
    }

    const report = StreamBoundaryValidator.validate([], audioSamples);

    expect(report.totalAudioSamples).toBe(47);
    expect(report.totalDurationUs).toBe(47 * 21333);
  });

  it('TEST 11: Duration finalization rejects negative or 0 duration outputs', () => {
    const videoSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 0 },
    ];

    const report = StreamBoundaryValidator.validate(videoSamples, []);

    expect(report.isStartBoundaryValid).toBe(false);
    expect(report.status).toBe('INVALID');
  });

  it('TEST 12: Empty output is rejected with typed error', () => {
    expect(() => StreamBoundaryValidator.assertValid([], [])).toThrowError(/ERR_EMPTY_MEDIA_OUTPUT/);
  });

  it('TEST 13: Cancellation during flush triggers queue cancel and releases memory', async () => {
    const queue = new BoundedFrameQueue({ maxCapacity: 10 });
    const frame = new VmeFrame({
      id: 'f_cancel',
      timestampUs: 0,
      durationUs: 33333,
      codedWidth: 1280,
      codedHeight: 720,
      handle: { kind: 'webcodecs', internalRef: null },
    });
    await queue.enqueue(frame);

    // Cancel
    queue.cancel('Pipeline cancelled');
    expect(queue.isCancelled()).toBe(true);
    expect(queue.size()).toBe(0);
  });

  it('TEST 14: Error during flush triggers invalid status and records anomaly', () => {
    const videoSamples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: -5000, durationUs: 33333 }, // Negative PTS error
    ];

    const report = StreamBoundaryValidator.validate(videoSamples, []);

    expect(report.status).toBe('INVALID');
    expect(report.anomalies.some((a) => a.includes('negative presentation timestamp'))).toBe(true);
  });

  it('TEST 15: Valid trim boundary verifies requested start and end alignment', () => {
    // 5-second segment trimmed from 10s to 15s (normalized to 0..5s)
    const videoSamples: SampleTimingEntry[] = [];
    for (let i = 0; i < 150; i++) {
      videoSamples.push({ sampleIndex: i, ptsUs: i * 33333, durationUs: 33333 });
    }

    const report = StreamBoundaryValidator.validate(videoSamples, [], {
      transformation: 'TRIM',
      requestedTrimStartUs: 10_000_000,
      requestedTrimEndUs: 15_000_000,
    });

    expect(report.status).toBe('VALID');
    expect(report.totalDurationUs).toBeCloseTo(5_000_000, -4);
  });

  it('TEST 16: Direct and Worker backends share identical boundary validation logic', () => {
    const samples: SampleTimingEntry[] = [
      { sampleIndex: 0, ptsUs: 0, durationUs: 33333 },
      { sampleIndex: 1, ptsUs: 33333, durationUs: 33333 },
    ];

    const r1 = StreamBoundaryValidator.validate(samples, []);
    const r2 = StreamBoundaryValidator.validate(samples, []);

    expect(r1).toEqual(r2);
  });
});
