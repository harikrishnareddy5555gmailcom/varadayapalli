/**
 * Universal Media Engine (VME) - V2.1 Playback State Machine Tests
 */

import { describe, expect, it } from 'vitest';
import { PlaybackStateMachine, type PlaybackState } from './playback-state.js';
import { VmeError } from '../errors.js';

describe('VME V2.1: Playback State Machine & Lifecycle Transitions', () => {
  it('TEST 1: Initial state is IDLE and is not terminal', () => {
    const sm = new PlaybackStateMachine();
    expect(sm.currentState).toBe('IDLE');
    expect(sm.isTerminal).toBe(false);
    expect(sm.isPlayable).toBe(false);
  });

  it('TEST 2: Canonical complete playback lifecycle transitions succeed deterministically', () => {
    const sm = new PlaybackStateMachine();

    // IDLE -> LOADING
    expect(sm.canTransitionTo('LOADING')).toBe(true);
    expect(sm.transitionTo('LOADING')).toBe('LOADING');

    // LOADING -> READY
    expect(sm.canTransitionTo('READY')).toBe(true);
    expect(sm.transitionTo('READY')).toBe('READY');
    expect(sm.isPlayable).toBe(true);

    // READY -> PLAYING
    expect(sm.canTransitionTo('PLAYING')).toBe(true);
    expect(sm.transitionTo('PLAYING')).toBe('PLAYING');

    // PLAYING -> PAUSED
    expect(sm.canTransitionTo('PAUSED')).toBe(true);
    expect(sm.transitionTo('PAUSED')).toBe('PAUSED');

    // PAUSED -> READY
    expect(sm.canTransitionTo('READY')).toBe(true);
    expect(sm.transitionTo('READY')).toBe('READY');

    // READY -> PLAYING
    expect(sm.canTransitionTo('PLAYING')).toBe(true);
    expect(sm.transitionTo('PLAYING')).toBe('PLAYING');

    // PLAYING -> PAUSED
    expect(sm.canTransitionTo('PAUSED')).toBe(true);
    expect(sm.transitionTo('PAUSED')).toBe('PAUSED');

    // PAUSED -> PLAYING
    expect(sm.canTransitionTo('PLAYING')).toBe(true);
    expect(sm.transitionTo('PLAYING')).toBe('PLAYING');

    // PLAYING -> BUFFERING
    expect(sm.canTransitionTo('BUFFERING')).toBe(true);
    expect(sm.transitionTo('BUFFERING')).toBe('BUFFERING');

    // BUFFERING -> PLAYING
    expect(sm.canTransitionTo('PLAYING')).toBe(true);
    expect(sm.transitionTo('PLAYING')).toBe('PLAYING');

    // PLAYING -> SEEKING
    expect(sm.canTransitionTo('SEEKING')).toBe(true);
    expect(sm.transitionTo('SEEKING')).toBe('SEEKING');

    // SEEKING -> PLAYING
    expect(sm.canTransitionTo('PLAYING')).toBe(true);
    expect(sm.transitionTo('PLAYING')).toBe('PLAYING');

    // PLAYING -> ENDED
    expect(sm.canTransitionTo('ENDED')).toBe(true);
    expect(sm.transitionTo('ENDED')).toBe('ENDED');

    // ENDED -> DISPOSED
    expect(sm.canTransitionTo('DISPOSED')).toBe(true);
    expect(sm.transitionTo('DISPOSED')).toBe('DISPOSED');
    expect(sm.isTerminal).toBe(true);
  });

  it('TEST 3: Illegal state transitions fail deterministically with VmeError (PLAYBACK category)', () => {
    const sm = new PlaybackStateMachine();

    // IDLE -> PLAYING directly is illegal
    expect(sm.canTransitionTo('PLAYING')).toBe(false);
    expect(() => sm.transitionTo('PLAYING')).toThrowError(VmeError);

    try {
      sm.transitionTo('PLAYING');
    } catch (err) {
      const vmeErr = err as VmeError;
      expect(vmeErr.category).toBe('PLAYBACK');
      expect(vmeErr.code).toBe('ERR_ILLEGAL_STATE_TRANSITION');
    }
  });

  it('TEST 4: Any active state can transition to ERROR and recover via LOADING', () => {
    const activeStates: PlaybackState[] = ['IDLE', 'LOADING', 'READY', 'PLAYING', 'PAUSED', 'BUFFERING', 'SEEKING', 'ENDED'];

    for (const state of activeStates) {
      const sm = new PlaybackStateMachine();
      if (state !== 'IDLE') {
        // Fast-forward to state
        sm.transitionTo('LOADING');
        if (state !== 'LOADING') {
          sm.transitionTo('READY');
          if (state !== 'READY') {
            if (state === 'PAUSED') {
              sm.transitionTo('PAUSED');
            } else if (state === 'BUFFERING') {
              sm.transitionTo('PLAYING');
              sm.transitionTo('BUFFERING');
            } else if (state === 'SEEKING') {
              sm.transitionTo('SEEKING');
            } else if (state === 'ENDED') {
              sm.transitionTo('PLAYING');
              sm.transitionTo('ENDED');
            } else if (state === 'PLAYING') {
              sm.transitionTo('PLAYING');
            }
          }
        }
      }

      expect(sm.canTransitionTo('ERROR')).toBe(true);
      expect(sm.transitionTo('ERROR')).toBe('ERROR');
      expect(sm.canTransitionTo('LOADING')).toBe(true);
      expect(sm.transitionTo('LOADING')).toBe('LOADING');
    }
  });

  it('TEST 5: DISPOSED is terminal and disposal is idempotent', () => {
    const sm = new PlaybackStateMachine();
    sm.transitionTo('DISPOSED');
    expect(sm.currentState).toBe('DISPOSED');
    expect(sm.isTerminal).toBe(true);

    // Idempotent re-transition to DISPOSED returns DISPOSED cleanly
    expect(sm.transitionTo('DISPOSED')).toBe('DISPOSED');

    // Any other transition from DISPOSED throws
    expect(() => sm.transitionTo('LOADING')).toThrow(VmeError);
    expect(() => sm.transitionTo('IDLE')).toThrow(VmeError);
  });
});
