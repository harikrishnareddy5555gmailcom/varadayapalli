/**
 * Universal Media Engine (VME) - VME-1D.4 Progress & Lifecycle Event System Tests
 * Verifies truthful monotonic progress calculations, policy-driven weights, indeterminate handling,
 * isolated lifecycle event subscriptions, and prevention of the "stuck at 40%" anti-pattern.
 */

import { describe, expect, it } from 'vitest';
import {
  DIRECT_UPLOAD_PROGRESS_POLICY,
  FAST_TRIM_PROGRESS_POLICY,
  IMAGE_PROCESSING_PROGRESS_POLICY,
  OperationEventPublisher,
  ProgressCalculator,
  THUMBNAIL_GENERATION_PROGRESS_POLICY,
  VIDEO_TRANSCODE_PROGRESS_POLICY,
  VmeError,
  createEventId,
  createMediaOperationId,
  type OperationLifecycleEvent,
} from './index.js';

describe('VME-1D.4: Progress & Lifecycle Event System', () => {
  const BASE_TIME = 1700000000000;
  const opId = createMediaOperationId('op_prog_123');

  it('1. verifies initial progress snapshot is 0.0 and in initial state', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      clock: () => BASE_TIME,
    });

    const snapshot = calc.getSnapshot();
    expect(snapshot.operationId).toBe(opId);
    expect(snapshot.state).toBe('queued');
    expect(snapshot.stage).toBeUndefined();
    expect(snapshot.overallProgress).toBe(0.0);
    expect(snapshot.stageProgress).toBeUndefined();
    expect(snapshot.isIndeterminate).toBe(false);
    expect(snapshot.attempt).toBe(1);
  });

  it('2-3. verifies stage progress update and overall progress calculation using default policy', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      policy: VIDEO_TRANSCODE_PROGRESS_POLICY,
      clock: () => BASE_TIME,
    });

    // 1. Analyzing stage (weight: 0.05)
    calc.startStage('analyzing');
    calc.updateStageProgress({ stage: 'analyzing', stageProgress: 0.5 });
    // 0.05 * 0.5 = 0.025
    expect(calc.getSnapshot().overallProgress).toBe(0.025);
    expect(calc.getSnapshot().stageProgress).toBe(0.5);

    calc.completeStage('analyzing');
    // Completed analyzing: 0.05
    expect(calc.getSnapshot().overallProgress).toBe(0.05);

    // 2. Planning stage (weight: 0.05)
    calc.startStage('planning');
    calc.completeStage('planning');
    // Completed analyzing + planning = 0.10
    expect(calc.getSnapshot().overallProgress).toBe(0.1);

    // 3. Processing stage (weight: 0.60)
    calc.startStage('processing');
    calc.updateStageProgress({ stage: 'processing', stageProgress: 0.5 });
    // 0.10 + (0.60 * 0.5) = 0.40
    expect(calc.getSnapshot().overallProgress).toBe(0.4);

    calc.completeStage('processing');
    // 0.10 + 0.60 = 0.70
    expect(calc.getSnapshot().overallProgress).toBe(0.7);

    // 4. Validating stage (weight: 0.10)
    calc.startStage('validating');
    calc.completeStage('validating');
    // 0.70 + 0.10 = 0.80
    expect(calc.getSnapshot().overallProgress).toBe(0.8);

    // 5. Uploading stage (weight: 0.20)
    calc.startStage('uploading');
    calc.updateStageProgress({ stage: 'uploading', stageProgress: 0.5 });
    // 0.80 + (0.20 * 0.5) = 0.90
    expect(calc.getSnapshot().overallProgress).toBe(0.9);

    calc.completeStage('uploading');
    // Total before terminal completion is capped at 0.999 or completed total
    expect(calc.getSnapshot().overallProgress).toBeLessThanOrEqual(1.0);

    // 6. Explicit completion sets overallProgress to 1.0
    calc.complete();
    expect(calc.getSnapshot().overallProgress).toBe(1.0);
    expect(calc.getSnapshot().state).toBe('completed');
  });

  it('4. verifies configurable progress policies (Direct Upload, Fast Trim, Thumbnail, Image)', () => {
    // Direct upload policy: analyzing (0.05), validating (0.05), uploading (0.90)
    const directCalc = new ProgressCalculator({
      operationId: opId,
      policy: DIRECT_UPLOAD_PROGRESS_POLICY,
      clock: () => BASE_TIME,
    });

    directCalc.completeStage('analyzing');
    expect(directCalc.getSnapshot().overallProgress).toBe(0.05);

    directCalc.completeStage('validating');
    expect(directCalc.getSnapshot().overallProgress).toBe(0.1);

    directCalc.startStage('uploading');
    directCalc.updateStageProgress({ stage: 'uploading', stageProgress: 0.5 });
    // 0.10 + (0.90 * 0.5) = 0.55
    expect(directCalc.getSnapshot().overallProgress).toBe(0.55);

    // Fast Trim policy
    expect(FAST_TRIM_PROGRESS_POLICY.stageWeights.uploading).toBe(0.5);

    // Image Processing policy
    expect(IMAGE_PROCESSING_PROGRESS_POLICY.stageWeights.processing).toBe(0.45);

    // Thumbnail Generation policy
    expect(THUMBNAIL_GENERATION_PROGRESS_POLICY.stageWeights.processing).toBe(0.55);
  });

  it('5. verifies indeterminate progress reporting (truthful, non-hallucinated precision)', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      policy: VIDEO_TRANSCODE_PROGRESS_POLICY,
      clock: () => BASE_TIME,
    });

    calc.completeStage('analyzing');
    calc.completeStage('planning');
    calc.startStage('processing');

    // Report indeterminate processing
    calc.updateStageProgress({
      stage: 'processing',
      isIndeterminate: true,
      detail: 'Transcoding frames without known total count',
    });

    const snap = calc.getSnapshot();
    expect(snap.isIndeterminate).toBe(true);
    expect(snap.stageProgress).toBeUndefined();
    // Overall progress reflects only confirmed completed work (analyzing + planning = 0.10)
    expect(snap.overallProgress).toBe(0.1);
    expect(snap.detail).toBe('Transcoding frames without known total count');
  });

  it('6-8. verifies strict monotonicity and rejection of invalid/backwards progress updates', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      clock: () => BASE_TIME,
    });

    calc.startStage('processing');
    calc.updateStageProgress({ stage: 'processing', stageProgress: 0.4 });
    expect(calc.getSnapshot().stageProgress).toBe(0.4);

    // 1. Invalid progress < 0 rejected
    expect(() =>
      calc.updateStageProgress({ stage: 'processing', stageProgress: -0.1 }),
    ).toThrowError(VmeError);

    // 2. Invalid progress > 1 rejected
    expect(() =>
      calc.updateStageProgress({ stage: 'processing', stageProgress: 1.5 }),
    ).toThrowError(VmeError);

    // 3. Backwards progress rejected (40% -> 35%)
    expect(() =>
      calc.updateStageProgress({ stage: 'processing', stageProgress: 0.35 }),
    ).toThrowError(VmeError);

    try {
      calc.updateStageProgress({ stage: 'processing', stageProgress: 0.35 });
    } catch (err) {
      const vmeErr = err as VmeError;
      expect(vmeErr.code).toBe('ERR_NON_MONOTONIC_PROGRESS');
      expect(vmeErr.category).toBe('INTERNAL');
    }

    // State remains valid at 0.4
    expect(calc.getSnapshot().stageProgress).toBe(0.4);
  });

  it('9. verifies progress cannot reach 100% before explicit terminal completion', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      policy: VIDEO_TRANSCODE_PROGRESS_POLICY,
      clock: () => BASE_TIME,
    });

    calc.completeStage('analyzing');
    calc.completeStage('planning');
    calc.completeStage('processing');
    calc.completeStage('validating');
    calc.startStage('uploading');
    calc.updateStageProgress({ stage: 'uploading', stageProgress: 1.0 });

    // Must be strictly < 1.0 (or at most 0.999) before terminal complete() is called
    expect(calc.getSnapshot().overallProgress).toBeLessThan(1.0);
    expect(calc.getSnapshot().state).toBe('queued');

    calc.complete();
    expect(calc.getSnapshot().overallProgress).toBe(1.0);
    expect(calc.getSnapshot().state).toBe('completed');
  });

  it('10. verifies retry / new attempt resets progress correctly', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      clock: () => BASE_TIME,
    });

    calc.startStage('processing');
    calc.updateStageProgress({ stage: 'processing', stageProgress: 0.6 });
    expect(calc.getSnapshot().stageProgress).toBe(0.6);
    expect(calc.getSnapshot().attempt).toBe(1);

    // Reset for attempt 2
    calc.resetAttempt(2);

    const snapshot = calc.getSnapshot();
    expect(snapshot.attempt).toBe(2);
    expect(snapshot.overallProgress).toBe(0.0);
    expect(snapshot.stageProgress).toBe(0.0);

    // Attempt 2 can now make monotonic progress from 0.0
    calc.startStage('processing');
    calc.updateStageProgress({ stage: 'processing', stageProgress: 0.3 });
    expect(calc.getSnapshot().stageProgress).toBe(0.3);
  });

  it('11. verifies terminal state rejects subsequent progress updates', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      clock: () => BASE_TIME,
    });

    calc.complete();
    expect(calc.getSnapshot().state).toBe('completed');

    expect(() =>
      calc.updateStageProgress({ stage: 'uploading', stageProgress: 0.5 }),
    ).toThrowError(VmeError);
  });

  it('12. Anti-Regression Test: Prevents "stuck at 40%" bug during long processing stages', () => {
    const calc = new ProgressCalculator({
      operationId: opId,
      policy: VIDEO_TRANSCODE_PROGRESS_POLICY,
      clock: () => BASE_TIME,
    });

    calc.completeStage('analyzing');
    calc.completeStage('planning');
    calc.startStage('processing');

    // Simulate 100 incremental progress ticks throughout processing
    let prevOverall = calc.getSnapshot().overallProgress;
    for (let frame = 1; frame <= 100; frame++) {
      const stageProg = frame / 100;
      calc.updateStageProgress({ stage: 'processing', stageProgress: stageProg });

      const snap = calc.getSnapshot();
      expect(snap.stageProgress).toBe(stageProg);
      expect(snap.overallProgress).toBeGreaterThanOrEqual(prevOverall);
      prevOverall = snap.overallProgress;
    }

    // Processing finished reaches exactly analyzing(0.05) + planning(0.05) + processing(0.60) = 0.70
    calc.completeStage('processing');
    expect(calc.getSnapshot().overallProgress).toBe(0.7);
  });

  it('13-17. verifies OperationEventPublisher subscriptions, immutability, and error isolation', () => {
    const publisher = new OperationEventPublisher();
    const receivedEvents: OperationLifecycleEvent[] = [];

    // 1. Subscribe normal listener
    const unsub = publisher.subscribe((evt) => {
      receivedEvents.push(evt);
    });

    // 2. Subscribe a failing listener (must be isolated and not break other listeners)
    publisher.subscribe(() => {
      throw new Error('Subscriber intentional failure');
    });

    expect(publisher.listenerCount()).toBe(2);

    const event1: OperationLifecycleEvent = {
      eventId: createEventId('evt_1'),
      operationId: opId,
      type: 'started',
      timestamp: new Date(BASE_TIME).toISOString(),
      sequenceNumber: 1,
    };

    // Publish event
    expect(() => publisher.publish(event1)).not.toThrow();

    expect(receivedEvents).toHaveLength(1);
    expect(receivedEvents[0]!.eventId).toBe(createEventId('evt_1'));

    // 3. Verify event immutability
    expect(Object.isFrozen(receivedEvents[0]!)).toBe(true);

    // 4. Unsubscribe works
    unsub();
    expect(publisher.listenerCount()).toBe(1);

    publisher.publish({
      eventId: createEventId('evt_2'),
      operationId: opId,
      type: 'completed',
      timestamp: new Date(BASE_TIME).toISOString(),
      sequenceNumber: 2,
    });

    // Unsubscribed listener did not receive event2
    expect(receivedEvents).toHaveLength(1);

    // Clear
    publisher.clear();
    expect(publisher.listenerCount()).toBe(0);
  });

  it('18. verifies filtered event subscriptions by operationId and event type', () => {
    const publisher = new OperationEventPublisher();
    const targetOpEvents: OperationLifecycleEvent[] = [];
    const progressOnlyEvents: OperationLifecycleEvent[] = [];

    const op1 = createMediaOperationId('op_1');
    const op2 = createMediaOperationId('op_2');

    // Subscribe to op1 only
    publisher.subscribe((evt) => targetOpEvents.push(evt), { operationId: op1 });
    // Subscribe to progress only
    publisher.subscribe((evt) => progressOnlyEvents.push(evt), { type: 'progress' });

    publisher.publish({
      eventId: createEventId('e1'),
      operationId: op1,
      type: 'started',
      timestamp: new Date(BASE_TIME).toISOString(),
      sequenceNumber: 1,
    });

    publisher.publish({
      eventId: createEventId('e2'),
      operationId: op2,
      type: 'progress',
      stage: 'processing',
      stageProgress: 0.5,
      overallProgress: 0.4,
      timestamp: new Date(BASE_TIME).toISOString(),
      sequenceNumber: 2,
    });

    expect(targetOpEvents.map((e) => e.eventId)).toEqual([createEventId('e1')]);
    expect(progressOnlyEvents.map((e) => e.eventId)).toEqual([createEventId('e2')]);
  });
});
