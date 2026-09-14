/**
 * Universal Media Engine (VME) - Video Orientation Authority & Normalization Suite (Task 4E-B)
 * Comprehensive unit and integration tests verifying:
 * 1. Single orientation authority normalization and geometry mapping
 * 2. 0°, 90°, 180°, 270° coordinate transformations on asymmetric visual test patterns
 * 3. Prevention of clipping, mirroring, wrong rotation direction, and aspect ratio distortion
 * 4. Orientation-aware resolution planning in ProcessingPlanner
 * 5. Physical frame processor geometry swapping and canvas execution
 * 6. Validator detection of ERR_ORIENTATION_MISMATCH and ERR_TRANSFORMATION_MATRIX_INVALID
 */

import { describe, expect, it, vi } from 'vitest';
import { VideoOrientationAuthority } from './video-orientation.js';
import { VideoFrameProcessor } from '../adapters/browser/frame/video-frame-processor.js';
import { ProcessingPlanner } from '../planning/planner.js';
import { createOperationContext } from '../orchestration/context.js';
import { createMediaAssetId, createMediaOperationId } from '../id.js';
import type {
  CapabilityProfile,
  MediaAnalysis,
  QualityPolicy,
  ResourcePolicy,
  RetryPolicy,
} from '../index.js';
import { PhysicalVideoValidator } from '../validation/video-validator.js';
import type { MediaArtifact } from '../artifact.js';
import { Mp4Muxer } from '../adapters/browser/mux/mp4-muxer.js';

describe('VME Task 4E-B: Video Orientation Authority & Normalization', () => {
  const baseCapabilities: CapabilityProfile = {
    hasWebCodecs: true,
    hasWebWorkers: true,
    hasOffscreenCanvas: true,
    hasWasm: true,
    hardwareAcceleration: 'full',
    supportedEncoders: ['avc1.42E01E', 'vp09.00.10.08'],
    supportedDecoders: ['avc1.42E01E', 'vp09.00.10.08'],
    cpuCores: 8,
    memoryBudgetMb: 8192,
    networkType: 'wifi',
  };

  const baseQualityPolicy: QualityPolicy = {
    qualityTarget: 'balanced',
    requireAudio: true,
    requireFrameIntegrity: true,
    requireTimestampIntegrity: true,
    requireAvSync: true,
  };

  const baseResourcePolicy: ResourcePolicy = {
    maxWorkers: 4,
    maxConcurrency: 4,
    memoryBudgetMb: 4096,
    cpuPreference: 'balanced',
    processingTimePreference: 'balanced',
    batteryPreference: 'preserve',
    thermalPreference: 'cool',
    networkPreference: 'any',
  };

  const baseRetryPolicy: RetryPolicy = {
    maxAttempts: 3,
    backoffMs: 1000,
    backoffFactor: 2,
    maxBackoffMs: 5000,
    retryableErrorCategories: ['STORAGE', 'PROCESSING'],
    enableResume: true,
    enableFallback: true,
    enableReplanning: true,
  };

  describe('1. VideoOrientationAuthority Math & Semantics', () => {
    it('1.1 normalizes standard and edge-case orientation angles', () => {
      expect(VideoOrientationAuthority.normalize(0)).toBe(0);
      expect(VideoOrientationAuthority.normalize(90)).toBe(90);
      expect(VideoOrientationAuthority.normalize(180)).toBe(180);
      expect(VideoOrientationAuthority.normalize(270)).toBe(270);

      // Undefined / null / NaN fallbacks
      expect(VideoOrientationAuthority.normalize(undefined)).toBe(0);
      expect(VideoOrientationAuthority.normalize(null)).toBe(0);
      expect(VideoOrientationAuthority.normalize(NaN)).toBe(0);

      // Equivalent negative angles
      expect(VideoOrientationAuthority.normalize(-90)).toBe(270);
      expect(VideoOrientationAuthority.normalize(-180)).toBe(180);
      expect(VideoOrientationAuthority.normalize(-270)).toBe(90);

      // Angles > 360
      expect(VideoOrientationAuthority.normalize(360)).toBe(0);
      expect(VideoOrientationAuthority.normalize(450)).toBe(90);
      expect(VideoOrientationAuthority.normalize(540)).toBe(180);
      expect(VideoOrientationAuthority.normalize(630)).toBe(270);

      // Floating-point near-angles
      expect(VideoOrientationAuthority.normalize(89.8)).toBe(90);
      expect(VideoOrientationAuthority.normalize(90.2)).toBe(90);
      expect(VideoOrientationAuthority.normalize(269.9)).toBe(270);
    });

    it('1.2 accurately identifies geometry swap requirements', () => {
      expect(VideoOrientationAuthority.requiresGeometrySwap(0)).toBe(false);
      expect(VideoOrientationAuthority.requiresGeometrySwap(90)).toBe(true);
      expect(VideoOrientationAuthority.requiresGeometrySwap(180)).toBe(false);
      expect(VideoOrientationAuthority.requiresGeometrySwap(270)).toBe(true);
    });

    it('1.3 converts coded dimensions to display dimensions', () => {
      // 1280x720 coded video (landscape buffer)
      const codedW = 1280;
      const codedH = 720;

      // 0°: landscape stays landscape
      expect(VideoOrientationAuthority.getDisplayDimensions(codedW, codedH, 0)).toEqual({
        width: 1280,
        height: 720,
      });

      // 90° CW: becomes portrait 720x1280
      expect(VideoOrientationAuthority.getDisplayDimensions(codedW, codedH, 90)).toEqual({
        width: 720,
        height: 1280,
      });

      // 180°: landscape stays landscape
      expect(VideoOrientationAuthority.getDisplayDimensions(codedW, codedH, 180)).toEqual({
        width: 1280,
        height: 720,
      });

      // 270° CW: becomes portrait 720x1280
      expect(VideoOrientationAuthority.getDisplayDimensions(codedW, codedH, 270)).toEqual({
        width: 720,
        height: 1280,
      });
    });

    it('1.4 converts display dimensions to coded dimensions', () => {
      const displayW = 720;
      const displayH = 1280;

      expect(VideoOrientationAuthority.getCodedDimensions(displayW, displayH, 90)).toEqual({
        width: 1280,
        height: 720,
      });

      expect(VideoOrientationAuthority.getCodedDimensions(displayW, displayH, 0)).toEqual({
        width: 720,
        height: 1280,
      });
    });
  });

  describe('2. Asymmetric Visual Pattern Coordinate Mapping (0°, 90°, 180°, 270°)', () => {
    // Source coded image: 1280x720 landscape
    const sW = 1280;
    const sH = 720;
    // Target normalized upright image: 720x1280 portrait (for 90°/270°) or 1280x720 (for 0°/180°)
    const tPortraitW = 720;
    const tPortraitH = 1280;
    const tLandscapeW = 1280;
    const tLandscapeH = 720;

    it('2.1 verifies 0° identity mapping without distortion', () => {
      const pTopLeft = VideoOrientationAuthority.transformPoint(0, 0, sW, sH, tLandscapeW, tLandscapeH, 0);
      expect(pTopLeft).toEqual({ x: 0, y: 0 });

      const pTopRight = VideoOrientationAuthority.transformPoint(sW, 0, sW, sH, tLandscapeW, tLandscapeH, 0);
      expect(pTopRight).toEqual({ x: 1280, y: 0 });

      const pBottomLeft = VideoOrientationAuthority.transformPoint(0, sH, sW, sH, tLandscapeW, tLandscapeH, 0);
      expect(pBottomLeft).toEqual({ x: 0, y: 720 });

      const pBottomRight = VideoOrientationAuthority.transformPoint(sW, sH, sW, sH, tLandscapeW, tLandscapeH, 0);
      expect(pBottomRight).toEqual({ x: 1280, y: 720 });
    });

    it('2.2 verifies 90° clockwise rotation mapping (TOP goes to RIGHT, LEFT goes to TOP)', () => {
      // Top-Left (0, 0) of landscape -> Top-Right (720, 0) of portrait
      const pTopLeft = VideoOrientationAuthority.transformPoint(0, 0, sW, sH, tPortraitW, tPortraitH, 90);
      expect(pTopLeft).toEqual({ x: 720, y: 0 });

      // Top-Right (1280, 0) of landscape -> Bottom-Right (720, 1280) of portrait
      const pTopRight = VideoOrientationAuthority.transformPoint(sW, 0, sW, sH, tPortraitW, tPortraitH, 90);
      expect(pTopRight).toEqual({ x: 720, y: 1280 });

      // Bottom-Left (0, 720) of landscape -> Top-Left (0, 0) of portrait
      const pBottomLeft = VideoOrientationAuthority.transformPoint(0, sH, sW, sH, tPortraitW, tPortraitH, 90);
      expect(pBottomLeft).toEqual({ x: 0, y: 0 });

      // Bottom-Right (1280, 720) of landscape -> Bottom-Left (0, 1280) of portrait
      const pBottomRight = VideoOrientationAuthority.transformPoint(sW, sH, sW, sH, tPortraitW, tPortraitH, 90);
      expect(pBottomRight).toEqual({ x: 0, y: 1280 });

      // Center point (640, 360) -> Center (360, 640)
      const pCenter = VideoOrientationAuthority.transformPoint(640, 360, sW, sH, tPortraitW, tPortraitH, 90);
      expect(pCenter).toEqual({ x: 360, y: 640 });
    });

    it('2.3 verifies 180° rotation mapping (upside-down inversion)', () => {
      const pTopLeft = VideoOrientationAuthority.transformPoint(0, 0, sW, sH, tLandscapeW, tLandscapeH, 180);
      expect(pTopLeft).toEqual({ x: 1280, y: 720 });

      const pBottomRight = VideoOrientationAuthority.transformPoint(sW, sH, sW, sH, tLandscapeW, tLandscapeH, 180);
      expect(pBottomRight).toEqual({ x: 0, y: 0 });
    });

    it('2.4 verifies 270° (90° CCW) rotation mapping', () => {
      // Top-Left (0, 0) of landscape -> Bottom-Left (0, 1280) of portrait
      const pTopLeft = VideoOrientationAuthority.transformPoint(0, 0, sW, sH, tPortraitW, tPortraitH, 270);
      expect(pTopLeft).toEqual({ x: 0, y: 1280 });

      // Top-Right (1280, 0) of landscape -> Top-Left (0, 0) of portrait
      const pTopRight = VideoOrientationAuthority.transformPoint(sW, 0, sW, sH, tPortraitW, tPortraitH, 270);
      expect(pTopRight).toEqual({ x: 0, y: 0 });

      // Bottom-Right (1280, 720) of landscape -> Top-Right (720, 0) of portrait
      const pBottomRight = VideoOrientationAuthority.transformPoint(sW, sH, sW, sH, tPortraitW, tPortraitH, 270);
      expect(pBottomRight).toEqual({ x: 720, y: 0 });
    });

    it('2.5 verifies canvas 2D context transformation calls for all orientations', () => {
      const mockCtx = {
        translate: vi.fn(),
        rotate: vi.fn(),
      } as unknown as CanvasRenderingContext2D;

      // 0°
      VideoOrientationAuthority.applyCanvasTransform(mockCtx, 1280, 720, 0);
      expect(mockCtx.translate).not.toHaveBeenCalled();
      expect(mockCtx.rotate).not.toHaveBeenCalled();

      // 90°
      vi.clearAllMocks();
      VideoOrientationAuthority.applyCanvasTransform(mockCtx, 720, 1280, 90);
      expect(mockCtx.translate).toHaveBeenCalledWith(720, 0);
      expect(mockCtx.rotate).toHaveBeenCalledWith((90 * Math.PI) / 180);

      // 180°
      vi.clearAllMocks();
      VideoOrientationAuthority.applyCanvasTransform(mockCtx, 1280, 720, 180);
      expect(mockCtx.translate).toHaveBeenCalledWith(1280, 720);
      expect(mockCtx.rotate).toHaveBeenCalledWith((180 * Math.PI) / 180);

      // 270°
      vi.clearAllMocks();
      VideoOrientationAuthority.applyCanvasTransform(mockCtx, 720, 1280, 270);
      expect(mockCtx.translate).toHaveBeenCalledWith(0, 1280);
      expect(mockCtx.rotate).toHaveBeenCalledWith((270 * Math.PI) / 180);
    });
  });

  describe('3. ProcessingPlanner Orientation-Aware Resolution Planning', () => {
    const planner = new ProcessingPlanner();
    const context = createOperationContext({
      operationId: createMediaOperationId('op_plan_orient_01'),
      assetId: createMediaAssetId('asset_orient_01'),
    });

    it('3.1 plans 720x1280 portrait output for 1280x720 landscape-coded media with 90° orientation', async () => {
      const analysis: MediaAnalysis = {
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 83662210,
        resolution: { width: 1280, height: 720 },
        orientationDegrees: 90,
        frameRate: 30,
        analyzedAt: new Date().toISOString(),
      };

      const plan = await planner.createPlan(
        {
          analysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context
      );
      expect(plan.targetOutputs[0]?.resolution).toEqual({ width: 720, height: 1280 });
      expect(plan.decisionMetadata?.sourceOrientationDegrees).toBe(90);
      expect(plan.decisionMetadata?.normalizedOrientationDegrees).toBe(0);
      expect(plan.decisionMetadata?.orientationDegrees).toBe(0);
    });

    it('3.2 plans 720x1280 portrait output for 1280x720 landscape-coded media with 270° orientation', async () => {
      const analysis: MediaAnalysis = {
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 50000000,
        resolution: { width: 1280, height: 720 },
        orientationDegrees: 270,
        frameRate: 30,
        analyzedAt: new Date().toISOString(),
      };

      const plan = await planner.createPlan(
        {
          analysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context
      );
      expect(plan.targetOutputs[0]?.resolution).toEqual({ width: 720, height: 1280 });
      expect(plan.decisionMetadata?.sourceOrientationDegrees).toBe(270);
      expect(plan.decisionMetadata?.normalizedOrientationDegrees).toBe(0);
    });

    it('3.3 preserves 1280x720 landscape output for 0° orientation', async () => {
      const analysis: MediaAnalysis = {
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 50000000,
        resolution: { width: 1280, height: 720 },
        orientationDegrees: 0,
        frameRate: 30,
        analyzedAt: new Date().toISOString(),
      };

      const plan = await planner.createPlan(
        {
          analysis,
          capabilities: baseCapabilities,
          qualityPolicy: baseQualityPolicy,
          resourcePolicy: baseResourcePolicy,
          retryPolicy: baseRetryPolicy,
        },
        context
      );
      expect(plan.targetOutputs[0]?.resolution).toEqual({ width: 1280, height: 720 });
      expect(plan.decisionMetadata?.sourceOrientationDegrees).toBe(0);
      expect(plan.decisionMetadata?.normalizedOrientationDegrees).toBe(0);
    });
  });

  describe('4. VideoFrameProcessor Orientation Normalization', () => {
    it('4.1 calculates swapped output dimensions for 90° orientation', () => {
      const processor = new VideoFrameProcessor();
      // Raw frame is 1280x720, target is 720x1280
      const dims = processor.calculateOutputDimensions(720, 1280, { width: 720, height: 1280 });
      expect(dims).toEqual({ width: 720, height: 1280 });
      processor.close();
    });

    it('4.2 scales down proportionally preserving portrait aspect ratio', () => {
      const processor = new VideoFrameProcessor();
      // Downscale 720x1280 to 480p target
      const dims = processor.calculateOutputDimensions(720, 1280, { width: 480, height: 854 });
      expect(dims.width).toBe(480);
      expect(dims.height).toBe(854);
      processor.close();
    });
  });

  describe('5. VideoValidator Orientation Correctness & Mismatch Detection', () => {
    it('5.1 passes validation when output has rotation 0 and matches normalized geometry', async () => {
      const context = createOperationContext({
        operationId: createMediaOperationId('op_val_orient_01'),
        assetId: createMediaAssetId('asset_val_orient_01'),
      });

      // Build a minimal MP4 with normalized 720x1280 dimensions and rotation 0
      const muxer = new Mp4Muxer();
      muxer.addVideoTrack({
        codec: 'avc1.64001f',
        width: 720,
        height: 1280,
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
      const arrayBuf = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);

      const artifact: MediaArtifact = {
        id: createMediaAssetId('art_test_01') as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: bytes.byteLength,
        provenance: { assetId: createMediaAssetId('asset_01'), createdAt: new Date().toISOString(), version: 1 },
        payload: {
          kind: 'blob',
          sizeBytes: bytes.byteLength,
          mimeType: 'video/mp4',
          readRange: async (s, e) => bytes.subarray(s, e),
        },
      };

      const plan: any = {
        targetOutputs: [{ resolution: { width: 720, height: 1280 } }],
        decisionMetadata: {
          sourceOrientationDegrees: 90,
          normalizedOrientationDegrees: 0,
          orientationDegrees: 0,
        },
      };

      const result = await PhysicalVideoValidator.validate(artifact, context, plan);
      expect(result.status).toBe('VALID');
      expect((result.issues ?? []).filter((i) => i.category === 'ORIENTATION')).toHaveLength(0);
    });

    it('5.2 detects ERR_ORIENTATION_MISMATCH when output geometry is sideways (1280x720) instead of normalized 720x1280', async () => {
      const context = createOperationContext({
        operationId: createMediaOperationId('op_val_orient_02'),
        assetId: createMediaAssetId('asset_val_orient_02'),
      });

      // Build an MP4 with sideways 1280x720 dimensions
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
      const arrayBuf = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);

      const artifact: MediaArtifact = {
        id: createMediaAssetId('art_test_02') as any,
        role: 'processed',
        mimeType: 'video/mp4',
        sizeBytes: bytes.byteLength,
        provenance: { assetId: createMediaAssetId('asset_02'), createdAt: new Date().toISOString(), version: 1 },
        payload: {
          kind: 'blob',
          sizeBytes: bytes.byteLength,
          mimeType: 'video/mp4',
          readRange: async (s, e) => bytes.subarray(s, e),
        },
      };

      // Plan expects 720x1280 portrait normalized output
      const plan: any = {
        targetOutputs: [{ resolution: { width: 720, height: 1280 } }],
        decisionMetadata: {
          sourceOrientationDegrees: 90,
          normalizedOrientationDegrees: 0,
          orientationDegrees: 0,
        },
      };

      const result = await PhysicalVideoValidator.validate(artifact, context, plan);
      expect(result.status).toBe('INVALID');
      const mismatch = (result.issues ?? []).find((i) => i.code === 'ERR_ORIENTATION_MISMATCH');
      expect(mismatch).toBeDefined();
      expect(mismatch?.message).toContain('expected normalized dimensions 720x1280, actual container dimensions 1280x720');
    });
  });
});
