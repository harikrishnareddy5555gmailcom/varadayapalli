/**
 * Universal Media Engine (VME) - Adaptive VOD State Machine & Generation Safety (V3.2 Stage 2)
 * Deterministic 15-state lifecycle state machine and monotonically increasing generation safety.
 * Pure platform-agnostic TypeScript with zero DOM/Browser/Media dependencies.
 */

import type {
  AdaptiveVodState,
  GenerationOperationType,
  GenerationToken,
} from './adaptive-vod-types.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';

export interface AdaptiveVodTransitionRecord {
  readonly from: AdaptiveVodState;
  readonly to: AdaptiveVodState;
  readonly reason: string;
  readonly generation: number;
  readonly timestamp: number;
}

export type StateTransitionRecord = AdaptiveVodTransitionRecord;

export interface AdaptiveVodTransitionResult {
  readonly previousState: AdaptiveVodState;
  readonly currentState: AdaptiveVodState;
  readonly changed: boolean;
  readonly reason: string;
  readonly generation: number;
  readonly transitionedAt: number;
}

export type StateTransitionResult = AdaptiveVodTransitionResult;

export interface AdaptiveVodStateMachineOptions {
  readonly initialGeneration?: number | undefined;
  readonly maxHistorySize?: number | undefined;
  readonly sessionId?: string | undefined;
}


/**
 * Authoritative Legal Transition Matrix for the 15-State Adaptive VOD Runtime.
 */
const LEGAL_TRANSITIONS: Readonly<Record<AdaptiveVodState, ReadonlySet<AdaptiveVodState>>> = {
  IDLE: new Set<AdaptiveVodState>(['INITIALIZING', 'DISPOSED']),
  INITIALIZING: new Set<AdaptiveVodState>(['SELECTING_INITIAL', 'FAILED', 'DISPOSED']),
  SELECTING_INITIAL: new Set<AdaptiveVodState>(['LOADING_INIT', 'FAILED', 'DISPOSED']),
  LOADING_INIT: new Set<AdaptiveVodState>(['BUFFERING_STARTUP', 'FAILED', 'DISPOSED']),
  BUFFERING_STARTUP: new Set<AdaptiveVodState>(['READY', 'FAILED', 'DISPOSED']),
  READY: new Set<AdaptiveVodState>(['PLAYING', 'PAUSED', 'SEEKING', 'DISPOSED']),
  PLAYING: new Set<AdaptiveVodState>([
    'PAUSED',
    'EVALUATING_SELECTION',
    'SEEKING',
    'REBUFFERING',
    'COMPLETED',
    'FAILED',
    'DISPOSED',
  ]),
  PAUSED: new Set<AdaptiveVodState>(['PLAYING', 'SEEKING', 'DISPOSED']),
  EVALUATING_SELECTION: new Set<AdaptiveVodState>([
    'PLAYING',
    'SWITCHING',
    'SEEKING',
    'REBUFFERING',
    'FAILED',
    'DISPOSED',
  ]),
  SWITCHING: new Set<AdaptiveVodState>([
    'PLAYING',
    'SEEKING',
    'REBUFFERING',
    'FAILED',
    'DISPOSED',
  ]),
  SEEKING: new Set<AdaptiveVodState>(['BUFFERING_STARTUP', 'FAILED', 'DISPOSED']),
  REBUFFERING: new Set<AdaptiveVodState>(['PLAYING', 'FAILED', 'DISPOSED']),
  COMPLETED: new Set<AdaptiveVodState>(['DISPOSED']),
  FAILED: new Set<AdaptiveVodState>(['DISPOSED']),
  DISPOSED: new Set<AdaptiveVodState>([]), // Terminal: no transitions out of DISPOSED
};

export class AdaptiveVodStateMachine {
  private _currentState: AdaptiveVodState = 'IDLE';
  private _generation: number;
  private readonly _sessionId: string;
  private readonly _maxHistorySize: number;
  private readonly _history: StateTransitionRecord[] = [];

  constructor(options?: AdaptiveVodStateMachineOptions) {
    this._generation = options?.initialGeneration ?? 0;
    this._maxHistorySize = options?.maxHistorySize ?? 50;
    this._sessionId = options?.sessionId ?? `state_machine_${Date.now()}`;
  }

  get state(): AdaptiveVodState {
    return this._currentState;
  }

  get generation(): number {
    return this._generation;
  }

  get sessionId(): string {
    return this._sessionId;
  }

  get isDisposed(): boolean {
    return this._currentState === 'DISPOSED';
  }

  /**
   * Checks whether a transition to `nextState` is allowed from current state.
   */
  canTransition(nextState: AdaptiveVodState): boolean {
    if (this._currentState === nextState) {
      return true;
    }
    const allowed = LEGAL_TRANSITIONS[this._currentState];
    return allowed ? allowed.has(nextState) : false;
  }

  /**
   * Transitions the state machine to `nextState` if permitted.
   * Throws AdaptiveVodError with INVALID_STATE_TRANSITION on illegal transition.
   */
  transition(nextState: AdaptiveVodState, reason: string): StateTransitionResult {
    const fromState = this._currentState;

    // 1. No-op transition if already in target state
    if (fromState === nextState) {
      return Object.freeze({
        previousState: fromState,
        currentState: fromState,
        changed: false,
        reason,
        generation: this._generation,
        transitionedAt: Date.now(),
      });
    }

    // 2. Validate legality of transition
    const allowed = LEGAL_TRANSITIONS[fromState];
    if (!allowed || !allowed.has(nextState)) {
      throw new AdaptiveVodError({
        code: 'INVALID_STATE_TRANSITION',
        message: `Illegal state transition from '${fromState}' to '${nextState}'. Reason: ${reason}`,
        sessionId: this._sessionId,
        generation: this._generation,
        context: {
          fromState,
          attemptedState: nextState,
          reason,
        },
      });
    }

    // 3. Apply state change
    this._currentState = nextState;
    const timestamp = Date.now();

    // 4. Special handling for terminal DISPOSED state: advance generation to invalidate all prior tokens
    if (nextState === 'DISPOSED') {
      this._generation++;
    }

    const record: StateTransitionRecord = Object.freeze({
      from: fromState,
      to: nextState,
      reason,
      generation: this._generation,
      timestamp,
    });

    this._history.push(record);
    if (this._history.length > this._maxHistorySize) {
      this._history.shift();
    }

    return Object.freeze({
      previousState: fromState,
      currentState: nextState,
      changed: true,
      reason,
      generation: this._generation,
      transitionedAt: timestamp,
    });
  }

  /**
   * Begins a new asynchronous operation by incrementing the monotonic generation counter
   * and issuing an immutable GenerationToken.
   * Throws AdaptiveVodError with RUNTIME_DISPOSED if state machine is DISPOSED.
   */
  beginOperation(operationType: GenerationOperationType, description?: string): GenerationToken {
    if (this.isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: `Cannot begin operation '${operationType}' on disposed AdaptiveVodStateMachine.`,
        sessionId: this._sessionId,
        generation: this._generation,
      });
    }

    this._generation++;
    const token: GenerationToken = Object.freeze({
      epoch: this._generation,
      operationType,
      initiatedAt: Date.now(),
      description,
    });

    return token;
  }

  /**
   * Checks whether the provided token matches the active session generation epoch.
   * Stale tokens (epoch !== current generation) or checks on disposed machines return false.
   */
  isCurrentGeneration(token: GenerationToken | null | undefined): boolean {
    if (!token || typeof token.epoch !== 'number' || this.isDisposed) {
      return false;
    }
    return token.epoch === this._generation;
  }

  /**
   * Explicitly increments generation to invalidate all previously captured operation tokens.
   * Returns an invalidation token.
   */
  invalidateGeneration(description = 'Explicit generation invalidation'): GenerationToken {
    this._generation++;
    return Object.freeze({
      epoch: this._generation,
      operationType: 'SELECTION',
      initiatedAt: Date.now(),
      description,
    });
  }

  /**
   * Returns a bounded immutable history of state transitions.
   */
  getTransitionHistory(): readonly StateTransitionRecord[] {
    return Object.freeze([...this._history]);
  }
}
