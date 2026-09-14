/**
 * Universal Media Engine (VME) - OperationProgress Contract
 * Serializable progress information with explicit stage support and optional metrics.
 */

import type { MediaOperationId } from './id.js';

export type OperationStage = 'analyzing' | 'planning' | 'processing' | 'validating';

export interface OperationProgress {
  readonly stage?: OperationStage;
  readonly phase?: string;
  readonly percentage?: number;
  readonly processedFrames?: number;
  readonly estimatedRemainingTimeMs?: number;
  readonly operationId?: MediaOperationId;
  readonly completedAmount?: number;
  readonly totalAmount?: number;
  readonly throughputBps?: number;
  readonly etaSeconds?: number;
  readonly timestamp?: string;
  readonly isUnknown?: boolean;
}
