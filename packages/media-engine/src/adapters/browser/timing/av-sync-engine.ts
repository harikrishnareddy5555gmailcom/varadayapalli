/**
 * Universal Media Engine (VME) - Audio/Video Sync Engine
 * Enforces A/V synchronization, monitors timestamp drift between audio and video tracks,
 * aligns initial presentation offsets, and throws structured VmeError if tolerance is exceeded.
 */

import { VmeError } from '../../../errors.js';

export interface AvSyncOptions {
  readonly maxDriftToleranceMs?: number;
  readonly requireAvSync?: boolean;
}

export interface AvSyncStatus {
  readonly videoPtsUs: number;
  readonly audioPtsUs: number;
  readonly driftMs: number;
  readonly isSynchronized: boolean;
}

export class AvSyncEngine {
  private readonly maxDriftToleranceMs: number;
  private readonly requireAvSync: boolean;
  private initialVideoPtsUs: number | null = null;
  private initialAudioPtsUs: number | null = null;

  constructor(options?: AvSyncOptions) {
    this.maxDriftToleranceMs = options?.maxDriftToleranceMs ?? 50;
    this.requireAvSync = options?.requireAvSync ?? true;
  }

  registerVideoPts(ptsUs: number): void {
    if (this.initialVideoPtsUs === null) {
      this.initialVideoPtsUs = ptsUs;
    }
  }

  registerAudioPts(ptsUs: number): void {
    if (this.initialAudioPtsUs === null) {
      this.initialAudioPtsUs = ptsUs;
    }
  }

  evaluateSync(videoPtsUs: number, audioPtsUs: number): AvSyncStatus {
    const normVideoUs = videoPtsUs - (this.initialVideoPtsUs ?? 0);
    const normAudioUs = audioPtsUs - (this.initialAudioPtsUs ?? 0);

    const driftMs = Math.abs(normVideoUs - normAudioUs) / 1000;
    const isSynchronized = driftMs <= this.maxDriftToleranceMs;

    if (this.requireAvSync && !isSynchronized) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_FRAME_PROCESSING_FAILED',
        message: `A/V sync drift (${driftMs.toFixed(1)}ms) exceeded tolerance threshold (${this.maxDriftToleranceMs}ms)`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      videoPtsUs,
      audioPtsUs,
      driftMs,
      isSynchronized,
    };
  }

  reset(): void {
    this.initialVideoPtsUs = null;
    this.initialAudioPtsUs = null;
  }
}
