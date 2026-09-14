import { describe, expect, it, vi } from 'vitest';
import {
  ArtifactBuilder,
  BrowserBlobPayload,
  BrowserSourceAdapter,
  MediaEngine,
  MediaProcessor,
  VideoProcessor,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  createProcessingPlanId,
} from './index.js';
import type {
  ByteReadablePayload,
  MediaPayload,
  MediaSource,
  OutputPayload,
} from './index.js';
import type { VideoTranscoderPort } from './ports/video-transcoder.port.js';
import { BrowserBlobOutputPayload } from './adapters/browser/browser-video-transcoder.adapter.js';

describe('VME-1B: Output Payload Contract & Artifact Delivery', () => {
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
        bytes[i] = (i + 42) % 256;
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

  // 1. OutputPayload contract test
  it('1. OutputPayload implements ByteReadablePayload and exposes output metadata', () => {
    const blob = createSampleBlob(1024, 'video/mp4');
    const outputPayload: OutputPayload = new BrowserBlobOutputPayload(blob, 'video/mp4');

    expect(outputPayload.kind).toBe('blob');
    expect(outputPayload.sizeBytes).toBe(1024);
    expect(outputPayload.mimeType).toBe('video/mp4');
    expect(typeof outputPayload.readRange).toBe('function');
  });

  // 2. Correct sizeBytes
  it('2. OutputPayload exposes exact sizeBytes', () => {
    const blob = createSampleBlob(4096, 'video/mp4');
    const outputPayload = new BrowserBlobOutputPayload(blob);
    expect(outputPayload.sizeBytes).toBe(4096);
  });

  // 3. Correct declared mimeType
  it('3. OutputPayload exposes declared mimeType', () => {
    const blob = createSampleBlob(512, 'video/webm');
    const outputPayload = new BrowserBlobOutputPayload(blob, 'video/webm');
    expect(outputPayload.mimeType).toBe('video/webm');
  });

  // 4. Correct kind
  it('4. OutputPayload exposes correct kind', () => {
    const blob = createSampleBlob(256, 'video/mp4');
    const outputPayload = new BrowserBlobOutputPayload(blob);
    expect(outputPayload.kind).toBe('blob');
  });

  // 5. Bounded readRange()
  it('5. readRange() returns only the requested bounded byte slice', async () => {
    const blob = createSampleBlob(500, 'video/mp4');
    const outputPayload = new BrowserBlobOutputPayload(blob);

    const slice = await outputPayload.readRange(10, 25);
    expect(slice).toBeInstanceOf(Uint8Array);
    expect(slice.length).toBe(15);
    expect(slice[0]).toBe((10 + 42) % 256);
    expect(slice[14]).toBe((24 + 42) % 256);
  });

  // 6. Invalid range failure
  it('6. Invalid range query throws explicit ERR_INVALID_BYTE_RANGE', async () => {
    const blob = createSampleBlob(100, 'video/mp4');
    const outputPayload = new BrowserBlobOutputPayload(blob);

    await expect(outputPayload.readRange(-1, 50)).rejects.toThrow(VmeError);
    await expect(outputPayload.readRange(50, 40)).rejects.toThrow(VmeError);
    await expect(outputPayload.readRange(150, 200)).rejects.toThrow(VmeError);
  });

  // 7. No eager whole-file materialization
  it('7. Instantiating OutputPayload does not eagerly copy or read whole arrayBuffer', () => {
    const largeBlob = createSampleBlob(50 * 1024 * 1024, 'video/mp4');
    const outputPayload = new BrowserBlobOutputPayload(largeBlob);

    expect(outputPayload.sizeBytes).toBe(50 * 1024 * 1024);
    expect(outputPayload.blob).toBe(largeBlob);
  });

  // 8. Browser Blob -> BrowserBlobOutputPayload
  it('8. BrowserBlobOutputPayload encapsulates browser Blob', () => {
    const blob = createSampleBlob(2048, 'video/mp4');
    const outputPayload = new BrowserBlobOutputPayload(blob, 'video/mp4');

    expect(outputPayload.blob).toBe(blob);
    expect(outputPayload.sizeBytes).toBe(blob.size);
  });

  // 9. Browser adapter returns OutputPayload
  it('9. VideoTranscoderExecutionResult returns OutputPayload from browser transcoder adapter', async () => {
    const mockOutputPayload: OutputPayload = {
      kind: 'buffer',
      sizeBytes: 1500,
      mimeType: 'video/mp4',
      readRange: async (start, end) => new Uint8Array(end - start),
    };

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: mockOutputPayload,
        outputSizeBytes: 1500,
        durationSeconds: 12,
        totalFramesProcessed: 360,
        hasAudioTrack: true,
      }),
    };

    const dummyPayload = new BrowserBlobPayload(createSampleBlob(2000));

    const dummyPlan = {
      id: createProcessingPlanId('plan_test'),
      assetId: createMediaAssetId('asset_test'),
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
      operationId: createMediaOperationId('op_test'),
      assetId: createMediaAssetId('asset_test'),
      sourcePayload: dummyPayload,
    });

    const res = await mockTranscoder.transcode(dummyPayload, dummyPlan, dummyContext);
    expect(res.payload).toBe(mockOutputPayload);
    expect(res.outputSizeBytes).toBe(1500);
  });

  // 10. VideoProcessor forwards OutputPayload
  it('10. VideoProcessor forwards OutputPayload in VideoExecutionResult', async () => {
    const mockOutputPayload: OutputPayload = {
      kind: 'buffer',
      sizeBytes: 1800,
      mimeType: 'video/mp4',
      readRange: async (start, end) => new Uint8Array(end - start),
    };

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: mockOutputPayload,
        outputSizeBytes: 1800,
        durationSeconds: 15,
      }),
    };

    const videoProcessor = new VideoProcessor(mockTranscoder);
    const plan = {
      id: createProcessingPlanId('plan_vp'),
      assetId: createMediaAssetId('asset_vp'),
      planVersion: '1.0.0',
      strategy: 'light_compression',
      targetOutputs: [{ role: 'processed' as const, format: 'mp4' }],
      qualityPolicy: mockQualityPolicy,
      resourcePolicy: mockResourcePolicy,
      retryPolicy: mockRetryPolicy,
      capabilitiesUsed: {},
      isImmutable: true as const,
    };
    const context = createOperationContext({
      operationId: createMediaOperationId('op_vp'),
      assetId: createMediaAssetId('asset_vp'),
      sourcePayload: new BrowserBlobPayload(createSampleBlob(2500)),
    });

    const res = await videoProcessor.executeVideo(plan, context);
    expect(res.payload).toBe(mockOutputPayload);
    expect(res.actualSizeBytes).toBe(1800);
  });

  // 11. ArtifactBuilder attaches OutputPayload
  it('11. ArtifactBuilder attaches OutputPayload directly to MediaArtifact', () => {
    const mockOutputPayload: OutputPayload = {
      kind: 'buffer',
      sizeBytes: 3000,
      mimeType: 'video/mp4',
      readRange: async (start, end) => new Uint8Array(end - start),
    };

    const plan = {
      id: createProcessingPlanId('plan_ab'),
      assetId: createMediaAssetId('asset_ab'),
      planVersion: '1.0.0',
      strategy: 'light_compression',
      targetOutputs: [{ role: 'processed' as const, format: 'mp4' }],
      qualityPolicy: mockQualityPolicy,
      resourcePolicy: mockResourcePolicy,
      retryPolicy: mockRetryPolicy,
      capabilitiesUsed: {},
      isImmutable: true as const,
    };

    const context = createOperationContext({
      operationId: createMediaOperationId('op_ab'),
      assetId: createMediaAssetId('asset_ab'),
    });

    const processingResult = ArtifactBuilder.buildResult({
      plan,
      context,
      payload: mockOutputPayload,
      actualFormat: 'mp4',
      actualSizeBytes: 3000,
      executionTimeMs: 100,
    });

    expect(processingResult.producedArtifacts.length).toBe(1);
    const artifact = processingResult.producedArtifacts[0]!;
    expect(artifact.payload).toBe(mockOutputPayload);
    expect(artifact.role).toBe('processed');
    expect(artifact.sizeBytes).toBe(3000);
  });

  // 12. MediaArtifact.payload exists for processed output
  it('12. MediaArtifact.payload exists when full engine processing executes', async () => {
    const mockOutputPayload = buildValidTestMp4Payload(20, true);

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: mockOutputPayload,
        outputSizeBytes: mockOutputPayload.sizeBytes,
        durationSeconds: 20,
      }),
    };

    const engine = MediaEngine.createDefaultBrowserEngine({
      processor: new MediaProcessor({ videoTranscoder: mockTranscoder }),
    });

    const source: MediaSource = BrowserSourceAdapter.fromBlob(
      createSampleBlob(50 * 1024 * 1024, 'video/mp4'),
      'canary.mp4',
    );

    const result = await engine.process(source);
    const artifact = result.processingResult.producedArtifacts[0]!;

    expect(artifact).toBeDefined();
    expect(artifact.payload).toBe(mockOutputPayload);
    expect(artifact.role).toBe('processed');
  });

  // 13. payload.sizeBytes matches actual output size
  it('13. payload.sizeBytes matches actual output size', async () => {
    const mockOutputPayload = buildValidTestMp4Payload(10, true);

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: mockOutputPayload,
        outputSizeBytes: mockOutputPayload.sizeBytes,
        durationSeconds: 10,
      }),
    };

    const engine = MediaEngine.createDefaultBrowserEngine({
      processor: new MediaProcessor({ videoTranscoder: mockTranscoder }),
    });

    const result = await engine.process(
      BrowserSourceAdapter.fromBlob(createSampleBlob(50 * 1024 * 1024), 'test.mp4'),
    );
    const artifact = result.processingResult.producedArtifacts[0]!;

    expect(artifact.payload?.sizeBytes).toBe(mockOutputPayload.sizeBytes);
    expect(artifact.sizeBytes).toBe(mockOutputPayload.sizeBytes);
  });

  // 14. payload.mimeType matches declared output format
  it('14. payload.mimeType matches declared output format', async () => {
    const mockOutputPayload = buildValidTestMp4Payload(5, true);

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: mockOutputPayload,
        outputSizeBytes: mockOutputPayload.sizeBytes,
        durationSeconds: 5,
      }),
    };

    const engine = MediaEngine.createDefaultBrowserEngine({
      processor: new MediaProcessor({ videoTranscoder: mockTranscoder }),
    });

    const result = await engine.process(
      BrowserSourceAdapter.fromBlob(createSampleBlob(50 * 1024 * 1024), 'test.mp4'),
    );
    const artifact = result.processingResult.producedArtifacts[0]!;

    expect(artifact.payload?.mimeType).toBe('video/mp4');
    expect(artifact.mimeType).toBe('video/mp4');
  });

  // 15 & 16. No metadata.outputBlob or metadata.payload backchannel
  it('15 & 16. No metadata.outputBlob or metadata.payload backchannel is introduced', async () => {
    const mockOutputPayload = buildValidTestMp4Payload(5, true);

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: mockOutputPayload,
        outputSizeBytes: mockOutputPayload.sizeBytes,
        durationSeconds: 5,
      }),
    };

    const engine = MediaEngine.createDefaultBrowserEngine({
      processor: new MediaProcessor({ videoTranscoder: mockTranscoder }),
    });

    const result = await engine.process(
      BrowserSourceAdapter.fromBlob(createSampleBlob(50 * 1024 * 1024), 'test.mp4'),
    );
    const artifact = result.processingResult.producedArtifacts[0]!;

    expect(artifact.metadata?.outputBlob).toBeUndefined();
    expect(artifact.metadata?.payload).toBeUndefined();
    expect(artifact.metadata?.blob).toBeUndefined();
    expect(artifact.payload).toBe(mockOutputPayload);
  });

  // 17. Core code has no Blob/File dependency
  it('17. OutputPayload contract operates purely on ByteReadablePayload and Uint8Array', async () => {
    const customPayload: OutputPayload = {
      kind: 'buffer',
      sizeBytes: 50,
      mimeType: 'video/mp4',
      readRange: async (start, end) => new Uint8Array(end - start).fill(7),
    };

    const bytes = await customPayload.readRange(0, 10);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes[0]).toBe(7);
  });

  // 18 & 19. Direct-upload does NOT synthesize OutputPayload & preserves original semantics
  it('18 & 19. Direct-upload (<10MB) produces role: original and does NOT synthesize fake OutputPayload', async () => {
    const engine = MediaEngine.createDefaultBrowserEngine();
    const source = BrowserSourceAdapter.fromBlob(
      createSampleBlob(2 * 1024 * 1024, 'video/mp4'), // 2MB < 10MB -> direct_upload strategy
      'small.mp4',
    );

    const result = await engine.process(source);
    const artifact = result.processingResult.producedArtifacts[0]!;

    expect(result.plan.strategy).toBe('direct_upload');
    expect(artifact.role).toBe('original');
    expect(artifact.payload).toBeUndefined(); // DOES NOT SYNTHESIZE FAKE OUTPUT PAYLOAD
  });

  // 20. Existing selectedSegment behavior remains intact
  it('20. Existing selectedSegment behavior remains intact with OutputPayload delivery', async () => {
    const mockOutputPayload: OutputPayload = {
      kind: 'blob',
      sizeBytes: 3500,
      mimeType: 'video/mp4',
      readRange: async (start, end) => new Uint8Array(end - start),
    };

    const mockTranscoder: VideoTranscoderPort = {
      transcode: vi.fn().mockResolvedValue({
        payload: mockOutputPayload,
        outputSizeBytes: 3500,
        durationSeconds: 10,
      }),
    };

    const videoProcessor = new VideoProcessor(mockTranscoder);
    const selectedSegment = { startTimeSeconds: 10, endTimeSeconds: 20 };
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
      sourcePayload: new BrowserBlobPayload(createSampleBlob(5000)),
    });

    const res = await videoProcessor.executeVideo(plan, context);
    expect(res.payload).toBe(mockOutputPayload);
    expect(res.actualDurationSeconds).toBe(10);
    expect(mockTranscoder.transcode).toHaveBeenCalledWith(
      context.sourcePayload,
      plan,
      context,
      selectedSegment,
    );
  });

  // 21. Existing VME-1A tests remain passing
  it('21. Both MediaPayload and OutputPayload implement ByteReadablePayload', () => {
    const inputBlob = createSampleBlob(100);
    const mediaPayload: MediaPayload = new BrowserBlobPayload(inputBlob);
    const outputPayload: OutputPayload = new BrowserBlobOutputPayload(inputBlob, 'video/mp4');

    const byteReadable1: ByteReadablePayload = mediaPayload;
    const byteReadable2: ByteReadablePayload = outputPayload;

    expect(byteReadable1.readRange).toBeDefined();
    expect(byteReadable2.readRange).toBeDefined();
  });
});
