/**
 * Universal Media Engine (VME) - Operation State Machine Types
 * Strongly typed operation lifecycle states, transition records, and terminal state predicates.
 */

import type { MediaOperationId } from '../../id.js';

export type OperationState =
  | 'queued'
  | 'analyzing'
  | 'planned'
  | 'processing'
  | 'validating'
  | 'uploading'
  | 'paused'
  | 'cancelling'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface StateTransitionRecord {
  readonly operationId: MediaOperationId;
  readonly fromState: OperationState;
  readonly toState: OperationState;
  readonly timestamp: string;
  readonly reason?: string;
}

export const TERMINAL_OPERATION_STATES: ReadonlySet<OperationState> = new Set<OperationState>([
  'completed',
  'cancelled',
]);

export function isTerminalState(state: OperationState): boolean {
  return TERMINAL_OPERATION_STATES.has(state);
}
