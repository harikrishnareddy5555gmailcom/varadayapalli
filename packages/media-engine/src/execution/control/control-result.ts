/**
 * Universal Media Engine (VME) - Control Command Results
 * Strongly typed results for pause, resume, and cancel control operations.
 */

import type { OperationState } from '../state-machine/operation-state.js';
import type { QueueEntry } from '../queue/queue-entry.js';

export interface PauseResult {
  readonly success: boolean;
  readonly state: OperationState;
  readonly reason?: string | undefined;
}

export interface ResumeResult {
  readonly success: boolean;
  readonly state: OperationState;
  readonly queueEntry?: QueueEntry | undefined;
  readonly reason?: string | undefined;
}

export interface CancelResult {
  readonly success: boolean;
  readonly state: OperationState;
  readonly reason?: string | undefined;
}
