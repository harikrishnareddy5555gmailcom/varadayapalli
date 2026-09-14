/**
 * Universal Media Engine (VME) - Representation Switch History (V2.7)
 * Bounded history tracking executed and attempted switches for cooldown enforcement and diagnostics.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { SwitchMode, SwitchState } from './switching-types.js';

export interface SwitchHistoryRecord {
  readonly requestId: string;
  readonly fromCanonicalKey?: string | undefined;
  readonly toCanonicalKey: string;
  readonly state: SwitchState;
  readonly mode: SwitchMode;
  readonly timestamp: number;
  readonly isSuccess: boolean;
}

export class SwitchHistory {
  private readonly _maxRecords: number;
  private readonly _records: SwitchHistoryRecord[] = [];
  private _lastCompletedSwitchTime = 0;

  constructor(maxRecords = 20) {
    this._maxRecords = Math.max(5, Math.min(maxRecords, 50));
  }

  get size(): number {
    return this._records.length;
  }

  get records(): readonly SwitchHistoryRecord[] {
    return [...this._records];
  }

  get lastCompletedSwitchTime(): number {
    return this._lastCompletedSwitchTime;
  }

  /**
   * Records a switch attempt or completion.
   */
  record(
    requestId: string,
    toCanonicalKey: string,
    state: SwitchState,
    mode: SwitchMode,
    fromCanonicalKey?: string | undefined,
  ): void {
    const isSuccess = state === 'VERIFIED';
    const now = Date.now();

    if (isSuccess) {
      this._lastCompletedSwitchTime = now;
    }

    const entry: SwitchHistoryRecord = {
      requestId,
      fromCanonicalKey,
      toCanonicalKey,
      state,
      mode,
      timestamp: now,
      isSuccess,
    };

    this._records.push(entry);
    if (this._records.length > this._maxRecords) {
      this._records.shift();
    }
  }

  /**
   * Returns milliseconds elapsed since the last verified representation switch.
   */
  timeSinceLastSwitchMs(): number {
    if (this._lastCompletedSwitchTime === 0) {
      return Number.POSITIVE_INFINITY;
    }
    return Math.max(0, Date.now() - this._lastCompletedSwitchTime);
  }

  /**
   * Checks if cooldown period is currently active.
   */
  isCooldownActive(cooldownMs: number): boolean {
    if (cooldownMs <= 0) return false;
    return this.timeSinceLastSwitchMs() < cooldownMs;
  }

  clear(): void {
    this._records.length = 0;
    this._lastCompletedSwitchTime = 0;
  }
}
