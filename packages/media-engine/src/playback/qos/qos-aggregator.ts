/**
 * Universal Media Engine (VME) - QoS Metric Aggregator (V2.3)
 * Normalizes multi-source telemetry signals, calculates bounded rolling ratios,
 * guards against division by zero/NaN, and maintains deterministic bounded history.
 * Pure platform-agnostic TypeScript.
 */

import type {
  NormalizedDeliverySignals,
  NormalizedPlaybackSignals,
  NormalizedRuntimeSignals,
  QoSObservationInput,
  QoSSnapshot,
  ResourceAvailability,
} from './qos-types.js';
import type { NetworkType } from '../../capabilities.js';

export class QoSAggregator {
  private readonly _maxHistorySize: number;
  private readonly _history: QoSSnapshot[] = [];

  constructor(maxHistorySize = 50) {
    // Bound history between 1 and 200 items
    this._maxHistorySize = Math.max(1, Math.min(maxHistorySize, 200));
  }

  get maxHistorySize(): number {
    return this._maxHistorySize;
  }

  get history(): readonly QoSSnapshot[] {
    return [...this._history];
  }

  /**
   * Normalizes playback telemetry signals with mathematical safety.
   */
  normalizePlayback(input?: QoSObservationInput): NormalizedPlaybackSignals {
    const pt = input?.playbackTelemetry;
    if (!pt) {
      return {
        startupLatencyMs: 0,
        firstPlayableLatencyMs: 0,
        currentPositionSeconds: 0,
        totalDurationSeconds: 0,
        bufferedAheadSeconds: 0,
        presentedFrames: 0,
        renderDroppedFrames: 0,
        droppedFrameRatio: 0,
        totalStallEvents: 0,
        totalStallDurationMs: 0,
        maxContinuousStallMs: 0,
        stallRatio: 0,
        rebufferFrequencyPerMinute: 0,
        totalSeeks: 0,
        averageSeekLatencyMs: 0,
        hasEndedNormally: false,
        errorCount: 0,
        lastError: undefined,
        faultAttribution: 'NONE',
        isVmeDefect: false,
      };
    }

    const presented = Math.max(0, pt.presentedFrames || 0);
    const dropped = Math.max(0, pt.renderDroppedFrames || 0);
    const totalFrames = presented + dropped;
    const droppedFrameRatio = totalFrames > 0 ? Number((dropped / totalFrames).toFixed(4)) : 0;

    const stallDurationMs = Math.max(0, pt.totalStallDurationMs || 0);
    const positionSec = Math.max(0, pt.currentPositionSeconds || 0);
    const playbackDurationMs = positionSec * 1000;
    const totalSessionActiveMs = playbackDurationMs + stallDurationMs;

    const stallRatio =
      totalSessionActiveMs > 0 ? Number((stallDurationMs / totalSessionActiveMs).toFixed(4)) : 0;

    const playbackMinutes = positionSec / 60;
    const rebufferFrequencyPerMinute =
      playbackMinutes > 0 ? Number((pt.totalStallEvents / playbackMinutes).toFixed(2)) : 0;

    const bufferedAheadSeconds = input?.bufferingSnapshot
      ? input.bufferingSnapshot.bufferedAheadSeconds
      : pt.bufferedAheadSeconds || 0;

    return {
      startupLatencyMs: Math.max(0, pt.startupLatencyMs || 0),
      firstPlayableLatencyMs: Math.max(0, pt.firstPlayableFrameLatencyMs || 0),
      currentPositionSeconds: positionSec,
      totalDurationSeconds: Math.max(0, pt.totalDurationSeconds || 0),
      bufferedAheadSeconds: Math.max(0, bufferedAheadSeconds),
      presentedFrames: presented,
      renderDroppedFrames: dropped,
      droppedFrameRatio,
      totalStallEvents: Math.max(0, pt.totalStallEvents || 0),
      totalStallDurationMs: stallDurationMs,
      maxContinuousStallMs: Math.max(0, pt.maxContinuousStallMs || 0),
      stallRatio,
      rebufferFrequencyPerMinute,
      totalSeeks: Math.max(0, pt.totalSeeks || 0),
      averageSeekLatencyMs: Math.max(0, pt.averageSeekLatencyMs || 0),
      hasEndedNormally: Boolean(pt.hasEndedNormally),
      errorCount: Math.max(0, pt.errorCount || 0),
      lastError: pt.lastError,
      faultAttribution: pt.faultAttribution || 'NONE',
      isVmeDefect: Boolean(pt.isVmeDefect),
    };
  }

  /**
   * Normalizes delivery and network telemetry signals with mathematical safety.
   */
  normalizeDelivery(input?: QoSObservationInput): NormalizedDeliverySignals {
    const dt = input?.deliveryTelemetry;
    const nt = input?.networkSnapshot;

    if (!dt && !nt) {
      return {
        totalBytesRequested: 0,
        totalBytesReceived: 0,
        totalRequests: 0,
        failedRequests: 0,
        requestFailureRate: 0,
        averageRequestDurationMs: 0,
        estimatedThroughputBps: 0,
        throughputConfidence: 0,
        bufferLowEvents: 0,
        bufferCriticalEvents: 0,
        startupWaitDurationMs: 0,
        totalRebuffers: 0,
        recoveryCount: 0,
        isOnline: true,
        networkType: 'unknown',
        lastDeliveryError: undefined,
      };
    }

    const totalRequests = Math.max(0, dt?.totalRequests || 0);
    const failedRequests = Math.max(0, dt?.failedRequests || 0);
    const requestFailureRate =
      totalRequests > 0 ? Number((failedRequests / totalRequests).toFixed(4)) : 0;

    const estimatedThroughputBps =
      nt?.estimatedThroughputBps !== undefined
        ? Math.max(0, nt.estimatedThroughputBps)
        : Math.max(0, dt?.currentEstimatedBps || 0);

    const throughputConfidence = nt?.confidence !== undefined ? Math.max(0, Math.min(1.0, nt.confidence)) : 0;

    return {
      totalBytesRequested: Math.max(0, dt?.totalBytesRequested || 0),
      totalBytesReceived: Math.max(0, dt?.totalBytesReceived || 0),
      totalRequests,
      failedRequests,
      requestFailureRate,
      averageRequestDurationMs: Math.max(0, dt?.averageRequestDurationMs || 0),
      estimatedThroughputBps,
      throughputConfidence,
      bufferLowEvents: Math.max(0, dt?.bufferLowEvents || 0),
      bufferCriticalEvents: Math.max(0, dt?.bufferCriticalEvents || 0),
      startupWaitDurationMs: Math.max(0, dt?.startupWaitDurationMs || 0),
      totalRebuffers: Math.max(0, dt?.totalRebuffers || 0),
      recoveryCount: Math.max(0, dt?.recoveryCount || 0),
      isOnline: nt?.isOnline ?? true,
      networkType: (nt?.effectiveType as NetworkType) ?? 'unknown',
      lastDeliveryError: dt?.lastDeliveryError,
    };
  }

  /**
   * Normalizes runtime capability signals.
   */
  normalizeRuntime(input?: QoSObservationInput, defaultEnv?: 'BROWSER' | 'NODE' | 'WORKER' | 'CI_TEST' | 'UNKNOWN'): NormalizedRuntimeSignals {
    const cp = input?.capabilityProfile;

    const toAvailability = (val?: boolean): ResourceAvailability => {
      if (val === true) return 'AVAILABLE';
      if (val === false) return 'UNAVAILABLE';
      return 'UNKNOWN';
    };

    let env = defaultEnv ?? 'UNKNOWN';
    if (input?.environmentContext?.isHeadlessEnvironment) {
      env = 'CI_TEST';
    } else if (typeof document !== 'undefined' || typeof window !== 'undefined') {
      env = 'BROWSER';
    } else if (typeof process !== 'undefined' && process.versions?.node) {
      env = 'NODE';
    }

    return {
      hasWebCodecs: toAvailability(cp?.hasWebCodecs),
      hasWebWorkers: toAvailability(cp?.hasWebWorkers),
      hasOffscreenCanvas: toAvailability(cp?.hasOffscreenCanvas),
      hasWasm: toAvailability(cp?.hasWasm),
      hardwareAcceleration: cp?.hardwareAcceleration ?? 'unknown',
      cpuCores: cp?.cpuCores !== undefined && cp.cpuCores > 0 ? cp.cpuCores : 'UNKNOWN',
      memoryBudgetMb: cp?.memoryBudgetMb !== undefined && cp.memoryBudgetMb > 0 ? cp.memoryBudgetMb : 'UNKNOWN',
      isThermalThrottled: cp?.isThermalThrottled !== undefined ? cp.isThermalThrottled : 'UNKNOWN',
      environment: env,
    };
  }

  /**
   * Appends an immutable snapshot to rolling history with deterministic eviction.
   */
  pushSnapshot(snapshot: QoSSnapshot): void {
    this._history.push(snapshot);
    while (this._history.length > this._maxHistorySize) {
      this._history.shift();
    }
  }

  /**
   * Clears historical snapshots.
   */
  reset(): void {
    this._history.length = 0;
  }
}
