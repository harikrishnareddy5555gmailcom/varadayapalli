/**
 * Universal Media Engine (VME) - Execution State Machine (VME-2M)
 * Explicit, deterministic execution state model preventing invalid transitions and infinite retry loops.
 */

import { VmeError } from '../../errors.js';

export type ExecutionState =
  | 'CREATED'
  | 'PLANNING'
  | 'PLAN_READY'
  | 'EXECUTING'
  | 'OUTPUT_READY'
  | 'VALIDATING'
  | 'MEASURING'
  | 'EVALUATING'
  | 'DIAGNOSING'
  | 'REPLAN_REQUIRED'
  | 'CERTIFIED'
  | 'FAILED';

export class InvalidStateTransitionError extends VmeError {
  constructor(fromState: ExecutionState, toState: ExecutionState) {
    super({
      category: 'PLANNING',
      code: 'INVALID_STATE_TRANSITION',
      message: `Illegal execution state transition: Cannot transition from '${fromState}' to '${toState}'`,
      isRetryable: false,
      hasFallback: false,
      context: { fromState, toState },
      timestamp: new Date().toISOString(),
    });
    this.name = 'InvalidStateTransitionError';
  }
}

export class ExecutionStateMachine {
  private currentState: ExecutionState = 'CREATED';
  private readonly history: ExecutionState[] = ['CREATED'];

  // Allowed transitions map
  private static readonly ALLOWED_TRANSITIONS: Readonly<Record<ExecutionState, readonly ExecutionState[]>> = {
    CREATED: ['PLANNING', 'PLAN_READY', 'EXECUTING', 'FAILED'],
    PLANNING: ['PLAN_READY', 'FAILED'],
    PLAN_READY: ['EXECUTING', 'FAILED'],
    EXECUTING: ['OUTPUT_READY', 'FAILED'],
    OUTPUT_READY: ['VALIDATING', 'FAILED'],
    VALIDATING: ['MEASURING', 'FAILED'],
    MEASURING: ['EVALUATING', 'FAILED'],
    EVALUATING: ['CERTIFIED', 'DIAGNOSING', 'FAILED'],
    DIAGNOSING: ['REPLAN_REQUIRED', 'FAILED'],
    REPLAN_REQUIRED: ['PLAN_READY', 'EXECUTING', 'FAILED'],
    CERTIFIED: [], // Terminal state
    FAILED: [],    // Terminal state
  };

  getState(): ExecutionState {
    return this.currentState;
  }

  getHistory(): readonly ExecutionState[] {
    return [...this.history];
  }

  isTerminal(): boolean {
    return this.currentState === 'CERTIFIED' || this.currentState === 'FAILED';
  }

  transition(toState: ExecutionState): void {
    if (this.isTerminal()) {
      throw new InvalidStateTransitionError(this.currentState, toState);
    }

    const allowed = ExecutionStateMachine.ALLOWED_TRANSITIONS[this.currentState];
    if (!allowed.includes(toState)) {
      throw new InvalidStateTransitionError(this.currentState, toState);
    }

    this.currentState = toState;
    this.history.push(toState);
  }
}
