/**
 * Universal Media Engine (VME) - Operation Transition Matrix
 * Defines the complete, deterministic transition table and validation guards for VME operations.
 */

import { VmeError } from '../../errors.js';
import type { MediaOperationId } from '../../id.js';
import type { OperationState } from './operation-state.js';

export const LEGAL_OPERATION_TRANSITIONS: Readonly<Record<OperationState, readonly OperationState[]>> = {
  queued: ['analyzing', 'paused', 'cancelled'],
  analyzing: ['planned', 'failed', 'cancelling'],
  planned: ['processing', 'uploading', 'paused', 'cancelling'],
  processing: ['validating', 'paused', 'failed', 'cancelling'],
  validating: ['uploading', 'completed', 'failed', 'cancelling'],
  uploading: ['completed', 'paused', 'failed', 'cancelling'],
  paused: ['queued', 'cancelled'],
  cancelling: ['cancelled'],
  failed: ['queued'],
  completed: [],
  cancelled: [],
} as const;

export function isLegalTransition(from: OperationState, to: OperationState): boolean {
  const allowed = LEGAL_OPERATION_TRANSITIONS[from];
  return allowed !== undefined && allowed.includes(to);
}

export function assertLegalTransition(
  from: OperationState,
  to: OperationState,
  operationId?: MediaOperationId,
): void {
  if (!isLegalTransition(from, to)) {
    throw new VmeError({
      category: 'INTERNAL',
      code: 'ERR_ILLEGAL_STATE_TRANSITION',
      message: `Illegal operation state transition from '${from}' to '${to}'`,
      ...(operationId !== undefined ? { operationId } : {}),
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
      context: {
        fromState: from,
        toState: to,
        allowedTransitions: LEGAL_OPERATION_TRANSITIONS[from],
      },
    });
  }
}
