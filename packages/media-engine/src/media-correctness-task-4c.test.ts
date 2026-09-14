import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { TransformationMatrix } from './validation/isobmff/transformation-matrix.js';
import { Mp4Muxer } from './adapters/browser/mux/mp4-muxer.js';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
import { PhysicalVideoValidator } from './validation/video-validator.js';
import { createOperationContext } from './orchestration/context.js';
import { createMediaAssetId, createMediaOperationId } from './id.js';
import type { OutputPayload } from './source.js';
import type { ProcessingPlan } from './plan.js';
import type { MediaArtifact } from './artifact.js';

describe('VME Task 4C — Final MP4 Media Correctness Tests', () => {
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

  describe('Phase 1: Canonical Transformation Matrix for all 4 Rotations', () => {
    const W = 1280;
    const H = 720;

    it('1. Generates correct 9-element matrix for 0° (Identity)', () => {
      const matrix = TransformationMatrix.getCanonicalMatrix(0, W, H);
      expect(matrix).toEqual([
        65536, 0, 0,
        0, 65536, 0,
        0, 0, 1073741824,
      ]);
      expect(TransformationMatrix.deriveRotation(matrix)).toBe(0);
      expect(TransformationMatrix.isCanonicalMatrix(matrix, 0, W, H)).toBe(true);
    });

    it('2. Generates correct 9-element matrix for 90° (Clockwise with H translation)', () => {
      const matrix = TransformationMatrix.getCanonicalMatrix(90, W, H);
      const expectedTx = 720 * 65536; // 47,185,920
      expect(matrix).toEqual([
        0, 65536, 0,
        -65536, 0, 0,
        expectedTx, 0, 1073741824,
      ]);
      expect(TransformationMatrix.deriveRotation(matrix)).toBe(90);
      expect(TransformationMatrix.isCanonicalMatrix(matrix, 90, W, H)).toBe(true);
      // Untranslated raw camera matrix must be rejected as non-canonical
      const rawCameraMatrix = [0, 65536, 0, -65536, 0, 0, 0, 0, 1073741824];
      expect(TransformationMatrix.isCanonicalMatrix(rawCameraMatrix, 90, W, H)).toBe(false);
    });

    it('3. Generates correct 9-element matrix for 180° (with W and H translations)', () => {
      const matrix = TransformationMatrix.getCanonicalMatrix(180, W, H);
      const expectedTx = 1280 * 65536; // 83,886,080
      const expectedTy = 720 * 65536; // 47,185,920
      expect(matrix).toEqual([
        -65536, 0, 0,
        0, -65536, 0,
        expectedTx, expectedTy, 1073741824,
      ]);
      expect(TransformationMatrix.deriveRotation(matrix)).toBe(180);
      expect(TransformationMatrix.isCanonicalMatrix(matrix, 180, W, H)).toBe(true);
    });

    it('4. Generates correct 9-element matrix for 270° (Clockwise with W translation)', () => {
      const matrix = TransformationMatrix.getCanonicalMatrix(270, W, H);
      const expectedTy = 1280 * 65536; // 83,886,080
      expect(matrix).toEqual([
        0, -65536, 0,
        65536, 0, 0,
        0, expectedTy, 1073741824,
      ]);
      expect(TransformationMatrix.deriveRotation(matrix)).toBe(270);
      expect(TransformationMatrix.isCanonicalMatrix(matrix, 270, W, H)).toBe(true);
    });
  });

  describe('Phase 2: Muxer Audio & Video Container Box Hierarchy', () => {
    it('creates playable MP4 container with canonical 90° video and AAC audio bitstream', async () => {
      const muxer = new Mp4Muxer();

      // Video track (1280x720 @ 90° rotation)
      muxer.addVideoTrack({
        codec: 'avc1.64001f',
        width: 1280,
        height: 720,
        rotation: 90,
        description: new Uint8Array([1, 100, 0, 31, 255, 225, 0, 10, 0, 0]),
      });

      // Add 2 video samples
      muxer.addVideoSample({
        data: new Uint8Array([0, 0, 0, 5, 0x65, 1, 2, 3, 4]),
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 9,
      });
      muxer.addVideoSample({
        data: new Uint8Array([0, 0, 0, 5, 0x41, 5, 6, 7, 8]),
        type: 'delta',
        timestamp: 33333,
        duration: 33333,
        byteLength: 9,
      });

      // Audio track (48kHz stereo AAC-LC, AudioSpecificConfig: [0x11, 0x90])
      // 48000 Hz -> freq index 3 (0b0011), 2 channels -> channel config 2 (0b0010)
      // ASC = (AOT 2 << 11) | (freq 3 << 7) | (channel 2 << 3) = (2 << 11) | (3 << 7) | (2 << 3) = 0x1190
      const asc = new Uint8Array([0x11, 0x90]);
      muxer.addAudioTrack({
        codec: 'mp4a.40.2',
        sampleRate: 48000,
        numberOfChannels: 2,
        description: asc,
      });

      // Add 2 audio samples
      muxer.addAudioSample({
        data: new Uint8Array([0x21, 0x00, 0x49, 0x90]),
        type: 'key',
        timestamp: 0,
        duration: 21333,
        byteLength: 4,
      });
      muxer.addAudioSample({
        data: new Uint8Array([0x21, 0x00, 0x49, 0x91]),
        type: 'key',
        timestamp: 21333,
        duration: 21333,
        byteLength: 4,
      });

      const blob = await muxer.finalize();
      expect(blob.size).toBeGreaterThan(0);

      const arrayBuf = await blob.arrayBuffer();
      const payload = createPayloadFromBuffer(Buffer.from(arrayBuf));
      const mockCtx = createOperationContext({
        operationId: createMediaOperationId('op_test_4c'),
        assetId: createMediaAssetId('asset_test_4c'),
      });

      const isobmff = await IsobmffParser.parse(payload, mockCtx);

      // Verify Video Track
      expect(isobmff.videoTrack).toBeDefined();
      expect(isobmff.videoTrack?.rotation).toBe(90);
      expect(isobmff.videoTrack?.matrix).toEqual([
        0, 65536, 0,
        -65536, 0, 0,
        720 * 65536, 0, 1073741824,
      ]);

      // Verify Audio Track
      expect(isobmff.audioTrack).toBeDefined();
      expect(isobmff.audioTrack?.sampleTable.codec).toBe('mp4a');
      expect(isobmff.audioTrack?.sampleTable.sampleRateHz).toBe(48000);
      expect(isobmff.audioTrack?.sampleTable.channelCount).toBe(2);
      expect(isobmff.audioTrack?.sampleTable.totalSamples).toBe(2);
      expect(isobmff.audioTrack?.durationSeconds).toBeGreaterThan(0);

      // Verify Physical Validation
      const mockPlan = {
        id: 'plan_4c' as any,
        assetId: mockCtx.assetId,
        planVersion: '1.0.0',
        strategy: 'transcode',
        targetOutputs: [],
        qualityPolicy: {
          qualityTarget: 'balanced',
          requireAudio: true,
          requireFrameIntegrity: true,
          requireTimestampIntegrity: true,
          requireAvSync: true,
        },
        decisionMetadata: {
          audioPreserved: true,
          orientationDegrees: 90,
        },
        isImmutable: true,
      };

      const mockArtifact: MediaArtifact = {
        id: 'art_4c' as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: blob.size,
        provenance: {
          assetId: mockCtx.assetId,
          createdAt: new Date().toISOString(),
          version: 1,
        },
        payload,
      };

      const validation = await PhysicalVideoValidator.validate(mockArtifact, mockCtx, mockPlan as unknown as ProcessingPlan);
      expect(validation.status).toBe('VALID');
      expect(validation.issues ?? []).toHaveLength(0);
    });
  });

  describe('Phase 5 & 6: Validator Strictness & Failure Detection', () => {
    it('detects dropped audio track (ERR_AUDIO_STREAM_DROPPED)', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.64001f',
        width: 1280,
        height: 720,
        rotation: 0,
        description: new Uint8Array([1, 100, 0, 31, 255, 225, 0, 10, 0, 0]),
      });
      muxer.addVideoSample({
        data: new Uint8Array([0, 0, 0, 5, 0x65, 1, 2, 3, 4]),
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 9,
      });

      const blob = await muxer.finalize();
      const payload = createPayloadFromBuffer(Buffer.from(await blob.arrayBuffer()));
      const mockCtx = createOperationContext({
        operationId: createMediaOperationId('op_test_drop'),
        assetId: createMediaAssetId('asset_test_drop'),
      });

      const mockPlan = {
        id: 'plan_drop' as any,
        assetId: mockCtx.assetId,
        planVersion: '1.0.0',
        strategy: 'transcode',
        targetOutputs: [],
        qualityPolicy: {
          qualityTarget: 'balanced',
          requireAudio: true,
          requireFrameIntegrity: true,
          requireTimestampIntegrity: true,
          requireAvSync: true,
        },
        decisionMetadata: {
          audioPreserved: true, // Audio was expected
        },
        isImmutable: true,
      };

      const mockArtifact: MediaArtifact = {
        id: 'art_drop' as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: blob.size,
        provenance: {
          assetId: mockCtx.assetId,
          createdAt: new Date().toISOString(),
          version: 1,
        },
        payload,
      };

      const validation = await PhysicalVideoValidator.validate(mockArtifact, mockCtx, mockPlan as unknown as ProcessingPlan);
      expect(validation.status).toBe('INVALID');
      expect((validation.issues ?? []).some((i) => i.code === 'ERR_AUDIO_STREAM_DROPPED')).toBe(true);
    });

    it('detects non-canonical orientation matrix (ERR_TRANSFORMATION_MATRIX_INVALID)', async () => {
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.64001f',
        width: 1280,
        height: 720,
        rotation: 0, // Muxer configured for 0
        description: new Uint8Array([1, 100, 0, 31, 255, 225, 0, 10, 0, 0]),
      });
      muxer.addVideoSample({
        data: new Uint8Array([0, 0, 0, 5, 0x65, 1, 2, 3, 4]),
        type: 'key',
        timestamp: 0,
        duration: 33333,
        byteLength: 9,
      });

      const blob = await muxer.finalize();
      const payload = createPayloadFromBuffer(Buffer.from(await blob.arrayBuffer()));
      const mockCtx = createOperationContext({
        operationId: createMediaOperationId('op_test_matrix'),
        assetId: createMediaAssetId('asset_test_matrix'),
      });

      const mockPlan = {
        id: 'plan_matrix' as any,
        assetId: mockCtx.assetId,
        planVersion: '1.0.0',
        strategy: 'transcode',
        targetOutputs: [],
        qualityPolicy: {
          qualityTarget: 'balanced',
          requireAudio: true,
          requireFrameIntegrity: true,
          requireTimestampIntegrity: true,
          requireAvSync: true,
        },
        decisionMetadata: {
          orientationDegrees: 90, // Expected 90, but container is 0
        },
        isImmutable: true,
      };

      const mockArtifact: MediaArtifact = {
        id: 'art_matrix' as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: blob.size,
        provenance: {
          assetId: mockCtx.assetId,
          createdAt: new Date().toISOString(),
          version: 1,
        },
        payload,
      };

      const validation = await PhysicalVideoValidator.validate(mockArtifact, mockCtx, mockPlan as unknown as ProcessingPlan);
      expect(validation.status).toBe('INVALID');
      expect((validation.issues ?? []).some((i) => i.code === 'ERR_TRANSFORMATION_MATRIX_INVALID')).toBe(true);
    });
  });

  describe('Phase 8: Real Fixture Media Correctness Inspection', () => {
    const fixturePath = path.resolve('fixtures/real/79_79mb_reference.mp4');

    it('parses real mobile reference fixture and verifies tracks and matrix', async () => {
      if (!fs.existsSync(fixturePath)) {
        console.warn('Reference fixture not found, skipping real file test');
        return;
      }

      const buf = fs.readFileSync(fixturePath);
      const payload = createPayloadFromBuffer(buf);
      const mockCtx = createOperationContext({
        operationId: createMediaOperationId('op_real_fixture'),
        assetId: createMediaAssetId('asset_real_fixture'),
      });

      const isobmff = await IsobmffParser.parse(payload, mockCtx);
      expect(isobmff.videoTrack).toBeDefined();
      expect(isobmff.videoTrack?.rotation).toBe(90);
      expect(isobmff.videoTrack?.sampleTable.totalSamples).toBe(2251);

      expect(isobmff.audioTrack).toBeDefined();
      expect(isobmff.audioTrack?.sampleTable.sampleRateHz).toBe(48000);
      expect(isobmff.audioTrack?.sampleTable.channelCount).toBe(2);
      expect(isobmff.audioTrack?.sampleTable.totalSamples).toBe(3572);
      expect(Math.abs(isobmff.videoTrack!.durationSeconds - isobmff.audioTrack!.durationSeconds)).toBeLessThan(0.050);
    });
  });
});
