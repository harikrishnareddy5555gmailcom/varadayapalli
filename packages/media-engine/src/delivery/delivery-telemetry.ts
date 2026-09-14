/**
 * Universal Media Engine (VME) - Delivery Telemetry (V2.2)
 * Auditable delivery metrics and observation history.
 */

export interface DeliveryTelemetrySnapshot {
  readonly totalBytesRequested: number;
  readonly totalBytesReceived: number;
  readonly totalRequests: number;
  readonly failedRequests: number;
  readonly averageRequestDurationMs: number;
  readonly currentEstimatedBps: number;
  readonly bufferLowEvents: number;
  readonly bufferCriticalEvents: number;
  readonly startupWaitDurationMs: number;
  readonly totalRebuffers: number;
  readonly recoveryCount: number;
  readonly lastDeliveryError?: string | undefined;
}

export class DeliveryTelemetryCollector {
  private _totalBytesRequested = 0;
  private _totalBytesReceived = 0;
  private _totalRequests = 0;
  private _failedRequests = 0;
  private _totalRequestDurationMs = 0;
  private _bufferLowEvents = 0;
  private _bufferCriticalEvents = 0;
  private _startupWaitDurationMs = 0;
  private _totalRebuffers = 0;
  private _recoveryCount = 0;
  private _lastDeliveryError: string | undefined = undefined;

  recordRequestStart(expectedBytes?: number): void {
    this._totalRequests++;
    if (expectedBytes && expectedBytes > 0) {
      this._totalBytesRequested += expectedBytes;
    }
  }

  recordRequestSuccess(receivedBytes: number, durationMs: number): void {
    this._totalBytesReceived += receivedBytes;
    this._totalRequestDurationMs += Math.max(0, durationMs);
  }

  recordRequestFailure(errorMsg: string, durationMs: number): void {
    this._failedRequests++;
    this._totalRequestDurationMs += Math.max(0, durationMs);
    this._lastDeliveryError = errorMsg;
  }

  recordBufferLow(): void {
    this._bufferLowEvents++;
  }

  recordBufferCritical(): void {
    this._bufferCriticalEvents++;
  }

  recordStartupWaitDuration(durationMs: number): void {
    this._startupWaitDurationMs += Math.max(0, durationMs);
  }

  recordRebuffer(): void {
    this._totalRebuffers++;
  }

  recordRecovery(): void {
    this._recoveryCount++;
  }

  getSnapshot(currentEstimatedBps = 0): DeliveryTelemetrySnapshot {
    const avgDuration =
      this._totalRequests > 0
        ? Math.round(this._totalRequestDurationMs / this._totalRequests)
        : 0;

    return {
      totalBytesRequested: this._totalBytesRequested,
      totalBytesReceived: this._totalBytesReceived,
      totalRequests: this._totalRequests,
      failedRequests: this._failedRequests,
      averageRequestDurationMs: avgDuration,
      currentEstimatedBps,
      bufferLowEvents: this._bufferLowEvents,
      bufferCriticalEvents: this._bufferCriticalEvents,
      startupWaitDurationMs: this._startupWaitDurationMs,
      totalRebuffers: this._totalRebuffers,
      recoveryCount: this._recoveryCount,
      lastDeliveryError: this._lastDeliveryError,
    };
  }

  reset(): void {
    this._totalBytesRequested = 0;
    this._totalBytesReceived = 0;
    this._totalRequests = 0;
    this._failedRequests = 0;
    this._totalRequestDurationMs = 0;
    this._bufferLowEvents = 0;
    this._bufferCriticalEvents = 0;
    this._startupWaitDurationMs = 0;
    this._totalRebuffers = 0;
    this._recoveryCount = 0;
    this._lastDeliveryError = undefined;
  }
}
