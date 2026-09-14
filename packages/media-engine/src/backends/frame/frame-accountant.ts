/**
 * Universal Media Engine (VME) - Frame Accountant
 * Internal accounting and telemetry for frame identity, lifecycle, monotonicity, and leak prevention.
 */

import { FrameLifecycleError } from './frame-errors.js';
import type { VmeFrame } from './vme-frame.js';

export interface FrameAccountingViolation {
  readonly frameId: string;
  readonly type: 'DUPLICATE_ID' | 'NON_MONOTONIC_TIMESTAMP' | 'USE_AFTER_RELEASE' | 'LEAK_DETECTED';
  readonly message: string;
  readonly timestampUs: number;
}

export interface FrameAccountingSummary {
  readonly totalCreated: number;
  readonly totalEnqueued: number;
  readonly totalDequeued: number;
  readonly totalProcessed: number;
  readonly totalReleased: number;
  readonly activeCount: number;
  readonly leakCount: number;
  readonly violations: readonly FrameAccountingViolation[];
}

export class FrameAccountant {
  private readonly _knownFrameIds = new Set<string>();
  private readonly _activeFrames = new Map<string, VmeFrame>();
  private readonly _violations: FrameAccountingViolation[] = [];

  private _createdCount = 0;
  private _enqueuedCount = 0;
  private _dequeuedCount = 0;
  private _processedCount = 0;
  private _releasedCount = 0;
  private _lastTimestampUs = -1;

  onCreated(frame: VmeFrame): void {
    this._createdCount += 1;

    if (this._knownFrameIds.has(frame.id)) {
      this._recordViolation({
        frameId: frame.id,
        type: 'DUPLICATE_ID',
        message: `Frame with ID '${frame.id}' was created more than once`,
        timestampUs: frame.timestampUs,
      });
    } else {
      this._knownFrameIds.add(frame.id);
    }

    if (this._lastTimestampUs >= 0 && frame.timestampUs < this._lastTimestampUs) {
      this._recordViolation({
        frameId: frame.id,
        type: 'NON_MONOTONIC_TIMESTAMP',
        message: `Frame '${frame.id}' has timestamp ${frame.timestampUs}us < previous ${this._lastTimestampUs}us`,
        timestampUs: frame.timestampUs,
      });
    }
    this._lastTimestampUs = frame.timestampUs;
    this._activeFrames.set(frame.id, frame);
  }

  onEnqueued(_frame: VmeFrame): void {
    this._enqueuedCount += 1;
  }

  onDequeued(_frame: VmeFrame): void {
    this._dequeuedCount += 1;
  }

  onProcessed(_frame: VmeFrame): void {
    this._processedCount += 1;
  }

  onReleased(frame: VmeFrame): void {
    this._releasedCount += 1;
    this._activeFrames.delete(frame.id);
  }

  private _recordViolation(violation: FrameAccountingViolation): void {
    this._violations.push(violation);
  }

  assertNoLeaks(): void {
    if (this._activeFrames.size > 0) {
      const leakedIds = Array.from(this._activeFrames.keys()).slice(0, 5).join(', ');
      throw new FrameLifecycleError(
        `Memory leak detected: ${this._activeFrames.size} frame(s) remain unreleased (${leakedIds})`,
        'ERR_FRAME_LEAK_DETECTED',
      );
    }
  }

  getSummary(): FrameAccountingSummary {
    return {
      totalCreated: this._createdCount,
      totalEnqueued: this._enqueuedCount,
      totalDequeued: this._dequeuedCount,
      totalProcessed: this._processedCount,
      totalReleased: this._releasedCount,
      activeCount: this._activeFrames.size,
      leakCount: this._activeFrames.size,
      violations: [...this._violations],
    };
  }

  reset(): void {
    this._knownFrameIds.clear();
    this._activeFrames.clear();
    this._violations.length = 0;
    this._createdCount = 0;
    this._enqueuedCount = 0;
    this._dequeuedCount = 0;
    this._processedCount = 0;
    this._releasedCount = 0;
    this._lastTimestampUs = -1;
  }
}
