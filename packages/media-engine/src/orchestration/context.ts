/**
 * Universal Media Engine (VME) - OperationContext
 * Execution context carrying orchestration parameters and platform-independent cancellation signals.
 */

import type { CapabilityProfile } from '../capabilities.js';
import { VmeError } from '../errors.js';
import type { MediaAssetId, MediaOperationId } from '../id.js';
import type { QualityPolicy, ResourcePolicy, RetryPolicy } from '../policies.js';
import type { VmeEventSink } from '../ports/event-sink.port.js';
import type { MediaPayload } from '../source.js';

export interface OperationContextOptions {
  readonly operationId: MediaOperationId;
  readonly assetId: MediaAssetId;
  readonly signal?: AbortSignal;
  readonly capabilities?: CapabilityProfile;
  readonly qualityPolicy?: QualityPolicy;
  readonly resourcePolicy?: ResourcePolicy;
  readonly retryPolicy?: RetryPolicy;
  readonly eventSink?: VmeEventSink;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly sourcePayload?: MediaPayload;
}

export interface OperationContext {
  readonly operationId: MediaOperationId;
  readonly assetId: MediaAssetId;
  readonly signal?: AbortSignal;
  readonly capabilities?: CapabilityProfile;
  readonly qualityPolicy?: QualityPolicy;
  readonly resourcePolicy?: ResourcePolicy;
  readonly retryPolicy?: RetryPolicy;
  readonly eventSink?: VmeEventSink;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly sourcePayload?: MediaPayload;
  readonly isCancelled: boolean;
  throwIfCancelled(): void;
}

export function createOperationContext(options: OperationContextOptions): OperationContext {
  return {
    ...options,
    get isCancelled() {
      return options.signal?.aborted ?? false;
    },
    throwIfCancelled() {
      if (options.signal?.aborted) {
        throw new VmeError({
          category: 'CANCELLATION',
          code: 'ERR_OPERATION_CANCELLED',
          message: 'Operation was cancelled',
          operationId: options.operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
    },
  };
}
