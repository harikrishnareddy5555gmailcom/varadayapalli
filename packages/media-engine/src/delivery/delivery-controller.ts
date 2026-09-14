/**
 * Universal Media Engine (VME) - DeliveryController (V2.2)
 * Framework-independent delivery layer coordinating buffer policy, throughput estimation,
 * network observation, bounded retry, and delivery telemetry.
 */

import { BufferPolicy, type BufferTargetsConfig, type BufferEvaluationContext, type BufferEvaluationResult } from './buffer-policy.js';
import { ThroughputEstimator, type ThroughputEstimatorConfig } from './throughput-estimator.js';
import { NetworkConditionObserver, type NetworkConditionSnapshot } from './network-observer.js';
import { DeliveryTelemetryCollector, type DeliveryTelemetrySnapshot } from './delivery-telemetry.js';
import { DeliveryRetryPolicy, type DeliveryRetryConfig } from './retry-policy.js';
import { DeliveryEventEmitter, type DeliveryEventListener, type DeliveryEventSubscription, type DeliveryEventType } from './delivery-events.js';
import type { DeliveryRequest, DeliveryResponse, DeliverySourceAdapter } from './ports/delivery-source.port.js';
import { VmeError } from '../errors.js';

export interface DeliveryControllerOptions {
  readonly bufferConfig?: BufferTargetsConfig | undefined;
  readonly throughputConfig?: ThroughputEstimatorConfig | undefined;
  readonly retryConfig?: DeliveryRetryConfig | undefined;
  readonly sourceAdapter?: DeliverySourceAdapter | undefined;
}

export class DeliveryController {
  private readonly _bufferPolicy: BufferPolicy;
  private readonly _throughputEstimator: ThroughputEstimator;
  private readonly _networkObserver: NetworkConditionObserver;
  private readonly _telemetry: DeliveryTelemetryCollector;
  private readonly _retryPolicy: DeliveryRetryPolicy;
  private readonly _events = new DeliveryEventEmitter();
  private readonly _sourceAdapter: DeliverySourceAdapter | undefined;
  private _isDisposed = false;

  constructor(options?: DeliveryControllerOptions) {
    this._bufferPolicy = new BufferPolicy(options?.bufferConfig);
    this._throughputEstimator = new ThroughputEstimator(options?.throughputConfig);
    this._networkObserver = new NetworkConditionObserver();
    this._telemetry = new DeliveryTelemetryCollector();
    this._retryPolicy = new DeliveryRetryPolicy(options?.retryConfig);
    this._sourceAdapter = options?.sourceAdapter;

    this._networkObserver.onNetworkChange((snapshot) => {
      this._events.emit('networkchange', snapshot);
    });
  }

  static create(options?: DeliveryControllerOptions): DeliveryController {
    return new DeliveryController(options);
  }

  get bufferPolicy(): BufferPolicy {
    return this._bufferPolicy;
  }

  get throughputEstimator(): ThroughputEstimator {
    return this._throughputEstimator;
  }

  get networkObserver(): NetworkConditionObserver {
    return this._networkObserver;
  }

  on<T extends DeliveryEventType>(type: T, listener: DeliveryEventListener<T>): DeliveryEventSubscription {
    return this._events.on(type, listener);
  }

  evaluateBuffer(context: BufferEvaluationContext): BufferEvaluationResult {
    this.throwIfDisposed();

    const result = this._bufferPolicy.evaluate({
      ...context,
      estimatedThroughputBps: context.estimatedThroughputBps ?? this._throughputEstimator.getEstimatedBps(),
      isOnline: context.isOnline ?? this._networkObserver.getSnapshot().isOnline,
    });

    if (result.isBufferCritical) {
      this._telemetry.recordBufferCritical();
      this._events.emit('buffercritical', {
        bufferedAheadSeconds: result.bufferedAheadSeconds,
        criticalThresholdSeconds: this._bufferPolicy.criticalThresholdSeconds,
        timestamp: Date.now(),
      });
    } else if (result.isBufferLow) {
      this._telemetry.recordBufferLow();
      this._events.emit('bufferlow', {
        bufferedAheadSeconds: result.bufferedAheadSeconds,
        minBufferSeconds: this._bufferPolicy.minBufferSeconds,
        timestamp: Date.now(),
      });
    }

    return result;
  }

  recordTransferSample(bytes: number, durationMs: number): void {
    this.throwIfDisposed();

    const accepted = this._throughputEstimator.addSample(bytes, durationMs);
    if (accepted) {
      this._events.emit('throughputupdate', {
        estimatedBps: this._throughputEstimator.getEstimatedBps(),
        confidence: this._throughputEstimator.getConfidence(),
        sampleCount: this._throughputEstimator.getSampleCount(),
        timestamp: Date.now(),
      });
    }
  }

  async requestRange(request: DeliveryRequest): Promise<DeliveryResponse> {
    this.throwIfDisposed();

    if (!this._sourceAdapter) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_NO_DELIVERY_ADAPTER',
        message: 'No delivery source adapter configured for range requests',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const expectedBytes =
      request.startByte !== undefined && request.endByte !== undefined
        ? request.endByte - request.startByte + 1
        : undefined;

    this._telemetry.recordRequestStart(expectedBytes);

    const startTime = Date.now();

    try {
      const response = await this._retryPolicy.executeWithRetry(async () => {
        return await this._sourceAdapter!.requestRange(request);
      }, request.signal);

      const durationMs = Math.max(1, Date.now() - startTime);
      this._telemetry.recordRequestSuccess(response.bytes.byteLength, durationMs);
      this.recordTransferSample(response.bytes.byteLength, durationMs);

      this._events.emit('deliverysuccess', {
        uri: request.uri,
        receivedBytes: response.bytes.byteLength,
        durationMs,
        timestamp: Date.now(),
      });

      return response;
    } catch (err) {
      const durationMs = Math.max(1, Date.now() - startTime);
      const errMsg = err instanceof Error ? err.message : String(err);
      this._telemetry.recordRequestFailure(errMsg, durationMs);

      this._events.emit('deliveryfailure', {
        uri: request.uri,
        error: errMsg,
        durationMs,
        isRetryable: err instanceof VmeError ? err.isRetryable : false,
        timestamp: Date.now(),
      });

      throw err;
    }
  }

  getTelemetry(): DeliveryTelemetrySnapshot {
    return this._telemetry.getSnapshot(this._throughputEstimator.getEstimatedBps());
  }

  getNetworkSnapshot(): NetworkConditionSnapshot {
    return this._networkObserver.getSnapshot(
      this._throughputEstimator.getEstimatedBps(),
      this._throughputEstimator.getConfidence(),
    );
  }

  private throwIfDisposed(): void {
    if (this._isDisposed) {
      throw new VmeError({
        category: 'NETWORK',
        code: 'ERR_DELIVERY_DISPOSED',
        message: 'DeliveryController has been disposed',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  async dispose(): Promise<void> {
    if (this._isDisposed) {
      return;
    }
    this._isDisposed = true;

    if (this._sourceAdapter) {
      await this._sourceAdapter.dispose();
    }

    this._retryPolicy.dispose();
    this._networkObserver.dispose();
    this._events.dispose();
    this._throughputEstimator.reset();
    this._telemetry.reset();
  }
}
