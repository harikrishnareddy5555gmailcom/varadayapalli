/**
 * Universal Media Engine (VME) - Worker Protocol
 * Strongly-typed, versioned, bidirectional message protocol for WebCodecs Worker processing.
 */

import { VmeError, type VmeErrorCategory } from '../../errors.js';
import { createMediaOperationId } from '../../id.js';
import type { ProcessingPlan } from '../../plan.js';
import type { TranscodePerformanceMetrics } from '../../validation.js';
import type { BackendCapabilities } from '../processing-backend.js';

export const WORKER_PROTOCOL_VERSION = '1.0.0';

export type WorkerMessageType =
  // Main -> Worker (Commands)
  | 'INIT'
  | 'TRANSCODE_START'
  | 'TRANSCODE_CANCEL'
  | 'DISPOSE'
  // Worker -> Main (Responses / Events)
  | 'INIT_ACK'
  | 'TRANSCODE_PROGRESS'
  | 'TRANSCODE_SUCCESS'
  | 'TRANSCODE_ERROR'
  | 'CANCEL_ACK'
  | 'DISPOSE_ACK';

export interface BaseWorkerMessage {
  readonly protocolVersion: string;
  readonly messageId: string;
  readonly operationId: string;
  readonly type: WorkerMessageType;
  readonly protocolTime: number;
}

export interface SerializedVmeError {
  readonly category: VmeErrorCategory | string;
  readonly code: string;
  readonly message: string;
  readonly operationId?: string | undefined;
  readonly isRetryable: boolean;
  readonly hasFallback: boolean;
  readonly timestamp: string;
  readonly cause?: string | undefined;
  readonly context?: Readonly<Record<string, unknown>> | undefined;
}

// ---------------------------------------------------------------------------
// Main -> Worker Command Messages
// ---------------------------------------------------------------------------

export interface InitWorkerCommand extends BaseWorkerMessage {
  readonly type: 'INIT';
  readonly maxMemoryBudgetOverrideBytes?: number | undefined;
}

export interface WorkerSourceDescriptor {
  readonly kind: 'blob' | 'buffer';
  readonly mimeType?: string | undefined;
  readonly sizeBytes?: number | undefined;
  readonly blob?: Blob | undefined;
  readonly buffer?: ArrayBuffer | Uint8Array | undefined;
}

export interface TranscodeStartCommand extends BaseWorkerMessage {
  readonly type: 'TRANSCODE_START';
  readonly source: WorkerSourceDescriptor;
  readonly plan: ProcessingPlan;
  readonly segment?: { readonly startTimeSeconds: number; readonly endTimeSeconds: number } | undefined;
  readonly options?: {
    readonly maxMemoryBudgetOverrideBytes?: number | undefined;
  } | undefined;
}

export interface TranscodeCancelCommand extends BaseWorkerMessage {
  readonly type: 'TRANSCODE_CANCEL';
  readonly reason?: string | undefined;
}

export interface DisposeWorkerCommand extends BaseWorkerMessage {
  readonly type: 'DISPOSE';
}

export type MainToWorkerMessage =
  | InitWorkerCommand
  | TranscodeStartCommand
  | TranscodeCancelCommand
  | DisposeWorkerCommand;

// ---------------------------------------------------------------------------
// Worker -> Main Response / Event Messages
// ---------------------------------------------------------------------------

export interface InitAckMessage extends BaseWorkerMessage {
  readonly type: 'INIT_ACK';
  readonly capabilities: BackendCapabilities;
}

export interface TranscodeProgressPayload {
  readonly stage: 'demuxing' | 'decoding' | 'processing' | 'encoding' | 'muxing' | 'finalizing';
  readonly processedFrames: number;
  readonly totalFrames: number;
  readonly progressRatio: number;
  readonly throughputFps?: number | undefined;
  readonly currentMemoryBytes?: number | undefined;
}

export interface TranscodeProgressMessage extends BaseWorkerMessage {
  readonly type: 'TRANSCODE_PROGRESS';
  readonly progress: TranscodeProgressPayload;
}

export interface TranscodeSuccessPayload {
  readonly outputBuffer?: ArrayBuffer | undefined;
  readonly outputBlob?: Blob | undefined;
  readonly outputSizeBytes: number;
  readonly durationSeconds: number;
  readonly totalFramesProcessed: number;
  readonly hasAudioTrack: boolean;
  readonly mimeType: string;
  readonly metrics?: TranscodePerformanceMetrics | undefined;
}

export interface TranscodeSuccessMessage extends BaseWorkerMessage {
  readonly type: 'TRANSCODE_SUCCESS';
  readonly result: TranscodeSuccessPayload;
}

export interface TranscodeErrorMessage extends BaseWorkerMessage {
  readonly type: 'TRANSCODE_ERROR';
  readonly error: SerializedVmeError;
}

export interface CancelAckMessage extends BaseWorkerMessage {
  readonly type: 'CANCEL_ACK';
}

export interface DisposeAckMessage extends BaseWorkerMessage {
  readonly type: 'DISPOSE_ACK';
}

export type WorkerToMainMessage =
  | InitAckMessage
  | TranscodeProgressMessage
  | TranscodeSuccessMessage
  | TranscodeErrorMessage
  | CancelAckMessage
  | DisposeAckMessage;

export type WorkerMessage = MainToWorkerMessage | WorkerToMainMessage;

// ---------------------------------------------------------------------------
// Message Factory Helpers
// ---------------------------------------------------------------------------

export function createMessageId(prefix = 'msg'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export function serializeVmeError(error: unknown, fallbackOperationId?: string): SerializedVmeError {
  if (error instanceof VmeError) {
    return {
      category: error.category,
      code: error.code,
      message: error.message,
      ...(error.operationId ? { operationId: error.operationId as unknown as string } : fallbackOperationId ? { operationId: fallbackOperationId } : {}),
      isRetryable: error.isRetryable,
      hasFallback: error.hasFallback,
      timestamp: error.timestamp,
      ...(error.cause ? { cause: error.cause } : {}),
      ...(error.context ? { context: error.context } : {}),
    };
  }

  const err = error instanceof Error ? error : new Error(String(error));
  return {
    category: 'INTERNAL',
    code: 'ERR_WORKER_EXECUTION_FAILED',
    message: err.message || 'Worker execution encountered an unexpected error',
    ...(fallbackOperationId ? { operationId: fallbackOperationId } : {}),
    isRetryable: false,
    hasFallback: false,
    timestamp: new Date().toISOString(),
  };
}

export function deserializeVmeError(serialized: SerializedVmeError): VmeError {
  const validCategories: ReadonlySet<string> = new Set([
    'SOURCE',
    'ANALYSIS',
    'CAPABILITY',
    'PLANNING',
    'PROCESSING',
    'ENCODING',
    'VALIDATION',
    'THUMBNAIL',
    'STORAGE',
    'UPLOAD',
    'QUEUE',
    'RESOURCE',
    'CANCELLATION',
    'CONFIGURATION',
    'INTERNAL',
  ]);

  const category: VmeErrorCategory = validCategories.has(serialized.category)
    ? (serialized.category as VmeErrorCategory)
    : 'INTERNAL';

  return new VmeError({
    category,
    code: serialized.code,
    message: serialized.message,
    ...(serialized.operationId ? { operationId: createMediaOperationId(serialized.operationId) } : {}),
    isRetryable: serialized.isRetryable,
    hasFallback: serialized.hasFallback,
    timestamp: serialized.timestamp,
    ...(serialized.cause ? { cause: serialized.cause } : {}),
    ...(serialized.context ? { context: serialized.context } : {}),
  });
}

// ---------------------------------------------------------------------------
// Protocol Validation
// ---------------------------------------------------------------------------

const VALID_MESSAGE_TYPES: ReadonlySet<string> = new Set<WorkerMessageType>([
  'INIT',
  'TRANSCODE_START',
  'TRANSCODE_CANCEL',
  'DISPOSE',
  'INIT_ACK',
  'TRANSCODE_PROGRESS',
  'TRANSCODE_SUCCESS',
  'TRANSCODE_ERROR',
  'CANCEL_ACK',
  'DISPOSE_ACK',
]);

export function isWorkerMessage(value: unknown): value is WorkerMessage {
  if (!value || typeof value !== 'object') return false;
  const msg = value as Record<string, unknown>;
  return (
    typeof msg.protocolVersion === 'string' &&
    typeof msg.messageId === 'string' &&
    typeof msg.operationId === 'string' &&
    typeof msg.type === 'string' &&
    typeof msg.protocolTime === 'number' &&
    VALID_MESSAGE_TYPES.has(msg.type)
  );
}

export function validateWorkerMessage(value: unknown): WorkerMessage {
  if (!value || typeof value !== 'object') {
    throw new VmeError({
      category: 'PROCESSING',
      code: 'ERR_PROTOCOL_MALFORMED_MESSAGE',
      message: 'Incoming worker message must be a non-null object',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  const msg = value as Record<string, unknown>;

  if (typeof msg.protocolVersion !== 'string' || msg.protocolVersion !== WORKER_PROTOCOL_VERSION) {
    throw new VmeError({
      category: 'PROCESSING',
      code: 'ERR_PROTOCOL_UNSUPPORTED_VERSION',
      message: `Unsupported worker protocol version '${String(msg.protocolVersion)}'. Expected '${WORKER_PROTOCOL_VERSION}'`,
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  if (typeof msg.messageId !== 'string' || msg.messageId.trim().length === 0) {
    throw new VmeError({
      category: 'PROCESSING',
      code: 'ERR_PROTOCOL_INVALID_MESSAGE_ID',
      message: 'Worker message missing valid messageId',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  if (typeof msg.operationId !== 'string' || msg.operationId.trim().length === 0) {
    throw new VmeError({
      category: 'PROCESSING',
      code: 'ERR_PROTOCOL_INVALID_OPERATION_ID',
      message: 'Worker message missing valid operationId',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  if (typeof msg.type !== 'string' || !VALID_MESSAGE_TYPES.has(msg.type)) {
    throw new VmeError({
      category: 'PROCESSING',
      code: 'ERR_PROTOCOL_UNKNOWN_MESSAGE_TYPE',
      message: `Unknown worker message type '${String(msg.type)}'`,
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  if (typeof msg.protocolTime !== 'number' || !Number.isFinite(msg.protocolTime)) {
    throw new VmeError({
      category: 'PROCESSING',
      code: 'ERR_PROTOCOL_INVALID_TIMESTAMP',
      message: 'Worker message missing valid protocolTime number',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  return msg as unknown as WorkerMessage;
}
