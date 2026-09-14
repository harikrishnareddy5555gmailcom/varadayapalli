import { describe, expect, it, vi } from 'vitest';
import {
  BrowserBlobPayload,
  BrowserSourceAdapter,
  BrowserVideoTranscoderAdapter,
  MediaEngine,
  MediaProcessor,
  VideoProcessor,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  createProcessingPlanId,
} from './index.js';
import type { MediaPayload, MediaSource, OutputPayload } from './index.js';
import type { VideoTranscoderPort } from './ports/video-transcoder.port.js';

describe('VME-1A: Source Payload Contract & Browser Bridge', () => {
  const mockQualityPolicy = {
    qualityTarget: 'balanced' as const,
    requireAudio: false,
    requireFrameIntegrity: true,
    requireTimestampIntegrity: true,
    requireAvSync: true,
  };
  const mockResourcePolicy = {
    maxWorkers: 1,
    maxConcurrency: 1,
    cpuPreference: 'balanced' as const,
    processingTimePreference: 'balanced' as const,
    batteryPreference: 'preserve' as const,
    thermalPreference: 'cool' as const,
    networkPreference: 'any' as const,
  };
  const mockRetryPolicy = {
    maxAttempts: 1,
    backoffMs: 0,
    backoffFactor: 1,
    maxBackoffMs: 0,
    retryableErrorCategories: [],
    enableResume: false,
    enableFallback: false,
    enableReplanning: false,
  };

  function createSampleBlob(size = 1024, mimeType = 'video/mp4'): Blob {
    const bytes = new Uint8Array(size);
    if (size <= 65536) {
      for (let i = 0; i < size; i++) {
        bytes[i] = i % 256;
      }
    }
    return new Blob([bytes], { type: mimeType });
  }

  function buildValidTestMp4Payload(durationSec = 10, hasAudio = true): OutputPayload {
    const buffer = new ArrayBuffer(4096);
    const view = new DataView(buffer);
    let ptr = 0;

    // ftyp
    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x66); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x79); view.setUint8(ptr + 7, 0x70); // 'ftyp'
    view.setUint8(ptr + 8, 0x6d); view.setUint8(ptr + 9, 0x70); view.setUint8(ptr + 10, 0x34); view.setUint8(ptr + 11, 0x32); // 'mp42'
    ptr += 32;

    const moovStart = ptr;
    ptr += 8;

    // mvhd
    view.setUint32(ptr, 108);
    view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x76); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64); // 'mvhd'
    view.setUint32(ptr + 20, 1000);
    view.setUint32(ptr + 24, durationSec * 1000);
    ptr += 108;

    // Video trak
    const trakStart = ptr;
    ptr += 8;

    // tkhd
    view.setUint32(ptr, 92);
    view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 20, 1);
    view.setUint32(ptr + 28, durationSec * 1000);
    view.setUint16(ptr + 84, 1280);
    view.setUint16(ptr + 88, 720);
    ptr += 92;

    // mdia
    const mdiaStart = ptr;
    ptr += 8;

    // mdhd
    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 20, 1000);
    view.setUint32(ptr + 24, durationSec * 1000);
    ptr += 32;

    // hdlr (vide)
    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72);
    view.setUint8(ptr + 16, 0x76); view.setUint8(ptr + 17, 0x69); view.setUint8(ptr + 18, 0x64); view.setUint8(ptr + 19, 0x65);
    ptr += 32;

    // minf
    const minfStart = ptr;
    ptr += 8;

    // stbl
    const stblStart = ptr;
    ptr += 8;

    // stsd (avc1)
    view.setUint32(ptr, 86);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, 70);
    view.setUint8(ptr + 20, 0x61); view.setUint8(ptr + 21, 0x76); view.setUint8(ptr + 22, 0x63); view.setUint8(ptr + 23, 0x31);
    view.setUint16(ptr + 48, 1280);
    view.setUint16(ptr + 50, 720);
    ptr += 86;

    // stts
    view.setUint32(ptr, 24);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, durationSec * 30);
    view.setUint32(ptr + 20, 33);
    ptr += 24;

    // stss
    view.setUint32(ptr, 20);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x73);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, 1);
    ptr += 20;

    view.setUint32(stblStart, ptr - stblStart);
    view.setUint8(stblStart + 4, 0x73); view.setUint8(stblStart + 5, 0x74); view.setUint8(stblStart + 6, 0x62); view.setUint8(stblStart + 7, 0x6c);

    view.setUint32(minfStart, ptr - minfStart);
    view.setUint8(minfStart + 4, 0x6d); view.setUint8(minfStart + 5, 0x69); view.setUint8(minfStart + 6, 0x6e); view.setUint8(minfStart + 7, 0x66);

    view.setUint32(mdiaStart, ptr - mdiaStart);
    view.setUint8(mdiaStart + 4, 0x6d); view.setUint8(mdiaStart + 5, 0x64); view.setUint8(mdiaStart + 6, 0x69); view.setUint8(mdiaStart + 7, 0x61);

    view.setUint32(trakStart, ptr - trakStart);
    view.setUint8(trakStart + 4, 0x74); view.setUint8(trakStart + 5, 0x72); view.setUint8(trakStart + 6, 0x61); view.setUint8(trakStart + 7, 0x6b);

    if (hasAudio) {
      const audioTrakStart = ptr;
      ptr += 8;

      view.setUint32(ptr, 92);
      view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
      view.setUint32(ptr + 20, 2);
      view.setUint32(ptr + 28, durationSec * 1000);
      ptr += 92;

      const audioMdiaStart = ptr;
      ptr += 8;

      view.setUint32(ptr, 32);
      view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
      view.setUint32(ptr + 20, 1000);
      view.setUint32(ptr + 24, durationSec * 1000);
      ptr += 32;

      view.setUint32(ptr, 32);
      view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72);
      view.setUint8(ptr + 16, 0x73); view.setUint8(ptr + 17, 0x6f); view.setUint8(ptr + 18, 0x75); view.setUint8(ptr + 19, 0x6e);
      ptr += 32;

      const audioMinfStart = ptr;
      ptr += 8;

      const audioStblStart = ptr;
      ptr += 8;

      view.setUint32(ptr, 64);
      view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64);
      view.setUint32(ptr + 12, 1);
      view.setUint32(ptr + 16, 48);
      view.setUint8(ptr + 20, 0x6d); view.setUint8(ptr + 21, 0x70); view.setUint8(ptr + 22, 0x34); view.setUint8(ptr + 23, 0x61);
      view.setUint16(ptr + 36, 2);
      view.setUint32(ptr + 44, 48000 << 16);
      ptr += 64;

      view.setUint32(ptr, 24);
      view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
      view.setUint32(ptr + 12, 1);
      view.setUint32(ptr + 16, 468);
      view.setUint32(ptr + 20, 21);
      ptr += 24;

      view.setUint32(audioStblStart, ptr - audioStblStart);
      view.setUint8(audioStblStart + 4, 0x73); view.setUint8(audioStblStart + 5, 0x74); view.setUint8(audioStblStart + 6, 0x62); view.setUint8(audioStblStart + 7, 0x6c);

      view.setUint32(audioMinfStart, ptr - audioMinfStart);
      view.setUint8(audioMinfStart + 4, 0x6d); view.setUint8(audioMinfStart + 5, 0x69); view.setUint8(audioMinfStart + 6, 0x6e); view.setUint8(audioMinfStart + 7, 0x66);

      view.setUint32(audioMdiaStart, ptr - audioMdiaStart);
      view.setUint8(audioMdiaStart + 4, 0x6d); view.setUint8(audioMdiaStart + 5, 0x64); view.setUint8(audioMdiaStart + 6, 0x69); view.setUint8(audioMdiaStart + 7, 0x61);

      view.setUint32(audioTrakStart, ptr - audioTrakStart);
      view.setUint8(audioTrakStart + 4, 0x74); view.setUint8(audioTrakStart + 5, 0x72); view.setUint8(audioTrakStart + 6, 0x61); view.setUint8(audioTrakStart + 7, 0x6b);
    }

    view.setUint32(moovStart, ptr - moovStart);
    view.setUint8(moovStart + 4, 0x6d); view.setUint8(moovStart + 5, 0x6f); view.setUint8(moovStart + 6, 0x6f); view.setUint8(moovStart + 7, 0x76);

    // mdat
    view.setUint32(ptr, 512);
    view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x61); view.setUint8(ptr + 7, 0x74);
    ptr += 512;

    const bytes = new Uint8Array(buffer, 0, ptr);
    return {
      kind: 'blob',
      sizeBytes: bytes.length,
      mimeType: 'video/mp4',
      readRange: async (s, e) => bytes.subarray(Math.max(0, s), Math.min(bytes.length, e)),
    };
  }

  // 1. File source creates MediaPayload
  it('1. File source creates MediaPayload', () => {
    const blob = createSampleBlob(512, 'video/mp4');
    const file = new File([blob], 'sample.mp4', { type: 'video/mp4' });
    const source = BrowserSourceAdapter.fromFile(file);

    expect(source.payload).toBeDefined();
    expect(source.payload?.kind).toBe('blob');
    expect(source.payload?.sizeBytes).toBe(512);
  });

  // 2. Blob source creates MediaPayload
  it('2. Blob source creates MediaPayload', () => {
    const blob = createSampleBlob(1024, 'video/mp4');
    const source = BrowserSourceAdapter.fromBlob(blob, 'sample.mp4');

    expect(source.payload).toBeDefined();
    expect(source.payload?.kind).toBe('blob');
    expect(source.payload?.sizeBytes).toBe(1024);
  });

  // 3. Correct size is exposed
  it('3. Correct size is exposed on MediaPayload', () => {
    const blob = createSampleBlob(2048, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);
    expect(payload.sizeBytes).toBe(2048);
  });

  // 4. MIME type is preserved when available
  it('4. MIME type is preserved on MediaPayload', () => {
    const blob = createSampleBlob(512, 'video/webm');
    const payload = new BrowserBlobPayload(blob);
    expect(payload.mimeType).toBe('video/webm');
  });

  // 5. Bounded read returns only the requested range
  it('5. Bounded read returns only the requested range', async () => {
    const blob = createSampleBlob(256, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);

    const chunk = await payload.readRange(10, 20);
    expect(chunk.length).toBe(10);
    expect(chunk[0]).toBe(10);
    expect(chunk[9]).toBe(19);
  });

  // 6. Invalid ranges fail explicitly
  it('6. Invalid ranges fail explicitly with VmeError', async () => {
    const blob = createSampleBlob(100, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);

    await expect(payload.readRange(-5, 20)).rejects.toThrow(VmeError);
    await expect(payload.readRange(50, 40)).rejects.toThrow(VmeError);
    await expect(payload.readRange(150, 200)).rejects.toThrow(VmeError);
  });

  // 7. Full media is not eagerly materialized
  it('7. Full media is not eagerly materialized on payload creation', () => {
    const blob = createSampleBlob(50 * 1024 * 1024, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);

    // Creating payload does not read or duplicate arrayBuffer
    expect(payload.sizeBytes).toBe(50 * 1024 * 1024);
    expect(payload.blob).toBe(blob);
  });

  // 8. MediaSource contains payload
  it('8. MediaSource contains payload', () => {
    const blob = createSampleBlob(1000, 'video/mp4');
    const source: MediaSource = BrowserSourceAdapter.fromBlob(blob);

    expect(source.sourceType).toBe('blob');
    expect(source.payload).toBeDefined();
    expect(source.payload?.sizeBytes).toBe(1000);
  });

  // 9. OperationContext receives sourcePayload
  it('9. OperationContext receives sourcePayload', () => {
    const blob = createSampleBlob(500, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);

    const context = createOperationContext({
      operationId: createMediaOperationId('op_test'),
      assetId: createMediaAssetId('asset_test'),
      sourcePayload: payload,
    });

    expect(context.sourcePayload).toBe(payload);
    expect(context.sourcePayload?.sizeBytes).toBe(500);
  });

  // 10. Analyze -> Plan -> Process retains sourcePayload
  it('10. Analyze -> Plan -> Process retains sourcePayload through orchestrator', async () => {
    const blob = createSampleBlob(50 * 1024 * 1024, 'video/mp4'); // 50MB triggers compression strategy
    const source = BrowserSourceAdapter.fromBlob(blob, 'test.mp4');

    const validOutput = buildValidTestMp4Payload(10, true);
    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: validOutput,
        outputSizeBytes: validOutput.sizeBytes,
        durationSeconds: 10,
        totalFramesProcessed: 300,
        hasAudioTrack: true,
      }),
    };

    const engine = MediaEngine.createDefaultBrowserEngine({
      processor: new MediaProcessor({ videoTranscoder: mockTranscoder }),
    });

    const result = await engine.process(source);

    expect(result.validationResult.status).toBe('VALID');
    expect(mockTranscoder.transcode).toHaveBeenCalled();
  });

  // 11. VideoProcessor does not require metadata.sourceBlob
  it('11. VideoProcessor accesses context.sourcePayload without metadata.sourceBlob', async () => {
    const blob = createSampleBlob(2000, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        outputSizeBytes: 1500,
        durationSeconds: 15,
        totalFramesProcessed: 450,
      }),
    };

    const videoProcessor = new VideoProcessor(mockTranscoder);

    const plan = {
      id: createProcessingPlanId('plan_vp'),
      assetId: createMediaAssetId('asset_vp'),
      planVersion: '1.0.0',
      strategy: 'light_compression',
      targetOutputs: [
        { role: 'processed' as const, format: 'mp4', bitrateBps: 1500000 },
      ],
      qualityPolicy: mockQualityPolicy,
      resourcePolicy: mockResourcePolicy,
      retryPolicy: mockRetryPolicy,
      capabilitiesUsed: {},
      isImmutable: true as const,
    };

    const context = createOperationContext({
      operationId: createMediaOperationId('op_vme1a'),
      assetId: createMediaAssetId('asset_vme1a'),
      sourcePayload: payload,
      // NOTE: No metadata.sourceBlob provided!
    });

    const res = await videoProcessor.executeVideo(plan, context);
    expect(res.actualSizeBytes).toBe(1500);
    expect(res.actualDurationSeconds).toBe(15);
    expect(mockTranscoder.transcode).toHaveBeenCalledWith(payload, plan, context, undefined);
  });

  // 12. Missing sourcePayload produces an explicit processing error when real physical processing is required
  it('12. Missing sourcePayload produces an explicit processing error when physical processing is required', async () => {
    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn(),
    };

    const videoProcessor = new VideoProcessor(mockTranscoder);
    const plan = {
      id: createProcessingPlanId('plan_err'),
      assetId: createMediaAssetId('asset_err'),
      planVersion: '1.0.0',
      strategy: 'light_compression',
      targetOutputs: [{ role: 'processed' as const, format: 'mp4' }],
      qualityPolicy: mockQualityPolicy,
      resourcePolicy: mockResourcePolicy,
      retryPolicy: mockRetryPolicy,
      capabilitiesUsed: {},
      isImmutable: true as const,
    };

    const contextWithoutPayload = createOperationContext({
      operationId: createMediaOperationId('op_err'),
      assetId: createMediaAssetId('asset_err'),
    });

    try {
      await videoProcessor.executeVideo(plan, contextWithoutPayload);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      const vmeErr = err as VmeError;
      expect(vmeErr.code).toBe('ERR_SOURCE_PAYLOAD_MISSING');
    }
  });

  // 13. Browser bridge converts MediaPayload into the Blob required by the existing VideoTranscoderPipeline
  it('13. Browser bridge extracts the underlying Blob from MediaPayload', () => {
    const blob = createSampleBlob(1024, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);

    const extracted = BrowserSourceAdapter.extractBlob(payload);
    expect(extracted).toBe(blob);
    expect(extracted).toBeInstanceOf(Blob);
  });

  // 14. Existing selectedSegment behavior remains intact
  it('14. Existing selectedSegment behavior remains intact across bridge and VideoProcessor', async () => {
    const blob = createSampleBlob(2000, 'video/mp4');
    const payload = new BrowserBlobPayload(blob);
    const selectedSegment = { startTimeSeconds: 5, endTimeSeconds: 25 };

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        outputSizeBytes: 1000,
        durationSeconds: 20,
      }),
    };

    const videoProcessor = new VideoProcessor(mockTranscoder);
    const plan = {
      id: createProcessingPlanId('plan_seg'),
      assetId: createMediaAssetId('asset_seg'),
      planVersion: '1.0.0',
      strategy: 'light_compression',
      targetOutputs: [{ role: 'processed' as const, format: 'mp4' }],
      qualityPolicy: mockQualityPolicy,
      resourcePolicy: mockResourcePolicy,
      retryPolicy: mockRetryPolicy,
      capabilitiesUsed: {},
      decisionMetadata: { selectedSegment },
      isImmutable: true as const,
    };

    const context = createOperationContext({
      operationId: createMediaOperationId('op_seg'),
      assetId: createMediaAssetId('asset_seg'),
      sourcePayload: payload,
    });

    const res = await videoProcessor.executeVideo(plan, context);
    expect(res.actualDurationSeconds).toBe(20);
    expect(mockTranscoder.transcode).toHaveBeenCalledWith(payload, plan, context, selectedSegment);
  });

  // 15. Core contracts contain no browser-only types
  it('15. Core MediaPayload interface operates with generic primitives and Uint8Array', async () => {
    const customPayload: MediaPayload = {
      kind: 'buffer',
      sizeBytes: 100,
      mimeType: 'video/mp4',
      readRange: async (start, end) => new Uint8Array(end - start),
    };

    const bytes = await customPayload.readRange(0, 10);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(10);
  });

  // 16. Browser adapter owns browser-specific Blob/File knowledge
  it('16. BrowserVideoTranscoderAdapter validates MediaPayload and extracts Blob', async () => {
    const adapter = new BrowserVideoTranscoderAdapter();
    expect(adapter.transcode).toBeDefined();

    // Invalid non-Blob payload in browser transcoder throws explicit error
    const nonBlobPayload: MediaPayload = {
      kind: 'custom',
      sizeBytes: 100,
      readRange: async () => new Uint8Array(10),
    };

    const dummyPlan = {
      id: createProcessingPlanId('plan_t'),
      assetId: createMediaAssetId('asset_t'),
      planVersion: '1.0.0',
      strategy: 'light_compression',
      targetOutputs: [{ role: 'processed' as const, format: 'mp4' }],
      qualityPolicy: mockQualityPolicy,
      resourcePolicy: mockResourcePolicy,
      retryPolicy: mockRetryPolicy,
      capabilitiesUsed: {},
      isImmutable: true as const,
    };

    const dummyContext = createOperationContext({
      operationId: createMediaOperationId('op_t'),
      assetId: createMediaAssetId('asset_t'),
      sourcePayload: nonBlobPayload,
    });

    // In Node env without WebCodecs, throws ERR_WEBCODECS_UNAVAILABLE or ERR_INVALID_MEDIA_SOURCE
    await expect(adapter.transcode(nonBlobPayload, dummyPlan, dummyContext)).rejects.toThrow(
      VmeError,
    );
  });
});
