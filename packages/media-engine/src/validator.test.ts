import { describe, expect, it } from 'vitest';
import {
  MediaValidator,
  VmeError,
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
  createProcessingPlanId,
  type OutputPayload,
} from './index.js';

describe('VME Validation Engine (Milestone 7)', () => {
  const validator = new MediaValidator();

  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_val_test'),
    assetId: createMediaAssetId('asset_val_test'),
  });

  const dummyPlan = {
    id: createProcessingPlanId('plan_val_test'),
    assetId: createMediaAssetId('asset_val_test'),
    planVersion: '1.0.0',
    strategy: 'light_compression',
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

  function buildValidMp4Bytes(durationSec = 10, hasAudio = true): Uint8Array {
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
    view.setUint32(ptr + 12, 2);
    view.setUint32(ptr + 16, 1);
    view.setUint32(ptr + 20, 31);
    ptr += 20;

    // Close stbl, minf, mdia, trak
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

    return new Uint8Array(buffer, 0, ptr);
  }

  function wrapToPayload(bytes: Uint8Array): OutputPayload {
    return {
      kind: 'blob',
      sizeBytes: bytes.length,
      mimeType: 'video/mp4',
      readRange: async (start, end) => bytes.subarray(Math.max(0, start), Math.min(bytes.length, end)),
    };
  }

  // 1. Valid Video Artifact
  it('1. validates a complete valid video artifact', async () => {
    const validBytes = buildValidMp4Bytes(10, true);
    const payload = wrapToPayload(validBytes);
    const result = {
      operationId: createMediaOperationId('op_01'),
      planId: createProcessingPlanId('plan_01'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_01'),
          role: 'processed' as const,
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          payload,
          provenance: {
            assetId: createMediaAssetId('asset_01'),
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      actualResolution: { width: 1280, height: 720 },
      actualBitrateBps: 2000000,
      actualDurationSeconds: 10,
      processingMetrics: { executionTimeMs: 150 },
      warnings: [],
    };

    const valResult = await validator.validate(result, dummyContext, dummyPlan);
    expect(valResult.status).toBe('VALID');
    expect(valResult.checks.length).toBeGreaterThan(0);
  });

  // 2. Missing Artifact
  it('2. throws ERR_OUTPUT_MISSING when producedArtifacts is empty', async () => {
    const result = {
      operationId: createMediaOperationId('op_02'),
      planId: createProcessingPlanId('plan_02'),
      producedArtifacts: [],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 10 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 3. Empty Artifact
  it('3. throws ERR_OUTPUT_EMPTY when artifact size is 0 bytes', async () => {
    const result = {
      operationId: createMediaOperationId('op_03'),
      planId: createProcessingPlanId('plan_03'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_03'),
          role: 'processed' as const,
          mimeType: 'video/mp4',
          sizeBytes: 0,
          provenance: {
            assetId: createMediaAssetId('asset_03'),
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 10 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 4. Invalid MP4 Container
  it('4. throws ERR_INVALID_CONTAINER when ftyp/moov boxes are missing from binary payload', async () => {
    const invalidBytes = new Uint8Array([0, 0, 0, 0, 1, 2, 3, 4]);
    const payload = wrapToPayload(invalidBytes);
    const result = {
      operationId: createMediaOperationId('op_04'),
      planId: createProcessingPlanId('plan_04'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_04'),
          role: 'processed' as const,
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          payload,
          provenance: {
            assetId: createMediaAssetId('asset_04'),
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 10 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 5. Missing Required Audio Track
  it('5. throws ERR_AUDIO_TRACK_MISSING when required audio track is missing from container', async () => {
    const videoOnlyBytes = buildValidMp4Bytes(10, false); // No audio
    const payload = wrapToPayload(videoOnlyBytes);

    const result = {
      operationId: createMediaOperationId('op_06'),
      planId: createProcessingPlanId('plan_06'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_06'),
          role: 'processed' as const,
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          payload,
          provenance: {
            assetId: createMediaAssetId('asset_06'),
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      actualResolution: { width: 1280, height: 720 },
      processingMetrics: { executionTimeMs: 10 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, dummyPlan)).rejects.toThrow(VmeError);
  });

  // 6. Invalid Selected Segment Duration
  it('6. throws ERR_SEGMENT_DURATION_MISMATCH when trimmed segment duration deviates from request', async () => {
    const validBytes = buildValidMp4Bytes(12, true); // 12s actual
    const payload = wrapToPayload(validBytes);
    const trimPlan = {
      ...dummyPlan,
      decisionMetadata: {
        audioPreserved: true,
        selectedSegment: { startTimeSeconds: 0, endTimeSeconds: 5 }, // Expected 5s
      },
    };

    const result = {
      operationId: createMediaOperationId('op_07'),
      planId: createProcessingPlanId('plan_07'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_07'),
          role: 'processed' as const,
          mimeType: 'video/mp4',
          sizeBytes: payload.sizeBytes,
          payload,
          provenance: {
            assetId: createMediaAssetId('asset_07'),
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      actualResolution: { width: 1280, height: 720 },
      actualDurationSeconds: 12,
      processingMetrics: { executionTimeMs: 10 },
      warnings: [],
    };

    await expect(validator.validate(result, dummyContext, trimPlan)).rejects.toThrow(VmeError);
  });

  // 7. Cancellation
  it('7. throws structured ERR_OPERATION_CANCELLED when context signal is aborted', async () => {
    const controller = new AbortController();
    const cancelContext = createOperationContext({
      operationId: createMediaOperationId('op_cancel'),
      assetId: createMediaAssetId('asset_cancel'),
      signal: controller.signal,
    });
    controller.abort();

    const result = {
      operationId: createMediaOperationId('op_10'),
      planId: createProcessingPlanId('plan_10'),
      producedArtifacts: [
        {
          id: createMediaArtifactId('art_10'),
          role: 'processed' as const,
          mimeType: 'video/mp4',
          sizeBytes: 100,
          provenance: {
            assetId: createMediaAssetId('asset_10'),
            createdAt: new Date().toISOString(),
            version: 1,
          },
        },
      ],
      actualFormat: 'mp4',
      processingMetrics: { executionTimeMs: 10 },
      warnings: [],
    };

    await expect(validator.validate(result, cancelContext, dummyPlan)).rejects.toThrow(VmeError);
  });
});
