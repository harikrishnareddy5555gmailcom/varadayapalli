import { describe, expect, it } from 'vitest';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
import { Mp4Muxer } from './adapters/browser/mux/mp4-muxer.js';
import { BrowserMediaAnalyzer } from './adapters/browser-media.analyzer.js';
import { createOperationContext } from './orchestration/context.js';
import { createMediaAssetId, createMediaOperationId, createProcessingPlanId } from './id.js';
import { PhysicalVideoValidator } from './validation/video-validator.js';
import { InMemoryBytePayload } from './backends/webcodecs/worker-pipeline-executor.js';
import type { MediaArtifact } from './artifact.js';
import type { ProcessingPlan } from './plan.js';
import { BrowserBlobPayload } from './adapters/browser-source.adapter.js';

describe('VME Task 3 — Media Correctness Test Suite', () => {
  const mockContext = createOperationContext({
    operationId: createMediaOperationId('op_test'),
    assetId: createMediaAssetId('asset_test'),
  });

  /** Create a minimal but fully-typed ProcessingPlan for tests. */
  function makePlan(audioPreserved: boolean): ProcessingPlan {
    return {
      id: createProcessingPlanId('plan_test'),
      assetId: createMediaAssetId('asset_test'),
      planVersion: '1.0',
      strategy: 'transcode',
      targetOutputs: [{ role: 'processed', format: 'mp4' }],
      qualityPolicy: {
        qualityTarget: 'balanced',
        requireAudio: audioPreserved,
        requireFrameIntegrity: true,
        requireTimestampIntegrity: true,
        requireAvSync: false,
      },
      resourcePolicy: {
        maxWorkers: 1,
        maxConcurrency: 1,
        cpuPreference: 'balanced',
        processingTimePreference: 'balanced',
        batteryPreference: 'ignore',
        thermalPreference: 'ignore',
        networkPreference: 'any',
      },
      retryPolicy: {
        maxAttempts: 1,
        backoffMs: 0,
        backoffFactor: 1,
        maxBackoffMs: 0,
        retryableErrorCategories: [],
        enableResume: false,
        enableFallback: false,
        enableReplanning: false,
      },
      capabilitiesUsed: {},
      isImmutable: true,
      decisionMetadata: {
        audioPreserved,
      },
    };
  }

  describe('1. ISO-BMFF TKHD Matrix & Rotation Parsing', () => {
    it('correctly muxes and parses 0 degree rotation matrix', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        rotation: 0,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addVideoSample({
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      const blob = await muxer.finalize();
      const buffer = await blob.arrayBuffer();
      const payload = new InMemoryBytePayload(buffer);

      const parsed = await IsobmffParser.parse(payload as unknown as import('./source.js').OutputPayload, mockContext);
      expect(parsed.videoTrack).toBeDefined();
      expect(parsed.videoTrack?.rotation).toBe(0);
      expect(parsed.videoTrack?.matrix?.[0]).toBe(0x00010000);
      expect(parsed.videoTrack?.matrix?.[4]).toBe(0x00010000);
    });

    it('correctly muxes and parses 90 degree portrait rotation matrix', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        rotation: 90,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addVideoSample({
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      const blob = await muxer.finalize();
      const buffer = await blob.arrayBuffer();
      const payload = new InMemoryBytePayload(buffer);

      const parsed = await IsobmffParser.parse(payload as unknown as import('./source.js').OutputPayload, mockContext);
      expect(parsed.videoTrack).toBeDefined();
      expect(parsed.videoTrack?.rotation).toBe(90);
      expect(parsed.videoTrack?.matrix?.[0]).toBe(0);
      expect(parsed.videoTrack?.matrix?.[1]).toBe(0x00010000);
      expect(parsed.videoTrack?.matrix?.[3]).toBe(-0x00010000);
      expect(parsed.videoTrack?.matrix?.[4]).toBe(0);
    });

    it('correctly muxes and parses 180 degree rotation matrix', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        rotation: 180,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addVideoSample({
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      const blob = await muxer.finalize();
      const buffer = await blob.arrayBuffer();
      const payload = new InMemoryBytePayload(buffer);

      const parsed = await IsobmffParser.parse(payload as unknown as import('./source.js').OutputPayload, mockContext);
      expect(parsed.videoTrack).toBeDefined();
      expect(parsed.videoTrack?.rotation).toBe(180);
      expect(parsed.videoTrack?.matrix?.[0]).toBe(-0x00010000);
      expect(parsed.videoTrack?.matrix?.[4]).toBe(-0x00010000);
    });

    it('correctly muxes and parses 270 degree rotation matrix', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        rotation: 270,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addVideoSample({
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      const blob = await muxer.finalize();
      const buffer = await blob.arrayBuffer();
      const payload = new InMemoryBytePayload(buffer);

      const parsed = await IsobmffParser.parse(payload as unknown as import('./source.js').OutputPayload, mockContext);
      expect(parsed.videoTrack).toBeDefined();
      expect(parsed.videoTrack?.rotation).toBe(270);
      expect(parsed.videoTrack?.matrix?.[0]).toBe(0);
      expect(parsed.videoTrack?.matrix?.[1]).toBe(-0x00010000);
      expect(parsed.videoTrack?.matrix?.[3]).toBe(0x00010000);
      expect(parsed.videoTrack?.matrix?.[4]).toBe(0);
    });
  });

  describe('2. Audio Track Ingestion, Muxing & Invariant Validation', () => {
    it('validates a media container with both video and audio tracks', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addAudioTrack({
        codec: 'mp4a.40.2',
        sampleRate: 48000,
        numberOfChannels: 2,
        description: new Uint8Array([0x11, 0x90]),
      });

      // 30 video samples (1 second at 30fps)
      for (let i = 0; i < 30; i++) {
        muxer.addVideoSample({
          type: i === 0 ? 'key' : 'delta',
          timestamp: i * 33333,
          duration: 33333,
          byteLength: 100,
          data: new Uint8Array(100).fill(i + 1),
        });
      }

      // 47 audio samples (approx 1 second at 48kHz = 1024 samples/frame = 21.333ms)
      for (let i = 0; i < 47; i++) {
        muxer.addAudioSample({
          type: 'key',
          timestamp: i * 21333,
          duration: 21333,
          byteLength: 50,
          data: new Uint8Array(50).fill(i + 1),
        });
      }

      const blob = await muxer.finalize();
      const buffer = await blob.arrayBuffer();
      const payload = new InMemoryBytePayload(buffer);

      const artifact: MediaArtifact = {
        id: 'art_test' as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: buffer.byteLength,
        provenance: {
          assetId: 'asset_test' as any,
          createdAt: new Date().toISOString(),
          version: 1,
        },
        payload: payload as unknown as import('./source.js').OutputPayload,
      };

      const plan: ProcessingPlan = makePlan(true);

      const validation = await PhysicalVideoValidator.validate(artifact, mockContext, plan);
      expect(validation.status).toBe('VALID');
      expect(validation.issues?.length ?? 0).toBe(0);
      expect(validation.metrics?.totalVideoSamples).toBe(30);
      expect(validation.metrics?.audioChannels).toBe(2);
      expect(validation.metrics?.audioSampleRateHz).toBe(48000);
    });

    it('fails validation with ERR_AUDIO_STREAM_DROPPED if source audio was expected but output has no audio track', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addVideoSample({
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      const blob = await muxer.finalize();
      const buffer = await blob.arrayBuffer();
      const payload = new InMemoryBytePayload(buffer);

      const artifact: MediaArtifact = {
        id: 'art_test' as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: buffer.byteLength,
        provenance: {
          assetId: 'asset_test' as any,
          createdAt: new Date().toISOString(),
          version: 1,
        },
        payload: payload as unknown as import('./source.js').OutputPayload,
      };

      // Plan explicitly expected audio to be preserved
      const plan: ProcessingPlan = makePlan(true);

      const validation = await PhysicalVideoValidator.validate(artifact, mockContext, plan);
      expect(validation.status).toBe('INVALID');
      const droppedIssue = validation.issues?.find((i) => i.code === 'ERR_AUDIO_STREAM_DROPPED');
      expect(droppedIssue).toBeDefined();
      expect(droppedIssue?.category).toBe('AUDIO_STREAM');
    });

    it('passes validation for genuinely audio-free video when audioPreserved is false', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addVideoSample({
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      const blob = await muxer.finalize();
      const buffer = await blob.arrayBuffer();
      const payload = new InMemoryBytePayload(buffer);

      const artifact: MediaArtifact = {
        id: 'art_test' as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: buffer.byteLength,
        provenance: {
          assetId: 'asset_test' as any,
          createdAt: new Date().toISOString(),
          version: 1,
        },
        payload: payload as unknown as import('./source.js').OutputPayload,
      };

      const plan: ProcessingPlan = makePlan(false);

      const validation = await PhysicalVideoValidator.validate(artifact, mockContext, plan);
      expect(validation.status).toBe('VALID');
      expect(validation.issues?.length ?? 0).toBe(0);
    });
  });

  describe('3. BrowserMediaAnalyzer File/Blob Container Inspection', () => {
    it('inspects video and audio tracks directly from source.payload', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.42E01E',
        width: 1920,
        height: 1080,
        rotation: 90,
        description: new Uint8Array([1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
      });
      muxer.addAudioTrack({
        codec: 'mp4a.40.2',
        sampleRate: 48000,
        numberOfChannels: 2,
        description: new Uint8Array([0x11, 0x90]),
      });

      muxer.addVideoSample({
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      muxer.addAudioSample({
        type: 'key',
        timestamp: 0,
        duration: 21333,
        byteLength: 20,
        data: new Uint8Array(20).fill(1),
      });

      const blob = await muxer.finalize();
      const analyzer = new BrowserMediaAnalyzer();
      const source = {
        sourceType: 'blob' as const,
        mimeType: 'video/mp4',
        sizeBytes: blob.size,
        payload: new BrowserBlobPayload(blob),
      };

      const analysis = await analyzer.analyze(source, mockContext);
      expect(analysis.mediaType).toBe('video');
      expect(analysis.resolution?.width).toBe(1920);
      expect(analysis.resolution?.height).toBe(1080);
      expect(analysis.orientationDegrees).toBe(90);
      expect(analysis.audioStreams).toBeDefined();
      expect(analysis.audioStreams?.length).toBe(1);
      expect(analysis.audioStreams?.[0]?.channels).toBe(2);
      expect(analysis.audioStreams?.[0]?.sampleRateHz).toBe(48000);
      expect(analysis.audioStreams?.[0]?.codec).toBe('mp4a.40.2');
    });
  });
});
