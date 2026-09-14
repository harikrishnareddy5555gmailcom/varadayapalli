/**
 * Universal Media Engine (VME) - QoS Root-Cause Diagnostics & Recommendation Engine (V2.3)
 * Correlates multi-source evidence, separates host/environment degradation,
 * calculates diagnostic confidence, and produces declarative actionable recommendations.
 * Pure platform-agnostic TypeScript.
 */

import type {
  DimensionEvaluation,
  NormalizedDeliverySignals,
  NormalizedPlaybackSignals,
  NormalizedRuntimeSignals,
  QoSConfidence,
  QoSDiagnostic,
  QoSDimension,
  QoSRecommendation,
  QoSRootCause,
} from './qos-types.js';

export class QoSDiagnosticsEngine {
  /**
   * Evaluates all signals and returns structured diagnostics, primary root cause, and recommendations.
   */
  diagnose(
    _dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>,
    playback: NormalizedPlaybackSignals,
    delivery: NormalizedDeliverySignals,
    runtime: NormalizedRuntimeSignals,
    isCiEnvironment = false,
  ): {
    diagnostics: readonly QoSDiagnostic[];
    primaryRootCause: QoSRootCause;
    rootCauseConfidence: QoSConfidence;
    activeRecommendations: readonly QoSRecommendation[];
    isEnvironmentDegraded: boolean;
  } {
    const diagnostics: QoSDiagnostic[] = [];
    const recommendationsSet = new Set<QoSRecommendation>();
    let isEnvironmentDegraded = false;

    // 1. Check Environmental Attributions First (GPU compositor, background tab, CI environment)
    if (playback.faultAttribution === 'BACKGROUND_TAB') {
      isEnvironmentDegraded = true;
      diagnostics.push({
        id: `diag-env-bg-${Date.now()}`,
        category: 'PLAYBACK_STABILITY',
        severity: 'INFO',
        message: 'Playback stall occurred while tab was in background; browser suspended rendering timers',
        rootCause: 'ENVIRONMENT_LIMITATION',
        confidence: 'HIGH',
        recommendation: 'CHECK_ENVIRONMENT',
        evidence: { faultAttribution: 'BACKGROUND_TAB', currentPosition: playback.currentPositionSeconds },
        timestamp: Date.now(),
      });
      recommendationsSet.add('CHECK_ENVIRONMENT');
    } else if (playback.faultAttribution === 'GPU_COMPOSITOR') {
      isEnvironmentDegraded = true;
      diagnostics.push({
        id: `diag-env-gpu-${Date.now()}`,
        category: 'DECODER',
        severity: 'INFO',
        message: 'Frame drops/delays attributed to host GPU compositor throttling rather than media defect',
        rootCause: 'ENVIRONMENT_LIMITATION',
        confidence: 'HIGH',
        recommendation: 'CHECK_ENVIRONMENT',
        evidence: { faultAttribution: 'GPU_COMPOSITOR', renderDroppedFrames: playback.renderDroppedFrames },
        timestamp: Date.now(),
      });
      recommendationsSet.add('CHECK_ENVIRONMENT');
    } else if (isCiEnvironment || runtime.environment === 'CI_TEST') {
      if (playback.renderDroppedFrames > 0 && playback.presentedFrames > 0 && playback.droppedFrameRatio > 0.05) {
        isEnvironmentDegraded = true;
        diagnostics.push({
          id: `diag-env-ci-${Date.now()}`,
          category: 'DECODER',
          severity: 'INFO',
          message: 'Headless/CI virtual display detected; frame timing reflects test runner scheduling',
          rootCause: 'ENVIRONMENT_LIMITATION',
          confidence: 'HIGH',
          recommendation: 'NO_ACTION',
          evidence: { environment: runtime.environment, droppedFrameRatio: playback.droppedFrameRatio },
          timestamp: Date.now(),
        });
      }
    }

    // 2. Check Fatal Playback / Source Errors
    if (playback.errorCount > 0) {
      diagnostics.push({
        id: `diag-err-fatal-${Date.now()}`,
        category: 'COMPLETION',
        severity: 'CRITICAL',
        message: `Playback terminated due to unhandled error: ${playback.lastError ?? 'Unknown error'}`,
        rootCause: 'SOURCE_FAILURE',
        confidence: 'HIGH',
        recommendation: 'USE_COMPATIBLE_DECODER',
        evidence: { errorCount: playback.errorCount, lastError: playback.lastError },
        timestamp: Date.now(),
      });
      recommendationsSet.add('USE_COMPATIBLE_DECODER');
    }

    // 3. Check Network & Delivery Failures
    if (!delivery.isOnline) {
      diagnostics.push({
        id: `diag-net-offline-${Date.now()}`,
        category: 'NETWORK',
        severity: 'CRITICAL',
        message: 'Host device is offline; network requests cannot complete',
        rootCause: 'NETWORK_LIMITATION',
        confidence: 'HIGH',
        recommendation: 'CHECK_NETWORK',
        evidence: { isOnline: false },
        timestamp: Date.now(),
      });
      recommendationsSet.add('CHECK_NETWORK');
    } else if (delivery.requestFailureRate > 0.15) {
      diagnostics.push({
        id: `diag-del-fail-${Date.now()}`,
        category: 'DELIVERY',
        severity: 'ERROR',
        message: `High network request failure rate (${(delivery.requestFailureRate * 100).toFixed(1)}%)`,
        rootCause: 'DELIVERY_FAILURE',
        confidence: 'HIGH',
        recommendation: 'RETRY_DELIVERY',
        evidence: {
          totalRequests: delivery.totalRequests,
          failedRequests: delivery.failedRequests,
          lastDeliveryError: delivery.lastDeliveryError,
        },
        timestamp: Date.now(),
      });
      recommendationsSet.add('RETRY_DELIVERY');
    } else if (delivery.estimatedThroughputBps > 0 && delivery.estimatedThroughputBps < 800_000 && delivery.throughputConfidence >= 0.3) {
      diagnostics.push({
        id: `diag-net-bandwidth-${Date.now()}`,
        category: 'NETWORK',
        severity: 'WARNING',
        message: `Constrained bandwidth measured (${Math.round(delivery.estimatedThroughputBps / 1000)} Kbps)`,
        rootCause: 'NETWORK_LIMITATION',
        confidence: delivery.throughputConfidence >= 0.7 ? 'HIGH' : 'MEDIUM',
        recommendation: 'CHECK_NETWORK',
        evidence: {
          estimatedThroughputBps: delivery.estimatedThroughputBps,
          throughputConfidence: delivery.throughputConfidence,
        },
        timestamp: Date.now(),
      });
      recommendationsSet.add('CHECK_NETWORK');
    }

    // 4. Check Buffer Starvation & Stalls
    if (delivery.totalRebuffers > 0 || delivery.bufferCriticalEvents > 0) {
      const isDueToNetwork = delivery.estimatedThroughputBps < 1_500_000 || delivery.requestFailureRate > 0.05;
      diagnostics.push({
        id: `diag-buf-starve-${Date.now()}`,
        category: 'BUFFERING',
        severity: 'ERROR',
        message: `Playback interrupted by buffer starvation (${delivery.totalRebuffers} rebuffers)`,
        rootCause: isDueToNetwork ? 'NETWORK_LIMITATION' : 'BUFFER_STARVATION',
        confidence: 'HIGH',
        recommendation: 'WAIT_FOR_BUFFER',
        evidence: {
          totalRebuffers: delivery.totalRebuffers,
          bufferCriticalEvents: delivery.bufferCriticalEvents,
          bufferedAhead: playback.bufferedAheadSeconds,
        },
        timestamp: Date.now(),
      });
      recommendationsSet.add('WAIT_FOR_BUFFER');
    } else if (playback.totalStallEvents > 0 && !isEnvironmentDegraded) {
      diagnostics.push({
        id: `diag-stall-media-${Date.now()}`,
        category: 'PLAYBACK_STABILITY',
        severity: 'WARNING',
        message: `Playback experienced ${playback.totalStallEvents} stall event(s) totaling ${playback.totalStallDurationMs}ms`,
        rootCause: 'PLAYBACK_STALL',
        confidence: 'MEDIUM',
        recommendation: 'WAIT_FOR_BUFFER',
        evidence: {
          totalStallEvents: playback.totalStallEvents,
          totalStallDurationMs: playback.totalStallDurationMs,
          stallRatio: playback.stallRatio,
        },
        timestamp: Date.now(),
      });
      recommendationsSet.add('WAIT_FOR_BUFFER');
    }

    // 5. Check Decoder Limitations
    if (!isEnvironmentDegraded && playback.droppedFrameRatio > 0.15 && playback.presentedFrames > 30) {
      diagnostics.push({
        id: `diag-dec-drops-${Date.now()}`,
        category: 'DECODER',
        severity: 'WARNING',
        message: `Excessive frame drops (${(playback.droppedFrameRatio * 100).toFixed(1)}% dropped)`,
        rootCause: 'DECODER_LIMITATION',
        confidence: 'HIGH',
        recommendation: 'USE_COMPATIBLE_DECODER',
        evidence: {
          presentedFrames: playback.presentedFrames,
          renderDroppedFrames: playback.renderDroppedFrames,
          droppedFrameRatio: playback.droppedFrameRatio,
        },
        timestamp: Date.now(),
      });
      recommendationsSet.add('USE_COMPATIBLE_DECODER');
    }

    // 6. Check Resource Pressure
    if (runtime.isThermalThrottled === true) {
      diagnostics.push({
        id: `diag-res-thermal-${Date.now()}`,
        category: 'RESOURCE',
        severity: 'WARNING',
        message: 'Host device is actively thermal throttled; performance may degrade',
        rootCause: 'RESOURCE_PRESSURE',
        confidence: 'HIGH',
        recommendation: 'REDUCE_CONCURRENCY',
        evidence: { isThermalThrottled: true },
        timestamp: Date.now(),
      });
      recommendationsSet.add('REDUCE_CONCURRENCY');
    }

    // 7. Determine Primary Root Cause & Confidence
    let primaryRootCause: QoSRootCause = 'UNKNOWN';
    let rootCauseConfidence: QoSConfidence = 'UNKNOWN';

    if (diagnostics.length > 0) {
      // Pick highest severity diagnostic
      const priorityOrder: Record<string, number> = {
        CRITICAL: 4,
        ERROR: 3,
        WARNING: 2,
        INFO: 1,
      };
      const sorted = [...diagnostics].sort((a, b) => (priorityOrder[b.severity] || 0) - (priorityOrder[a.severity] || 0));
      const top = sorted[0]!;
      primaryRootCause = top.rootCause;
      rootCauseConfidence = top.confidence;
    } else {
      primaryRootCause = 'UNKNOWN';
      rootCauseConfidence = 'HIGH'; // Confident that no defect occurred
      recommendationsSet.add('NO_ACTION');
    }

    if (recommendationsSet.size === 0) {
      recommendationsSet.add('NO_ACTION');
    }

    return {
      diagnostics,
      primaryRootCause,
      rootCauseConfidence,
      activeRecommendations: Array.from(recommendationsSet),
      isEnvironmentDegraded,
    };
  }
}
