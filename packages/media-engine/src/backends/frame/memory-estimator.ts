/**
 * Universal Media Engine (VME) - Frame Memory Estimator
 * Conservative, multi-format pixel buffer memory estimation with bit-depth scaling and stride alignment.
 */

import type { VmePixelFormat } from './vme-frame.js';

export interface FrameMemoryEstimationOptions {
  readonly width: number;
  readonly height: number;
  readonly format?: VmePixelFormat | string | undefined;
  readonly bitDepth?: number | undefined; // e.g. 8, 10, 12
  readonly rowStrideAlignment?: number | undefined; // e.g. 16, 32, 64 bytes
}

export interface PlaneSizeBreakdown {
  readonly planeIndex: number;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly strideBytes: number;
  readonly sizeBytes: number;
}

export interface MemoryEstimationResult {
  readonly totalSizeBytes: number;
  readonly bytesPerPixel: number;
  readonly planeCount: number;
  readonly planes: readonly PlaneSizeBreakdown[];
  readonly isAligned: boolean;
}

export class FrameMemoryEstimator {
  /**
   * Returns conservative estimated frame memory size in bytes.
   */
  static estimateBytes(options: FrameMemoryEstimationOptions): number {
    return this.calculateDetailed(options).totalSizeBytes;
  }

  /**
   * Returns detailed plane-by-plane memory breakdown.
   */
  static calculateDetailed(options: FrameMemoryEstimationOptions): MemoryEstimationResult {
    const rawWidth = Math.max(1, Math.floor(options.width));
    const rawHeight = Math.max(1, Math.floor(options.height));
    const bitDepth = options.bitDepth && options.bitDepth > 8 ? options.bitDepth : 8;
    const strideAlign = options.rowStrideAlignment && options.rowStrideAlignment > 0 ? options.rowStrideAlignment : 1;

    const bitDepthMultiplier = bitDepth > 8 ? 2 : 1; // 10/12-bit formats typically occupy 2 bytes per sample
    const format = (options.format ?? 'RGBA').toUpperCase();

    let planes: PlaneSizeBreakdown[] = [];
    let bytesPerPixel = 4.0;

    switch (format) {
      case 'I420':
      case 'YUV420P': {
        // Y: full res (1 byte/sample), U: 1/4 res (1 byte/sample), V: 1/4 res (1 byte/sample) => 1.5 bytes/pixel
        bytesPerPixel = 1.5 * bitDepthMultiplier;
        const yStride = Math.ceil((rawWidth * bitDepthMultiplier) / strideAlign) * strideAlign;
        const uvWidth = Math.ceil(rawWidth / 2);
        const uvHeight = Math.ceil(rawHeight / 2);
        const uvStride = Math.ceil((uvWidth * bitDepthMultiplier) / strideAlign) * strideAlign;

        const ySize = yStride * rawHeight;
        const uSize = uvStride * uvHeight;
        const vSize = uvStride * uvHeight;

        planes = [
          { planeIndex: 0, name: 'Y', width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: ySize },
          { planeIndex: 1, name: 'U', width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uSize },
          { planeIndex: 2, name: 'V', width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: vSize },
        ];
        break;
      }

      case 'NV12':
      case 'YUV420SP': {
        // Y: full res, UV: interleaved half-width x half-height with 2 channels => 1.5 bytes/pixel
        bytesPerPixel = 1.5 * bitDepthMultiplier;
        const yStride = Math.ceil((rawWidth * bitDepthMultiplier) / strideAlign) * strideAlign;
        const uvHeight = Math.ceil(rawHeight / 2);
        const uvStride = Math.ceil((rawWidth * bitDepthMultiplier) / strideAlign) * strideAlign;

        const ySize = yStride * rawHeight;
        const uvSize = uvStride * uvHeight;

        planes = [
          { planeIndex: 0, name: 'Y', width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: ySize },
          { planeIndex: 1, name: 'UV', width: rawWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uvSize },
        ];
        break;
      }

      case 'I420A': {
        // Y (1.0), U (0.25), V (0.25), A (1.0) => 2.5 bytes/pixel
        bytesPerPixel = 2.5 * bitDepthMultiplier;
        const yStride = Math.ceil((rawWidth * bitDepthMultiplier) / strideAlign) * strideAlign;
        const uvWidth = Math.ceil(rawWidth / 2);
        const uvHeight = Math.ceil(rawHeight / 2);
        const uvStride = Math.ceil((uvWidth * bitDepthMultiplier) / strideAlign) * strideAlign;
        const aStride = yStride;

        const ySize = yStride * rawHeight;
        const uSize = uvStride * uvHeight;
        const vSize = uvStride * uvHeight;
        const aSize = aStride * rawHeight;

        planes = [
          { planeIndex: 0, name: 'Y', width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: ySize },
          { planeIndex: 1, name: 'U', width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uSize },
          { planeIndex: 2, name: 'V', width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: vSize },
          { planeIndex: 3, name: 'A', width: rawWidth, height: rawHeight, strideBytes: aStride, sizeBytes: aSize },
        ];
        break;
      }

      case 'I422': {
        // Y (1.0), U (0.5), V (0.5) => 2.0 bytes/pixel
        bytesPerPixel = 2.0 * bitDepthMultiplier;
        const yStride = Math.ceil((rawWidth * bitDepthMultiplier) / strideAlign) * strideAlign;
        const uvWidth = Math.ceil(rawWidth / 2);
        const uvHeight = rawHeight;
        const uvStride = Math.ceil((uvWidth * bitDepthMultiplier) / strideAlign) * strideAlign;

        planes = [
          { planeIndex: 0, name: 'Y', width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight },
          { planeIndex: 1, name: 'U', width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uvStride * uvHeight },
          { planeIndex: 2, name: 'V', width: uvWidth, height: uvHeight, strideBytes: uvStride, sizeBytes: uvStride * uvHeight },
        ];
        break;
      }

      case 'I444': {
        // Y (1.0), U (1.0), V (1.0) => 3.0 bytes/pixel
        bytesPerPixel = 3.0 * bitDepthMultiplier;
        const yStride = Math.ceil((rawWidth * bitDepthMultiplier) / strideAlign) * strideAlign;
        planes = [
          { planeIndex: 0, name: 'Y', width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight },
          { planeIndex: 1, name: 'U', width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight },
          { planeIndex: 2, name: 'V', width: rawWidth, height: rawHeight, strideBytes: yStride, sizeBytes: yStride * rawHeight },
        ];
        break;
      }

      case 'RGBA':
      case 'BGRA':
      case 'NATIVE_SURFACE':
      default: {
        // Single packed plane with 4 channels
        bytesPerPixel = 4.0 * (bitDepth > 8 ? (bitDepth / 8) : 1);
        const bpp = Math.ceil(bytesPerPixel);
        const stride = Math.ceil((rawWidth * bpp) / strideAlign) * strideAlign;
        const size = stride * rawHeight;

        planes = [
          { planeIndex: 0, name: 'Packed_RGBA', width: rawWidth, height: rawHeight, strideBytes: stride, sizeBytes: size },
        ];
        break;
      }
    }

    const totalSizeBytes = planes.reduce((acc, p) => acc + p.sizeBytes, 0);

    // Overflow & finite guard
    const safeTotal = Number.isFinite(totalSizeBytes) && totalSizeBytes > 0
      ? Math.min(totalSizeBytes, Number.MAX_SAFE_INTEGER)
      : Math.max(1, rawWidth * rawHeight * 4);

    return {
      totalSizeBytes: safeTotal,
      bytesPerPixel,
      planeCount: planes.length,
      planes,
      isAligned: strideAlign > 1,
    };
  }
}
