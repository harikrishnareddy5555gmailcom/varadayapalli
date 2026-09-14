/**
 * Universal Media Engine (VME) - QoS Dimension Analyzer (V2.3)
 * Evaluates the 9 independent QoS dimensions deterministically:
 * STARTUP, BUFFERING, PLAYBACK_STABILITY, SEEKING, DELIVERY,
 * NETWORK, DECODER, RESOURCE, COMPLETION.
 * Pure platform-agnostic TypeScript.
 */

import type {
  DimensionEvaluation,
  DimensionThresholds,
  NormalizedDeliverySignals,
  NormalizedPlaybackSignals,
  NormalizedRuntimeSignals,
  QoSClassification,
  QoSConfidence,
  QoSDimension,
} from './qos-types.js';

export interface QoSAnalyzerOptions {
  readonly thresholds?: DimensionThresholds | undefined;
}

export class QoSAnalyzer {
  private readonly _thresholds: DimensionThresholds;

  constructor(options?: QoSAnalyzerOptions) {
    this._thresholds = options?.thresholds ?? {};
  }

  /**
   * Evaluates all 9 dimensions and returns an immutable record.
   */
  evaluateAll(
    playback: NormalizedPlaybackSignals,
    delivery: NormalizedDeliverySignals,
    runtime: NormalizedRuntimeSignals,
  ): Readonly<Record<QoSDimension, DimensionEvaluation>> {
    return {
      STARTUP: this.evaluateStartup(playback, delivery),
      BUFFERING: this.evaluateBuffering(playback, delivery),
      PLAYBACK_STABILITY: this.evaluatePlaybackStability(playback),
      SEEKING: this.evaluateSeeking(playback),
      DELIVERY: this.evaluateDelivery(delivery),
      NETWORK: this.evaluateNetwork(delivery),
      DECODER: this.evaluateDecoder(playback, runtime),
      RESOURCE: this.evaluateResource(runtime),
      COMPLETION: this.evaluateCompletion(playback),
    };
  }

  evaluateStartup(playback: NormalizedPlaybackSignals, delivery: NormalizedDeliverySignals): DimensionEvaluation {
    const reasons: string[] = [];
    const maxStartup = this._thresholds.maxStartupLatencyMs ?? 3000;

    const startupLatency = playback.firstPlayableLatencyMs > 0 ? playback.firstPlayableLatencyMs : playback.startupLatencyMs;

    if (startupLatency === 0 && playback.currentPositionSeconds === 0) {
      reasons.push('Startup measurement has not begun or source is loading');
      return {
        dimension: 'STARTUP',
        classification: 'UNKNOWN',
        score: 100,
        confidence: 'LOW',
        reasons,
        metrics: { startupLatencyMs: 0, startupWaitDurationMs: delivery.startupWaitDurationMs },
      };
    }

    let classification: QoSClassification = 'EXCELLENT';
    let score = 100;

    if (startupLatency <= 1000) {
      classification = 'EXCELLENT';
      score = 100;
      reasons.push(`Instant startup latency (${startupLatency}ms <= 1000ms)`);
    } else if (startupLatency <= maxStartup) {
      classification = 'GOOD';
      score = Math.round(100 - ((startupLatency - 1000) / (maxStartup - 1000)) * 20); // 80 - 100
      reasons.push(`Acceptable startup latency (${startupLatency}ms <= ${maxStartup}ms)`);
    } else if (startupLatency <= maxStartup * 2) {
      classification = 'DEGRADED';
      score = Math.round(80 - ((startupLatency - maxStartup) / maxStartup) * 30); // 50 - 80
      reasons.push(`Elevated startup latency (${startupLatency}ms > ${maxStartup}ms)`);
    } else {
      classification = 'POOR';
      score = Math.max(10, Math.round(50 - (startupLatency / (maxStartup * 4)) * 30));
      reasons.push(`Severe startup latency (${startupLatency}ms)`);
    }

    if (delivery.startupWaitDurationMs > 1000) {
      reasons.push(`Network buffer waiting contributed ${delivery.startupWaitDurationMs}ms to startup`);
    }

    return {
      dimension: 'STARTUP',
      classification,
      score,
      confidence: 'HIGH',
      reasons,
      metrics: {
        startupLatencyMs: startupLatency,
        firstPlayableLatencyMs: playback.firstPlayableLatencyMs,
        startupWaitDurationMs: delivery.startupWaitDurationMs,
      },
    };
  }

  evaluateBuffering(playback: NormalizedPlaybackSignals, delivery: NormalizedDeliverySignals): DimensionEvaluation {
    const reasons: string[] = [];
    let score = 100;
    let classification: QoSClassification = 'EXCELLENT';

    const bufferedAhead = playback.bufferedAheadSeconds;
    const bufferLow = delivery.bufferLowEvents;
    const bufferCritical = delivery.bufferCriticalEvents;
    const rebuffers = delivery.totalRebuffers;

    if (rebuffers > 0 || bufferCritical > 0) {
      const penalty = rebuffers * 25 + bufferCritical * 15;
      score = Math.max(10, 100 - penalty);
      if (score >= 80) classification = 'GOOD';
      else if (score >= 50) classification = 'DEGRADED';
      else classification = 'POOR';
      reasons.push(`Buffering experienced ${rebuffers} rebuffers and ${bufferCritical} critical low buffer events`);
    } else if (bufferLow > 0) {
      score = Math.max(65, 100 - bufferLow * 8);
      classification = score >= 80 ? 'GOOD' : 'DEGRADED';
      reasons.push(`Experienced ${bufferLow} low buffer events`);
    } else {
      reasons.push(`Healthy buffer ahead (${bufferedAhead.toFixed(1)}s)`);
    }

    return {
      dimension: 'BUFFERING',
      classification,
      score,
      confidence: 'HIGH',
      reasons,
      metrics: {
        bufferedAheadSeconds: bufferedAhead,
        bufferLowEvents: bufferLow,
        bufferCriticalEvents: bufferCritical,
        totalRebuffers: rebuffers,
      },
    };
  }

  evaluatePlaybackStability(playback: NormalizedPlaybackSignals): DimensionEvaluation {
    const reasons: string[] = [];
    const maxStallRatio = this._thresholds.maxStallRatio ?? 0.05;

    let score = 100;
    let classification: QoSClassification = 'EXCELLENT';

    if (playback.totalStallEvents === 0 && playback.stallRatio === 0) {
      reasons.push('Flawless continuous playback with 0 stall events');
    } else {
      const stallRatio = playback.stallRatio;
      if (stallRatio <= 0.01) {
        score = 90;
        classification = 'GOOD';
        reasons.push(`Minor transient stall (${(stallRatio * 100).toFixed(1)}% stall ratio)`);
      } else if (stallRatio <= maxStallRatio) {
        score = Math.round(85 - (stallRatio / maxStallRatio) * 25);
        classification = 'DEGRADED';
        reasons.push(`Stall ratio reached ${(stallRatio * 100).toFixed(1)}% (${playback.totalStallEvents} stalls)`);
      } else if (stallRatio <= 0.20) {
        score = Math.max(20, Math.round(60 - (stallRatio / 0.20) * 35));
        classification = 'POOR';
        reasons.push(`Severe playback instability: ${(stallRatio * 100).toFixed(1)}% stall ratio`);
      } else {
        score = 0;
        classification = 'FAILED';
        reasons.push(`Catastrophic stall duration: ${(stallRatio * 100).toFixed(1)}% stall ratio`);
      }
    }

    if (playback.maxContinuousStallMs > 5000) {
      reasons.push(`Max continuous stall duration was critical (${playback.maxContinuousStallMs}ms)`);
      score = Math.min(score, 30);
      if (classification !== 'FAILED') classification = 'POOR';
    }

    return {
      dimension: 'PLAYBACK_STABILITY',
      classification,
      score,
      confidence: 'HIGH',
      reasons,
      metrics: {
        totalStallEvents: playback.totalStallEvents,
        totalStallDurationMs: playback.totalStallDurationMs,
        maxContinuousStallMs: playback.maxContinuousStallMs,
        stallRatio: playback.stallRatio,
        rebufferFrequencyPerMinute: playback.rebufferFrequencyPerMinute,
      },
    };
  }

  evaluateSeeking(playback: NormalizedPlaybackSignals): DimensionEvaluation {
    const reasons: string[] = [];
    const maxSeekLatency = this._thresholds.maxAcceptableSeekLatencyMs ?? 1500;

    if (playback.totalSeeks === 0) {
      reasons.push('No seek operations requested');
      return {
        dimension: 'SEEKING',
        classification: 'EXCELLENT',
        score: 100,
        confidence: 'HIGH',
        reasons,
        metrics: { totalSeeks: 0, averageSeekLatencyMs: 0 },
      };
    }

    const avgLatency = playback.averageSeekLatencyMs;
    let score = 100;
    let classification: QoSClassification = 'EXCELLENT';

    if (avgLatency <= 400) {
      classification = 'EXCELLENT';
      score = 100;
      reasons.push(`Ultra-responsive seek latency (${avgLatency}ms) across ${playback.totalSeeks} seeks`);
    } else if (avgLatency <= maxSeekLatency) {
      classification = 'GOOD';
      score = Math.round(100 - ((avgLatency - 400) / (maxSeekLatency - 400)) * 20);
      reasons.push(`Good seek responsiveness (${avgLatency}ms) across ${playback.totalSeeks} seeks`);
    } else if (avgLatency <= maxSeekLatency * 2) {
      classification = 'DEGRADED';
      score = Math.round(80 - ((avgLatency - maxSeekLatency) / maxSeekLatency) * 30);
      reasons.push(`Elevated seek latency (${avgLatency}ms) across ${playback.totalSeeks} seeks`);
    } else {
      classification = 'POOR';
      score = Math.max(10, Math.round(50 - (avgLatency / (maxSeekLatency * 4)) * 30));
      reasons.push(`Sluggish seek performance (${avgLatency}ms average)`);
    }

    return {
      dimension: 'SEEKING',
      classification,
      score,
      confidence: 'HIGH',
      reasons,
      metrics: {
        totalSeeks: playback.totalSeeks,
        averageSeekLatencyMs: avgLatency,
      },
    };
  }

  evaluateDelivery(delivery: NormalizedDeliverySignals): DimensionEvaluation {
    const reasons: string[] = [];
    if (delivery.totalRequests === 0) {
      reasons.push('No network range requests recorded');
      return {
        dimension: 'DELIVERY',
        classification: 'EXCELLENT',
        score: 100,
        confidence: 'HIGH',
        reasons,
        metrics: { totalRequests: 0, failedRequests: 0, requestFailureRate: 0 },
      };
    }

    const failureRate = delivery.requestFailureRate;
    let score = 100;
    let classification: QoSClassification = 'EXCELLENT';

    if (failureRate === 0) {
      classification = 'EXCELLENT';
      score = 100;
      reasons.push(`100% successful delivery (${delivery.totalRequests} requests, ${delivery.totalBytesReceived} bytes)`);
    } else if (failureRate <= 0.05) {
      classification = 'GOOD';
      score = Math.round(100 - failureRate * 300);
      reasons.push(`Low request failure rate: ${(failureRate * 100).toFixed(1)}%`);
    } else if (failureRate <= 0.15) {
      classification = 'DEGRADED';
      score = Math.round(85 - (failureRate - 0.05) * 300);
      reasons.push(`Elevated request failure rate: ${(failureRate * 100).toFixed(1)}% (${delivery.failedRequests} failed)`);
    } else {
      classification = 'POOR';
      score = Math.max(10, Math.round(55 - failureRate * 50));
      reasons.push(`High delivery failure rate: ${(failureRate * 100).toFixed(1)}%`);
    }

    if (delivery.recoveryCount > 0) {
      reasons.push(`Delivery recovery triggered ${delivery.recoveryCount} times`);
    }

    return {
      dimension: 'DELIVERY',
      classification,
      score,
      confidence: 'HIGH',
      reasons,
      metrics: {
        totalRequests: delivery.totalRequests,
        failedRequests: delivery.failedRequests,
        requestFailureRate: failureRate,
        recoveryCount: delivery.recoveryCount,
        averageRequestDurationMs: delivery.averageRequestDurationMs,
      },
    };
  }

  evaluateNetwork(delivery: NormalizedDeliverySignals): DimensionEvaluation {
    const reasons: string[] = [];

    if (!delivery.isOnline) {
      reasons.push('Host network connection is currently offline');
      return {
        dimension: 'NETWORK',
        classification: 'FAILED',
        score: 0,
        confidence: 'HIGH',
        reasons,
        metrics: { isOnline: false, estimatedThroughputBps: 0 },
      };
    }

    const throughput = delivery.estimatedThroughputBps;
    const confidenceScore = delivery.throughputConfidence;
    let score = 100;
    let classification: QoSClassification = 'EXCELLENT';
    let confidence: QoSConfidence = 'HIGH';

    if (confidenceScore < 0.2 && throughput === 0) {
      reasons.push('Insufficient throughput samples for reliable bandwidth estimation');
      return {
        dimension: 'NETWORK',
        classification: 'UNKNOWN',
        score: 100,
        confidence: 'LOW',
        reasons,
        metrics: { estimatedThroughputBps: 0, throughputConfidence: confidenceScore },
      };
    }

    if (confidenceScore < 0.5) {
      confidence = 'MEDIUM';
    }

    if (throughput >= 10_000_000) {
      // >= 10 Mbps
      classification = 'EXCELLENT';
      score = 100;
      reasons.push(`High throughput: ${(throughput / 1_000_000).toFixed(1)} Mbps (${delivery.networkType})`);
    } else if (throughput >= 3_000_000) {
      // 3 - 10 Mbps
      classification = 'GOOD';
      score = 85;
      reasons.push(`Adequate throughput: ${(throughput / 1_000_000).toFixed(1)} Mbps (${delivery.networkType})`);
    } else if (throughput >= 800_000) {
      // 800 Kbps - 3 Mbps
      classification = 'DEGRADED';
      score = 65;
      reasons.push(`Constrained throughput: ${(throughput / 1_000).toFixed(0)} Kbps (${delivery.networkType})`);
    } else {
      // < 800 Kbps
      classification = 'POOR';
      score = 40;
      reasons.push(`Low bandwidth: ${(throughput / 1_000).toFixed(0)} Kbps`);
    }

    return {
      dimension: 'NETWORK',
      classification,
      score,
      confidence,
      reasons,
      metrics: {
        estimatedThroughputBps: throughput,
        throughputConfidence: confidenceScore,
        networkType: delivery.networkType,
        isOnline: delivery.isOnline,
      },
    };
  }

  evaluateDecoder(playback: NormalizedPlaybackSignals, runtime: NormalizedRuntimeSignals): DimensionEvaluation {
    const reasons: string[] = [];
    const maxDropRatio = this._thresholds.maxDroppedFrameRatio ?? 0.08;

    const totalFrames = playback.presentedFrames + playback.renderDroppedFrames;
    if (totalFrames === 0) {
      reasons.push('No rendered or presented frames recorded');
      return {
        dimension: 'DECODER',
        classification: 'EXCELLENT',
        score: 100,
        confidence: 'HIGH',
        reasons,
        metrics: { presentedFrames: 0, renderDroppedFrames: 0, droppedFrameRatio: 0 },
      };
    }

    const dropRatio = playback.droppedFrameRatio;
    let score = 100;
    let classification: QoSClassification = 'EXCELLENT';

    if (dropRatio <= 0.01) {
      classification = 'EXCELLENT';
      score = 100;
      reasons.push(`Seamless rendering: ${(dropRatio * 100).toFixed(2)}% dropped frame ratio (${playback.presentedFrames} frames presented)`);
    } else if (dropRatio <= maxDropRatio) {
      classification = 'GOOD';
      score = Math.round(100 - (dropRatio / maxDropRatio) * 20);
      reasons.push(`Tolerable frame drops: ${(dropRatio * 100).toFixed(1)}% (${playback.renderDroppedFrames} drops)`);
    } else if (dropRatio <= 0.25) {
      classification = 'DEGRADED';
      score = Math.round(80 - ((dropRatio - maxDropRatio) / (0.25 - maxDropRatio)) * 30);
      reasons.push(`Elevated frame drop ratio: ${(dropRatio * 100).toFixed(1)}%`);
    } else {
      classification = 'POOR';
      score = Math.max(10, Math.round(50 - (dropRatio / 0.5) * 30));
      reasons.push(`Severe video stutter / drop ratio: ${(dropRatio * 100).toFixed(1)}%`);
    }

    if (runtime.environment === 'CI_TEST') {
      reasons.push('Host environment is CI/test headless; frame drops may reflect virtual compositor scheduling rather than decoder defect');
    }

    return {
      dimension: 'DECODER',
      classification,
      score,
      confidence: 'HIGH',
      reasons,
      metrics: {
        presentedFrames: playback.presentedFrames,
        renderDroppedFrames: playback.renderDroppedFrames,
        droppedFrameRatio: dropRatio,
      },
    };
  }

  evaluateResource(runtime: NormalizedRuntimeSignals): DimensionEvaluation {
    const reasons: string[] = [];
    let score = 100;
    let classification: QoSClassification = 'EXCELLENT';

    if (runtime.hardwareAcceleration === 'full') {
      reasons.push('Full hardware acceleration active');
    } else if (runtime.hardwareAcceleration === 'partial') {
      score = 85;
      classification = 'GOOD';
      reasons.push('Partial hardware acceleration available');
    } else if (runtime.hardwareAcceleration === 'none') {
      score = 70;
      classification = 'GOOD';
      reasons.push('Running on software decoding without hardware acceleration');
    } else {
      reasons.push('Hardware acceleration status unknown');
    }

    if (runtime.isThermalThrottled === true) {
      score = Math.min(score, 50);
      classification = 'DEGRADED';
      reasons.push('Device reported thermal throttling');
    }

    if (typeof runtime.cpuCores === 'number' && runtime.cpuCores <= 2) {
      score = Math.min(score, 80);
      if (classification === 'EXCELLENT') classification = 'GOOD';
      reasons.push(`Low CPU core count: ${runtime.cpuCores} cores`);
    }

    return {
      dimension: 'RESOURCE',
      classification,
      score,
      confidence: 'HIGH',
      reasons,
      metrics: {
        hardwareAcceleration: runtime.hardwareAcceleration,
        hasWebCodecs: runtime.hasWebCodecs,
        hasWebWorkers: runtime.hasWebWorkers,
        cpuCores: runtime.cpuCores,
        memoryBudgetMb: runtime.memoryBudgetMb,
        isThermalThrottled: runtime.isThermalThrottled,
      },
    };
  }

  evaluateCompletion(playback: NormalizedPlaybackSignals): DimensionEvaluation {
    const reasons: string[] = [];

    if (playback.errorCount > 0) {
      reasons.push(`Playback encountered ${playback.errorCount} unhandled error(s): ${playback.lastError ?? 'Unknown error'}`);
      return {
        dimension: 'COMPLETION',
        classification: 'FAILED',
        score: 0,
        confidence: 'HIGH',
        reasons,
        metrics: { errorCount: playback.errorCount, lastError: playback.lastError },
      };
    }

    if (playback.hasEndedNormally) {
      reasons.push(`Session completed normally at ${playback.currentPositionSeconds.toFixed(1)}s / ${playback.totalDurationSeconds.toFixed(1)}s`);
      return {
        dimension: 'COMPLETION',
        classification: 'EXCELLENT',
        score: 100,
        confidence: 'HIGH',
        reasons,
        metrics: { hasEndedNormally: true, currentPositionSeconds: playback.currentPositionSeconds },
      };
    }

    reasons.push('Playback in progress or active');
    return {
      dimension: 'COMPLETION',
      classification: 'GOOD',
      score: 95,
      confidence: 'HIGH',
      reasons,
      metrics: { hasEndedNormally: false, currentPositionSeconds: playback.currentPositionSeconds },
    };
  }
}
