/**
 * Universal Media Engine (VME) - VME-1D.1 Operation State Machine Unit Tests
 * Complete transition matrix verification, illegal transition enforcement, terminal state guards,
 * transition history logging, and lifecycle listener dispatching.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  LEGAL_OPERATION_TRANSITIONS,
  OperationStateMachine,
  VmeError,
  createMediaOperationId,
  isLegalTransition,
  isTerminalState,
  type OperationState,
} from './index.js';

describe('VME-1D.1: Operation State Machine & Transition Matrix', () => {
  const ALL_STATES: readonly OperationState[] = [
    'queued',
    'analyzing',
    'planned',
    'processing',
    'validating',
    'uploading',
    'paused',
    'cancelling',
    'completed',
    'failed',
    'cancelled',
  ];

  it('1. verifies complete valid transition matrix mapping', () => {
    // Assert all 11 approved states are present in transition matrix
    expect(Object.keys(LEGAL_OPERATION_TRANSITIONS)).toHaveLength(11);
    for (const state of ALL_STATES) {
      expect(LEGAL_OPERATION_TRANSITIONS[state]).toBeDefined();
    }

    // Direct transition verification
    expect(LEGAL_OPERATION_TRANSITIONS['queued']).toEqual(['analyzing', 'paused', 'cancelled']);
    expect(LEGAL_OPERATION_TRANSITIONS['analyzing']).toEqual(['planned', 'failed', 'cancelling']);
    expect(LEGAL_OPERATION_TRANSITIONS['planned']).toEqual(['processing', 'uploading', 'paused', 'cancelling']);
    expect(LEGAL_OPERATION_TRANSITIONS['processing']).toEqual(['validating', 'paused', 'failed', 'cancelling']);
    expect(LEGAL_OPERATION_TRANSITIONS['validating']).toEqual(['uploading', 'completed', 'failed', 'cancelling']);
    expect(LEGAL_OPERATION_TRANSITIONS['uploading']).toEqual(['completed', 'paused', 'failed', 'cancelling']);
    expect(LEGAL_OPERATION_TRANSITIONS['paused']).toEqual(['queued', 'cancelled']);
    expect(LEGAL_OPERATION_TRANSITIONS['cancelling']).toEqual(['cancelled']);
    expect(LEGAL_OPERATION_TRANSITIONS['failed']).toEqual(['queued']);
    expect(LEGAL_OPERATION_TRANSITIONS['completed']).toEqual([]);
    expect(LEGAL_OPERATION_TRANSITIONS['cancelled']).toEqual([]);
  });

  it('2. verifies every legal transition individually succeeds via state machine', () => {
    for (const fromState of ALL_STATES) {
      const allowedTargets = LEGAL_OPERATION_TRANSITIONS[fromState];
      for (const toState of allowedTargets) {
        expect(isLegalTransition(fromState, toState)).toBe(true);

        const opId = createMediaOperationId(`op_${fromState}_to_${toState}`);
        const sm = new OperationStateMachine({
          operationId: opId,
          initialState: fromState,
        });

        expect(sm.state).toBe(fromState);
        expect(sm.canTransitionTo(toState)).toBe(true);

        const record = sm.transition(toState, `Testing transition from ${fromState} to ${toState}`);
        expect(sm.state).toBe(toState);
        expect(record.fromState).toBe(fromState);
        expect(record.toState).toBe(toState);
        expect(record.operationId).toBe(opId);
        expect(record.timestamp).toBeDefined();
        expect(record.reason).toBe(`Testing transition from ${fromState} to ${toState}`);
        expect(sm.history).toHaveLength(1);
        expect(sm.history[0]).toEqual(record);
      }
    }
  });

  it('3. verifies every illegal transition throws structured VmeError (ERR_ILLEGAL_STATE_TRANSITION)', () => {
    let testedIllegalCount = 0;

    for (const fromState of ALL_STATES) {
      const allowedTargets = LEGAL_OPERATION_TRANSITIONS[fromState];
      const disallowedTargets = ALL_STATES.filter((s) => !allowedTargets.includes(s));

      for (const toState of disallowedTargets) {
        testedIllegalCount++;
        expect(isLegalTransition(fromState, toState)).toBe(false);

        const opId = createMediaOperationId(`op_illegal_${fromState}_${toState}`);
        const sm = new OperationStateMachine({
          operationId: opId,
          initialState: fromState,
        });

        expect(sm.canTransitionTo(toState)).toBe(false);

        expect(() => sm.transition(toState)).toThrowError(VmeError);

        try {
          sm.transition(toState);
        } catch (err) {
          const vmeErr = err as VmeError;
          expect(vmeErr.code).toBe('ERR_ILLEGAL_STATE_TRANSITION');
          expect(vmeErr.category).toBe('INTERNAL');
          expect(vmeErr.operationId).toBe(opId);
          expect(vmeErr.context).toEqual({
            fromState,
            toState,
            allowedTransitions: LEGAL_OPERATION_TRANSITIONS[fromState],
          });
        }

        // State must remain unmutated after illegal attempt
        expect(sm.state).toBe(fromState);
        expect(sm.history).toHaveLength(0);
      }
    }

    // Total transitions in 11x11 grid = 121. Total legal = 26. Total illegal = 95.
    expect(testedIllegalCount).toBe(95);
  });

  it('4. verifies terminal states (completed, cancelled) cannot transition to any state', () => {
    expect(isTerminalState('completed')).toBe(true);
    expect(isTerminalState('cancelled')).toBe(true);
    expect(isTerminalState('failed')).toBe(false); // failed can be retried to queued
    expect(isTerminalState('queued')).toBe(false);
    expect(isTerminalState('processing')).toBe(false);

    // Completed
    const smCompleted = new OperationStateMachine({
      operationId: createMediaOperationId('op_term_comp'),
      initialState: 'completed',
    });
    expect(smCompleted.isTerminal).toBe(true);
    for (const target of ALL_STATES) {
      expect(smCompleted.canTransitionTo(target)).toBe(false);
      expect(() => smCompleted.transition(target)).toThrowError(VmeError);
    }

    // Cancelled
    const smCancelled = new OperationStateMachine({
      operationId: createMediaOperationId('op_term_canc'),
      initialState: 'cancelled',
    });
    expect(smCancelled.isTerminal).toBe(true);
    for (const target of ALL_STATES) {
      expect(smCancelled.canTransitionTo(target)).toBe(false);
      expect(() => smCancelled.transition(target)).toThrowError(VmeError);
    }
  });

  it('5. verifies standard lifecycle sequence: queued -> analyzing -> planned -> processing -> validating -> uploading -> completed', () => {
    const opId = createMediaOperationId('op_full_flow');
    const sm = new OperationStateMachine({ operationId: opId });

    expect(sm.state).toBe('queued');
    expect(sm.history).toHaveLength(0);

    sm.transition('analyzing', 'Start media analysis');
    expect(sm.state).toBe('analyzing');

    sm.transition('planned', 'Planning complete');
    expect(sm.state).toBe('planned');

    sm.transition('processing', 'Transcoder slot acquired');
    expect(sm.state).toBe('processing');

    sm.transition('validating', 'Transcoder finished, physical validation starting');
    expect(sm.state).toBe('validating');

    sm.transition('uploading', 'Physical validation passed (VALID)');
    expect(sm.state).toBe('uploading');

    sm.transition('completed', 'Upload verified, artifacts delivered');
    expect(sm.state).toBe('completed');
    expect(sm.isTerminal).toBe(true);

    expect(sm.history).toHaveLength(6);
    expect(sm.history.map((h) => `${h.fromState}->${h.toState}`)).toEqual([
      'queued->analyzing',
      'analyzing->planned',
      'planned->processing',
      'processing->validating',
      'validating->uploading',
      'uploading->completed',
    ]);
  });

  it('6. verifies direct upload sequence (bypassing processing): planned -> uploading -> completed', () => {
    const opId = createMediaOperationId('op_direct_flow');
    const sm = new OperationStateMachine({
      operationId: opId,
      initialState: 'planned',
    });

    sm.transition('uploading', 'Direct upload plan bypasses processing');
    expect(sm.state).toBe('uploading');

    sm.transition('completed', 'Direct upload complete');
    expect(sm.state).toBe('completed');
  });

  it('7. verifies local-only sequence (no upload target): validating -> completed', () => {
    const opId = createMediaOperationId('op_local_flow');
    const sm = new OperationStateMachine({
      operationId: opId,
      initialState: 'validating',
    });

    sm.transition('completed', 'Local processing complete without upload');
    expect(sm.state).toBe('completed');
  });

  it('8. verifies cancellation sequence: active -> cancelling -> cancelled', () => {
    // 1. From processing
    const smProc = new OperationStateMachine({
      operationId: createMediaOperationId('op_cancel_proc'),
      initialState: 'processing',
    });
    smProc.transition('cancelling', 'User requested cancellation');
    expect(smProc.state).toBe('cancelling');
    smProc.transition('cancelled', 'Workers closed and buffers purged');
    expect(smProc.state).toBe('cancelled');
    expect(smProc.isTerminal).toBe(true);

    // 2. From queued (direct cancel)
    const smQueued = new OperationStateMachine({
      operationId: createMediaOperationId('op_cancel_queued'),
      initialState: 'queued',
    });
    smQueued.transition('cancelled', 'Aborted before dispatch');
    expect(smQueued.state).toBe('cancelled');

    // 3. From paused
    const smPaused = new OperationStateMachine({
      operationId: createMediaOperationId('op_cancel_paused'),
      initialState: 'paused',
    });
    smPaused.transition('cancelled', 'Cancelled while paused');
    expect(smPaused.state).toBe('cancelled');
  });

  it('9. verifies pause and resume sequences: processing -> paused -> queued', () => {
    const opId = createMediaOperationId('op_pause_flow');
    const sm = new OperationStateMachine({
      operationId: opId,
      initialState: 'processing',
    });

    sm.transition('paused', 'Pause requested during processing');
    expect(sm.state).toBe('paused');

    sm.transition('queued', 'Resumed, re-entering scheduling queue');
    expect(sm.state).toBe('queued');

    sm.transition('analyzing');
    expect(sm.state).toBe('analyzing');
  });

  it('10. verifies retry sequence: failed -> queued -> processing', () => {
    const opId = createMediaOperationId('op_retry_flow');
    const sm = new OperationStateMachine({
      operationId: opId,
      initialState: 'failed',
    });

    expect(sm.canTransitionTo('queued')).toBe(true);
    expect(sm.canTransitionTo('processing')).toBe(false);

    sm.transition('queued', 'Transient error retry scheduled with exponential backoff');
    expect(sm.state).toBe('queued');

    sm.transition('analyzing');
    expect(sm.state).toBe('analyzing');
  });

  it('11. verifies subscriber listeners receive transition records and unsubscribe cleanly', () => {
    const opId = createMediaOperationId('op_sub');
    const records: string[] = [];

    const listener = (rec: { fromState: string; toState: string }) => {
      records.push(`${rec.fromState}->${rec.toState}`);
    };

    const sm = new OperationStateMachine({
      operationId: opId,
      onTransition: listener,
    });

    const secondListener = vi.fn();
    const unsubscribe = sm.subscribe(secondListener);

    sm.transition('analyzing');
    expect(records).toEqual(['queued->analyzing']);
    expect(secondListener).toHaveBeenCalledTimes(1);

    unsubscribe();

    sm.transition('planned');
    expect(records).toEqual(['queued->analyzing', 'analyzing->planned']);
    expect(secondListener).toHaveBeenCalledTimes(1); // not called again after unsubscribe
  });

  it('12. verifies listener exceptions do not break state machine execution', () => {
    const opId = createMediaOperationId('op_listener_err');
    const buggyListener = () => {
      throw new Error('Listener crash');
    };

    const sm = new OperationStateMachine({
      operationId: opId,
      onTransition: buggyListener,
    });

    expect(() => sm.transition('analyzing')).not.toThrow();
    expect(sm.state).toBe('analyzing');
  });

  it('13. verifies history property returns a safe immutable copy', () => {
    const sm = new OperationStateMachine({
      operationId: createMediaOperationId('op_hist_immut'),
    });

    sm.transition('analyzing');
    const hist = sm.history;
    expect(hist).toHaveLength(1);

    // Attempt external mutation of returned array
    (hist as unknown as unknown[]).push({} as unknown);

    expect(sm.history).toHaveLength(1);
  });
});
