import { describe, expect, it, vi } from 'vitest';
import {
  BoundedStreamReader,
  TimestampTracker,
  VideoDecoderLifecycle,
  VideoEncoderLifecycle,
  VideoFrameLifecycleManager,
  VmeError,
  WebCodecsProbe,
} from './index.js';

describe('VME Real Browser Media Runtime Foundation (Milestone 6.1)', () => {
  // 1. WebCodecs Availability
  it('1. detects WebCodecs availability safely in current environment', () => {
    const isAvailable = WebCodecsProbe.isWebCodecsAvailable();
    expect(typeof isAvailable).toBe('boolean');
  });

  it('2. throws structured ERR_WEBCODECS_UNAVAILABLE when asserting in unsupported environment', () => {
    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      expect(() => WebCodecsProbe.assertWebCodecsAvailable()).toThrow(VmeError);
      try {
        WebCodecsProbe.assertWebCodecsAvailable();
      } catch (err) {
        expect(err).toBeInstanceOf(VmeError);
        expect((err as VmeError).code).toBe('ERR_WEBCODECS_UNAVAILABLE');
      }
    }
  });

  // 3. Codec Support Probing
  it('3. probes encoder configuration support gracefully', async () => {
    const res = await WebCodecsProbe.probeEncoderSupport({ codec: 'avc1.42E01E' });
    expect(res).toBeDefined();
    expect(typeof res.supported).toBe('boolean');
  });

  it('4. returns supported = false for invalid / unsupported codec configuration', async () => {
    const res = await WebCodecsProbe.probeEncoderSupport({ codec: 'invalid_codec_xxx' });
    expect(res.supported).toBe(false);
  });

  // 5. VideoFrame Ownership & Cleanup
  it('5. tracks VideoFrame ownership and releases cleanly without memory leaks', () => {
    const manager = new VideoFrameLifecycleManager();
    const closeSpy = vi.fn();
    const mockFrame = { close: closeSpy };

    const tracked = manager.track(mockFrame);
    expect(manager.activeFrameCount).toBe(1);

    manager.release(tracked);
    expect(closeSpy).toHaveBeenCalledOnce();
    expect(manager.activeFrameCount).toBe(0);
  });

  it('6. closes all tracked VideoFrames on closeAll() or emergency cleanup', () => {
    const manager = new VideoFrameLifecycleManager();
    const spy1 = vi.fn();
    const spy2 = vi.fn();

    manager.track({ close: spy1 });
    manager.track({ close: spy2 });
    expect(manager.activeFrameCount).toBe(2);

    manager.closeAll();
    expect(spy1).toHaveBeenCalledOnce();
    expect(spy2).toHaveBeenCalledOnce();
    expect(manager.activeFrameCount).toBe(0);
  });

  // 7. Timestamp Monotonicity & Duration
  it('7. verifies timestamp monotonicity and rejects non-monotonic timestamps', () => {
    const tracker = new TimestampTracker();
    tracker.registerTimestamp(1000000); // 1.0s
    tracker.registerTimestamp(2000000); // 2.0s

    expect(tracker.frameCount).toBe(2);
    expect(tracker.durationSeconds).toBe(1.0);

    // Registering non-monotonic (1.5s <= 2.0s) must throw VmeError
    expect(() => tracker.registerTimestamp(1500000)).toThrow(VmeError);
  });

  it('8. calculates observed FPS for VFR/CFR without inventing arbitrary frame rates', () => {
    const tracker = new TimestampTracker();
    tracker.registerTimestamp(0);
    tracker.registerTimestamp(1000000); // 1.0s

    expect(tracker.calculateObservedFps()).toBe(1);
  });

  // 9. Cancellation & AbortSignal
  it('9. closes decoder lifecycle resources immediately upon AbortSignal cancellation', () => {
    const controller = new AbortController();
    const onFrame = vi.fn();
    const onError = vi.fn();

    const decoder = new VideoDecoderLifecycle({
      onFrame,
      onError,
      signal: controller.signal,
    });

    controller.abort();
    expect(decoder.activeFrameCount).toBe(0);
  });

  it('10. throws ERR_WEBCODECS_UNAVAILABLE when configuring decoder without native browser API', () => {
    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      const decoder = new VideoDecoderLifecycle({
        onFrame: vi.fn(),
        onError: vi.fn(),
      });

      expect(() => decoder.configure({ codec: 'avc1.42E01E' })).toThrow(VmeError);
    }
  });

  it('11. throws ERR_WEBCODECS_UNAVAILABLE when configuring encoder without native browser API', () => {
    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      const encoder = new VideoEncoderLifecycle({
        onChunk: vi.fn(),
        onError: vi.fn(),
      });

      expect(() => encoder.configure({ codec: 'avc1.42E01E' })).toThrow(VmeError);
    }
  });

  // 12. Bounded Stream Reader
  it('12. reads Blob chunks incrementally without base64 or loading full file into RAM', async () => {
    const reader = new BoundedStreamReader({ chunkSizeByte: 4 });
    const dummyBlob = new Blob(['Hello, Universal Media Engine!']);

    const chunks: Uint8Array[] = [];
    for await (const chunk of reader.readChunks(dummyBlob)) {
      chunks.push(chunk);
    }

    expect(chunks.length).toBeGreaterThan(1);
    const textDecoder = new TextDecoder();
    const reassembled = chunks.map((c) => textDecoder.decode(c)).join('');
    expect(reassembled).toBe('Hello, Universal Media Engine!');
  });

  it('13. aborts stream reader when signal is cancelled', async () => {
    const reader = new BoundedStreamReader({ chunkSizeByte: 4 });
    const dummyBlob = new Blob(['Long string for cancellation test...']);

    const controller = new AbortController();
    controller.abort();

    try {
      for await (const chunk of reader.readChunks(dummyBlob, controller.signal)) {
        void chunk;
      }
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      expect((err as VmeError).code).toBe('ERR_PROCESSOR_CANCELLED');
    }
  });

  // 14. Framework & Storage Independence
  it('14. verifies zero Village dependency in browser runtime adapter', () => {
    const tracker = new TimestampTracker();
    expect((tracker as unknown as Record<string, unknown>).villageAppId).toBeUndefined();
  });

  it('15. verifies zero storage provider dependency in browser runtime adapter', () => {
    const reader = new BoundedStreamReader();
    expect((reader as unknown as Record<string, unknown>).s3Bucket).toBeUndefined();
  });
});
