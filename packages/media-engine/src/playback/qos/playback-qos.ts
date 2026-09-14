/**
 * Universal Media Engine (VME) - PlaybackQoSEngine Subsystem Coordinator (V2.3)
 * Framework-independent intelligence layer coordinating QoS observation,
 * metric aggregation, 9-dimension analysis, deterministic classification,
 * root-cause diagnostics, declarative recommendations, and bounded snapshot history.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { QoSAggregator } from './qos-aggregator.js';
import { QoSAnalyzer } from './qos-analyzer.js';
import { QoSClassifier } from './qos-classifier.js';
import { QoSDiagnosticsEngine } from './qos-diagnostics-engine.js';
import { QoSEventEmitter, type QoSEventListener, type QoSEventSubscription, type QoSEventType } from './qos-events.js';
import type {
  QoSConfig,
  QoSDiagnostic,
  QoSObservationInput,
  QoSRecommendation,
  QoSSnapshot,
} from './qos-types.js';

export interface PlaybackQoS {
  readonly currentSnapshot: QoSSnapshot;
  getSnapshot(): QoSSnapshot;
  getDiagnostics(): readonly QoSDiagnostic[];
  getRecommendations(): readonly QoSRecommendation[];
  getHistory(): readonly QoSSnapshot[];
  evaluate(input?: QoSObservationInput): QoSSnapshot;
  on<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
  once<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
  dispose(): void;
}

export interface PlaybackQoSEngineOptions {
  readonly sessionId?: string | undefined;
  readonly config?: QoSConfig | undefined;
}

export class PlaybackQoSEngine implements PlaybackQoS {
  private readonly _sessionId: string;
  private readonly _config: QoSConfig;
  private readonly _aggregator: QoSAggregator;
  private readonly _analyzer: QoSAnalyzer;
  private readonly _classifier: QoSClassifier;
  private readonly _diagnosticsEngine: QoSDiagnosticsEngine;
  private readonly _events = new QoSEventEmitter();
  private _currentSnapshot: QoSSnapshot;
  private _isDisposed = false;
  private _snapshotCounter = 0;

  constructor(options?: PlaybackQoSEngineOptions) {
    this._sessionId = options?.sessionId ?? `qos-session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this._config = options?.config ?? {};
    this._aggregator = new QoSAggregator(this._config.maxHistorySize ?? 50);
    this._analyzer = new QoSAnalyzer({ thresholds: this._config.thresholds });
    this._classifier = new QoSClassifier({ weights: this._config.weights });
    this._diagnosticsEngine = new QoSDiagnosticsEngine();

    // Initialize baseline empty snapshot
    this._currentSnapshot = this.evaluate({});
  }

  static create(options?: PlaybackQoSEngineOptions): PlaybackQoSEngine {
    return new PlaybackQoSEngine(options);
  }

  get currentSnapshot(): QoSSnapshot {
    return this._currentSnapshot;
  }

  get sessionId(): string {
    return this._sessionId;
  }

  getSnapshot(): QoSSnapshot {
    return this._currentSnapshot;
  }

  getDiagnostics(): readonly QoSDiagnostic[] {
    return this._currentSnapshot.diagnostics;
  }

  getRecommendations(): readonly QoSRecommendation[] {
    return this._currentSnapshot.activeRecommendations;
  }

  getHistory(): readonly QoSSnapshot[] {
    return this._aggregator.history;
  }

  on<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription {
    return this._events.on(type, listener);
  }

  once<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription {
    return this._events.once(type, listener);
  }

  /**
   * Processes new telemetry observations, produces an immutable QoSSnapshot,
   * records it in bounded history, and emits state transition events when quality changes.
   */
  evaluate(input?: QoSObservationInput): QoSSnapshot {
    if (this._isDisposed) {
      return this._currentSnapshot;
    }

    this._snapshotCounter++;
    const previousClassification = this._currentSnapshot?.overallClassification ?? 'UNKNOWN';

    // 1. Normalize multi-source signals
    const playback = this._aggregator.normalizePlayback(input);
    const delivery = this._aggregator.normalizeDelivery(input);
    const runtime = this._aggregator.normalizeRuntime(input, this._config.customEnvironment);

    // 2. Evaluate all 9 dimensions
    const dimensions = this._analyzer.evaluateAll(playback, delivery, runtime);

    // 3. Compute deterministic QoS score
    const qosScore = this._classifier.calculateQoSScore(dimensions);

    // 4. Determine overall classification with fatal failure priority
    const { overallClassification, hasFatalFailure } = this._classifier.classify(
      dimensions,
      playback,
      qosScore,
    );

    // 5. Correlate diagnostics, root causes, and declarative recommendations
    const isCi = Boolean(input?.environmentContext?.isHeadlessEnvironment);
    const {
      diagnostics,
      primaryRootCause,
      rootCauseConfidence,
      activeRecommendations,
      isEnvironmentDegraded,
    } = this._diagnosticsEngine.diagnose(dimensions, playback, delivery, runtime, isCi);

    // 6. Construct strongly typed immutable snapshot
    const snapshot: QoSSnapshot = {
      snapshotId: `snap-${this._sessionId}-${this._snapshotCounter}`,
      sessionId: input?.sessionId ?? this._sessionId,
      timestamp: Date.now(),
      overallClassification,
      qosScore,
      primaryRootCause,
      rootCauseConfidence,
      activeRecommendations,
      dimensions,
      diagnostics,
      playback,
      delivery,
      runtime,
      hasFatalFailure,
      isEnvironmentDegraded,
    };

    // 7. Store in bounded rolling history
    this._currentSnapshot = snapshot;
    this._aggregator.pushSnapshot(snapshot);

    // 8. Emit typed events
    this._events.emit('qosupdate', { snapshot });

    if (
      (overallClassification === 'DEGRADED' || overallClassification === 'POOR' || overallClassification === 'FAILED') &&
      previousClassification !== overallClassification &&
      (previousClassification === 'EXCELLENT' || previousClassification === 'GOOD' || previousClassification === 'UNKNOWN')
    ) {
      this._events.emit('qosdegraded', {
        snapshot,
        previousClassification,
        currentClassification: overallClassification,
      });
    } else if (
      (overallClassification === 'EXCELLENT' || overallClassification === 'GOOD') &&
      (previousClassification === 'DEGRADED' || previousClassification === 'POOR' || previousClassification === 'FAILED')
    ) {
      this._events.emit('qosrecovered', {
        snapshot,
        previousClassification,
        currentClassification: overallClassification,
      });
    }

    for (const diagnostic of diagnostics) {
      this._events.emit('diagnostic', { diagnostic });
    }

    return snapshot;
  }

  /**
   * Disposes all QoS engine resources, unbinds listeners, and clears historical cache.
   */
  dispose(): void {
    if (this._isDisposed) {
      return;
    }
    this._isDisposed = true;

    this._events.emit('disposed', { timestamp: Date.now() });
    this._events.dispose();
    this._aggregator.reset();
  }
}
