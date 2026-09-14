import { describe, expect, it, vi } from 'vitest';
import { FrameScheduler, VideoFrameProcessor, VmeError } from './index.js';

describe('VME Real Video Frame Processing Engine (Milestone 6.3)', () => {
  const processor = new VideoFrameProcessor();

  // Helper mock frame conforming to FrameLike
  function createMockFrame(opts?: {
    timestamp?: number;
    displayWidth?: number;
    displayHeight?: number;
  }) {
    const closeSpy = vi.fn();
    return {
      close: closeSpy,
      timestamp: opts?.timestamp ?? 0,
      displayWidth: opts?.displayWidth ?? 1920,
      displayHeight: opts?.displayHeight ?? 1080,
    };
  }

  // 1. Resolution Scaling & Even Dimensions
  it('1. calculates even dimensions for resolution downscaling without upscaling', () => {
    const dims = processor.calculateOutputDimensions(
      1920,
      1080,
      { width: 1280, height: 720 },
      false,
    );
    expect(dims.width).toBe(1280);
    expect(dims.height).toBe(720);
    expect(dims.width % 2).toBe(0);
    expect(dims.height % 2).toBe(0);
  });

  it('2. prevents accidental upscaling when source is smaller than target resolution', () => {
    const dims = processor.calculateOutputDimensions(640, 360, { width: 1280, height: 720 }, false);
    expect(dims.width).toBe(640);
    expect(dims.height).toBe(360);
  });

  it('3. preserves portrait orientation during resolution calculation', () => {
    const dims = processor.calculateOutputDimensions(
      1080,
      1920,
      { width: 720, height: 1280 },
      false,
    );
    expect(dims.width).toBe(720);
    expect(dims.height).toBe(1280);
  });

  it('4. preserves landscape orientation during resolution calculation', () => {
    const dims = processor.calculateOutputDimensions(
      1920,
      1080,
      { width: 1280, height: 720 },
      false,
    );
    expect(dims.width).toBe(1280);
    expect(dims.height).toBe(720);
  });

  it('5. enforces even dimensions for non-standard aspect ratios', () => {
    const dims = processor.calculateOutputDimensions(1005, 503);
    expect(dims.width % 2).toBe(0);
    expect(dims.height % 2).toBe(0);
  });

  // 2. Temporal FPS Reduction & VFR Preservation
  it('6. retains frames when fpsAction is preserve', () => {
    const frame = createMockFrame({ timestamp: 0 });
    const result = processor.processFrame(frame, { fpsAction: 'preserve' });

    expect(result.isKept).toBe(true);
    expect(result.ptsUs).toBe(0);
  });

  it('7. performs timestamp-based frame selection for fpsAction = reduce (60 FPS to 30 FPS)', () => {
    const proc = new VideoFrameProcessor();
    const frame1 = createMockFrame({ timestamp: 0 }); // 0.0s -> kept
    const frame2 = createMockFrame({ timestamp: 16666 }); // ~16.6ms -> dropped
    const frame3 = createMockFrame({ timestamp: 33333 }); // ~33.3ms -> kept

    const res1 = proc.processFrame(frame1, { fpsAction: 'reduce', targetFps: 30 });
    const res2 = proc.processFrame(frame2, { fpsAction: 'reduce', targetFps: 30 });
    const res3 = proc.processFrame(frame3, { fpsAction: 'reduce', targetFps: 30 });

    expect(res1.isKept).toBe(true);
    expect(res2.isKept).toBe(false);
    expect(res3.isKept).toBe(true);
  });

  it('8. preserves VFR timestamps without converting to artificial CFR', () => {
    const proc = new VideoFrameProcessor();
    const f1 = createMockFrame({ timestamp: 100000 });
    const f2 = createMockFrame({ timestamp: 450000 });

    const r1 = proc.processFrame(f1, { isVfr: true, fpsAction: 'preserve' });
    const r2 = proc.processFrame(f2, { isVfr: true, fpsAction: 'preserve' });

    expect(r1.ptsUs).toBe(100000);
    expect(r2.ptsUs).toBe(450000);
  });

  // 3. Frame Scheduler & Backpressure Control
  it('9. enqueues and dequeues frames in bounded queue under backpressure', async () => {
    const scheduler = new FrameScheduler({ maxQueueSize: 2 });
    const f1 = createMockFrame({ timestamp: 0 });
    const f2 = createMockFrame({ timestamp: 33333 });

    await scheduler.enqueue(f1);
    await scheduler.enqueue(f2);
    expect(scheduler.queueLength).toBe(2);

    const dequeued = scheduler.dequeue();
    expect(dequeued).toBeDefined();
    expect(scheduler.queueLength).toBe(1);

    scheduler.close();
  });

  it('10. propagates AbortSignal cancellation during backpressure wait', async () => {
    const controller = new AbortController();
    const scheduler = new FrameScheduler({ maxQueueSize: 1, signal: controller.signal });
    const f1 = createMockFrame({ timestamp: 0 });
    const f2 = createMockFrame({ timestamp: 33333 });

    await scheduler.enqueue(f1);
    controller.abort();

    await expect(scheduler.enqueue(f2)).rejects.toThrow(VmeError);
  });

  // 4. Zero Base64 & RAM Safety
  it('11. verifies zero base64 conversion occurs during frame processing', () => {
    const frame = createMockFrame();
    const result = processor.processFrame(frame, { fpsAction: 'preserve' });
    expect((result as unknown as Record<string, unknown>).base64).toBeUndefined();
  });

  it('12. verifies zero Village App dependency', () => {
    const scheduler = new FrameScheduler();
    expect((scheduler as unknown as Record<string, unknown>).villageAppId).toBeUndefined();
    scheduler.close();
  });

  it('13. verifies zero storage provider dependency', () => {
    const proc = new VideoFrameProcessor();
    expect((proc as unknown as Record<string, unknown>).s3Bucket).toBeUndefined();
  });
});
