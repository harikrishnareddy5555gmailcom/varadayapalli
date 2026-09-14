import { describe, expect, it } from 'vitest';
import { BufferPolicy } from './buffer-policy.js';

describe('VME V2.2: BufferPolicy & Target Configuration Suite', () => {
  it('TEST 1: correctly evaluates startup buffering decisions (STARTUP_WAIT vs START_PLAYBACK)', () => {
    const policy = new BufferPolicy({
      startupMinBufferSeconds: 1.5,
      minBufferSeconds: 3.0,
      targetBufferSeconds: 10.0,
    });

    // Insufficient startup buffer
    const waitDecision = policy.evaluate({
      bufferedAheadSeconds: 0.8,
      playbackState: 'LOADING',
      isStartup: true,
    });
    expect(waitDecision.decision).toBe('STARTUP_WAIT');
    expect(waitDecision.isBufferLow).toBe(true);
    expect(waitDecision.isBufferCritical).toBe(false);

    // Meets startup buffer threshold
    const startDecision = policy.evaluate({
      bufferedAheadSeconds: 1.6,
      playbackState: 'READY',
      isStartup: true,
    });
    expect(startDecision.decision).toBe('START_PLAYBACK');
    expect(startDecision.isBufferLow).toBe(false);
    expect(startDecision.isBufferCritical).toBe(false);
  });

  it('TEST 2: evaluates steady-state playback decisions (BUFFER_ENOUGH, BUFFER_LOW, BUFFER_CRITICAL)', () => {
    const policy = new BufferPolicy({
      minBufferSeconds: 2.0,
      targetBufferSeconds: 10.0,
      criticalThresholdSeconds: 0.5,
    });

    // Healthy buffer
    const enoughResult = policy.evaluate({
      bufferedAheadSeconds: 5.0,
      playbackState: 'PLAYING',
    });
    expect(enoughResult.decision).toBe('BUFFER_ENOUGH');
    expect(enoughResult.isBufferLow).toBe(false);
    expect(enoughResult.isBufferCritical).toBe(false);

    // Buffer low (below min 2.0s, above critical 0.5s)
    const lowResult = policy.evaluate({
      bufferedAheadSeconds: 1.2,
      playbackState: 'PLAYING',
    });
    expect(lowResult.decision).toBe('BUFFER_LOW');
    expect(lowResult.isBufferLow).toBe(true);
    expect(lowResult.isBufferCritical).toBe(false);

    // Buffer critical (below 0.5s)
    const criticalResult = policy.evaluate({
      bufferedAheadSeconds: 0.2,
      playbackState: 'PLAYING',
    });
    expect(criticalResult.decision).toBe('BUFFER_CRITICAL');
    expect(criticalResult.isBufferLow).toBe(true);
    expect(criticalResult.isBufferCritical).toBe(true);
  });

  it('TEST 3: triggers RECOVERY_REQUIRED on repeated stalls with critical buffer or offline state', () => {
    const policy = new BufferPolicy();

    // High stall count (3) with depleted buffer
    const stallRecovery = policy.evaluate({
      bufferedAheadSeconds: 0.1,
      playbackState: 'PLAYING',
      stallCount: 3,
    });
    expect(stallRecovery.decision).toBe('RECOVERY_REQUIRED');
    expect(stallRecovery.isBufferCritical).toBe(true);

    // Offline and 0s buffer
    const offlineRecovery = policy.evaluate({
      bufferedAheadSeconds: 0.0,
      playbackState: 'PLAYING',
      isOnline: false,
    });
    expect(offlineRecovery.decision).toBe('RECOVERY_REQUIRED');
  });

  it('TEST 4: applies memory-constrained max buffer targets', () => {
    const policy = new BufferPolicy({
      maxBufferSeconds: 30.0,
      memoryConstrainedMaxBufferSeconds: 5.0,
    });

    const unconstrained = policy.evaluate({
      bufferedAheadSeconds: 4.0,
      playbackState: 'PLAYING',
      isMemoryConstrained: false,
    });
    expect(unconstrained.maxBufferSeconds).toBe(30.0);

    const constrained = policy.evaluate({
      bufferedAheadSeconds: 4.0,
      playbackState: 'PLAYING',
      isMemoryConstrained: true,
    });
    expect(constrained.maxBufferSeconds).toBe(5.0);
  });
});
