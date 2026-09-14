/**
 * Universal Media Engine (VME) - Adaptive VOD Session Telemetry (V3.2 Stage 3)
 * Bounded, immutable telemetry collector recording orchestration and session metrics.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { AdaptiveVodState } from './adaptive-vod-types.js';
import type { AdaptiveVodTelemetrySnapshot } from './adaptive-vod-types.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';

// ============================================================================
// 1. TELEMETRY EVENT UNION
// ============================================================================

export type TelemetryErrorCategory =
  | 'INITIALIZATION'
  | 'DELIVERY'
  | 'SWITCH'
  | 'SEEK'
  | 'REBUFFER'
  | 'RUNTIME';

export interface SessionStartedTelemetryEvent {
  readonly type: 'SESSION_STARTED';
  readonly sessionId: string;
  readonly assetId: MediaAssetId;
  readonly timestamp: number;
}

export interface StateChangedTelemetryEvent {
  readonly type: 'STATE_CHANGED';
  readonly from: AdaptiveVodState;
  readonly to: AdaptiveVodState;
  readonly generation: number;
  readonly reason: string;
  readonly timestamp: number;
}

export interface StartupStartedTelemetryEvent {
  readonly type: 'STARTUP_STARTED';
  readonly generation: number;
  readonly timestamp: number;
}

export interface StartupCompletedTelemetryEvent {
  readonly type: 'STARTUP_COMPLETED';
  readonly durationMs: number;
  readonly representationId: RepresentationId;
  readonly generation: number;
  readonly timestamp: number;
}

export interface StartupFailedTelemetryEvent {
  readonly type: 'STARTUP_FAILED';
  readonly error: string;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SelectionEvaluatedTelemetryEvent {
  readonly type: 'SELECTION_EVALUATED';
  readonly decisionReason: string;
  readonly targetRepresentationId?: RepresentationId | undefined;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SwitchRequestedTelemetryEvent {
  readonly type: 'SWITCH_REQUESTED';
  readonly fromRepresentationId: RepresentationId;
  readonly toRepresentationId: RepresentationId;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SwitchCompletedTelemetryEvent {
  readonly type: 'SWITCH_COMPLETED';
  readonly newRepresentationId: RepresentationId;
  readonly isUpswitch: boolean;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SwitchFailedTelemetryEvent {
  readonly type: 'SWITCH_FAILED';
  readonly reason: string;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SwitchDeferredTelemetryEvent {
  readonly type: 'SWITCH_DEFERRED';
  readonly reason: string;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SeekStartedTelemetryEvent {
  readonly type: 'SEEK_STARTED';
  readonly targetTimeSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SeekCompletedTelemetryEvent {
  readonly type: 'SEEK_COMPLETED';
  readonly durationMs: number;
  readonly targetTimeSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface SeekFailedTelemetryEvent {
  readonly type: 'SEEK_FAILED';
  readonly reason: string;
  readonly generation: number;
  readonly timestamp: number;
}

export interface RebufferStartedTelemetryEvent {
  readonly type: 'REBUFFER_STARTED';
  readonly playheadSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface RebufferEndedTelemetryEvent {
  readonly type: 'REBUFFER_ENDED';
  readonly durationMs: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface PlayStartedTelemetryEvent {
  readonly type: 'PLAY_STARTED';
  readonly playheadSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface PausedTelemetryEvent {
  readonly type: 'PAUSED';
  readonly playheadSeconds: number;
  readonly generation: number;
  readonly timestamp: number;
}

export interface CompletedTelemetryEvent {
  readonly type: 'COMPLETED';
  readonly totalPlayDurationSeconds: number;
  readonly timestamp: number;
}

export interface ErrorTelemetryEvent {
  readonly type: 'ERROR';
  readonly category: TelemetryErrorCategory;
  readonly message: string;
  readonly generation?: number | undefined;
  readonly timestamp: number;
}

export interface DeliveryMetricsTelemetryEvent {
  readonly type: 'DELIVERY_METRICS_UPDATED';
  readonly segmentsDeliveredDelta?: number | undefined;
  readonly bytesDeliveredDelta?: number | undefined;
  readonly cacheHitsDelta?: number | undefined;
  readonly cacheMissesDelta?: number | undefined;
  readonly latestLatencyMs?: number | undefined;
  readonly integrityFailure?: boolean | undefined;
  readonly latestThroughputBps?: number | undefined;
  readonly latestQoSScore?: number | undefined;
  readonly latestQoSClassification?: string | undefined;
  readonly timestamp: number;
}

export type AdaptiveVodTelemetryEvent =
  | SessionStartedTelemetryEvent
  | StateChangedTelemetryEvent
  | StartupStartedTelemetryEvent
  | StartupCompletedTelemetryEvent
  | StartupFailedTelemetryEvent
  | SelectionEvaluatedTelemetryEvent
  | SwitchRequestedTelemetryEvent
  | SwitchCompletedTelemetryEvent
  | SwitchFailedTelemetryEvent
  | SwitchDeferredTelemetryEvent
  | SeekStartedTelemetryEvent
  | SeekCompletedTelemetryEvent
  | SeekFailedTelemetryEvent
  | RebufferStartedTelemetryEvent
  | RebufferEndedTelemetryEvent
  | PlayStartedTelemetryEvent
  | PausedTelemetryEvent
  | CompletedTelemetryEvent
  | ErrorTelemetryEvent
  | DeliveryMetricsTelemetryEvent;

// ============================================================================
// 2. TELEMETRY COLLECTOR OPTIONS & IMPLEMENTATION
// ============================================================================

export interface AdaptiveVodTelemetryOptions {
  readonly sessionId?: string | undefined;
  readonly assetId?: MediaAssetId | undefined;
  readonly maxEventHistory?: number | undefined;
}

export class AdaptiveVodTelemetryCollector {
  private readonly _sessionId: string;
  private readonly _assetId: MediaAssetId;
  private readonly _createdAt: string;
  private readonly _maxEventHistory: number;
  private readonly _events: AdaptiveVodTelemetryEvent[] = [];

  private _isDisposed = false;
  private _state: AdaptiveVodState = 'IDLE';
  private _generation = 0;
  private _currentPlayheadSeconds = 0;
  private _initialRepresentationId: RepresentationId | undefined = undefined;
  private _currentRepresentationId: RepresentationId | undefined = undefined;

  // Counters
  private _startupAttempts = 0;
  private _startupSuccesses = 0;
  private _startupFailures = 0;
  private _startupDurationMs = 0;

  private _evaluationCount = 0;
  private _upswitchCount = 0;
  private _downswitchCount = 0;
  private _lastDecisionReason: string | undefined = undefined;

  private _switchCount = 0;
  private _successfulSwitches = 0;
  private _failedSwitches = 0;
  private _rejectedSwitches = 0;

  private _seekRequests = 0;
  private _seekSuccesses = 0;
  private _seekFailures = 0;

  private _rebufferCount = 0;
  private _totalRebufferDurationSeconds = 0;
  private _stallCount = 0;

  private _playCount = 0;
  private _pauseCount = 0;
  private _totalPlayDurationSeconds = 0;

  // Delivery & QoS aggregates
  private _totalSegmentsDelivered = 0;
  private _totalBytesDelivered = 0;
  private _totalCacheHits = 0;
  private _totalCacheMisses = 0;
  private _segmentLatencySumMs = 0;
  private _segmentLatencyCount = 0;
  private _integrityFailures = 0;
  private _latestThroughputBps = 0;
  private _latestQoSScore: number | undefined = undefined;
  private _latestQoSClassification: string | undefined = undefined;

  // Error breakdown
  private _totalErrors = 0;
  private _initializationErrors = 0;
  private _deliveryErrors = 0;
  private _switchErrors = 0;
  private _seekErrors = 0;
  private _rebufferErrors = 0;

  constructor(options?: AdaptiveVodTelemetryOptions) {
    this._sessionId = options?.sessionId ?? `telemetry_${Date.now()}`;
    this._assetId = options?.assetId ?? ('asset_unknown' as MediaAssetId);
    this._createdAt = new Date().toISOString();
    this._maxEventHistory = options?.maxEventHistory ?? 200;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  record(event: AdaptiveVodTelemetryEvent): void {
    if (this._isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: 'Cannot record telemetry on disposed AdaptiveVodTelemetryCollector.',
        sessionId: this._sessionId,
      });
    }

    // Append bounded history
    this._events.push(event);
    if (this._events.length > this._maxEventHistory) {
      this._events.shift();
    }

    // Process event counters
    switch (event.type) {
      case 'SESSION_STARTED':
        break;

      case 'STATE_CHANGED':
        this._state = event.to;
        this._generation = event.generation;
        break;

      case 'STARTUP_STARTED':
        this._startupAttempts++;
        this._generation = event.generation;
        break;

      case 'STARTUP_COMPLETED':
        this._startupSuccesses++;
        this._startupDurationMs = event.durationMs;
        this._initialRepresentationId = event.representationId;
        this._currentRepresentationId = event.representationId;
        this._generation = event.generation;
        break;

      case 'STARTUP_FAILED':
        this._startupFailures++;
        this._generation = event.generation;
        this._totalErrors++;
        this._initializationErrors++;
        break;

      case 'SELECTION_EVALUATED':
        this._evaluationCount++;
        this._lastDecisionReason = event.decisionReason;
        this._generation = event.generation;
        break;

      case 'SWITCH_REQUESTED':
        this._switchCount++;
        this._generation = event.generation;
        break;

      case 'SWITCH_COMPLETED':
        this._successfulSwitches++;
        this._currentRepresentationId = event.newRepresentationId;
        if (event.isUpswitch) {
          this._upswitchCount++;
        } else {
          this._downswitchCount++;
        }
        this._generation = event.generation;
        break;

      case 'SWITCH_FAILED':
        this._failedSwitches++;
        this._totalErrors++;
        this._switchErrors++;
        this._generation = event.generation;
        break;

      case 'SWITCH_DEFERRED':
        this._rejectedSwitches++;
        this._generation = event.generation;
        break;

      case 'SEEK_STARTED':
        this._seekRequests++;
        this._currentPlayheadSeconds = event.targetTimeSeconds;
        this._generation = event.generation;
        break;

      case 'SEEK_COMPLETED':
        this._seekSuccesses++;
        this._currentPlayheadSeconds = event.targetTimeSeconds;
        this._generation = event.generation;
        break;

      case 'SEEK_FAILED':
        this._seekFailures++;
        this._totalErrors++;
        this._seekErrors++;
        this._generation = event.generation;
        break;

      case 'REBUFFER_STARTED':
        this._rebufferCount++;
        this._stallCount++;
        this._currentPlayheadSeconds = event.playheadSeconds;
        this._generation = event.generation;
        break;

      case 'REBUFFER_ENDED':
        this._totalRebufferDurationSeconds += event.durationMs / 1000;
        this._generation = event.generation;
        break;

      case 'PLAY_STARTED':
        this._playCount++;
        this._currentPlayheadSeconds = event.playheadSeconds;
        this._generation = event.generation;
        break;

      case 'PAUSED':
        this._pauseCount++;
        this._currentPlayheadSeconds = event.playheadSeconds;
        this._generation = event.generation;
        break;

      case 'COMPLETED':
        this._totalPlayDurationSeconds = event.totalPlayDurationSeconds;
        break;

      case 'ERROR':
        this._totalErrors++;
        if (event.category === 'INITIALIZATION') this._initializationErrors++;
        else if (event.category === 'DELIVERY') this._deliveryErrors++;
        else if (event.category === 'SWITCH') this._switchErrors++;
        else if (event.category === 'SEEK') this._seekErrors++;
        else if (event.category === 'REBUFFER') this._rebufferErrors++;
        break;

      case 'DELIVERY_METRICS_UPDATED':
        if (event.segmentsDeliveredDelta) this._totalSegmentsDelivered += event.segmentsDeliveredDelta;
        if (event.bytesDeliveredDelta) this._totalBytesDelivered += event.bytesDeliveredDelta;
        if (event.cacheHitsDelta) this._totalCacheHits += event.cacheHitsDelta;
        if (event.cacheMissesDelta) this._totalCacheMisses += event.cacheMissesDelta;
        if (event.latestLatencyMs !== undefined) {
          this._segmentLatencySumMs += event.latestLatencyMs;
          this._segmentLatencyCount++;
        }
        if (event.integrityFailure) {
          this._integrityFailures++;
          this._totalErrors++;
          this._deliveryErrors++;
        }
        if (event.latestThroughputBps !== undefined) this._latestThroughputBps = event.latestThroughputBps;
        if (event.latestQoSScore !== undefined) this._latestQoSScore = event.latestQoSScore;
        if (event.latestQoSClassification !== undefined) this._latestQoSClassification = event.latestQoSClassification;
        break;
    }
  }

  snapshot(): AdaptiveVodTelemetrySnapshot {
    const averageSegmentLatencyMs =
      this._segmentLatencyCount > 0
        ? this._segmentLatencySumMs / this._segmentLatencyCount
        : 0;

    return Object.freeze({
      sessionId: this._sessionId,
      assetId: this._assetId,
      createdAt: this._createdAt,
      state: this._state,
      generation: this._generation,
      currentPlayheadSeconds: this._currentPlayheadSeconds,
      initialRepresentationId: this._initialRepresentationId,
      currentRepresentationId: this._currentRepresentationId,
      switchCount: this._switchCount,
      successfulSwitches: this._successfulSwitches,
      failedSwitches: this._failedSwitches,
      rejectedSwitches: this._rejectedSwitches,
      totalSegmentsDelivered: this._totalSegmentsDelivered,
      totalBytesDelivered: this._totalBytesDelivered,
      totalCacheHits: this._totalCacheHits,
      totalCacheMisses: this._totalCacheMisses,
      averageSegmentLatencyMs,
      integrityFailures: this._integrityFailures,
      totalPlayDurationSeconds: this._totalPlayDurationSeconds,
      totalRebufferDurationSeconds: this._totalRebufferDurationSeconds,
      rebufferCount: this._rebufferCount,
      stallCount: this._stallCount,
      evaluationCount: this._evaluationCount,
      upswitchCount: this._upswitchCount,
      downswitchCount: this._downswitchCount,
      lastDecisionReason: this._lastDecisionReason,
      latestThroughputBps: this._latestThroughputBps,
      latestQoSScore: this._latestQoSScore,
      latestQoSClassification: this._latestQoSClassification,
      startupDurationMs: this._startupDurationMs > 0 ? this._startupDurationMs : undefined,
      totalErrors: this._totalErrors,
      initializationErrors: this._initializationErrors,
      deliveryErrors: this._deliveryErrors,
      switchErrors: this._switchErrors,
      seekErrors: this._seekErrors,
      rebufferErrors: this._rebufferErrors,
    });
  }


  getRecentEvents(): readonly AdaptiveVodTelemetryEvent[] {
    return Object.freeze([...this._events]);
  }

  reset(): void {
    if (this._isDisposed) return;
    this._events.length = 0;
    this._startupAttempts = 0;
    this._startupSuccesses = 0;
    this._startupFailures = 0;
    this._startupDurationMs = 0;
    this._evaluationCount = 0;
    this._upswitchCount = 0;
    this._downswitchCount = 0;
    this._lastDecisionReason = undefined;
    this._switchCount = 0;
    this._successfulSwitches = 0;
    this._failedSwitches = 0;
    this._rejectedSwitches = 0;
    this._seekRequests = 0;
    this._seekSuccesses = 0;
    this._seekFailures = 0;
    this._rebufferCount = 0;
    this._totalRebufferDurationSeconds = 0;
    this._stallCount = 0;
    this._playCount = 0;
    this._pauseCount = 0;
    this._totalPlayDurationSeconds = 0;
    this._totalSegmentsDelivered = 0;
    this._totalBytesDelivered = 0;
    this._totalCacheHits = 0;
    this._totalCacheMisses = 0;
    this._segmentLatencySumMs = 0;
    this._segmentLatencyCount = 0;
    this._integrityFailures = 0;
    this._totalErrors = 0;
    this._initializationErrors = 0;
    this._deliveryErrors = 0;
    this._switchErrors = 0;
    this._seekErrors = 0;
    this._rebufferErrors = 0;
  }

  dispose(): void {
    this._isDisposed = true;
    this._events.length = 0;
  }
}
