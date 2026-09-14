import { describe, expect, it } from 'vitest';
import {
  PlaybackQoSEngine,
  QoSAggregator,
  QoSAnalyzer,
  QoSClassifier,
  QoSDiagnosticsEngine,
} from './index.js';
import type { PlaybackTelemetry } from '../telemetry/playback-telemetry.js';
import type { DeliveryTelemetrySnapshot } from '../../delivery/delivery-telemetry.js';
import type { NetworkConditionSnapshot } from '../../delivery/network-observer.js';

describe('VME V2.3: QoS Subsystem Unit Suite', () => {
  describe('1. QoS Aggregator & Signal Normalization', () => {
    it('normalizes empty inputs safely with zero NaN/Infinity', () => {
      const aggregator = new QoSAggregator();
      const playback = aggregator.normalizePlayback({});
      const delivery = aggregator.normalizeDelivery({});
      const runtime = aggregator.normalizeRuntime({});

      expect(playback.stallRatio).toBe(0);
      expect(playback.droppedFrameRatio).toBe(0);
      expect(playback.rebufferFrequencyPerMinute).toBe(0);
      expect(delivery.requestFailureRate).toBe(0);
      expect(delivery.estimatedThroughputBps).toBe(0);
      expect(runtime.hasWebCodecs).toBe('UNKNOWN');
    });

    it('calculates derived metrics accurately from valid telemetry', () => {
      const aggregator = new QoSAggregator();
      const pt: PlaybackTelemetry = {
        sessionId: 'sess-1',
        startupLatencyMs: 450,
        firstPlayableFrameLatencyMs: 500,
        currentPositionSeconds: 60,
        totalDurationSeconds: 120,
        bufferedAheadSeconds: 15,
        presentedFrames: 1780,
        renderDroppedFrames: 20,
        totalStallEvents: 1,
        totalStallDurationMs: 600,
        maxContinuousStallMs: 600,
        totalSeeks: 2,
        averageSeekLatencyMs: 250,
        hasEndedNormally: false,
        errorCount: 0,
        faultAttribution: 'NONE',
        isVmeDefect: false,
      };

      const norm = aggregator.normalizePlayback({ playbackTelemetry: pt });
      // Total active ms = 60*1000 + 600 = 60600ms. Stall ratio = 600 / 60600 = 0.0099
      expect(norm.stallRatio).toBeCloseTo(0.0099, 3);
      // Total frames = 1800. Dropped ratio = 20 / 1800 = 0.0111
      expect(norm.droppedFrameRatio).toBeCloseTo(0.0111, 3);
      // Playback minutes = 1.0. Rebuffer freq = 1 stall / min
      expect(norm.rebufferFrequencyPerMinute).toBe(1.0);
    });

    it('enforces deterministic history bounds with automatic eviction', () => {
      const engine = new PlaybackQoSEngine({ config: { maxHistorySize: 3 } });

      for (let i = 1; i <= 5; i++) {
        engine.evaluate({ sessionId: `sess-${i}` });
      }

      const history = engine.getHistory();
      expect(history.length).toBe(3);
      expect(history[0]?.sessionId).toBe('sess-3');
      expect(history[1]?.sessionId).toBe('sess-4');
      expect(history[2]?.sessionId).toBe('sess-5');
    });
  });

  describe('2. Dimension-by-Dimension QoS Analysis', () => {
    const analyzer = new QoSAnalyzer();
    const aggregator = new QoSAggregator();

    it('evaluates STARTUP dimension (fast vs acceptable vs slow)', () => {
      const fastPt: PlaybackTelemetry = {
        sessionId: 's1',
        startupLatencyMs: 300,
        firstPlayableFrameLatencyMs: 350,
        currentPositionSeconds: 1,
        totalDurationSeconds: 10,
        bufferedAheadSeconds: 5,
        presentedFrames: 30,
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

      const fastNorm = aggregator.normalizePlayback({ playbackTelemetry: fastPt });
      const delNorm = aggregator.normalizeDelivery({});
      const evalFast = analyzer.evaluateStartup(fastNorm, delNorm);

      expect(evalFast.classification).toBe('EXCELLENT');
      expect(evalFast.score).toBe(100);

      const slowPt = { ...fastPt, firstPlayableFrameLatencyMs: 6500 };
      const slowNorm = aggregator.normalizePlayback({ playbackTelemetry: slowPt });
      const evalSlow = analyzer.evaluateStartup(slowNorm, delNorm);

      expect(evalSlow.classification).toBe('POOR');
      expect(evalSlow.score).toBeLessThanOrEqual(50);
    });

    it('evaluates BUFFERING dimension (healthy vs rebuffer events)', () => {
      const dt: DeliveryTelemetrySnapshot = {
        totalBytesRequested: 100000,
        totalBytesReceived: 100000,
        totalRequests: 5,
        failedRequests: 0,
        averageRequestDurationMs: 50,
        currentEstimatedBps: 5000000,
        bufferLowEvents: 0,
        bufferCriticalEvents: 2,
        startupWaitDurationMs: 0,
        totalRebuffers: 1,
        recoveryCount: 1,
      };

      const normPlayback = aggregator.normalizePlayback({});
      const normDel = aggregator.normalizeDelivery({ deliveryTelemetry: dt });
      const evalBuf = analyzer.evaluateBuffering(normPlayback, normDel);

      expect(evalBuf.classification).toBe('POOR');
      expect(evalBuf.score).toBeLessThan(80);
      expect(evalBuf.reasons.some((r) => r.includes('rebuffers'))).toBe(true);
    });

    it('evaluates PLAYBACK_STABILITY dimension (flawless vs severe stalls)', () => {
      const healthyPt: PlaybackTelemetry = {
        sessionId: 's2',
        startupLatencyMs: 200,
        firstPlayableFrameLatencyMs: 250,
        currentPositionSeconds: 60,
        totalDurationSeconds: 60,
        bufferedAheadSeconds: 10,
        presentedFrames: 1800,
        renderDroppedFrames: 0,
        totalStallEvents: 0,
        totalStallDurationMs: 0,
        maxContinuousStallMs: 0,
        totalSeeks: 0,
        averageSeekLatencyMs: 0,
        hasEndedNormally: true,
        errorCount: 0,
        faultAttribution: 'NONE',
        isVmeDefect: false,
      };

      const healthy = analyzer.evaluatePlaybackStability(aggregator.normalizePlayback({ playbackTelemetry: healthyPt }));
      expect(healthy.classification).toBe('EXCELLENT');
      expect(healthy.score).toBe(100);

      const severePt = { ...healthyPt, totalStallEvents: 6, totalStallDurationMs: 25000 };
      const severe = analyzer.evaluatePlaybackStability(aggregator.normalizePlayback({ playbackTelemetry: severePt }));
      expect(severe.classification).toBe('FAILED');
      expect(severe.score).toBe(0);
    });

    it('evaluates SEEKING dimension', () => {
      const seekPt: PlaybackTelemetry = {
        sessionId: 's3',
        startupLatencyMs: 200,
        firstPlayableFrameLatencyMs: 250,
        currentPositionSeconds: 10,
        totalDurationSeconds: 60,
        bufferedAheadSeconds: 5,
        presentedFrames: 300,
        renderDroppedFrames: 0,
        totalStallEvents: 0,
        totalStallDurationMs: 0,
        maxContinuousStallMs: 0,
        totalSeeks: 3,
        averageSeekLatencyMs: 180,
        hasEndedNormally: false,
        errorCount: 0,
        faultAttribution: 'NONE',
        isVmeDefect: false,
      };

      const seekEval = analyzer.evaluateSeeking(aggregator.normalizePlayback({ playbackTelemetry: seekPt }));
      expect(seekEval.classification).toBe('EXCELLENT');
      expect(seekEval.score).toBe(100);
    });

    it('evaluates NETWORK dimension when online vs offline', () => {
      const netOffline: NetworkConditionSnapshot = {
        effectiveType: 'unknown',
        isOnline: false,
        estimatedThroughputBps: 0,
        confidence: 1.0,
      };

      const evalOffline = analyzer.evaluateNetwork(aggregator.normalizeDelivery({ networkSnapshot: netOffline }));
      expect(evalOffline.classification).toBe('FAILED');
      expect(evalOffline.score).toBe(0);

      const netHigh: NetworkConditionSnapshot = {
        effectiveType: 'wifi',
        isOnline: true,
        estimatedThroughputBps: 25000000,
        confidence: 0.9,
      };
      const evalHigh = analyzer.evaluateNetwork(aggregator.normalizeDelivery({ networkSnapshot: netHigh }));
      expect(evalHigh.classification).toBe('EXCELLENT');
      expect(evalHigh.score).toBe(100);
    });

    it('evaluates DECODER dimension frame drop ratios', () => {
      const ptGood: PlaybackTelemetry = {
        sessionId: 's4',
        startupLatencyMs: 200,
        firstPlayableFrameLatencyMs: 200,
        currentPositionSeconds: 10,
        totalDurationSeconds: 10,
        bufferedAheadSeconds: 5,
        presentedFrames: 990,
        renderDroppedFrames: 10,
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

      const runtime = aggregator.normalizeRuntime({});
      const evalGood = analyzer.evaluateDecoder(aggregator.normalizePlayback({ playbackTelemetry: ptGood }), runtime);
      expect(evalGood.classification).toBe('EXCELLENT');

      const ptPoor = { ...ptGood, presentedFrames: 700, renderDroppedFrames: 300 };
      const evalPoor = analyzer.evaluateDecoder(aggregator.normalizePlayback({ playbackTelemetry: ptPoor }), runtime);
      expect(evalPoor.classification).toBe('POOR');
    });

    it('evaluates RESOURCE dimension hardware acceleration', () => {
      const runtimeFull = aggregator.normalizeRuntime({
        capabilityProfile: {
          hasWebCodecs: true,
          hasWebWorkers: true,
          hasOffscreenCanvas: true,
          hasWasm: true,
          hardwareAcceleration: 'full',
          supportedEncoders: ['avc1.42001f'],
          supportedDecoders: ['avc1.42001f'],
          cpuCores: 8,
          memoryBudgetMb: 2048,
        },
      });

      const evalRes = analyzer.evaluateResource(runtimeFull);
      expect(evalRes.classification).toBe('EXCELLENT');
      expect(evalRes.score).toBe(100);
    });

    it('evaluates COMPLETION dimension normal ending vs error', () => {
      const ptEnded: PlaybackTelemetry = {
        sessionId: 's5',
        startupLatencyMs: 200,
        firstPlayableFrameLatencyMs: 200,
        currentPositionSeconds: 60,
        totalDurationSeconds: 60,
        bufferedAheadSeconds: 0,
        presentedFrames: 1800,
        renderDroppedFrames: 0,
        totalStallEvents: 0,
        totalStallDurationMs: 0,
        maxContinuousStallMs: 0,
        totalSeeks: 0,
        averageSeekLatencyMs: 0,
        hasEndedNormally: true,
        errorCount: 0,
        faultAttribution: 'NONE',
        isVmeDefect: false,
      };

      const evalEnded = analyzer.evaluateCompletion(aggregator.normalizePlayback({ playbackTelemetry: ptEnded }));
      expect(evalEnded.classification).toBe('EXCELLENT');
      expect(evalEnded.score).toBe(100);

      const ptError = { ...ptEnded, errorCount: 1, lastError: 'Fatal decoder failure' };
      const evalError = analyzer.evaluateCompletion(aggregator.normalizePlayback({ playbackTelemetry: ptError }));
      expect(evalError.classification).toBe('FAILED');
      expect(evalError.score).toBe(0);
    });
  });

  describe('3. Deterministic Classifier & QoS Score Calculation', () => {
    const classifier = new QoSClassifier();
    const analyzer = new QoSAnalyzer();
    const aggregator = new QoSAggregator();

    it('calculates deterministic weighted scores and EXCELLENT classification', () => {
      const pt: PlaybackTelemetry = {
        sessionId: 's-good',
        startupLatencyMs: 400,
        firstPlayableFrameLatencyMs: 450,
        currentPositionSeconds: 30,
        totalDurationSeconds: 60,
        bufferedAheadSeconds: 8,
        presentedFrames: 900,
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

      const playback = aggregator.normalizePlayback({ playbackTelemetry: pt });
      const delivery = aggregator.normalizeDelivery({});
      const runtime = aggregator.normalizeRuntime({});

      const dimensions = analyzer.evaluateAll(playback, delivery, runtime);
      const score = classifier.calculateQoSScore(dimensions);
      const result = classifier.classify(dimensions, playback, score);

      expect(score).toBeGreaterThanOrEqual(90);
      expect(result.overallClassification).toBe('EXCELLENT');
      expect(result.hasFatalFailure).toBe(false);
    });

    it('strictly prioritizes fatal errors over average scores', () => {
      const pt: PlaybackTelemetry = {
        sessionId: 's-fatal',
        startupLatencyMs: 200,
        firstPlayableFrameLatencyMs: 200,
        currentPositionSeconds: 10,
        totalDurationSeconds: 60,
        bufferedAheadSeconds: 0,
        presentedFrames: 300,
        renderDroppedFrames: 0,
        totalStallEvents: 0,
        totalStallDurationMs: 0,
        maxContinuousStallMs: 0,
        totalSeeks: 0,
        averageSeekLatencyMs: 0,
        hasEndedNormally: false,
        errorCount: 1,
        lastError: 'MEDIA_ELEMENT_ERROR: Source unreadable',
        faultAttribution: 'NONE',
        isVmeDefect: false,
      };

      const playback = aggregator.normalizePlayback({ playbackTelemetry: pt });
      const delivery = aggregator.normalizeDelivery({});
      const runtime = aggregator.normalizeRuntime({});

      const dimensions = analyzer.evaluateAll(playback, delivery, runtime);
      const score = classifier.calculateQoSScore(dimensions);
      const result = classifier.classify(dimensions, playback, score);

      expect(result.overallClassification).toBe('FAILED');
      expect(result.hasFatalFailure).toBe(true);
    });
  });

  describe('4. Root-Cause Diagnostics & Declarative Recommendations', () => {
    const diagEngine = new QoSDiagnosticsEngine();
    const analyzer = new QoSAnalyzer();
    const aggregator = new QoSAggregator();

    it('diagnoses NETWORK_LIMITATION with CHECK_NETWORK recommendation', () => {
      const dt: DeliveryTelemetrySnapshot = {
        totalBytesRequested: 100000,
        totalBytesReceived: 100000,
        totalRequests: 2,
        failedRequests: 0,
        averageRequestDurationMs: 1200,
        currentEstimatedBps: 450000,
        bufferLowEvents: 2,
        bufferCriticalEvents: 1,
        startupWaitDurationMs: 0,
        totalRebuffers: 1,
        recoveryCount: 1,
      };
      const nt: NetworkConditionSnapshot = {
        effectiveType: '2g',
        isOnline: true,
        estimatedThroughputBps: 450000,
        confidence: 0.8,
      };

      const playback = aggregator.normalizePlayback({});
      const delivery = aggregator.normalizeDelivery({ deliveryTelemetry: dt, networkSnapshot: nt });
      const runtime = aggregator.normalizeRuntime({});
      const dimensions = analyzer.evaluateAll(playback, delivery, runtime);

      const diag = diagEngine.diagnose(dimensions, playback, delivery, runtime);

      expect(diag.primaryRootCause).toBe('NETWORK_LIMITATION');
      expect(diag.rootCauseConfidence).toBe('HIGH');
      expect(diag.activeRecommendations).toContain('WAIT_FOR_BUFFER');
      expect(diag.activeRecommendations).toContain('CHECK_NETWORK');
    });

    it('separates environment degradation without flagging media corruption', () => {
      const pt: PlaybackTelemetry = {
        sessionId: 's-bg',
        startupLatencyMs: 300,
        firstPlayableFrameLatencyMs: 350,
        currentPositionSeconds: 20,
        totalDurationSeconds: 60,
        bufferedAheadSeconds: 10,
        presentedFrames: 600,
        renderDroppedFrames: 0,
        totalStallEvents: 1,
        totalStallDurationMs: 2000,
        maxContinuousStallMs: 2000,
        totalSeeks: 0,
        averageSeekLatencyMs: 0,
        hasEndedNormally: false,
        errorCount: 0,
        faultAttribution: 'BACKGROUND_TAB',
        isVmeDefect: false,
      };

      const playback = aggregator.normalizePlayback({ playbackTelemetry: pt });
      const delivery = aggregator.normalizeDelivery({});
      const runtime = aggregator.normalizeRuntime({});
      const dimensions = analyzer.evaluateAll(playback, delivery, runtime);

      const diag = diagEngine.diagnose(dimensions, playback, delivery, runtime);

      expect(diag.primaryRootCause).toBe('ENVIRONMENT_LIMITATION');
      expect(diag.isEnvironmentDegraded).toBe(true);
      expect(diag.activeRecommendations).toContain('CHECK_ENVIRONMENT');
    });
  });

  describe('5. Full PlaybackQoSEngine Integration & Lifecycle', () => {
    it('manages full observation, snapshot evaluation, and typed events', () => {
      const engine = new PlaybackQoSEngine({ sessionId: 'qos-test-session' });

      let qosUpdateCount = 0;
      let qosDegradedCount = 0;
      let qosRecoveredCount = 0;

      engine.on('qosupdate', () => qosUpdateCount++);
      engine.on('qosdegraded', () => qosDegradedCount++);
      engine.on('qosrecovered', () => qosRecoveredCount++);

      // 1. Initial healthy playback
      const ptHealthy: PlaybackTelemetry = {
        sessionId: 'qos-test-session',
        startupLatencyMs: 300,
        firstPlayableFrameLatencyMs: 350,
        currentPositionSeconds: 15,
        totalDurationSeconds: 60,
        bufferedAheadSeconds: 10,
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

      const snap1 = engine.evaluate({ playbackTelemetry: ptHealthy });
      expect(snap1.overallClassification).toBe('EXCELLENT');
      expect(snap1.qosScore).toBeGreaterThanOrEqual(90);
      expect(qosUpdateCount).toBe(1);

      // 2. Playback degraded by severe stall
      const ptDegraded: PlaybackTelemetry = {
        ...ptHealthy,
        totalStallEvents: 3,
        totalStallDurationMs: 1500,
        maxContinuousStallMs: 1000,
      };

      const snap2 = engine.evaluate({ playbackTelemetry: ptDegraded });
      expect(snap2.overallClassification).toBe('DEGRADED');
      expect(qosDegradedCount).toBe(1);

      // 3. Playback recovers
      const snap3 = engine.evaluate({ playbackTelemetry: ptHealthy });
      expect(snap3.overallClassification).toBe('EXCELLENT');
      expect(qosRecoveredCount).toBe(1);

      // 4. Disposal cleanup
      let disposedFired = false;
      engine.on('disposed', () => (disposedFired = true));
      engine.dispose();

      expect(disposedFired).toBe(true);
      expect(engine.getHistory().length).toBe(0);
    });
  });
});
