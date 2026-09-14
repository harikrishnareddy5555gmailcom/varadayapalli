/**
 * Universal Media Engine (VME) - Visual Quality Measurer (VME-2J)
 * Pure TypeScript implementations of SSIM, PSNR, Sobel edge preservation,
 * and spatial degradation evidence calculation.
 */

import type {
  SampledFrameMetrics,
  VisualQualityEvidence,
  VisualQualityVerdict,
} from '../contracts/quality-evidence.js';
import type { AlignedFramePair, FramePixelData } from './frame-sampler.js';

export class VisualQualityMeasurer {
  /**
   * Evaluates visual quality across aligned frame pairs and observed bitrate.
   */
  static evaluate(
    alignedPairs: readonly AlignedFramePair[],
    outputBitrateBps: number,
    outputResolution: { readonly width: number; readonly height: number },
    outputFps: number,
  ): VisualQualityEvidence {
    if (alignedPairs.length === 0) {
      const bpp = this.calculateBpp(outputBitrateBps, outputResolution.width, outputResolution.height, outputFps);
      return {
        sampledFrames: [],
        observedBitsPerPixel: bpp,
        verdict: 'QUALITY_UNKNOWN',
        confidenceLevel: 'INSUFFICIENT_EVIDENCE',
      };
    }

    const sampledFrames: SampledFrameMetrics[] = [];
    let sumPsnr = 0;
    let minPsnr = Infinity;
    let sumSsim = 0;
    let minSsim = Infinity;
    let sumEdge = 0;
    let validPsnrCount = 0;
    let validSsimCount = 0;

    for (let i = 0; i < alignedPairs.length; i++) {
      const pair = alignedPairs[i]!;
      const psnr = this.calculatePsnr(pair.sourceFrame, pair.targetFrame);
      const ssim = this.calculateSsim(pair.sourceFrame, pair.targetFrame);
      const edge = this.calculateEdgePreservationRatio(pair.sourceFrame, pair.targetFrame);
      const spatialDeg = ssim !== undefined ? Math.max(0, 1 - ssim) : undefined;

      if (psnr !== undefined) {
        sumPsnr += psnr;
        if (psnr < minPsnr) minPsnr = psnr;
        validPsnrCount++;
      }

      if (ssim !== undefined) {
        sumSsim += ssim;
        if (ssim < minSsim) minSsim = ssim;
        validSsimCount++;
      }

      sumEdge += edge;

      sampledFrames.push({
        sampleId: `sample_${pair.positionType}_${i}`,
        positionType: pair.positionType,
        sourceTimestampUs: pair.sourceFrame.timestampUs,
        targetTimestampUs: pair.targetFrame.timestampUs,
        timestampDeltaUs: pair.timestampDeltaUs,
        psnrDb: psnr,
        ssim: ssim,
        edgePreservationRatio: edge,
        spatialDegradationScore: spatialDeg,
      });
    }

    const avgPsnr = validPsnrCount > 0 ? sumPsnr / validPsnrCount : undefined;
    const avgSsim = validSsimCount > 0 ? sumSsim / validSsimCount : undefined;
    const avgEdge = alignedPairs.length > 0 ? sumEdge / alignedPairs.length : undefined;
    const bpp = this.calculateBpp(outputBitrateBps, outputResolution.width, outputResolution.height, outputFps);

    // Compute source-relative degradation score: delta SSIM = 1 - avgSSIM
    const relativeDegradation = avgSsim !== undefined ? Math.max(0, 1 - avgSsim) : undefined;

    // Structured verdict without hardcoded blocking
    let verdict: VisualQualityVerdict = 'QUALITY_UNKNOWN';
    if (avgSsim !== undefined) {
      if (avgSsim >= 0.92) {
        verdict = 'QUALITY_GOOD';
      } else if (avgSsim >= 0.84) {
        verdict = 'QUALITY_ACCEPTABLE';
      } else {
        verdict = 'QUALITY_DEGRADED';
      }
    } else if (avgPsnr !== undefined) {
      if (avgPsnr >= 38) {
        verdict = 'QUALITY_GOOD';
      } else if (avgPsnr >= 32) {
        verdict = 'QUALITY_ACCEPTABLE';
      } else {
        verdict = 'QUALITY_DEGRADED';
      }
    }

    return {
      sampledFrames,
      averagePsnrDb: avgPsnr !== undefined ? Number(avgPsnr.toFixed(2)) : undefined,
      minimumPsnrDb: minPsnr !== Infinity ? Number(minPsnr.toFixed(2)) : undefined,
      averageSsim: avgSsim !== undefined ? Number(avgSsim.toFixed(4)) : undefined,
      minimumSsim: minSsim !== Infinity ? Number(minSsim.toFixed(4)) : undefined,
      averageEdgePreservation: avgEdge !== undefined ? Number(avgEdge.toFixed(3)) : undefined,
      observedBitsPerPixel: bpp,
      relativeSourceDegradation: relativeDegradation !== undefined ? Number(relativeDegradation.toFixed(4)) : undefined,
      verdict,
      confidenceLevel: sampledFrames.length >= 4 ? 'STRATEGIC_SAMPLE' : 'INSUFFICIENT_EVIDENCE',
    };
  }

  /**
   * Calculates Mean Squared Error and PSNR (in dB) on luminance plane.
   */
  static calculatePsnr(source: FramePixelData, target: FramePixelData): number | undefined {
    const minW = Math.min(source.width, target.width);
    const minH = Math.min(source.height, target.height);
    if (minW <= 0 || minH <= 0) return undefined;

    let sumSquaredError = 0;
    let pixelCount = 0;

    for (let y = 0; y < minH; y++) {
      for (let x = 0; x < minW; x++) {
        const srcIdx = (y * source.width + x) * 4;
        const tgtIdx = (y * target.width + x) * 4;

        // Luma conversion: Y = 0.299R + 0.587G + 0.114B
        const ySrc =
          0.299 * source.rgbaData[srcIdx]! +
          0.587 * source.rgbaData[srcIdx + 1]! +
          0.114 * source.rgbaData[srcIdx + 2]!;
        const yTgt =
          0.299 * target.rgbaData[tgtIdx]! +
          0.587 * target.rgbaData[tgtIdx + 1]! +
          0.114 * target.rgbaData[tgtIdx + 2]!;

        const diff = ySrc - yTgt;
        sumSquaredError += diff * diff;
        pixelCount++;
      }
    }

    if (pixelCount === 0) return undefined;
    const mse = sumSquaredError / pixelCount;
    if (mse === 0) return 100.0; // Perfect mathematical match (capped at 100 dB)

    const psnr = 10 * Math.log10((255 * 255) / mse);
    return Math.max(0, psnr);
  }

  /**
   * Calculates Structural Similarity Index (SSIM) between two frames on luminance.
   */
  static calculateSsim(source: FramePixelData, target: FramePixelData): number | undefined {
    const minW = Math.min(source.width, target.width);
    const minH = Math.min(source.height, target.height);
    if (minW <= 0 || minH <= 0) return undefined;

    // Constants for 8-bit dynamic range
    const c1 = (0.01 * 255) * (0.01 * 255); // 6.5025
    const c2 = (0.03 * 255) * (0.03 * 255); // 58.5225

    let sumSrc = 0;
    let sumTgt = 0;
    let sumSrcSq = 0;
    let sumTgtSq = 0;
    let sumSrcTgt = 0;
    let n = 0;

    for (let y = 0; y < minH; y++) {
      for (let x = 0; x < minW; x++) {
        const srcIdx = (y * source.width + x) * 4;
        const tgtIdx = (y * target.width + x) * 4;

        const ySrc =
          0.299 * source.rgbaData[srcIdx]! +
          0.587 * source.rgbaData[srcIdx + 1]! +
          0.114 * source.rgbaData[srcIdx + 2]!;
        const yTgt =
          0.299 * target.rgbaData[tgtIdx]! +
          0.587 * target.rgbaData[tgtIdx + 1]! +
          0.114 * target.rgbaData[tgtIdx + 2]!;

        sumSrc += ySrc;
        sumTgt += yTgt;
        sumSrcSq += ySrc * ySrc;
        sumTgtSq += yTgt * yTgt;
        sumSrcTgt += ySrc * yTgt;
        n++;
      }
    }

    if (n === 0) return undefined;

    const muSrc = sumSrc / n;
    const muTgt = sumTgt / n;
    const varSrc = Math.max(0, sumSrcSq / n - muSrc * muSrc);
    const varTgt = Math.max(0, sumTgtSq / n - muTgt * muTgt);
    const covar = sumSrcTgt / n - muSrc * muTgt;

    const numerator = (2 * muSrc * muTgt + c1) * (2 * covar + c2);
    const denominator = (muSrc * muSrc + muTgt * muTgt + c1) * (varSrc + varTgt + c2);

    if (denominator === 0) return 1.0;
    const ssim = numerator / denominator;
    return Math.max(-1.0, Math.min(1.0, ssim));
  }

  /**
   * Calculates high-frequency Sobel gradient energy ratio (Edge Preservation).
   */
  static calculateEdgePreservationRatio(source: FramePixelData, target: FramePixelData): number {
    const minW = Math.min(source.width, target.width);
    const minH = Math.min(source.height, target.height);
    if (minW < 3 || minH < 3) return 1.0;

    let srcEdgeEnergy = 0;
    let tgtEdgeEnergy = 0;

    // 3x3 Sobel kernel evaluation (excluding 1px border)
    for (let y = 1; y < minH - 1; y++) {
      for (let x = 1; x < minW - 1; x++) {
        const srcGrad = this.computeSobelMagnitude(source, x, y);
        const tgtGrad = this.computeSobelMagnitude(target, x, y);
        srcEdgeEnergy += srcGrad;
        tgtEdgeEnergy += tgtGrad;
      }
    }

    if (srcEdgeEnergy === 0) return 1.0;
    return Math.min(2.0, tgtEdgeEnergy / srcEdgeEnergy);
  }

  private static computeSobelMagnitude(frame: FramePixelData, x: number, y: number): number {
    const getLuma = (px: number, py: number): number => {
      const idx = (py * frame.width + px) * 4;
      return (
        0.299 * frame.rgbaData[idx]! +
        0.587 * frame.rgbaData[idx + 1]! +
        0.114 * frame.rgbaData[idx + 2]!
      );
    };

    // Sobel kernels
    // Gx: [-1, 0, 1; -2, 0, 2; -1, 0, 1]
    // Gy: [-1, -2, -1; 0, 0, 0; 1, 2, 1]
    const gx =
      -1 * getLuma(x - 1, y - 1) + 1 * getLuma(x + 1, y - 1) +
      -2 * getLuma(x - 1, y) + 2 * getLuma(x + 1, y) +
      -1 * getLuma(x - 1, y + 1) + 1 * getLuma(x + 1, y + 1);

    const gy =
      -1 * getLuma(x - 1, y - 1) - 2 * getLuma(x, y - 1) - 1 * getLuma(x + 1, y - 1) +
      1 * getLuma(x - 1, y + 1) + 2 * getLuma(x, y + 1) + 1 * getLuma(x + 1, y + 1);

    return Math.sqrt(gx * gx + gy * gy);
  }

  static calculateBpp(
    bitrateBps: number,
    width: number,
    height: number,
    fps: number,
  ): number {
    if (width <= 0 || height <= 0 || fps <= 0) return 0;
    return Number((bitrateBps / (width * height * fps)).toFixed(5));
  }
}
