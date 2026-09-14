/**
 * Universal Media Engine (VME) - Operation State Machine Instance
 * Encapsulates an isolated, deterministic state machine for a single media operation.
 */

import type { MediaOperationId } from '../../id.js';
import type { OperationState, StateTransitionRecord } from './operation-state.js';
import { isTerminalState } from './operation-state.js';
import { assertLegalTransition, isLegalTransition } from './transition-matrix.js';

export interface OperationStateMachineOptions {
  readonly operationId: MediaOperationId;
  readonly initialState?: OperationState;
  readonly onTransition?: (record: StateTransitionRecord) => void;
}

export class OperationStateMachine {
  private _state: OperationState;
  private readonly _operationId: MediaOperationId;
  private readonly _history: StateTransitionRecord[] = [];
  private readonly _listeners: Array<(record: StateTransitionRecord) => void> = [];

  constructor(options: OperationStateMachineOptions) {
    this._operationId = options.operationId;
    this._state = options.initialState ?? 'queued';

    if (options.onTransition) {
      this._listeners.push(options.onTransition);
    }
  }

  get state(): OperationState {
    return this._state;
  }

  get operationId(): MediaOperationId {
    return this._operationId;
  }

  get history(): readonly StateTransitionRecord[] {
    return [...this._history];
  }

  get isTerminal(): boolean {
    return isTerminalState(this._state);
  }

  canTransitionTo(targetState: OperationState): boolean {
    return isLegalTransition(this._state, targetState);
  }

  transition(targetState: OperationState, reason?: string): StateTransitionRecord {
    assertLegalTransition(this._state, targetState, this._operationId);

    const record: StateTransitionRecord = {
      operationId: this._operationId,
      fromState: this._state,
      toState: targetState,
      timestamp: new Date().toISOString(),
      ...(reason !== undefined ? { reason } : {}),
    };

    this._state = targetState;
    this._history.push(record);

    for (const listener of this._listeners) {
      try {
        listener(record);
      } catch {
        // Individual listener exceptions must not interrupt state machine integrity
      }
    }

    return record;
  }

  subscribe(listener: (record: StateTransitionRecord) => void): () => void {
    this._listeners.push(listener);
    return () => {
      const idx = this._listeners.indexOf(listener);
      if (idx !== -1) {
        this._listeners.splice(idx, 1);
      }
    };
  }
}
