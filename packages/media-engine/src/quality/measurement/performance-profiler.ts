/**
 * Universal Media Engine (VME) - Quality Performance Profiler (VME-2J)
 * Strictly separates Engine Transcode Time from Quality Certification Time.
 * Invariant: SSIM/PSNR and playback probe overhead NEVER contaminate engine throughput FPS.
 */

import type { PerformanceEvidence } from '../contracts/quality-evidence.js';

export class QualityPerformanceProfiler {
  /**
   * Calculates performance metrics isolating engine throughput from certification overhead.
   */
  static evaluate(
    engineTranscodeDurationMs: number,
    certificationDurationMs: number,
    processedFramesCount: number,
    mediaDurationSeconds: number,
  ): PerformanceEvidence {
    const safeTranscodeMs = Math.max(1, engineTranscodeDurationMs);
    const transcodeSeconds = safeTranscodeMs / 1000;

    const engineThroughputFps = Number((processedFramesCount / transcodeSeconds).toFixed(2));
    const engineRealtimeFactor =
      mediaDurationSeconds > 0
        ? Number((transcodeSeconds / mediaDurationSeconds).toFixed(3))
        : 0;

    const totalWallClockDurationMs = Number(
      (engineTranscodeDurationMs + certificationDurationMs).toFixed(2),
    );

    return {
      engineTranscodeDurationMs: Number(engineTranscodeDurationMs.toFixed(2)),
      engineThroughputFps,
      engineRealtimeFactor,
      certificationDurationMs: Number(certificationDurationMs.toFixed(2)),
      totalWallClockDurationMs,
    };
  }
}
