/**
 * Universal Media Engine (VME) - Adaptive VOD Errors (V3.2)
 * Strongly typed error model for adaptive VOD session and orchestration failures.
 * Pure platform-agnostic TypeScript extending VmeError with zero DOM/Browser dependencies.
 */

import { VmeError, type VmeErrorCategory, type VmeErrorDetails } from '../errors.js';


export type AdaptiveVodErrorCode =
  | 'INITIALIZATION_FAILED'
  | 'NO_CERTIFIED_REPRESENTATIONS'
  | 'WAITING_FOR_EVIDENCE'
  | 'NO_SAFE_REPRESENTATION'
  | 'INIT_SEGMENT_DELIVERY_FAILED'
  | 'STARTUP_BUFFER_FAILED'
  | 'SWITCH_EXECUTION_FAILED'
  | 'SEEK_EXECUTION_FAILED'
  | 'UNRECOVERABLE_REBUFFER'
  | 'RUNTIME_DISPOSED'
  | 'INVALID_STATE_TRANSITION';

export const ADAPTIVE_VOD_ERROR_CODES: readonly AdaptiveVodErrorCode[] = Object.freeze([
  'INITIALIZATION_FAILED',
  'NO_CERTIFIED_REPRESENTATIONS',
  'WAITING_FOR_EVIDENCE',
  'NO_SAFE_REPRESENTATION',
  'INIT_SEGMENT_DELIVERY_FAILED',
  'STARTUP_BUFFER_FAILED',
  'SWITCH_EXECUTION_FAILED',
  'SEEK_EXECUTION_FAILED',
  'UNRECOVERABLE_REBUFFER',
  'RUNTIME_DISPOSED',
  'INVALID_STATE_TRANSITION',
]);

export interface AdaptiveVodErrorOptions {
  readonly code: AdaptiveVodErrorCode;
  readonly message: string;
  readonly sessionId?: string | undefined;
  readonly generation?: number | undefined;
  readonly category?: VmeErrorCategory | undefined;
  readonly isRetryable?: boolean | undefined;
  readonly hasFallback?: boolean | undefined;
  readonly cause?: string | undefined;
  readonly context?: Readonly<Record<string, unknown>> | undefined;
}

export class AdaptiveVodError extends VmeError {
  readonly code: AdaptiveVodErrorCode;
  readonly sessionId?: string | undefined;
  readonly generation?: number | undefined;

  constructor(options: AdaptiveVodErrorOptions) {
    const isRetryable =
      options.isRetryable ??
      (options.code === 'WAITING_FOR_EVIDENCE' ||
        options.code === 'INIT_SEGMENT_DELIVERY_FAILED' ||
        options.code === 'STARTUP_BUFFER_FAILED' ||
        options.code === 'SWITCH_EXECUTION_FAILED');

    const hasFallback =
      options.hasFallback ??
      (options.code === 'SWITCH_EXECUTION_FAILED' ||
        options.code === 'NO_SAFE_REPRESENTATION' ||
        options.code === 'WAITING_FOR_EVIDENCE');

    const details: VmeErrorDetails = {
      category: options.category ?? 'PLAYBACK',
      code: options.code,
      message: options.message,
      isRetryable,
      hasFallback,
      context: {
        sessionId: options.sessionId,
        generation: options.generation,
        ...options.context,
      },
      timestamp: new Date().toISOString(),
      ...(options.cause !== undefined ? { cause: options.cause } : {}),
    };

    super(details);

    this.name = 'AdaptiveVodError';
    this.code = options.code;
    this.sessionId = options.sessionId;
    this.generation = options.generation;
  }
}

