/**
 * Universal Media Engine (VME) - Error Model
 * Structured, provider-agnostic domain error representation.
 */

import type { MediaOperationId } from './id.js';

export type VmeErrorCategory =
  | 'SOURCE'
  | 'ANALYSIS'
  | 'CAPABILITY'
  | 'PLANNING'
  | 'PROCESSING'
  | 'ENCODING'
  | 'VALIDATION'
  | 'PLAYBACK'
  | 'NETWORK'
  | 'THUMBNAIL'
  | 'STORAGE'
  | 'UPLOAD'
  | 'QUEUE'
  | 'RESOURCE'
  | 'CANCELLATION'
  | 'CONFIGURATION'
  | 'INTERNAL';

export interface VmeErrorDetails {
  readonly category: VmeErrorCategory;
  readonly code: string;
  readonly message: string;
  readonly operationId?: MediaOperationId;
  readonly isRetryable: boolean;
  readonly hasFallback: boolean;
  readonly cause?: string;
  readonly context?: Readonly<Record<string, unknown>>;
  readonly timestamp: string;
}

export class VmeError extends Error implements VmeErrorDetails {
  readonly category: VmeErrorCategory;
  readonly code: string;
  readonly operationId?: MediaOperationId;
  readonly isRetryable: boolean;
  readonly hasFallback: boolean;
  readonly cause?: string;
  readonly context?: Readonly<Record<string, unknown>>;
  readonly timestamp: string;

  constructor(details: VmeErrorDetails) {
    super(details.message);
    this.name = 'VmeError';
    this.category = details.category;
    this.code = details.code;
    this.isRetryable = details.isRetryable;
    this.hasFallback = details.hasFallback;
    this.timestamp = details.timestamp;

    if (details.operationId !== undefined) {
      this.operationId = details.operationId;
    }
    if (details.cause !== undefined) {
      this.cause = details.cause;
    }
    if (details.context !== undefined) {
      this.context = details.context;
    }
  }

  toJSON(): VmeErrorDetails {
    const base: VmeErrorDetails = {
      category: this.category,
      code: this.code,
      message: this.message,
      isRetryable: this.isRetryable,
      hasFallback: this.hasFallback,
      timestamp: this.timestamp,
    };

    return {
      ...base,
      ...(this.operationId !== undefined ? { operationId: this.operationId } : {}),
      ...(this.cause !== undefined ? { cause: this.cause } : {}),
      ...(this.context !== undefined ? { context: this.context } : {}),
    };
  }
}
