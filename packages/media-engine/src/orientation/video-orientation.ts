/**
 * Universal Media Engine (VME) - Video Orientation Authority
 * Single central source of truth for video orientation semantics, geometry mapping,
 * coordinate transformations, and container matrix derivation.
 * Conforms to ISO/IEC 14496-12 and standard 2D Cartesian/canvas rendering models.
 */

export type VideoOrientation = 0 | 90 | 180 | 270;

export interface VideoDimensions {
  readonly width: number;
  readonly height: number;
}

export class VideoOrientationAuthority {
  /**
   * Safely normalizes arbitrary numeric angle inputs into canonical VideoOrientation (0, 90, 180, 270).
   * Handles negative degrees, angles >= 360, undefined, or floating point rounding.
   */
  static normalize(degrees?: number | null): VideoOrientation {
    if (degrees === undefined || degrees === null || Number.isNaN(degrees)) {
      return 0;
    }
    const rounded = Math.round(degrees);
    const normalized = ((rounded % 360) + 360) % 360;

    if (normalized >= 45 && normalized < 135) {
      return 90;
    }
    if (normalized >= 135 && normalized < 225) {
      return 180;
    }
    if (normalized >= 225 && normalized < 315) {
      return 270;
    }
    return 0;
  }

  /**
   * Determines whether the given orientation rotates coordinates by 90° or 270°,
   * requiring width and height to swap between coded and display coordinate systems.
   */
  static requiresGeometrySwap(orientation: VideoOrientation): boolean {
    return orientation === 90 || orientation === 270;
  }

  /**
   * Converts coded dimensions (raw bitstream storage geometry) into visual display dimensions
   * by applying the source orientation.
   */
  static getDisplayDimensions(
    codedWidth: number,
    codedHeight: number,
    orientation: VideoOrientation,
  ): VideoDimensions {
    const W = Math.round(codedWidth);
    const H = Math.round(codedHeight);
    if (this.requiresGeometrySwap(orientation)) {
      return { width: H, height: W };
    }
    return { width: W, height: H };
  }

  /**
   * Converts visual display dimensions back into coded dimensions for a given orientation.
   */
  static getCodedDimensions(
    displayWidth: number,
    displayHeight: number,
    orientation: VideoOrientation,
  ): VideoDimensions {
    const W = Math.round(displayWidth);
    const H = Math.round(displayHeight);
    if (this.requiresGeometrySwap(orientation)) {
      return { width: H, height: W };
    }
    return { width: W, height: H };
  }

  /**
   * Applies the exact 2D canvas coordinate transformation (translate + rotate) to physically rotate
   * decoded raw landscape/portrait video pixels into the upright visual display coordinate system.
   *
   * Coordinate mapping:
   * - 0°: Identity (no transform)
   * - 90° CW: Translate right by targetWidth, rotate +90° CW.
   * - 180°: Translate right by targetWidth and down by targetHeight, rotate +180°.
   * - 270° CW (90° CCW): Translate down by targetHeight, rotate +270° CW (-90° CCW).
   *
   * @param ctx - Canvas 2D or OffscreenCanvas 2D context
   * @param targetWidth - Upright target canvas width (W_target)
   * @param targetHeight - Upright target canvas height (H_target)
   * @param orientation - Source orientation angle (0, 90, 180, 270)
   */
  static applyCanvasTransform(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    targetWidth: number,
    targetHeight: number,
    orientation: VideoOrientation,
  ): void {
    const W = Math.round(targetWidth);
    const H = Math.round(targetHeight);

    switch (orientation) {
      case 90:
        // Clockwise 90°:
        // Source frame dimensions in transformed space: width is drawn along H, height along W.
        ctx.translate(W, 0);
        ctx.rotate((90 * Math.PI) / 180);
        break;

      case 180:
        // 180°:
        ctx.translate(W, H);
        ctx.rotate((180 * Math.PI) / 180);
        break;

      case 270:
        // Clockwise 270° (90° CCW):
        ctx.translate(0, H);
        ctx.rotate((270 * Math.PI) / 180);
        break;

      case 0:
      default:
        // Identity: no coordinate transformation needed
        break;
    }
  }

  /**
   * Computes the 2D point transformation for automated testing / coordinate verification.
   * Maps a point (x, y) on a source image of size (sourceWidth, sourceHeight) to the resulting
   * coordinates on a target canvas of size (targetWidth, targetHeight).
   */
  static transformPoint(
    x: number,
    y: number,
    sourceWidth: number,
    sourceHeight: number,
    targetWidth: number,
    targetHeight: number,
    orientation: VideoOrientation,
  ): { x: number; y: number } {
    const scaleX = this.requiresGeometrySwap(orientation)
      ? targetHeight / sourceWidth
      : targetWidth / sourceWidth;
    const scaleY = this.requiresGeometrySwap(orientation)
      ? targetWidth / sourceHeight
      : targetHeight / sourceHeight;

    const sx = x * scaleX;
    const sy = y * scaleY;

    switch (orientation) {
      case 90:
        // (x, y) in rotated space becomes (-sy + targetWidth, sx)
        return {
          x: Math.round(targetWidth - sy),
          y: Math.round(sx),
        };
      case 180:
        return {
          x: Math.round(targetWidth - sx),
          y: Math.round(targetHeight - sy),
        };
      case 270:
        return {
          x: Math.round(sy),
          y: Math.round(targetHeight - sx),
        };
      case 0:
      default:
        return {
          x: Math.round(sx),
          y: Math.round(sy),
        };
    }
  }
}
