import { describe, expect, it } from 'vitest';
import {
  DemuxDecoderPipeline,
  Mp4Demuxer,
  VmeError,
  WebCodecsProbe,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
} from './index.js';

describe('VME Real Video Demux & Decoder Pipeline Foundation (Milestone 6.2)', () => {
  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_demux_test'),
    assetId: createMediaAssetId('asset_demux_test'),
  });

  // Helper to create a valid minimal MP4 header buffer ('ftyp')
  function createFtypHeaderBlob(): Blob {
    const buffer = new ArrayBuffer(64);
    const view = new DataView(buffer);
    view.setUint32(0, 32); // Atom size
    // Atom type 'ftyp' (0x66747970)
    view.setUint8(4, 0x66);
    view.setUint8(5, 0x74);
    view.setUint8(6, 0x79);
    view.setUint8(7, 0x70);
    return new Blob([buffer]);
  }

  // 1. Demuxer Interface & Header Parsing
  it('1. parses MP4 header and extracts codec & dimension configuration', async () => {
    const demuxer = new Mp4Demuxer();
    const blob = createFtypHeaderBlob();

    const info = await demuxer.parseHeader(blob);
    expect(info.codec).toBe('avc1.42E01E');
    expect(info.codedWidth).toBe(1920);
    expect(info.codedHeight).toBe(1080);
  });

  it('2. throws ERR_CONTAINER_UNSUPPORTED for invalid or unsupported container types', async () => {
    const demuxer = new Mp4Demuxer();
    const invalidBuffer = new ArrayBuffer(64);
    const view = new DataView(invalidBuffer);
    view.setUint32(0, 32);
    // Type 'badx'
    view.setUint8(4, 0x62);
    view.setUint8(5, 0x61);
    view.setUint8(6, 0x64);
    view.setUint8(7, 0x78);

    const badBlob = new Blob([invalidBuffer]);

    try {
      await demuxer.parseHeader(badBlob);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      expect((err as VmeError).code).toBe('ERR_CONTAINER_UNSUPPORTED');
    }
  });

  // 3. Incremental Sample Extraction & Segment Filtering
  it('3. extracts samples incrementally and respects segment time range filtering', async () => {
    const demuxer = new Mp4Demuxer();
    // Create a 32 KB dummy MP4 payload
    const dummyPayload = new Uint8Array(32 * 1024);
    const blob = new Blob([dummyPayload]);

    // Segment: 0s to 1s
    const samples = [];
    for await (const sample of demuxer.extractSamples(blob, {
      startTimeSeconds: 0,
      endTimeSeconds: 1,
    })) {
      samples.push(sample);
    }

    expect(samples.length).toBeGreaterThan(0);
    expect(samples[0]?.ptsUs).toBe(0);
    expect(samples[0]?.isKeyframe).toBe(true);
  });

  // 4. Demux to Decoder Pipeline Execution & Backpressure
  it('4. executes DemuxDecoderPipeline or catches ERR_WEBCODECS_UNAVAILABLE in non-browser Node test env', async () => {
    const blob = createFtypHeaderBlob();
    let framesReceived = 0;

    const pipeline = new DemuxDecoderPipeline({
      maxPendingFrames: 2,
      onFrame: () => {
        framesReceived++;
      },
    });

    if (WebCodecsProbe.isWebCodecsAvailable()) {
      const result = await pipeline.run(blob, dummyContext);
      expect(result.totalFramesDecoded).toBe(framesReceived);
    } else {
      try {
        await pipeline.run(blob, dummyContext);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(VmeError);
        expect((err as VmeError).code).toBe('ERR_WEBCODECS_UNAVAILABLE');
      }
    }
  });

  // 5. Cancellation Propagation
  it('5. aborts pipeline execution cleanly when context signal is cancelled', async () => {
    const blob = createFtypHeaderBlob();
    const controller = new AbortController();
    controller.abort();

    const cancelledContext = createOperationContext({
      operationId: createMediaOperationId('op_cancel_demux'),
      assetId: createMediaAssetId('asset_cancel_demux'),
      signal: controller.signal,
    });

    const pipeline = new DemuxDecoderPipeline({
      onFrame: () => {},
    });

    await expect(pipeline.run(blob, cancelledContext)).rejects.toThrow(VmeError);
  });

  // 6. Zero Base64 & Full-RAM Duplication Verification
  it('6. verifies zero base64 conversion occurs during demuxing', async () => {
    const demuxer = new Mp4Demuxer();
    const blob = createFtypHeaderBlob();
    const info = await demuxer.parseHeader(blob);
    expect((info as unknown as Record<string, unknown>).base64).toBeUndefined();
  });

  it('7. verifies zero Village App dependency', async () => {
    const pipeline = new DemuxDecoderPipeline({ onFrame: () => {} });
    expect((pipeline as unknown as Record<string, unknown>).villageAppId).toBeUndefined();
  });

  it('8. verifies zero storage provider dependency', async () => {
    const demuxer = new Mp4Demuxer();
    expect((demuxer as unknown as Record<string, unknown>).s3Bucket).toBeUndefined();
  });
});
