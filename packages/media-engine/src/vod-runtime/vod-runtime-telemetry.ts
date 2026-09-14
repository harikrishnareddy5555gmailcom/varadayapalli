/**
 * Universal Media Engine (VME) - VOD Runtime Telemetry (V3.1)
 * Bounded telemetry collector for segment requests, latencies, cache metrics, and error accounting.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { RuntimeTelemetrySnapshot } from './vod-runtime-types.js';

export class VodRuntimeTelemetry {
  private _requestedSegments = 0;
  private _successfulSegments = 0;
  private _failedSegments = 0;
  private _cacheHits = 0;
  private _cacheMisses = 0;
  private _bytesDelivered = 0;
  private _totalRequestDurationMs = 0;
  private _retryCount = 0;
  private _cancellationCount = 0;
  private _bufferLowCount = 0;
  private _bufferCriticalCount = 0;
  private _seekCount = 0;
  private _totalSeekLatencyMs = 0;
  private _prefetchCount = 0;
  private _integrityFailures = 0;
  private _currentRepresentationId?: string | undefined;
  private _estimatedThroughputBps?: number | undefined;
  private _cacheItemCount = 0;
  private _cacheBytesUsed = 0;

  recordSegmentRequest(): void {
    this._requestedSegments++;
  }

  recordSegmentSuccess(byteLength: number, durationMs: number, fromCache: boolean): void {
    this._successfulSegments++;
    this._bytesDelivered += byteLength;
    this._totalRequestDurationMs += Math.max(0, durationMs);
    if (fromCache) {
      this._cacheHits++;
    } else {
      this._cacheMisses++;
    }
  }

  recordSegmentFailure(): void {
    this._failedSegments++;
  }

  recordRetry(): void {
    this._retryCount++;
  }

  recordCancellation(): void {
    this._cancellationCount++;
  }

  recordBufferLow(): void {
    this._bufferLowCount++;
  }

  recordBufferCritical(): void {
    this._bufferCriticalCount++;
  }

  recordSeek(latencyMs: number): void {
    this._seekCount++;
    this._totalSeekLatencyMs += Math.max(0, latencyMs);
  }

  recordPrefetch(): void {
    this._prefetchCount++;
  }

  recordIntegrityFailure(): void {
    this._integrityFailures++;
  }

  setCurrentRepresentationId(representationId: string): void {
    this._currentRepresentationId = representationId;
  }

  setEstimatedThroughputBps(bps: number | undefined): void {
    this._estimatedThroughputBps = bps;
  }

  updateCacheState(itemCount: number, bytesUsed: number): void {
    this._cacheItemCount = itemCount;
    this._cacheBytesUsed = bytesUsed;
  }

  getSnapshot(): RuntimeTelemetrySnapshot {
    const avgDuration =
      this._successfulSegments > 0
        ? this._totalRequestDurationMs / this._successfulSegments
        : 0;
    const avgSeekLatency =
      this._seekCount > 0 ? this._totalSeekLatencyMs / this._seekCount : 0;

    return Object.freeze({
      requestedSegments: this._requestedSegments,
      successfulSegments: this._successfulSegments,
      failedSegments: this._failedSegments,
      cacheHits: this._cacheHits,
      cacheMisses: this._cacheMisses,
      bytesDelivered: this._bytesDelivered,
      totalRequestDurationMs: this._totalRequestDurationMs,
      averageRequestDurationMs: Number(avgDuration.toFixed(2)),
      retryCount: this._retryCount,
      cancellationCount: this._cancellationCount,
      bufferLowCount: this._bufferLowCount,
      bufferCriticalCount: this._bufferCriticalCount,
      seekCount: this._seekCount,
      averageSeekLatencyMs: Number(avgSeekLatency.toFixed(2)),
      prefetchCount: this._prefetchCount,
      integrityFailures: this._integrityFailures,
      currentRepresentationId: this._currentRepresentationId,
      estimatedThroughputBps: this._estimatedThroughputBps,
      cacheItemCount: this._cacheItemCount,
      cacheBytesUsed: this._cacheBytesUsed,
      timestamp: Date.now(),
    });
  }

  reset(): void {
    this._requestedSegments = 0;
    this._successfulSegments = 0;
    this._failedSegments = 0;
    this._cacheHits = 0;
    this._cacheMisses = 0;
    this._bytesDelivered = 0;
    this._totalRequestDurationMs = 0;
    this._retryCount = 0;
    this._cancellationCount = 0;
    this._bufferLowCount = 0;
    this._bufferCriticalCount = 0;
    this._seekCount = 0;
    this._totalSeekLatencyMs = 0;
    this._prefetchCount = 0;
    this._integrityFailures = 0;
    this._currentRepresentationId = undefined;
    this._estimatedThroughputBps = undefined;
    this._cacheItemCount = 0;
    this._cacheBytesUsed = 0;
  }
}
