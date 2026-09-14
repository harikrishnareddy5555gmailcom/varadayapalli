/**
 * Universal Media Engine (VME) - Playback State Machine (V2.1)
 * Framework-independent, deterministic state transition manager for playback lifecycles.
 */

import { VmeError } from '../errors.js';

export type PlaybackState =
  | 'IDLE'
  | 'LOADING'
  | 'READY'
  | 'PLAYING'
  | 'PAUSED'
  | 'BUFFERING'
  | 'SEEKING'
  | 'ENDED'
  | 'ERROR'
  | 'DISPOSED';

const LEGAL_TRANSITIONS: Record<PlaybackState, readonly PlaybackState[]> = {
  IDLE: ['LOADING', 'ERROR', 'DISPOSED'],
  LOADING: ['READY', 'ERROR', 'DISPOSED'],
  READY: ['PLAYING', 'PAUSED', 'SEEKING', 'LOADING', 'ERROR', 'DISPOSED'],
  PLAYING: ['PAUSED', 'BUFFERING', 'SEEKING', 'ENDED', 'READY', 'LOADING', 'ERROR', 'DISPOSED'],
  PAUSED: ['PLAYING', 'SEEKING', 'READY', 'LOADING', 'ENDED', 'ERROR', 'DISPOSED'],
  BUFFERING: ['PLAYING', 'PAUSED', 'SEEKING', 'ERROR', 'DISPOSED'],
  SEEKING: ['READY', 'PLAYING', 'PAUSED', 'BUFFERING', 'ENDED', 'ERROR', 'DISPOSED'],
  ENDED: ['PLAYING', 'SEEKING', 'LOADING', 'READY', 'ERROR', 'DISPOSED'],
  ERROR: ['LOADING', 'DISPOSED'],
  DISPOSED: [], // Terminal state
};

export class PlaybackStateMachine {
  private _state: PlaybackState = 'IDLE';

  get currentState(): PlaybackState {
    return this._state;
  }

  get isTerminal(): boolean {
    return this._state === 'DISPOSED';
  }

  get isPlayable(): boolean {
    return (
      this._state === 'READY' ||
      this._state === 'PLAYING' ||
      this._state === 'PAUSED' ||
      this._state === 'BUFFERING' ||
      this._state === 'SEEKING' ||
      this._state === 'ENDED'
    );
  }

  /**
   * Evaluates if a transition from the current state to the target state is legal.
   */
  canTransitionTo(targetState: PlaybackState): boolean {
    if (this._state === 'DISPOSED') {
      return targetState === 'DISPOSED'; // Idempotent dispose
    }
    if (this._state === targetState) {
      return true; // No-op transition
    }
    return LEGAL_TRANSITIONS[this._state].includes(targetState);
  }

  /**
   * Transitions to target state or throws deterministic VmeError if illegal.
   */
  transitionTo(targetState: PlaybackState, reason?: string): PlaybackState {
    if (this._state === 'DISPOSED') {
      if (targetState === 'DISPOSED') {
        return 'DISPOSED';
      }
      throw new VmeError({
        category: 'PLAYBACK',
        code: 'ERR_PLAYBACK_DISPOSED',
        message: `Cannot transition from terminal state DISPOSED to ${targetState}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    if (this._state === targetState) {
      return this._state;
    }

    if (!this.canTransitionTo(targetState)) {
      throw new VmeError({
        category: 'PLAYBACK',
        code: 'ERR_ILLEGAL_STATE_TRANSITION',
        message: `Illegal playback state transition from ${this._state} to ${targetState}${reason ? `: ${reason}` : ''}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
        context: { fromState: this._state, targetState, reason },
      });
    }

    this._state = targetState;
    return this._state;
  }

  /**
   * Resets state machine to IDLE if not disposed.
   */
  reset(): void {
    if (this._state !== 'DISPOSED') {
      this._state = 'IDLE';
    }
  }
}
