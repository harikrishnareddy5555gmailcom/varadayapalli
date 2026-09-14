/**
 * Universal Media Engine (VME) - VME-1C Physical Validation Unit Tests
 * Comprehensive tests for stream-oriented ISOBMFF physical parsing, DTS/PTS timelines,
 * sync keyframes, A/V synchronization, selected segments, and direct-upload routing.
 */

import { describe, expect, it } from 'vitest';
import {
  MediaValidator,
  VmeError,
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  createProcessingPlanId,
  type MediaArtifact,
  type OutputPayload,
  type ProcessingPlan,
  type ProcessingResult,
} from './index.js';
import { BoxReader } from './validation/isobmff/box-reader.js';

describe('VME-1C: Strict Physical Validation & ISOBMFF Analysis', () => {
  const validator = new MediaValidator();

  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_1c_test'),
    assetId: createMediaAssetId('asset_1c_test'),
  });

  const dummyPlan: ProcessingPlan = {
    id: createProcessingPlanId('plan_1c_test'),
    assetId: createMediaAssetId('asset_1c_test'),
    planVersion: '1.0.0',
    strategy: 'balanced_compression',
    targetOutputs: [
      {
        role: 'processed' as const,
        format: 'mp4',
        bitrateBps: 2000000,
        resolution: { width: 1280, height: 720 },
      },
    ],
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
      hasWebCodecs: true,
      hasWebWorkers: true,
      hasOffscreenCanvas: true,
      hardwareAcceleration: 'full' as const,
    },
    decisionMetadata: { audioPreserved: true },
    isImmutable: true as const,
  };

  /** Helper to construct a synthetic valid MP4 byte payload with full atom hierarchy */
  function buildValidMp4Buffer(options: {
    durationSeconds?: number;
    hasAudio?: boolean;
    sampleCount?: number;
    sampleDelta?: number;
    isKeyframeFirst?: boolean;
    hasNegativePts?: boolean;
    isFastStart?: boolean;
    use64BitBox?: boolean;
    audioSampleRate?: number;
    includeUnknownBox?: boolean;
  } = {}): Uint8Array {
    const durationSec = options.durationSeconds ?? 10;
    const hasAudio = options.hasAudio ?? true;
    const sampleCount = options.sampleCount ?? 300;
    const sampleDelta = options.sampleDelta ?? 33;
    const isKeyframeFirst = options.isKeyframeFirst ?? true;
    const isFastStart = options.isFastStart ?? true;
    const audioSampleRate = options.audioSampleRate ?? 48000;

    const buffer = new ArrayBuffer(8192);
    const view = new DataView(buffer);
    let ptr = 0;

    // Optional Unknown Box at head
    if (options.includeUnknownBox) {
      view.setUint32(ptr, 16);
      view.setUint8(ptr + 4, 0x78); view.setUint8(ptr + 5, 0x79); view.setUint8(ptr + 6, 0x7a); view.setUint8(ptr + 7, 0x31); // 'xyz1'
      view.setUint32(ptr + 8, 0x12345678);
      view.setUint32(ptr + 12, 0x9abcdef0);
      ptr += 16;
    }

    // 1. ftyp box
    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x66); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x79); view.setUint8(ptr + 7, 0x70); // 'ftyp'
    view.setUint8(ptr + 8, 0x6d); view.setUint8(ptr + 9, 0x70); view.setUint8(ptr + 10, 0x34); view.setUint8(ptr + 11, 0x32); // 'mp42'
    view.setUint32(ptr + 12, 0); // minor version
    view.setUint8(ptr + 16, 0x69); view.setUint8(ptr + 17, 0x73); view.setUint8(ptr + 18, 0x6f); view.setUint8(ptr + 19, 0x6d); // 'isom'
    view.setUint8(ptr + 20, 0x6d); view.setUint8(ptr + 21, 0x70); view.setUint8(ptr + 22, 0x34); view.setUint8(ptr + 23, 0x32); // 'mp42'
    view.setUint32(ptr + 24, 0);
    view.setUint32(ptr + 28, 0);
    ptr += 32;

    // Helper to write moov
    const writeMoov = () => {
      const moovStart = ptr;
      ptr += 8; // moov header placeholder

      // mvhd
      view.setUint32(ptr, 108);
      view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x76); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64); // 'mvhd'
      view.setUint8(ptr + 8, 0); // version 0
      view.setUint32(ptr + 20, 1000); // timescale
      view.setUint32(ptr + 24, durationSec * 1000); // duration
      ptr += 108;

      // Video trak
      const trakStart = ptr;
      ptr += 8; // trak placeholder

      // tkhd
      view.setUint32(ptr, 92);
      view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64); // 'tkhd'
      view.setUint32(ptr + 20, 1); // trackId 1
      view.setUint32(ptr + 28, durationSec * 1000);
      view.setUint16(ptr + 84, 1280); // width
      view.setUint16(ptr + 88, 720); // height
      ptr += 92;

      // mdia
      const mdiaStart = ptr;
      ptr += 8; // mdia placeholder

      // mdhd
      view.setUint32(ptr, 32);
      view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64); // 'mdhd'
      view.setUint32(ptr + 20, 1000);
      view.setUint32(ptr + 24, durationSec * 1000);
      ptr += 32;

      // hdlr (vide)
      view.setUint32(ptr, 32);
      view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72); // 'hdlr'
      view.setUint8(ptr + 16, 0x76); view.setUint8(ptr + 17, 0x69); view.setUint8(ptr + 18, 0x64); view.setUint8(ptr + 19, 0x65); // 'vide'
      ptr += 32;

      // minf
      const minfStart = ptr;
      ptr += 8; // minf placeholder

      // stbl
      const stblStart = ptr;
      ptr += 8; // stbl placeholder

      // stsd (avc1)
      view.setUint32(ptr, 86);
      view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64); // 'stsd'
      view.setUint32(ptr + 12, 1); // entry_count = 1
      view.setUint32(ptr + 16, 70); // entry size
      view.setUint8(ptr + 20, 0x61); view.setUint8(ptr + 21, 0x76); view.setUint8(ptr + 22, 0x63); view.setUint8(ptr + 23, 0x31); // 'avc1'
      view.setUint16(ptr + 48, 1280); // width
      view.setUint16(ptr + 50, 720); // height
      ptr += 86;

      // stts
      view.setUint32(ptr, 24);
      view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73); // 'stts'
      view.setUint32(ptr + 12, 1); // entry_count = 1
      view.setUint32(ptr + 16, sampleCount);
      view.setUint32(ptr + 20, sampleDelta);
      ptr += 24;

      // stss
      if (isKeyframeFirst) {
        view.setUint32(ptr, 20);
        view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x73); // 'stss'
        view.setUint32(ptr + 12, 2); // entry_count = 2 keyframes
        view.setUint32(ptr + 16, 1); // sample 1 is keyframe
        view.setUint32(ptr + 20, 31); // sample 31 is keyframe
        ptr += 24;
      } else {
        view.setUint32(ptr, 16);
        view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x73); // 'stss'
        view.setUint32(ptr + 12, 1);
        view.setUint32(ptr + 16, 15); // sample 1 is NOT keyframe (starts at 15)
        ptr += 20;
      }

      // Close stbl, minf, mdia, trak
      view.setUint32(stblStart, ptr - stblStart);
      view.setUint8(stblStart + 4, 0x73); view.setUint8(stblStart + 5, 0x74); view.setUint8(stblStart + 6, 0x62); view.setUint8(stblStart + 7, 0x6c); // 'stbl'

      view.setUint32(minfStart, ptr - minfStart);
      view.setUint8(minfStart + 4, 0x6d); view.setUint8(minfStart + 5, 0x69); view.setUint8(minfStart + 6, 0x6e); view.setUint8(minfStart + 7, 0x66); // 'minf'

      view.setUint32(mdiaStart, ptr - mdiaStart);
      view.setUint8(mdiaStart + 4, 0x6d); view.setUint8(mdiaStart + 5, 0x64); view.setUint8(mdiaStart + 6, 0x69); view.setUint8(mdiaStart + 7, 0x61); // 'mdia'

      view.setUint32(trakStart, ptr - trakStart);
      view.setUint8(trakStart + 4, 0x74); view.setUint8(trakStart + 5, 0x72); view.setUint8(trakStart + 6, 0x61); view.setUint8(trakStart + 7, 0x6b); // 'trak'

      // Audio trak
      if (hasAudio) {
        const audioTrakStart = ptr;
        ptr += 8;

        // tkhd audio
        view.setUint32(ptr, 92);
        view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
        view.setUint32(ptr + 20, 2); // trackId 2
        view.setUint32(ptr + 28, durationSec * 1000);
        ptr += 92;

        // mdia audio
        const audioMdiaStart = ptr;
        ptr += 8;

        // mdhd audio
        view.setUint32(ptr, 32);
        view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
        view.setUint32(ptr + 20, 1000);
        view.setUint32(ptr + 24, durationSec * 1000);
        ptr += 32;

        // hdlr (soun)
        view.setUint32(ptr, 32);
        view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72);
        view.setUint8(ptr + 16, 0x73); view.setUint8(ptr + 17, 0x6f); view.setUint8(ptr + 18, 0x75); view.setUint8(ptr + 19, 0x6e); // 'soun'
        ptr += 32;

        // minf audio
        const audioMinfStart = ptr;
        ptr += 8;

        // stbl audio
        const audioStblStart = ptr;
        ptr += 8;

        // stsd (mp4a)
        view.setUint32(ptr, 64);
        view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64);
        view.setUint32(ptr + 12, 1); // entry_count = 1
        view.setUint32(ptr + 16, 48); // entrySize = 48
        view.setUint8(ptr + 20, 0x6d); view.setUint8(ptr + 21, 0x70); view.setUint8(ptr + 22, 0x34); view.setUint8(ptr + 23, 0x61); // 'mp4a'
        view.setUint16(ptr + 32, 2); // 2 channels (entryOffset + 16)
        view.setUint32(ptr + 40, audioSampleRate << 16); // sample rate (entryOffset + 24)
        ptr += 64;

        // stts audio
        view.setUint32(ptr, 24);
        view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
        view.setUint32(ptr + 12, 1);
        view.setUint32(ptr + 16, 468);
        view.setUint32(ptr + 20, 21); // ~21.3ms per AAC packet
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
    };

    const writeMdat = () => {
      view.setUint32(ptr, 512);
      view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x61); view.setUint8(ptr + 7, 0x74); // 'mdat'
      ptr += 512;
    };

    if (isFastStart) {
      writeMoov();
      writeMdat();
    } else {
      writeMdat();
      writeMoov();
    }

    return new Uint8Array(buffer, 0, ptr);
  }

  function createPayloadFromBytes(bytes: Uint8Array, mimeType = 'video/mp4'): OutputPayload {
    return {
      kind: 'blob',
      sizeBytes: bytes.length,
      mimeType,
      readRange: async (start, end) => {
        const s = Math.max(0, start);
        const e = Math.min(bytes.length, end);
        return bytes.subarray(s, e);
      },
    };
  }

  // 1. Valid Real MP4 Physical Inspection
  it('1. validates a complete valid physical MP4 artifact', async () => {
    const bytes = buildValidMp4Buffer({ durationSeconds: 10, hasAudio: true });
    const payload = createPayloadFromBytes(bytes);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_01'),
      planId: createProcessingPlanId('plan_01'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_01'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          payload,
          provenance: { assetId: createMediaAssetId('asset_01'), createdAt: new Date().toISOString(), version: 1 },
        },
      ],
      actualFormat: 'mp4',
      actualResolution: { width: 1280, height: 720 },
      actualDurationSeconds: 10,
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    const valResult = await validator.validate(result, dummyContext, dummyPlan);
    expect(valResult.status).toBe('VALID');
    expect(valResult.verificationLevel).toBe('STRUCTURALLY_VALID');
    expect(valResult.metrics?.isDtsMonotonic).toBe(true);
    expect(valResult.metrics?.totalVideoSamples).toBe(300);
  });

  // 2. Missing ftyp box rejection
  it('2. throws ERR_INVALID_CONTAINER when ftyp box is missing', async () => {
    const invalidBytes = new Uint8Array([0, 0, 0, 16, 0x6d, 0x6f, 0x6f, 0x76, 0, 0, 0, 0, 0, 0, 0, 0]);
    const payload = createPayloadFromBytes(invalidBytes);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_02'),
      planId: createProcessingPlanId('plan_02'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_02'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 3. Truncated Box Detection
  it('3. rejects truncated box header extending beyond payload bounds', async () => {
    const truncatedBytes = new Uint8Array([0, 0, 1, 0, 0x66, 0x74, 0x79, 0x70]); // Claims 256 bytes, length is only 8
    const payload = createPayloadFromBytes(truncatedBytes);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_03'),
      planId: createProcessingPlanId('plan_03'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_03'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 4. Unknown Structurally Valid Box is Safely Skipped
  it('4. safely skips unknown structurally valid boxes without failing validation', async () => {
    const bytes = buildValidMp4Buffer({ includeUnknownBox: true });
    const payload = createPayloadFromBytes(bytes);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_04'),
      planId: createProcessingPlanId('plan_04'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_04'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    const valResult = await validator.validate(result, dummyContext, dummyPlan);
    expect(valResult.status).toBe('VALID');
    expect(valResult.checks.length).toBeGreaterThan(0);
  });

  // 5. Non-Monotonic DTS Rejection (stts sample delta <= 0)
  it('5. rejects non-monotonic DTS sample delta <= 0', async () => {
    const bytes = buildValidMp4Buffer({ sampleDelta: 0 }); // Invalid 0 delta
    const payload = createPayloadFromBytes(bytes);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_05'),
      planId: createProcessingPlanId('plan_05'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_05'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 6. Trimmed Output First Frame Keyframe Rule
  it('6. rejects trimmed video when first frame is not in sync sample table', async () => {
    const bytes = buildValidMp4Buffer({ isKeyframeFirst: false });
    const payload = createPayloadFromBytes(bytes);

    const trimPlan: ProcessingPlan = {
      ...dummyPlan,
      decisionMetadata: {
        audioPreserved: true,
        selectedSegment: { startTimeSeconds: 5, endTimeSeconds: 15 },
      },
    };

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_06'),
      planId: createProcessingPlanId('plan_06'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_06'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, trimPlan)).rejects.toThrow(VmeError);
  });

  // 7. Generic Audio Sample Rates (16kHz, 44.1kHz, 48kHz accepted)
  it('7. accepts valid audio with diverse sample rates', async () => {
    const bytes16k = buildValidMp4Buffer({ audioSampleRate: 16000 });
    const payload16k = createPayloadFromBytes(bytes16k);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_07'),
      planId: createProcessingPlanId('plan_07'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_07'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload16k.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload: payload16k,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    const valResult = await validator.validate(result, dummyContext, dummyPlan);
    expect(valResult.status).toBe('VALID');
    expect(valResult.metrics?.audioSampleRateHz).toBe(16000);
  });

  // 8. Missing Required Audio Track Rejection
  it('8. rejects container when audio was required by plan but track is absent', async () => {
    const bytesNoAudio = buildValidMp4Buffer({ hasAudio: false });
    const payloadNoAudio = createPayloadFromBytes(bytesNoAudio);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_08'),
      planId: createProcessingPlanId('plan_08'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_08'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payloadNoAudio.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload: payloadNoAudio,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 9. Selected Segment Duration Conformance
  it('9. rejects trimmed output whose physical duration deviates from requested segment', async () => {
    const bytesShort = buildValidMp4Buffer({ durationSeconds: 5 }); // 5s actual
    const payloadShort = createPayloadFromBytes(bytesShort);

    const trimPlan: ProcessingPlan = {
      ...dummyPlan,
      decisionMetadata: {
        audioPreserved: true,
        selectedSegment: { startTimeSeconds: 0, endTimeSeconds: 20 }, // Requested 20s
      },
    };

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_09'),
      planId: createProcessingPlanId('plan_09'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_09'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payloadShort.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload: payloadShort,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, trimPlan)).rejects.toThrow(VmeError);
  });

  // 10. Direct-Upload Semantics (role: "original")
  it('10. passes direct-upload artifact without physical box requirements', async () => {
    const rawBytes = new Uint8Array([1, 2, 3, 4, 5]);
    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_10'),
      planId: createProcessingPlanId('plan_10'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_10'),
          role: 'original',
          mimeType: 'video/mp4',
          sizeBytes: rawBytes.length,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    const valResult = await validator.validate(result, dummyContext, dummyPlan);
    expect(valResult.status).toBe('VALID');
    expect(valResult.verificationLevel).toBe('METADATA_ONLY_UNVERIFIED');
  });

  // 11. Missing Processed OutputPayload Throws ERR_OUTPUT_MISSING
  it('11. throws ERR_OUTPUT_MISSING when processed artifact payload is undefined', async () => {
    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_11'),
      planId: createProcessingPlanId('plan_11'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_11'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: 1000,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
        } as unknown as MediaArtifact,
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 12. Unsupported Container Routing (WebM/MKV -> NOT_VERIFIABLE)
  it('12. routes unsupported WebM container as NOT_VERIFIABLE without crashing', async () => {
    const payload = createPayloadFromBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), 'video/webm');
    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_12'),
      planId: createProcessingPlanId('plan_12'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_12'),
          role: 'processed',
          mimeType: 'video/webm',
          sizeBytes: payload.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload,
        },
      ],
      actualFormat: 'webm',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    const valResult = await validator.validate(result, dummyContext, dummyPlan);
    expect(valResult.status).toBe('NOT_VERIFIABLE');
    expect(valResult.issues?.[0]?.code).toBe('INFO_UNSUPPORTED_CONTAINER_VALIDATOR');
  });

  // 13. Fast-Start Warning When moov is After mdat
  it('13. emits VALID_WITH_WARNINGS when moov is located after mdat', async () => {
    const bytes = buildValidMp4Buffer({ isFastStart: false });
    const payload = createPayloadFromBytes(bytes);

    const result: ProcessingResult = {
      operationId: createMediaOperationId('op_13'),
      planId: createProcessingPlanId('plan_13'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_13'),
          role: 'processed',
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          provenance: {
            assetId: dummyPlan.assetId,
            createdAt: new Date().toISOString(),
            version: 1,
          },
          payload,
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 100 },
      warnings: [],
    };

    const valResult = await validator.validate(result, dummyContext, dummyPlan);
    expect(valResult.status).toBe('VALID_WITH_WARNINGS');
    expect(valResult.issues?.some((i) => i.code === 'WARN_NON_STREAMABLE_MOOV')).toBe(true);
    expect(valResult.metrics?.isFastStartStreamable).toBe(false);
  });

  // 14. BoxReader 64-bit Extended Box Size Support
  it('14. correctly parses 64-bit extended box sizes (size === 1)', () => {
    const buffer = new ArrayBuffer(24);
    const view = new DataView(buffer);
    view.setUint32(0, 1); // size 1 -> 64-bit
    view.setUint8(4, 0x6d); view.setUint8(5, 0x64); view.setUint8(6, 0x61); view.setUint8(7, 0x74); // 'mdat'
    view.setBigUint64(8, 24n); // 64-bit total length

    const bytes = new Uint8Array(buffer);
    const { header, error } = BoxReader.parseBoxHeader(bytes, 0, 24);
    expect(error).toBeUndefined();
    expect(header?.type).toBe('mdat');
    expect(header?.totalSize).toBe(24);
    expect(header?.isExtendedSize).toBe(true);
  });
});
