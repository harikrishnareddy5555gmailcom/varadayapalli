/**
 * Universal Media Engine (VME) - Playback Stall Recovery (V2.1)
 * Bounded, safe stall recovery policies.
 * Never alters media timestamps, never triggers re-encoding or replanning.
 */

export type RecoveryStrategy = 'WAIT_FOR_BUFFER' | 'RETRY_PLAY' | 'RESEEK_POSITION' | 'RELOAD_SOURCE';

export interface RecoveryAction {
  readonly strategy: RecoveryStrategy;
  readonly attemptIndex: number;
  readonly maxAttempts: number;
  readonly shouldExecute: boolean;
  readonly isFinalAttempt: boolean;
}

export class StallRecoveryManager {
  private _attemptIndex = 0;
  private readonly _maxAttempts: number;
  private readonly _strategies: readonly RecoveryStrategy[];

  constructor(options?: { maxAttempts?: number; strategies?: readonly RecoveryStrategy[] }) {
    this._maxAttempts = options?.maxAttempts ?? 3;
    this._strategies = options?.strategies ?? ['WAIT_FOR_BUFFER', 'RETRY_PLAY', 'RESEEK_POSITION', 'RELOAD_SOURCE'];
  }

  get attemptIndex(): number {
    return this._attemptIndex;
  }

  get maxAttempts(): number {
    return this._maxAttempts;
  }

  get hasExceededMaxAttempts(): boolean {
    return this._attemptIndex >= this._maxAttempts;
  }

  /**
   * Evaluates the next recovery action to execute.
   */
  nextRecoveryAction(): RecoveryAction {
    if (this._attemptIndex >= this._maxAttempts) {
      return {
        strategy: 'RELOAD_SOURCE',
        attemptIndex: this._attemptIndex,
        maxAttempts: this._maxAttempts,
        shouldExecute: false,
        isFinalAttempt: true,
      };
    }

    const strategyIndex = Math.min(this._attemptIndex, this._strategies.length - 1);
    const strategy = this._strategies[strategyIndex]!;
    this._attemptIndex += 1;

    return {
      strategy,
      attemptIndex: this._attemptIndex,
      maxAttempts: this._maxAttempts,
      shouldExecute: true,
      isFinalAttempt: this._attemptIndex >= this._maxAttempts,
    };
  }

  /**
   * Resets recovery state after successful playback progress.
   */
  reset(): void {
    this._attemptIndex = 0;
  }
}
