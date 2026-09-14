/**
 * Universal Media Engine (VME) - Memory Budget Policy
 * Runtime-aware dynamic memory budget calculation for uncompressed frame queues and encoder/decoder pipelines.
 */

import type { RuntimeSystemMetrics } from '../../runtime/media-runtime.js';
import { FrameMemoryEstimator } from './memory-estimator.js';
import type { VmePixelFormat } from './vme-frame.js';

export interface MemoryBudgetLimits {
  readonly maxUncompressedQueueBytes: number;
  readonly maxInFlightFrames: number;
  readonly maxDecoderQueueSize: number;
  readonly maxEncoderQueueSize: number;
  readonly estimatedFrameBytes: number;
  readonly reservedOverheadBytes: number;
  readonly highWatermarkFrames: number;
  readonly lowWatermarkFrames: number;
}

export interface MemoryBudgetComputeParams {
  readonly width: number;
  readonly height: number;
  readonly format?: VmePixelFormat | string | undefined;
  readonly bitDepth?: number | undefined;
  readonly metrics?: RuntimeSystemMetrics | undefined;
  readonly maxMemoryBudgetOverrideBytes?: number | undefined;
}

export class MemoryBudgetPolicy {
  // Conservative baseline defaults
  static readonly DEFAULT_DESKTOP_BUDGET_BYTES = 256 * 1024 * 1024; // 256MB
  static readonly DEFAULT_MOBILE_BUDGET_BYTES = 96 * 1024 * 1024;   // 96MB
  static readonly DEFAULT_WORKER_BUDGET_BYTES = 192 * 1024 * 1024;  // 192MB
  static readonly MIN_QUEUE_FRAMES = 2;
  static readonly MAX_QUEUE_FRAMES = 32;

  /**
   * Computes dynamic memory budget limits based on runtime characteristics.
   */
  static computeLimits(params: MemoryBudgetComputeParams): MemoryBudgetLimits {
    const rawWidth = Math.max(2, Math.floor(params.width));
    const rawHeight = Math.max(2, Math.floor(params.height));

    const estimatedFrameBytes = FrameMemoryEstimator.estimateBytes({
      width: rawWidth,
      height: rawHeight,
      format: params.format,
      bitDepth: params.bitDepth,
    });

    const isWorker = params.metrics?.platform.includes('worker') ?? false;
    const isMobile = params.metrics?.platform.includes('native') ?? false;

    // Determine baseline pool budget
    let poolBudgetBytes: number;
    if (params.maxMemoryBudgetOverrideBytes && params.maxMemoryBudgetOverrideBytes > 0) {
      poolBudgetBytes = params.maxMemoryBudgetOverrideBytes;
    } else if (params.metrics?.availableMemoryBytes && params.metrics.availableMemoryBytes > 0) {
      // Allocate up to 25% of available memory, capped to 512MB
      poolBudgetBytes = Math.min(
        Math.max(params.metrics.availableMemoryBytes * 0.25, 32 * 1024 * 1024),
        512 * 1024 * 1024,
      );
    } else if (isMobile) {
      poolBudgetBytes = this.DEFAULT_MOBILE_BUDGET_BYTES;
    } else if (isWorker) {
      poolBudgetBytes = this.DEFAULT_WORKER_BUDGET_BYTES;
    } else {
      poolBudgetBytes = this.DEFAULT_DESKTOP_BUDGET_BYTES;
    }

    // Reserve 20% for pipeline overhead, canvas context, and GC buffers
    const reservedOverheadBytes = Math.floor(poolBudgetBytes * 0.2);
    const usableQueueBytes = Math.max(estimatedFrameBytes * 2, poolBudgetBytes - reservedOverheadBytes);

    // Compute frame count capacity
    const rawCapacity = Math.floor(usableQueueBytes / estimatedFrameBytes);
    const maxInFlightFrames = Math.max(
      this.MIN_QUEUE_FRAMES,
      Math.min(this.MAX_QUEUE_FRAMES, rawCapacity),
    );

    const maxUncompressedQueueBytes = maxInFlightFrames * estimatedFrameBytes;

    // Derived queue watermarks
    const highWatermarkFrames = maxInFlightFrames;
    const lowWatermarkFrames = Math.max(1, Math.floor(highWatermarkFrames / 2));

    // Encoder and decoder stages each get an internal budget
    const maxDecoderQueueSize = Math.max(2, Math.floor(maxInFlightFrames / 2));
    const maxEncoderQueueSize = Math.max(2, Math.floor(maxInFlightFrames / 2));

    return {
      maxUncompressedQueueBytes,
      maxInFlightFrames,
      maxDecoderQueueSize,
      maxEncoderQueueSize,
      estimatedFrameBytes,
      reservedOverheadBytes,
      highWatermarkFrames,
      lowWatermarkFrames,
    };
  }
}
