/**
 * Universal Media Engine (VME) - Video Frame Processor
 * Performs resolution scaling (using OffscreenCanvas/Canvas), aspect-ratio and orientation
 * preservation, even-dimension enforcement, timestamp-based FPS reduction, and VFR preservation.
 */

import { VmeError } from '../../../errors.js';
import {
  VideoOrientationAuthority,
  type VideoOrientation,
} from '../../../orientation/video-orientation.js';
import type { FrameLike } from '../webcodecs/frame-lifecycle.js';
import { VideoFrameLifecycleManager } from '../webcodecs/frame-lifecycle.js';

export interface FrameProcessingOptions {
  readonly targetResolution?: { readonly width: number; readonly height: number };
  readonly targetFps?: number;
  readonly fpsAction?: 'preserve' | 'reduce' | 'defer';
  readonly isVfr?: boolean;
  readonly allowUpscaling?: boolean;
  readonly orientation?: VideoOrientation | number;
}

export interface ProcessedFrameResult {
  readonly frame: FrameLike;
  readonly ptsUs: number;
  readonly isKept: boolean;
}

export class VideoFrameProcessor {
  private readonly frameManager = new VideoFrameLifecycleManager();
  private lastKeptPtsUs = -1;
  private nextTargetPtsUs = -1;
  private cachedCanvas: OffscreenCanvas | null = null;
  private cachedCtx: OffscreenCanvasRenderingContext2D | null = null;

  public stats = {
    totalFrames: 0,
    zeroCopyFrames: 0,
    canvasFrames: 0,
    droppedFrames: 0,
    ptsIntervalsUs: [] as number[],
  };

  public getStats() {
    return { ...this.stats };
  }

  public resetStats() {
    this.stats = {
      totalFrames: 0,
      zeroCopyFrames: 0,
      canvasFrames: 0,
      droppedFrames: 0,
      ptsIntervalsUs: [],
    };
    this.lastKeptPtsUs = -1;
    this.nextTargetPtsUs = -1;
  }

  processFrame(
    frame: FrameLike & {
      readonly timestamp?: number;
      readonly codedWidth?: number;
      readonly codedHeight?: number;
      readonly displayWidth?: number;
      readonly displayHeight?: number;
    },
    options: FrameProcessingOptions,
  ): ProcessedFrameResult {
    const ptsUs = frame.timestamp ?? 0;
    this.stats.totalFrames++;

    // 1. FPS Reduction Decision (Timeline-accumulator based frame selection for smooth VFR/CFR cadence)
    if (options.fpsAction === 'reduce' && options.targetFps && options.targetFps > 0) {
      const frameIntervalUs = Math.round(1000000 / options.targetFps);
      const halfIntervalUs = Math.round(frameIntervalUs / 2);

      if (this.nextTargetPtsUs < 0) {
        // Anchor timeline to the first frame
        this.nextTargetPtsUs = ptsUs + frameIntervalUs;
      } else if (ptsUs < this.nextTargetPtsUs - halfIntervalUs) {
        // Frame is closer to previous target slot than next slot -> drop to maintain target rate
        this.stats.droppedFrames++;
        this.frameManager.release(frame);
        return { frame, ptsUs, isKept: false };
      } else {
        // Frame reached or exceeded target slot -> keep
        if (ptsUs - this.nextTargetPtsUs > frameIntervalUs) {
          // Large timestamp gap/pause in source: resync timeline to prevent runaway catchup
          this.nextTargetPtsUs = ptsUs + frameIntervalUs;
        } else {
          // Advance smoothly by target interval
          this.nextTargetPtsUs += frameIntervalUs;
        }
      }
    }

    if (this.lastKeptPtsUs >= 0) {
      const deltaUs = ptsUs - this.lastKeptPtsUs;
      if (this.stats.ptsIntervalsUs.length < 50) {
        this.stats.ptsIntervalsUs.push(deltaUs);
      }
    }
    this.lastKeptPtsUs = ptsUs;

    // 2. Orientation & Resolution Scaling Calculation
    const orientation = VideoOrientationAuthority.normalize(options.orientation);
    const sourceWidth = frame.displayWidth ?? frame.codedWidth ?? 1920;
    const sourceHeight = frame.displayHeight ?? frame.codedHeight ?? 1080;

    // Convert raw coded source dimensions to visual display dimensions
    const displayDims = VideoOrientationAuthority.getDisplayDimensions(
      sourceWidth,
      sourceHeight,
      orientation,
    );

    const { width: targetWidth, height: targetHeight } = this.calculateOutputDimensions(
      displayDims.width,
      displayDims.height,
      options.targetResolution,
      options.allowUpscaling ?? false,
    );

    // Fast-path: When orientation is 0° (identity) and dimensions match target output dimensions,
    // bypass OffscreenCanvas 2D drawing completely. The VideoFrame stays entirely in GPU memory with zero texture copies.
    if (
      orientation === 0 &&
      displayDims.width === targetWidth &&
      displayDims.height === targetHeight
    ) {
      this.stats.zeroCopyFrames++;
      return { frame, ptsUs, isKept: true };
    }

    // If native VideoFrame or OffscreenCanvas transformation is available in browser
    const VideoFrameRef = (globalThis as unknown as Record<string, unknown>).VideoFrame as
      (new (image: unknown, init?: unknown) => FrameLike) | undefined;

    if (VideoFrameRef && typeof OffscreenCanvas !== 'undefined') {
      try {
        if (!this.cachedCanvas) {
          this.cachedCanvas = new OffscreenCanvas(targetWidth, targetHeight);
          this.cachedCtx = this.cachedCanvas.getContext('2d');
        } else {
          if (this.cachedCanvas.width !== targetWidth || this.cachedCanvas.height !== targetHeight) {
            this.cachedCanvas.width = targetWidth;
            this.cachedCanvas.height = targetHeight;
          }
        }

        const ctx = this.cachedCtx;
        if (ctx) {
          // Reset coordinate transform matrix to identity before applying orientation
          (ctx as unknown as { setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => void })
            .setTransform(1, 0, 0, 1, 0, 0);

          // Apply physical pixel rotation transform
          VideoOrientationAuthority.applyCanvasTransform(ctx, targetWidth, targetHeight, orientation);

          const drawWidth = VideoOrientationAuthority.requiresGeometrySwap(orientation)
            ? targetHeight
            : targetWidth;
          const drawHeight = VideoOrientationAuthority.requiresGeometrySwap(orientation)
            ? targetWidth
            : targetHeight;

          (
            ctx as unknown as {
              drawImage: (f: unknown, x: number, y: number, w: number, h: number) => void;
            }
          ).drawImage(frame, 0, 0, drawWidth, drawHeight);

          // Reset transform after draw
          (ctx as unknown as { setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => void })
            .setTransform(1, 0, 0, 1, 0, 0);

          const processed = new VideoFrameRef(this.cachedCanvas, { timestamp: ptsUs });
          try {
            frame.close();
          } catch {
            // Guard against already closed
          }
          this.stats.canvasFrames++;
          return { frame: processed, ptsUs, isKept: true };
        }
      } catch (err) {
        throw new VmeError({
          category: 'PROCESSING',
          code: 'ERR_RESOLUTION_PROCESSING_FAILED',
          message: `Resolution scaling failed: ${err instanceof Error ? err.message : String(err)}`,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Fallback when running outside browser or canvas unavailable
    return { frame, ptsUs, isKept: true };
  }

  calculateOutputDimensions(
    sourceWidth: number,
    sourceHeight: number,
    targetRes?: { width: number; height: number },
    allowUpscaling = false,
  ): { width: number; height: number } {
    if (!targetRes) {
      // Ensure even dimensions for codec safety
      const width = Math.round(sourceWidth / 2) * 2;
      const height = Math.round(sourceHeight / 2) * 2;
      return { width, height };
    }

    const { width: reqWidth, height: reqHeight } = targetRes;

    // Prevent accidental upscaling unless explicitly requested
    if (!allowUpscaling && sourceWidth <= reqWidth && sourceHeight <= reqHeight) {
      const width = Math.round(sourceWidth / 2) * 2;
      const height = Math.round(sourceHeight / 2) * 2;
      return { width, height };
    }

    const scale = Math.min(reqWidth / sourceWidth, reqHeight / sourceHeight);
    const width = Math.round((sourceWidth * scale) / 2) * 2;
    const height = Math.round((sourceHeight * scale) / 2) * 2;

    return { width: Math.max(2, width), height: Math.max(2, height) };
  }

  close(): void {
    this.frameManager.closeAll();
    this.cachedCanvas = null;
    this.cachedCtx = null;
    this.lastKeptPtsUs = -1;
  }
}
