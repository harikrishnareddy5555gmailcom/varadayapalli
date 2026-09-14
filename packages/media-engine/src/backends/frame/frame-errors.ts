/**
 * Universal Media Engine (VME) - Frame & Queue Error Definitions
 * Structured errors for frame lifecycle violations, memory limits, and queue states.
 */

import { VmeError } from '../../errors.js';
import type { MediaOperationId } from '../../id.js';

export class FrameLifecycleError extends VmeError {
  constructor(message: string, code: string, operationId?: MediaOperationId) {
    super({
      category: 'INTERNAL',
      code,
      message,
      ...(operationId !== undefined ? { operationId } : {}),
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
    this.name = 'FrameLifecycleError';
  }
}

export class QueueClosedError extends VmeError {
  constructor(message = 'Queue has been closed', operationId?: MediaOperationId) {
    super({
      category: 'QUEUE',
      code: 'ERR_QUEUE_CLOSED',
      message,
      ...(operationId !== undefined ? { operationId } : {}),
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
    this.name = 'QueueClosedError';
  }
}

export class QueueCancelledError extends VmeError {
  constructor(message = 'Queue operation was cancelled', operationId?: MediaOperationId) {
    super({
      category: 'CANCELLATION',
      code: 'ERR_QUEUE_CANCELLED',
      message,
      ...(operationId !== undefined ? { operationId } : {}),
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
    this.name = 'QueueCancelledError';
  }
}

export class MemoryBudgetExceededError extends VmeError {
  constructor(message: string, operationId?: MediaOperationId) {
    super({
      category: 'RESOURCE',
      code: 'ERR_MEMORY_BUDGET_EXCEEDED',
      message,
      ...(operationId !== undefined ? { operationId } : {}),
      isRetryable: false,
      hasFallback: true,
      timestamp: new Date().toISOString(),
    });
    this.name = 'MemoryBudgetExceededError';
  }
}
