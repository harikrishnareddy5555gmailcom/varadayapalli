/**
 * Universal Media Engine (VME) - Framework-Independent Cancellation Abstraction
 * Lightweight cancellation signal and controller independent of browser AbortController.
 */

import { VmeError } from '../../errors.js';

export interface CancellationSignal {
  readonly isCancelled: boolean;
  readonly reason?: string | undefined;
  onCancelled(listener: (reason?: string) => void): () => void;
  throwIfCancelled(): void;
}

class CancellationSignalImpl implements CancellationSignal {
  constructor(private readonly _controller: CancellationController) {}

  get isCancelled(): boolean {
    return this._controller.isCancelled;
  }

  get reason(): string | undefined {
    return this._controller.reason;
  }

  onCancelled(listener: (reason?: string) => void): () => void {
    return this._controller.addListener(listener);
  }

  throwIfCancelled(): void {
    if (this._controller.isCancelled) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_OPERATION_CANCELLED',
        message: this._controller.reason ?? 'Operation was cancelled',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }
}

export class CancellationController {
  private _isCancelled = false;
  private _reason?: string | undefined;
  private readonly _listeners: Set<(reason?: string) => void> = new Set();
  readonly signal: CancellationSignal;

  constructor() {
    this.signal = new CancellationSignalImpl(this);
  }

  get isCancelled(): boolean {
    return this._isCancelled;
  }

  get reason(): string | undefined {
    return this._reason;
  }

  addListener(listener: (reason?: string) => void): () => void {
    this._listeners.add(listener);
    if (this._isCancelled) {
      try {
        listener(this._reason);
      } catch (err) {
        console.error('Cancellation listener error:', err);
      }
    }
    return () => {
      this._listeners.delete(listener);
    };
  }

  cancel(reason?: string): void {
    if (this._isCancelled) {
      return; // Idempotent
    }

    this._isCancelled = true;
    this._reason = reason;

    for (const listener of this._listeners) {
      try {
        listener(reason);
      } catch (err) {
        console.error('Cancellation listener error:', err);
      }
    }
  }
}
