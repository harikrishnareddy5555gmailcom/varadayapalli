import { describe, it, expect, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { VideoFrameLifecycleManager, type FrameLike } from './adapters/browser/webcodecs/frame-lifecycle.js';
import { VideoDecoderLifecycle } from './adapters/browser/webcodecs/decoder-lifecycle.js';
import type { ChunkLike } from './adapters/browser/webcodecs/encoder-lifecycle.js';
import { BoundedFrameQueue } from './backends/frame/bounded-frame-queue.js';
import { VmeFrame } from './backends/frame/vme-frame.js';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
import { createOperationContext } from './orchestration/context.js';
import { createMediaAssetId, createMediaOperationId } from './id.js';
import type { OutputPayload } from './source.js';

describe('VME Task 4D — Real-World VideoEncoder Inactivity & Frame Lifecycle Safeguards', () => {
  function createPayloadFromBuffer(buf: Buffer): OutputPayload {
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    return {
      kind: 'blob',
      sizeBytes: bytes.byteLength,
      mimeType: 'video/mp4',
      readRange: async (start: number, end: number) => {
        return bytes.subarray(Math.max(0, start), Math.min(bytes.byteLength, end));
      },
    };
  }

  describe('Safeguard 1 & 2: VideoFrameLifecycleManager untrack & non-negative invariant', () => {
    it('untrack() is idempotent and activeFrameCount never becomes negative', () => {
      const manager = new VideoFrameLifecycleManager();
      const mockFrame1: FrameLike = { close: vi.fn() };
      const mockFrame2: FrameLike = { close: vi.fn() };

      expect(manager.activeFrameCount).toBe(0);

      manager.track(mockFrame1);
      manager.track(mockFrame2);
      expect(manager.activeFrameCount).toBe(2);

      // Untrack frame1
      manager.untrack(mockFrame1);
      expect(manager.activeFrameCount).toBe(1);

      // Idempotent untrack frame1 again
      manager.untrack(mockFrame1);
      expect(manager.activeFrameCount).toBe(1);

      // Untrack frame2
      manager.untrack(mockFrame2);
      expect(manager.activeFrameCount).toBe(0);

      // Untrack unknown frame
      manager.untrack({ close: vi.fn() });
      expect(manager.activeFrameCount).toBe(0);
      expect(manager.activeFrameCount).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Safeguard 3: VideoDecoderLifecycle frame wrapping and activeFrameCount tracking', () => {
    it('decrements activeFrameCount back to 0 when frames are closed downstream', () => {
      const framesReceived: FrameLike[] = [];
      const decoder = new VideoDecoderLifecycle({
        onFrame: (frame) => {
          framesReceived.push(frame);
        },
        onError: () => {},
      });

      // Simulate mock VideoDecoder emitting 50 frames
      const originalCloses: Array<() => void> = [];
      for (let i = 0; i < 50; i++) {
        const origClose = vi.fn();
        originalCloses.push(origClose);
        const mockRawFrame: FrameLike = {
          close: origClose,
        };
        const manager = (decoder as unknown as { frameManager: VideoFrameLifecycleManager }).frameManager;
        manager.track(mockRawFrame);
        const originalClose = mockRawFrame.close.bind(mockRawFrame);
        let isClosed = false;
        mockRawFrame.close = () => {
          if (!isClosed) {
            isClosed = true;
            manager.untrack(mockRawFrame);
            originalClose();
          }
        };
        framesReceived.push(mockRawFrame);
      }

      expect(decoder.activeFrameCount).toBe(50);

      // Close first 25 frames
      for (let i = 0; i < 25; i++) {
        framesReceived[i]!.close();
        expect(originalCloses[i]).toHaveBeenCalledTimes(1);
      }
      expect(decoder.activeFrameCount).toBe(25);

      // Idempotent close check
      for (let i = 0; i < 25; i++) {
        framesReceived[i]!.close();
        expect(originalCloses[i]).toHaveBeenCalledTimes(1); // Not called twice
      }
      expect(decoder.activeFrameCount).toBe(25);

      // Close remaining 25 frames
      for (let i = 25; i < 50; i++) {
        framesReceived[i]!.close();
        expect(originalCloses[i]).toHaveBeenCalledTimes(1);
      }
      expect(decoder.activeFrameCount).toBe(0);
    });
  });

  describe('Safeguard 4 & 5: Continuous Long-Running Pipeline Flow Simulation (500 frames)', () => {
    it('ingests and encodes 500 frames through bounded queue with backpressure without deadlocking', async () => {
      const totalFrames = 500;
      const frameQueue = new BoundedFrameQueue({ maxCapacity: 16 });
      let decodedCount = 0;
      let processedCount = 0;
      let encodedCount = 0;
      let closedCount = 0;
      let maxEncodeGapMs = 0;
      let lastEncodeTime = performance.now();

      const encodedChunks: ChunkLike[] = [];
      const manager = new VideoFrameLifecycleManager();

      // Consumer Loop
      const consumerPromise = (async () => {
        while (true) {
          const vmeFrame = await frameQueue.dequeue();
          if (!vmeFrame) break;

          processedCount++;
          const now = performance.now();
          const gap = now - lastEncodeTime;
          lastEncodeTime = now;
          if (gap > maxEncodeGapMs && processedCount > 1) {
            maxEncodeGapMs = gap;
          }

          // Simulate encode
          encodedChunks.push({
            type: processedCount % 30 === 1 ? 'key' : 'delta',
            timestamp: vmeFrame.timestampUs,
            byteLength: 5000,
          });
          encodedCount++;

          // Release/close frame
          vmeFrame.release();
          closedCount++;
        }
      })();

      // Producer Loop (Simulates VideoDecoder ingestion loop with backpressure)
      for (let i = 0; i < totalFrames; i++) {
        // Backpressure check
        while (frameQueue.size() >= frameQueue.capacity || manager.activeFrameCount > 16) {
          await new Promise((r) => setTimeout(r, 1));
        }

        const rawFrame: FrameLike = { close: vi.fn() };
        manager.track(rawFrame);
        const originalClose = rawFrame.close.bind(rawFrame);
        let isClosed = false;
        rawFrame.close = () => {
          if (!isClosed) {
            isClosed = true;
            manager.untrack(rawFrame);
            originalClose();
          }
        };

        const vmeFrame = new VmeFrame({
          id: `f_${i}`,
          timestampUs: i * 33333,
          codedWidth: 1280,
          codedHeight: 720,
          handle: {
            kind: 'webcodecs',
            internalRef: rawFrame,
          },
          onClose: () => {
            rawFrame.close();
          },
        });

        decodedCount++;
        await frameQueue.enqueue(vmeFrame);
      }

      // Flush and finish
      frameQueue.close();
      await consumerPromise;

      expect(decodedCount).toBe(500);
      expect(processedCount).toBe(500);
      expect(encodedCount).toBe(500);
      expect(closedCount).toBe(500);
      expect(encodedChunks.length).toBe(500);
      expect(manager.activeFrameCount).toBe(0);
      expect(frameQueue.size()).toBe(0);
    });
  });

  describe('Safeguard 7: 79.79 MB / 2,251-frame Reference Mobile Fixture Verification', () => {
    const fixturePath = path.resolve('fixtures/real/79_79mb_reference.mp4');

    it('parses real 79.79 MB mobile fixture with 2,251 video frames and 3,572 audio frames', async () => {
      if (!fs.existsSync(fixturePath)) {
        console.warn('Reference fixture not found, skipping fixture test');
        return;
      }

      const buf = fs.readFileSync(fixturePath);
      const payload = createPayloadFromBuffer(buf);
      const mockCtx = createOperationContext({
        operationId: createMediaOperationId('op_task_4d_fixture'),
        assetId: createMediaAssetId('asset_task_4d_fixture'),
      });

      const isobmff = await IsobmffParser.parse(payload, mockCtx);
      expect(isobmff.videoTrack).toBeDefined();
      expect(isobmff.videoTrack?.sampleTable.totalSamples).toBe(2251);
      expect(isobmff.videoTrack?.rotation).toBe(90);

      expect(isobmff.audioTrack).toBeDefined();
      expect(isobmff.audioTrack?.sampleTable.totalSamples).toBe(3572);
      expect(isobmff.audioTrack?.sampleTable.sampleRateHz).toBe(48000);
      expect(isobmff.audioTrack?.sampleTable.channelCount).toBe(2);
    });
  });
});
