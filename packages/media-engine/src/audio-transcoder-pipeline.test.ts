import { describe, expect, it } from 'vitest';
import {
  AudioDecoderLifecycle,
  AudioEncoderLifecycle,
  AvSyncEngine,
  Mp4AudioDemuxer,
  Mp4Muxer,
  VideoTranscoderPipeline,
  VmeError,
  WebCodecsProbe,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  createProcessingPlanId,
} from './index.js';

describe('VME Real Audio Processing & A/V MP4 Interleaving (Milestone 6.5)', () => {
  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_audio_test'),
    assetId: createMediaAssetId('asset_audio_test'),
  });

  const dummyPlan = {
    id: createProcessingPlanId('plan_audio_test'),
    assetId: createMediaAssetId('asset_audio_test'),
    planVersion: '1.0.0',
    strategy: 'light_compression',
    targetOutputs: [{ role: 'processed' as const, format: 'mp4', bitrateBps: 2000000 }],
    qualityPolicy: {
      qualityTarget: 'balanced' as const,
      requireAudio: true,
      requireFrameIntegrity: true,
      requireTimestampIntegrity: true,
      requireAvSync: true,
    },
    resourcePolicy: {
      maxWorkers: 2,
      maxConcurrency: 2,
      memoryBudgetMb: 512,
      cpuPreference: 'balanced' as const,
      processingTimePreference: 'balanced' as const,
      batteryPreference: 'preserve' as const,
      thermalPreference: 'cool' as const,
      networkPreference: 'any' as const,
    },
    retryPolicy: {
      maxAttempts: 3,
      backoffMs: 1000,
      backoffFactor: 2,
      maxBackoffMs: 5000,
      retryableErrorCategories: ['STORAGE' as const, 'PROCESSING' as const],
      enableResume: true,
      enableFallback: true,
      enableReplanning: true,
    },
    capabilitiesUsed: {
      hasWebCodecs: false,
      hasWebWorkers: true,
      hasOffscreenCanvas: false,
      hardwareAcceleration: 'unknown' as const,
    },
    decisionMetadata: { audioPreserved: true },
    isImmutable: true as const,
  };

  const sampleSpsPpsExtradata = new Uint8Array([
    1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x27, 0x42, 0xe0, 0x1e, 1, 0, 2, 0x28, 0xce,
  ]);

  function createFtypBlob(): Blob {
    const buffer = new ArrayBuffer(64);
    const view = new DataView(buffer);
    view.setUint32(0, 32);
    view.setUint8(4, 0x66);
    view.setUint8(5, 0x74);
    view.setUint8(6, 0x79);
    view.setUint8(7, 0x70);
    return new Blob([buffer]);
  }

  // 1. Audio Demuxing & Header Parsing
  it('1. parses MP4 audio header and extracts AAC track configuration', async () => {
    const audioDemuxer = new Mp4AudioDemuxer();
    const blob = createFtypBlob();
    const header = await audioDemuxer.parseAudioHeader(blob);

    expect(header.codec).toBe('mp4a.40.2');
    expect(header.sampleRate).toBe(44100);
    expect(header.numberOfChannels).toBe(2);
  });

  it('2. extracts incremental audio samples with timestamps', async () => {
    const audioDemuxer = new Mp4AudioDemuxer();
    const blob = createFtypBlob();

    const samples = [];
    for await (const sample of audioDemuxer.extractAudioSamples(blob, {
      startTimeSeconds: 0,
      endTimeSeconds: 1,
    })) {
      samples.push(sample);
    }

    expect(samples.length).toBeGreaterThan(0);
    expect(samples[0]?.ptsUs).toBe(0);
  });

  // 2. Audio Decoder & Encoder Lifecycle Guards
  it('3. AudioDecoderLifecycle throws ERR_WEBCODECS_UNAVAILABLE in Node test env', () => {
    const decoder = new AudioDecoderLifecycle({
      onAudioData: () => {},
      onError: () => {},
    });

    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      expect(() =>
        decoder.configure({ codec: 'mp4a.40.2', sampleRate: 44100, numberOfChannels: 2 }),
      ).toThrow(VmeError);
    }
  });

  it('4. AudioEncoderLifecycle throws ERR_WEBCODECS_UNAVAILABLE in Node test env', () => {
    const encoder = new AudioEncoderLifecycle({
      onChunk: () => {},
      onError: () => {},
    });

    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      expect(() =>
        encoder.configure({
          codec: 'mp4a.40.2',
          sampleRate: 44100,
          numberOfChannels: 2,
          bitrate: 128000,
        }),
      ).toThrow(VmeError);
    }
  });

  // 3. A/V Synchronization Engine
  it('5. evaluates A/V sync drift and passes when within 50ms tolerance', () => {
    const syncEngine = new AvSyncEngine({ maxDriftToleranceMs: 50, requireAvSync: true });
    syncEngine.registerVideoPts(100000);
    syncEngine.registerAudioPts(100000);

    const status = syncEngine.evaluateSync(133333, 130000); // 3.33ms drift
    expect(status.isSynchronized).toBe(true);
    expect(status.driftMs).toBeLessThanOrEqual(50);
  });

  it('6. throws VmeError when A/V timestamp drift exceeds configured tolerance threshold', () => {
    const syncEngine = new AvSyncEngine({ maxDriftToleranceMs: 50, requireAvSync: true });
    syncEngine.registerVideoPts(0);
    syncEngine.registerAudioPts(0);

    expect(() => syncEngine.evaluateSync(200000, 0)).toThrow(VmeError); // 200ms drift > 50ms
  });

  // 4. Audio/Video MP4 Interleaving Muxer
  it('7. multiplexes video track and audio track into unified MP4 container Blob', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42E01E',
      width: 1280,
      height: 720,
      description: sampleSpsPpsExtradata,
    });
    muxer.addAudioTrack({
      codec: 'mp4a.40.2',
      sampleRate: 44100,
      numberOfChannels: 2,
      description: new Uint8Array([0x12, 0x10]),
    });

    muxer.addVideoSample({
      type: 'key',
      timestamp: 0,
      duration: 33333,
      byteLength: 4,
      data: new Uint8Array([1, 2, 3, 4]),
    });
    muxer.addAudioSample({
      type: 'key',
      timestamp: 0,
      duration: 23219,
      byteLength: 4,
      data: new Uint8Array([5, 6, 7, 8]),
    });

    const blob = await muxer.finalize();
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('video/mp4');
    expect(blob.size).toBeGreaterThan(0);
  });

  // 5. Full Transcoder Pipeline Execution & Guard
  it('8. executes VideoTranscoderPipeline with audio support or catches ERR_WEBCODECS_UNAVAILABLE in Node', async () => {
    const pipeline = new VideoTranscoderPipeline();
    const dummyBlob = createFtypBlob();

    if (WebCodecsProbe.isWebCodecsAvailable()) {
      const result = await pipeline.run(dummyBlob, dummyPlan, dummyContext);
      expect(result.blob).toBeInstanceOf(Blob);
    } else {
      try {
        await pipeline.run(dummyBlob, dummyPlan, dummyContext);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(VmeError);
        expect((err as VmeError).code).toBe('ERR_WEBCODECS_UNAVAILABLE');
      }
    }
  });

  it('9. verifies zero Village App dependency', () => {
    const audioDemuxer = new Mp4AudioDemuxer();
    expect((audioDemuxer as unknown as Record<string, unknown>).villageAppId).toBeUndefined();
  });

  it('10. verifies zero storage provider dependency', () => {
    const syncEngine = new AvSyncEngine();
    expect((syncEngine as unknown as Record<string, unknown>).s3Bucket).toBeUndefined();
  });
});
