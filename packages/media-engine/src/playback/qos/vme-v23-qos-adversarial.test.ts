import { describe, expect, it } from 'vitest';
import { PlaybackQoSEngine } from './playback-qos.js';
import type { PlaybackTelemetry } from '../telemetry/playback-telemetry.js';
import type { DeliveryTelemetrySnapshot } from '../../delivery/delivery-telemetry.js';
import type { NetworkConditionSnapshot } from '../../delivery/network-observer.js';

describe('VME V2.3: QoS Subsystem Adversarial & Boundary Suite', () => {
  it('handles high throughput + repeated stalls without misdiagnosing network bandwidth', () => {
    const engine = new PlaybackQoSEngine();

    const ptStalls: PlaybackTelemetry = {
      sessionId: 'adv-1',
      startupLatencyMs: 400,
      firstPlayableFrameLatencyMs: 450,
      currentPositionSeconds: 20,
      totalDurationSeconds: 60,
      bufferedAheadSeconds: 2,
      presentedFrames: 600,
      renderDroppedFrames: 0,
      totalStallEvents: 4,
      totalStallDurationMs: 4000,
      maxContinuousStallMs: 1500,
      totalSeeks: 0,
      averageSeekLatencyMs: 0,
      hasEndedNormally: false,
      errorCount: 0,
      faultAttribution: 'MEDIA_STALL',
      isVmeDefect: true,
    };

    const ntFast: NetworkConditionSnapshot = {
      effectiveType: 'wifi',
      isOnline: true,
      estimatedThroughputBps: 80_000_000, // 80 Mbps
      confidence: 1.0,
    };

    const dt: DeliveryTelemetrySnapshot = {
      totalBytesRequested: 20_000_000,
      totalBytesReceived: 20_000_000,
      totalRequests: 10,
      failedRequests: 0,
      averageRequestDurationMs: 25,
      currentEstimatedBps: 80_000_000,
      bufferLowEvents: 1,
      bufferCriticalEvents: 0,
      startupWaitDurationMs: 0,
      totalRebuffers: 0,
      recoveryCount: 0,
    };

    const snap = engine.evaluate({
      playbackTelemetry: ptStalls,
      deliveryTelemetry: dt,
      networkSnapshot: ntFast,
    });

    // Network is EXCELLENT, but stability is POOR due to 16.7% stall ratio
    expect(snap.dimensions.NETWORK.classification).toBe('EXCELLENT');
    expect(snap.dimensions.PLAYBACK_STABILITY.classification).toBe('POOR');
    expect(snap.primaryRootCause).toBe('PLAYBACK_STALL');
  });

  it('handles low throughput + healthy playback without false playback alarm', () => {
    const engine = new PlaybackQoSEngine();

    const ptHealthy: PlaybackTelemetry = {
      sessionId: 'adv-2',
      startupLatencyMs: 300,
      firstPlayableFrameLatencyMs: 350,
      currentPositionSeconds: 40,
      totalDurationSeconds: 60,
      bufferedAheadSeconds: 20, // Large safe buffer
      presentedFrames: 1200,
      renderDroppedFrames: 0,
      totalStallEvents: 0,
      totalStallDurationMs: 0,
      maxContinuousStallMs: 0,
      totalSeeks: 0,
      averageSeekLatencyMs: 0,
      hasEndedNormally: false,
      errorCount: 0,
      faultAttribution: 'NONE',
      isVmeDefect: false,
    };

    const ntSlow: NetworkConditionSnapshot = {
      effectiveType: '2g',
      isOnline: true,
      estimatedThroughputBps: 300_000, // 300 Kbps
      confidence: 0.9,
    };

    const snap = engine.evaluate({
      playbackTelemetry: ptHealthy,
      networkSnapshot: ntSlow,
    });

    expect(snap.dimensions.NETWORK.classification).toBe('POOR');
    expect(snap.dimensions.PLAYBACK_STABILITY.classification).toBe('EXCELLENT');
    expect(snap.playback.stallRatio).toBe(0);
  });

  it('differentiates CI compositor frame drops from true decoder defects', () => {
    const engine = new PlaybackQoSEngine();

    const ptDrops: PlaybackTelemetry = {
      sessionId: 'adv-3',
      startupLatencyMs: 300,
      firstPlayableFrameLatencyMs: 350,
      currentPositionSeconds: 10,
      totalDurationSeconds: 60,
      bufferedAheadSeconds: 5,
      presentedFrames: 200,
      renderDroppedFrames: 50, // High drops
      totalStallEvents: 0,
      totalStallDurationMs: 0,
      maxContinuousStallMs: 0,
      totalSeeks: 0,
      averageSeekLatencyMs: 0,
      hasEndedNormally: false,
      errorCount: 0,
      faultAttribution: 'NONE',
      isVmeDefect: false,
    };

    // Evaluated under CI test context
    const snap = engine.evaluate({
      playbackTelemetry: ptDrops,
      environmentContext: { isHeadlessEnvironment: true },
    });

    expect(snap.isEnvironmentDegraded).toBe(true);
    expect(snap.diagnostics.some((d) => d.message.includes('Headless/CI'))).toBe(true);
  });

  it('diagnoses true decoder defects when on active foreground tab', () => {
    const engine = new PlaybackQoSEngine();

    const ptDrops: PlaybackTelemetry = {
      sessionId: 'adv-4',
      startupLatencyMs: 300,
      firstPlayableFrameLatencyMs: 350,
      currentPositionSeconds: 10,
      totalDurationSeconds: 60,
      bufferedAheadSeconds: 5,
      presentedFrames: 200,
      renderDroppedFrames: 60, // 23% drops
      totalStallEvents: 0,
      totalStallDurationMs: 0,
      maxContinuousStallMs: 0,
      totalSeeks: 0,
      averageSeekLatencyMs: 0,
      hasEndedNormally: false,
      errorCount: 0,
      faultAttribution: 'NONE',
      isVmeDefect: false,
    };

    const snap = engine.evaluate({
      playbackTelemetry: ptDrops,
      environmentContext: { isHeadlessEnvironment: false, isBackgroundTab: false },
    });

    expect(snap.primaryRootCause).toBe('DECODER_LIMITATION');
    expect(snap.activeRecommendations).toContain('USE_COMPATIBLE_DECODER');
  });

  it('handles network offline while buffered playback continues', () => {
    const engine = new PlaybackQoSEngine();

    const ptPlaying: PlaybackTelemetry = {
      sessionId: 'adv-5',
      startupLatencyMs: 200,
      firstPlayableFrameLatencyMs: 250,
      currentPositionSeconds: 15,
      totalDurationSeconds: 60,
      bufferedAheadSeconds: 15,
      presentedFrames: 450,
      renderDroppedFrames: 0,
      totalStallEvents: 0,
      totalStallDurationMs: 0,
      maxContinuousStallMs: 0,
      totalSeeks: 0,
      averageSeekLatencyMs: 0,
      hasEndedNormally: false,
      errorCount: 0,
      faultAttribution: 'NONE',
      isVmeDefect: false,
    };

    const ntOffline: NetworkConditionSnapshot = {
      effectiveType: 'unknown',
      isOnline: false,
      estimatedThroughputBps: 0,
      confidence: 1.0,
    };

    const snap = engine.evaluate({
      playbackTelemetry: ptPlaying,
      networkSnapshot: ntOffline,
    });

    expect(snap.dimensions.NETWORK.classification).toBe('FAILED');
    expect(snap.dimensions.PLAYBACK_STABILITY.classification).toBe('EXCELLENT');
    expect(snap.primaryRootCause).toBe('NETWORK_LIMITATION');
    expect(snap.activeRecommendations).toContain('CHECK_NETWORK');
  });

  it('handles division by zero and extreme numerical boundaries safely', () => {
    const engine = new PlaybackQoSEngine();

    const ptZero: PlaybackTelemetry = {
      sessionId: 'adv-zero',
      startupLatencyMs: 0,
      firstPlayableFrameLatencyMs: 0,
      currentPositionSeconds: 0,
      totalDurationSeconds: 0,
      bufferedAheadSeconds: 0,
      presentedFrames: 0,
      renderDroppedFrames: 0,
      totalStallEvents: 0,
      totalStallDurationMs: 0,
      maxContinuousStallMs: 0,
      totalSeeks: 0,
      averageSeekLatencyMs: 0,
      hasEndedNormally: false,
      errorCount: 0,
      faultAttribution: 'NONE',
      isVmeDefect: false,
    };

    const snap = engine.evaluate({ playbackTelemetry: ptZero });

    expect(Number.isNaN(snap.qosScore)).toBe(false);
    expect(Number.isFinite(snap.qosScore)).toBe(true);
    expect(snap.playback.stallRatio).toBe(0);
    expect(snap.playback.droppedFrameRatio).toBe(0);
    expect(snap.playback.rebufferFrequencyPerMinute).toBe(0);
  });
});
