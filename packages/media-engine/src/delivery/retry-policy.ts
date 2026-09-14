/**
 * Universal Media Engine (VME) - Delivery Retry Policy (V2.2)
 * Bounded retry logic for network and delivery operations with backoff and cancellation.
 */

import { VmeError } from '../errors.js';

export interface DeliveryRetryConfig {
  readonly maxRetries?: number | undefined;
  readonly initialBackoffMs?: number | undefined;
  readonly maxBackoffMs?: number | undefined;
  readonly backoffMultiplier?: number | undefined;
}

export class DeliveryRetryPolicy {
  private readonly _maxRetries: number;
  private readonly _initialBackoffMs: number;
  private readonly _maxBackoffMs: number;
  private readonly _backoffMultiplier: number;
  private _isDisposed = false;

  constructor(config?: DeliveryRetryConfig) {
    this._maxRetries = config?.maxRetries ?? 3;
    this._initialBackoffMs = config?.initialBackoffMs ?? 200;
    this._maxBackoffMs = config?.maxBackoffMs ?? 3000;
    this._backoffMultiplier = config?.backoffMultiplier ?? 2.0;
  }

  get maxRetries(): number {
    return this._maxRetries;
  }

  computeBackoffMs(attemptIndex: number): number {
    const rawDelay = this._initialBackoffMs * Math.pow(this._backoffMultiplier, attemptIndex);
    return Math.min(rawDelay, this._maxBackoffMs);
  }

  async executeWithRetry<T>(
    operation: (attempt: number) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (this._isDisposed) {
      throw new VmeError({
        category: 'NETWORK',
        code: 'ERR_DELIVERY_DISPOSED',
        message: 'DeliveryRetryPolicy has been disposed',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    let lastError: unknown;

    for (let attempt = 0; attempt <= this._maxRetries; attempt++) {
      if (signal?.aborted) {
        throw new VmeError({
          category: 'CANCELLATION',
          code: 'ERR_DELIVERY_ABORTED',
          message: 'Delivery operation aborted by signal',
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      if (this._isDisposed) {
        throw new VmeError({
          category: 'NETWORK',
          code: 'ERR_DELIVERY_DISPOSED',
          message: 'Delivery operation cancelled because retry policy was disposed',
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      try {
        return await operation(attempt);
      } catch (err) {
        lastError = err;

        if (attempt === this._maxRetries) {
          break;
        }

        const delay = this.computeBackoffMs(attempt);
        await new Promise<void>((resolve, reject) => {
          if (signal?.aborted) {
            reject(new VmeError({
              category: 'CANCELLATION',
              code: 'ERR_DELIVERY_ABORTED',
              message: 'Delivery backoff aborted by signal',
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            }));
            return;
          }

          const timeoutId = setTimeout(() => {
            if (signal) {
              signal.removeEventListener('abort', onAbort);
            }
            resolve();
          }, delay);

          const onAbort = () => {
            clearTimeout(timeoutId);
            reject(new VmeError({
              category: 'CANCELLATION',
              code: 'ERR_DELIVERY_ABORTED',
              message: 'Delivery backoff aborted by signal',
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            }));
          };

          if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
          }
        });
      }
    }

    if (lastError instanceof VmeError) {
      throw lastError;
    }

    throw new VmeError({
      category: 'NETWORK',
      code: 'ERR_DELIVERY_MAX_RETRIES_EXCEEDED',
      message: `Delivery failed after ${this._maxRetries + 1} attempts: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  dispose(): void {
    this._isDisposed = true;
  }
}
