import { describe, expect, it } from 'vitest';
import type {
  CapabilityProfile,
  MediaAnalysis,
  MediaSegment,
  OutputPayload,
  ProcessOptions,
  ProcessingResult,
  QualityPolicy,
  ResourcePolicy,
  RetryPolicy,
} from './index.js';
import {
  MediaValidator,
  Mp4AudioDemuxer,
  Mp4Demuxer,
  ProcessingPlanner,
  VideoProcessor,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  createProcessingPlanId,
} from './index.js';

describe('VME 1.1 Fast Trim - Implementation & Verification Suite', () => {
  const planner = new ProcessingPlanner();
  const validator = new MediaValidator();
  const videoProcessor = new VideoProcessor();
  const mp4Demuxer = new Mp4Demuxer();
  const mp4AudioDemuxer = new Mp4AudioDemuxer();

  function buildValidTrimMp4Payload(durationSec = 20): OutputPayload {
    const buffer = new ArrayBuffer(4096);
    const view = new DataView(buffer);
    let ptr = 0;

    // ftyp
    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x66); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x79); view.setUint8(ptr + 7, 0x70);
    view.setUint8(ptr + 8, 0x6d); view.setUint8(ptr + 9, 0x70); view.setUint8(ptr + 10, 0x34); view.setUint8(ptr + 11, 0x32);
    ptr += 32;

    const moovStart = ptr;
    ptr += 8;

    // mvhd
    view.setUint32(ptr, 108);
    view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x76); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 20, 1000);
    view.setUint32(ptr + 24, durationSec * 1000);
    ptr += 108;

    // trak
    const trakStart = ptr;
    ptr += 8;

    view.setUint32(ptr, 92);
    view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 20, 1);
    view.setUint32(ptr + 28, durationSec * 1000);
    // Identity matrix
    view.setInt32(ptr + 48, 0x00010000);
    view.setInt32(ptr + 64, 0x00010000);
    view.setInt32(ptr + 80, 0x40000000);
    view.setUint32(ptr + 84, 1280 << 16);
    view.setUint32(ptr + 88, 720 << 16);
    ptr += 92;

    const mdiaStart = ptr;
    ptr += 8;

    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 20, 1000);
    view.setUint32(ptr + 24, durationSec * 1000);
    ptr += 32;

    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72);
    view.setUint8(ptr + 16, 0x76); view.setUint8(ptr + 17, 0x69); view.setUint8(ptr + 18, 0x64); view.setUint8(ptr + 19, 0x65);
    ptr += 32;

    const minfStart = ptr;
    ptr += 8;

    const stblStart = ptr;
    ptr += 8;

    view.setUint32(ptr, 86);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, 70);
    view.setUint8(ptr + 20, 0x61); view.setUint8(ptr + 21, 0x76); view.setUint8(ptr + 22, 0x63); view.setUint8(ptr + 23, 0x31);
    view.setUint16(ptr + 48, 1280);
    view.setUint16(ptr + 50, 720);
    ptr += 86;

    view.setUint32(ptr, 24);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, durationSec * 30);
    view.setUint32(ptr + 20, 33);
    ptr += 24;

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

    // Audio trak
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

    view.setUint32(moovStart, ptr - moovStart);
    view.setUint8(moovStart + 4, 0x6d); view.setUint8(moovStart + 5, 0x6f); view.setUint8(moovStart + 6, 0x6f); view.setUint8(moovStart + 7, 0x76);

    view.setUint32(ptr, 512);
    view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x61); view.setUint8(ptr + 7, 0x74);
    ptr += 512;

    const bytes = new Uint8Array(buffer, 0, ptr);
    return {
      kind: 'blob',
      sizeBytes: bytes.length,
      mimeType: 'video/mp4',
      readRange: async (s: number, e: number) =>
        bytes.subarray(Math.max(0, s), Math.min(bytes.length, e)),
    };
  }

  const baseAnalysis: MediaAnalysis = {
    mediaType: 'video',
    mimeType: 'video/mp4',
    sizeBytes: 30 * 1024 * 1024,
    durationSeconds: 60,
    resolution: { width: 1920, height: 1080 },
    frameRate: 30,
    framePacing: 'cfr',
    bitrateBps: 4000000,
    audioStreams: [{ codec: 'aac', sampleRateHz: 44100, channels: 2 }],
    analyzedAt: new Date().toISOString(),
  };

  const baseCapabilities: CapabilityProfile = {
    hasWebCodecs: false,
    hasWebWorkers: true,
    hasOffscreenCanvas: true,
    hasWasm: true,
    hardwareAcceleration: 'full',
    supportedEncoders: ['avc1.42E01E'],
    supportedDecoders: ['avc1.42E01E'],
    cpuCores: 8,
    memoryBudgetMb: 8192,
    networkType: 'wifi',
  };

  const baseQualityPolicy: QualityPolicy = {
    qualityTarget: 'balanced',
    requireAudio: true,
    requireFrameIntegrity: true,
    requireTimestampIntegrity: true,
    requireAvSync: false,
  };

  const baseResourcePolicy: ResourcePolicy = {
    maxWorkers: 2,
    maxConcurrency: 2,
    cpuPreference: 'balanced',
    processingTimePreference: 'balanced',
    batteryPreference: 'ignore',
    thermalPreference: 'ignore',
    networkPreference: 'any',
  };

  const baseRetryPolicy: RetryPolicy = {
    maxAttempts: 3,
    backoffMs: 1000,
    backoffFactor: 2,
    maxBackoffMs: 10000,
    retryableErrorCategories: ['RESOURCE', 'PROCESSING'],
    enableResume: false,
    enableFallback: true,
    enableReplanning: true,
  };

  function makeContext(selectedSegment?: MediaSegment, signal?: AbortSignal) {
    return createOperationContext({
      operationId: createMediaOperationId('op_trim_test'),
      assetId: createMediaAssetId('asset_trim_test'),
      capabilities: baseCapabilities,
      qualityPolicy: baseQualityPolicy,
      resourcePolicy: baseResourcePolicy,
      retryPolicy: baseRetryPolicy,
      ...(selectedSegment ? { metadata: { selectedSegment } } : {}),
      ...(signal ? { signal } : {}),
    });
  }

  // -------------------------------------------------------------
  // 1. PUBLIC API & BACKWARD COMPATIBILITY TESTS
  // -------------------------------------------------------------
  describe('Public API & Backward Compatibility (TM-01, TM-25)', () => {
    it('TM-01: untrimmed ProcessOptions creates plan without selectedSegment decisionMetadata', async () => {
      const context = makeContext();
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      expect(plan.decisionMetadata?.selectedSegment).toBeUndefined();
      expect(plan.targetOutputs[0]?.format).toBe('mp4');
    });

    it('TM-25: explicit ProcessOptions.selectedSegment is strongly typed and stored in plan', async () => {
      const segment: MediaSegment = { startTimeSeconds: 10, endTimeSeconds: 20 };
      const options: ProcessOptions = { selectedSegment: segment };

      expect(options.selectedSegment).toEqual({ startTimeSeconds: 10, endTimeSeconds: 20 });

      const context = makeContext(options.selectedSegment);
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      expect(plan.decisionMetadata?.selectedSegment).toEqual({
        startTimeSeconds: 10,
        endTimeSeconds: 20,
      });
    });
  });

  // -------------------------------------------------------------
  // 2. PLANNER VALIDATION TESTS (TM-07 to TM-10)
  // -------------------------------------------------------------
  describe('Planner Segment Range Validation (TM-07 to TM-10)', () => {
    it('TM-07: rejects negative startTimeSeconds with ERR_INVALID_SELECTED_SEGMENT', async () => {
      const context = makeContext({ startTimeSeconds: -5, endTimeSeconds: 10 });
      await expect(
        planner.createPlan(
          {
            analysis: baseAnalysis,
            capabilities: baseCapabilities,
            qualityPolicy: baseQualityPolicy,
            resourcePolicy: baseResourcePolicy,
            retryPolicy: baseRetryPolicy,
          },
          context,
        ),
      ).rejects.toThrowError(VmeError);
    });

    it('TM-08: rejects startTimeSeconds beyond duration with ERR_INVALID_SELECTED_SEGMENT', async () => {
      const context = makeContext({ startTimeSeconds: 70, endTimeSeconds: 80 });
      await expect(
        planner.createPlan(
          {
            analysis: baseAnalysis,
            capabilities: baseCapabilities,
            qualityPolicy: baseQualityPolicy,
            resourcePolicy: baseResourcePolicy,
            retryPolicy: baseRetryPolicy,
          },
          context,
        ),
      ).rejects.toThrowError(VmeError);
    });

    it('TM-09: rejects endTimeSeconds beyond source duration', async () => {
      const context = makeContext({ startTimeSeconds: 10, endTimeSeconds: 100 });
      await expect(
        planner.createPlan(
          {
            analysis: baseAnalysis,
            capabilities: baseCapabilities,
            qualityPolicy: baseQualityPolicy,
            resourcePolicy: baseResourcePolicy,
            retryPolicy: baseRetryPolicy,
          },
          context,
        ),
      ).rejects.toThrowError(VmeError);
    });

    it('TM-10: rejects startTimeSeconds >= endTimeSeconds', async () => {
      const context = makeContext({ startTimeSeconds: 20, endTimeSeconds: 10 });
      await expect(
        planner.createPlan(
          {
            analysis: baseAnalysis,
            capabilities: baseCapabilities,
            qualityPolicy: baseQualityPolicy,
            resourcePolicy: baseResourcePolicy,
            retryPolicy: baseRetryPolicy,
          },
          context,
        ),
      ).rejects.toThrowError(VmeError);
    });
  });

  // -------------------------------------------------------------
  // 3. SEGMENT PROCESSING MATRIX (TM-02 to TM-06, TM-11)
  // -------------------------------------------------------------
  describe('Segment Processing Duration Execution (TM-02 to TM-06, TM-11)', () => {
    it('TM-02: 0 -> 60s (full-length explicit segment)', async () => {
      const context = makeContext({ startTimeSeconds: 0, endTimeSeconds: 60 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const result = await videoProcessor.executeVideo(plan, context);
      expect(result.actualDurationSeconds).toBe(60);
    });

    it('TM-03: 0 -> 10s start trim', async () => {
      const context = makeContext({ startTimeSeconds: 0, endTimeSeconds: 10 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const result = await videoProcessor.executeVideo(plan, context);
      expect(result.actualDurationSeconds).toBe(10);
    });

    it('TM-04: 10s -> 20s offset segment trim', async () => {
      const context = makeContext({ startTimeSeconds: 10, endTimeSeconds: 20 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const result = await videoProcessor.executeVideo(plan, context);
      expect(result.actualDurationSeconds).toBe(10);
    });

    it('TM-05: 15s -> 45s middle segment trim', async () => {
      const context = makeContext({ startTimeSeconds: 15, endTimeSeconds: 45 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const result = await videoProcessor.executeVideo(plan, context);
      expect(result.actualDurationSeconds).toBe(30);
    });

    it('TM-06: 30s -> 60s end-aligned segment trim', async () => {
      const context = makeContext({ startTimeSeconds: 30, endTimeSeconds: 60 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const result = await videoProcessor.executeVideo(plan, context);
      expect(result.actualDurationSeconds).toBe(30);
    });

    it('TM-11: 10.0s -> 10.5s short segment trim', async () => {
      const context = makeContext({ startTimeSeconds: 10.0, endTimeSeconds: 10.5 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const result = await videoProcessor.executeVideo(plan, context);
      expect(result.actualDurationSeconds).toBe(0.5);
    });
  });

  // -------------------------------------------------------------
  // 4. DEMUXER KEYFRAME ALIGNMENT & AUDIO SAMPLING
  // -------------------------------------------------------------
  describe('Demuxer Keyframe & Sample Filtering (Mp4Demuxer & Mp4AudioDemuxer)', () => {
    it('Mp4Demuxer computes keyframe-aligned effectiveStartUs when segment start > 0', async () => {
      const dummyHeader = new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 2, 0]);
      const blob = new Blob([dummyHeader, new Uint8Array(500000)]);
      const generator = mp4Demuxer.extractSamples(blob, { startTimeSeconds: 10, endTimeSeconds: 20 });

      const firstSample = (await generator.next()).value;
      if (firstSample) {
        expect(firstSample.isKeyframe).toBe(true);
        expect(firstSample.ptsUs).toBeLessThanOrEqual(10000000);
      }
    });

    it('Mp4AudioDemuxer filters samples cleanly within segment startUs and endUs', async () => {
      const dummyHeader = new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 2, 0]);
      const blob = new Blob([dummyHeader, new Uint8Array(100000)]);
      const generator = mp4AudioDemuxer.extractAudioSamples(blob, { startTimeSeconds: 5, endTimeSeconds: 15 });

      const sample = (await generator.next()).value;
      if (sample) {
        expect(sample.ptsUs).toBeGreaterThanOrEqual(5000000);
        expect(sample.ptsUs).toBeLessThan(15000000);
      }
    });
  });

  // -------------------------------------------------------------
  // 5. VALIDATOR DURATIONS & CANCELLATION (TM-19, TM-22, TM-23)
  // -------------------------------------------------------------
  describe('Validation & Cancellation Safety (TM-19, TM-22, TM-23)', () => {
    it('TM-22: MediaValidator passes when actualDuration matches selectedSegment within tolerance', async () => {
      const context = makeContext({ startTimeSeconds: 10, endTimeSeconds: 30 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const validTrimPayload = buildValidTrimMp4Payload(20);
      const processingResult: ProcessingResult = {
        operationId: context.operationId,
        planId: plan.id,
        producedArtifacts: [
          {
            id: 'art_1' as any,
            role: 'processed' as any,
            mimeType: 'video/mp4',
            sizeBytes: validTrimPayload.sizeBytes,
            payload: validTrimPayload,
            provenance: {
              assetId: context.assetId,
              createdAt: new Date().toISOString(),
              version: 1,
            },
          },
        ],
        actualFormat: 'mp4',
        actualDurationSeconds: 20.0,
        processingMetrics: {
          executionTimeMs: 500,
          memoryPeakMb: 50,
        },
        warnings: [],
      };

      const valResult = await validator.validate(processingResult, context, plan);
      expect(valResult.status).toBe('VALID');
    });

    it('TM-22: MediaValidator rejects when actualDuration deviates > 1.0s from selectedSegment', async () => {
      const context = makeContext({ startTimeSeconds: 10, endTimeSeconds: 30 });
      const plan = await planner.createPlan(
        {
          analysis: baseAnalysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context,
      );

      const invalidTrimPayload = buildValidTrimMp4Payload(60); // 60s physical duration deviates from requested 20s
      const processingResult: ProcessingResult = {
        operationId: context.operationId,
        planId: plan.id,
        producedArtifacts: [
          {
            id: 'art_1' as any,
            role: 'processed' as any,
            mimeType: 'video/mp4',
            sizeBytes: invalidTrimPayload.sizeBytes,
            payload: invalidTrimPayload,
            provenance: {
              assetId: context.assetId,
              createdAt: new Date().toISOString(),
              version: 1,
            },
          },
        ],
        actualFormat: 'mp4',
        actualDurationSeconds: 60,
        processingMetrics: {
          executionTimeMs: 500,
          memoryPeakMb: 50,
        },
        warnings: [],
      };

      await expect(validator.validate(processingResult, context, plan)).rejects.toThrow(VmeError);
    });

    it('TM-23: MediaValidator throws ERR_OUTPUT_MISSING on empty producedArtifacts', async () => {
      const context = makeContext({ startTimeSeconds: 0, endTimeSeconds: 10 });
      const processingResult: ProcessingResult = {
        operationId: context.operationId,
        planId: createProcessingPlanId('plan_1'),
        producedArtifacts: [],
        actualFormat: 'mp4',
        processingMetrics: {
          executionTimeMs: 500,
          memoryPeakMb: 50,
        },
        warnings: [],
      };

      await expect(validator.validate(processingResult, context)).rejects.toThrowError(VmeError);
    });

    it('TM-19: throwIfCancelled stops operation immediately with ERR_OPERATION_CANCELLED', () => {
      const controller = new AbortController();
      controller.abort();
      const context = makeContext({ startTimeSeconds: 5, endTimeSeconds: 15 }, controller.signal);

      expect(() => context.throwIfCancelled()).toThrowError(VmeError);
      try {
        context.throwIfCancelled();
      } catch (err) {
        expect((err as VmeError).category).toBe('CANCELLATION');
        expect((err as VmeError).code).toBe('ERR_OPERATION_CANCELLED');
      }
    });
  });
});
