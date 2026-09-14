/**
 * Universal Media Engine (VME) - PlaybackController (V2.1)
 * Framework-independent controller coordinating playback lifecycle, state transitions,
 * buffering observation, stall detection, safe recovery, and telemetry.
 */

import { VmeError } from '../../errors.js';
import { PlaybackSourceResolver, type PlaybackMediaSource } from '../playback-source.js';
import { PlaybackStateMachine, type PlaybackState } from '../playback-state.js';
import { PlaybackEventEmitter, type PlaybackEventListener, type PlaybackEventSubscription, type PlaybackEventType } from '../playback-events.js';
import { BufferingTracker, type BufferingSnapshot } from '../buffering/buffering-tracker.js';
import { StallDetector, type StallEnvironmentContext } from '../stall/stall-detector.js';
import { StallRecoveryManager } from '../stall/stall-recovery.js';
import { PlaybackTelemetryCollector, type PlaybackTelemetry } from '../telemetry/playback-telemetry.js';
import type { PlaybackAdapterEventListener, PlaybackEngineAdapter } from '../ports/playback-adapter.port.js';
import { DeliveryController } from '../../delivery/index.js';
import { PlaybackQoSEngine, type QoSConfig, type QoSSnapshot } from '../qos/index.js';

export interface PlaybackControllerOptions {
  readonly adapter?: PlaybackEngineAdapter | undefined;
  readonly deliveryController?: DeliveryController | undefined;
  readonly qosEngine?: PlaybackQoSEngine | undefined;
  readonly qosConfig?: QoSConfig | undefined;
  readonly autoPlay?: boolean | undefined;
  readonly stallThresholdMs?: number | undefined;
  readonly maxRecoveryAttempts?: number | undefined;
  readonly environmentContext?: StallEnvironmentContext | undefined;
  readonly sessionId?: string | undefined;
}

export class PlaybackController {
  private readonly _stateMachine = new PlaybackStateMachine();
  private readonly _events = new PlaybackEventEmitter();
  private readonly _bufferingTracker = new BufferingTracker();
  private readonly _stallDetector: StallDetector;
  private readonly _recoveryManager: StallRecoveryManager;
  private readonly _telemetry: PlaybackTelemetryCollector;
  private readonly _delivery: DeliveryController;
  private readonly _qos: PlaybackQoSEngine;
  private readonly _adapter: PlaybackEngineAdapter | undefined;
  private _currentSource: PlaybackMediaSource | null = null;
  private _options: PlaybackControllerOptions;
  private _isDisposed = false;

  constructor(options?: PlaybackControllerOptions) {
    this._options = options ?? {};
    this._adapter = options?.adapter;
    this._delivery = options?.deliveryController ?? new DeliveryController();
    this._qos =
      options?.qosEngine ??
      new PlaybackQoSEngine({
        sessionId: options?.sessionId,
        config: options?.qosConfig,
      });
    this._stallDetector = new StallDetector(
      options?.stallThresholdMs !== undefined ? { stallThresholdMs: options.stallThresholdMs } : undefined,
    );
    this._recoveryManager = new StallRecoveryManager(
      options?.maxRecoveryAttempts !== undefined ? { maxAttempts: options.maxRecoveryAttempts } : undefined,
    );
    this._telemetry = new PlaybackTelemetryCollector(options?.sessionId);

    // Forward QoS events to PlaybackController event emitter
    this._qos.on('qosupdate', (ev) => this._events.emit('qosupdate', ev));
    this._qos.on('qosdegraded', (ev) => this._events.emit('qosdegraded', ev));
    this._qos.on('qosrecovered', (ev) => this._events.emit('qosrecovered', ev));
    this._qos.on('diagnostic', (ev) => this._events.emit('diagnostic', ev));

    if (this._adapter) {
      this._adapter.setEventListener(this.createAdapterEventListener());
    }
  }

  static create(options?: PlaybackControllerOptions): PlaybackController {
    return new PlaybackController(options);
  }

  get delivery(): DeliveryController {
    return this._delivery;
  }

  get qos(): PlaybackQoSEngine {
    return this._qos;
  }

  get state(): PlaybackState {
    return this._stateMachine.currentState;
  }

  get currentSource(): PlaybackMediaSource | null {
    return this._currentSource;
  }

  get currentTime(): number {
    return this._adapter ? this._adapter.getCurrentTime() : 0;
  }

  get duration(): number {
    return this._adapter ? this._adapter.getDuration() : 0;
  }

  on<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription {
    return this._events.on(type, listener);
  }

  once<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription {
    return this._events.once(type, listener);
  }

  async load(input: unknown): Promise<void> {
    this.throwIfDisposed();

    const previousState = this._stateMachine.currentState;
    this._stateMachine.transitionTo('LOADING', 'Loading media source');
    this.emitStateChange(previousState, 'LOADING');

    const source = PlaybackSourceResolver.resolve(input);
    this._currentSource = source;

    this._telemetry.onLoadStart();
    this._events.emit('loadstart', { source, timestamp: Date.now() });

    if (this._adapter) {
      try {
        await this._adapter.load(source);
      } catch (err) {
        this.handleError(err, 'Failed to load source in adapter');
        throw err;
      }
    } else {
      // Standalone controller simulation
      const prev = this._stateMachine.currentState;
      this._stateMachine.transitionTo('READY', 'Loaded without adapter');
      this.emitStateChange(prev, 'READY');
      this._events.emit('ready', { duration: source.durationSeconds ?? 0, timestamp: Date.now() });
    }
  }

  async play(): Promise<void> {
    this.throwIfDisposed();

    if (this._stateMachine.currentState === 'PLAYING') {
      return;
    }

    const previousState = this._stateMachine.currentState;
    this._stateMachine.transitionTo('PLAYING', 'User play command');
    this.emitStateChange(previousState, 'PLAYING');

    this._telemetry.onFirstPlayableFrame();
    this._events.emit('play', { currentTime: this.currentTime, timestamp: Date.now() });

    if (this._adapter) {
      try {
        await this._adapter.play();
      } catch (err) {
        this.handleError(err, 'Adapter play failed');
        throw err;
      }
    }
  }

  async pause(): Promise<void> {
    this.throwIfDisposed();

    if (this._stateMachine.currentState === 'PAUSED') {
      return;
    }

    const previousState = this._stateMachine.currentState;
    this._stateMachine.transitionTo('PAUSED', 'User pause command');
    this.emitStateChange(previousState, 'PAUSED');

    this._events.emit('pause', { currentTime: this.currentTime, timestamp: Date.now() });

    if (this._adapter) {
      try {
        await this._adapter.pause();
      } catch (err) {
        this.handleError(err, 'Adapter pause failed');
        throw err;
      }
    }
  }

  async resume(): Promise<void> {
    return this.play();
  }

  async seek(targetTimeSeconds: number): Promise<void> {
    this.throwIfDisposed();

    const previousTime = this.currentTime;
    const previousState = this._stateMachine.currentState;
    this._stateMachine.transitionTo('SEEKING', `Seek to ${targetTimeSeconds}s`);
    this.emitStateChange(previousState, 'SEEKING');

    this._telemetry.onSeekStart();
    this._events.emit('seeking', { targetTime: targetTimeSeconds, previousTime });

    if (this._adapter) {
      try {
        await this._adapter.seek(targetTimeSeconds);
      } catch (err) {
        this.handleError(err, 'Adapter seek failed');
        throw err;
      }
    } else {
      // Standalone simulation
      this.onSeekCompleted(targetTimeSeconds, previousTime, previousState === 'PLAYING' ? 'PLAYING' : 'PAUSED');
    }
  }

  async stop(): Promise<void> {
    this.throwIfDisposed();

    if (this._adapter) {
      await this._adapter.stop();
    }

    const previousState = this._stateMachine.currentState;
    if (this._stateMachine.canTransitionTo('READY')) {
      this._stateMachine.transitionTo('READY', 'Playback stopped');
      this.emitStateChange(previousState, 'READY');
    }
  }

  getBufferingSnapshot(): BufferingSnapshot {
    return this._bufferingTracker.getSnapshot();
  }

  getTelemetry(): PlaybackTelemetry {
    return this._telemetry.getSnapshot();
  }

  getQoSSnapshot(): QoSSnapshot {
    return this.evaluateQoS();
  }

  evaluateQoS(): QoSSnapshot {
    return this._qos.evaluate({
      sessionId: this._telemetry.sessionId,
      playbackTelemetry: this._telemetry.getSnapshot(),
      deliveryTelemetry: this._delivery.getTelemetry(),
      bufferingSnapshot: this._bufferingTracker.getSnapshot(),
      networkSnapshot: this._delivery.getNetworkSnapshot(),
      environmentContext: this._options.environmentContext,
    });
  }

  /**
   * Internal hook for checking stalls and triggering bounded recovery.
   */
  evaluateStallCheck(env?: StallEnvironmentContext): void {
    if (this._stateMachine.currentState !== 'PLAYING') {
      return;
    }

    const stallEvent = this._stallDetector.checkProgress(this.currentTime, true, env ?? this._options.environmentContext);
    if (stallEvent) {
      this._telemetry.onStallEvent(stallEvent.stallDurationMs, stallEvent.attribution);
      this._events.emit('stall', {
        stallDurationMs: stallEvent.stallDurationMs,
        stallCount: stallEvent.stallCount,
        currentPosition: stallEvent.currentPosition,
        attribution: stallEvent.attribution,
      });

      // Execute safe recovery if eligible
      this.executeStallRecovery();
    }
  }

  private executeStallRecovery(): void {
    const action = this._recoveryManager.nextRecoveryAction();
    if (!action.shouldExecute) {
      return;
    }

    const isSuccessful = true;
    this._events.emit('recovery', {
      strategy: action.strategy,
      attemptIndex: action.attemptIndex,
      maxAttempts: action.maxAttempts,
      isSuccessful,
    });

    if (action.strategy === 'RETRY_PLAY') {
      this.play().catch(() => {});
    } else if (action.strategy === 'RESEEK_POSITION') {
      this.seek(this.currentTime).catch(() => {});
    }
  }

  private onSeekCompleted(targetTime: number, previousTime: number, returnState: PlaybackState): void {
    this._telemetry.onSeekCompleted();
    this._events.emit('seeked', { targetTime, previousTime });

    if (this._stateMachine.canTransitionTo(returnState)) {
      const prev = this._stateMachine.currentState;
      this._stateMachine.transitionTo(returnState, 'Seek completed');
      this.emitStateChange(prev, returnState);
    }
  }

  private createAdapterEventListener(): PlaybackAdapterEventListener {
    return {
      onLoadedMetadata: (meta) => {
        this._telemetry.onMetadataLoaded(meta.duration);
        this._events.emit('loadedmetadata', {
          duration: meta.duration,
          width: meta.width,
          height: meta.height,
        });
        if (this._stateMachine.canTransitionTo('READY')) {
          const prev = this._stateMachine.currentState;
          this._stateMachine.transitionTo('READY', 'Metadata loaded');
          this.emitStateChange(prev, 'READY');
          this._events.emit('ready', { duration: meta.duration, timestamp: Date.now() });
        }
      },
      onCanPlay: () => {
        this._telemetry.onFirstPlayableFrame();
      },
      onPlaying: () => {
        if (this._stateMachine.canTransitionTo('PLAYING')) {
          const prev = this._stateMachine.currentState;
          this._stateMachine.transitionTo('PLAYING', 'Adapter playing event');
          this.emitStateChange(prev, 'PLAYING');
        }
      },
      onPaused: () => {
        if (this._stateMachine.canTransitionTo('PAUSED')) {
          const prev = this._stateMachine.currentState;
          this._stateMachine.transitionTo('PAUSED', 'Adapter paused event');
          this.emitStateChange(prev, 'PAUSED');
        }
      },
      onWaiting: () => {
        if (this._stateMachine.canTransitionTo('BUFFERING')) {
          const prev = this._stateMachine.currentState;
          this._stateMachine.transitionTo('BUFFERING', 'Adapter waiting event');
          this.emitStateChange(prev, 'BUFFERING');
          const snap = this._bufferingTracker.getSnapshot();
          this._events.emit('bufferingstart', {
            bufferedAheadSeconds: snap.bufferedAheadSeconds,
            bufferedRanges: snap.bufferedRanges,
          });
        }
      },
      onSeeking: () => {
        if (this._stateMachine.canTransitionTo('SEEKING')) {
          const prev = this._stateMachine.currentState;
          this._stateMachine.transitionTo('SEEKING', 'Adapter seeking event');
          this.emitStateChange(prev, 'SEEKING');
        }
      },
      onSeeked: () => {
        const cur = this.currentTime;
        this.onSeekCompleted(cur, cur, 'PLAYING');
      },
      onTimeUpdate: (currentTime, duration) => {
        this._telemetry.onTimeUpdate(currentTime, duration);
        this._bufferingTracker.update(this._adapter?.getBuffered() ?? [], currentTime, duration);
        this._events.emit('timeupdate', { currentTime, duration });

        // Evaluate stall progression & reset recovery on smooth movement
        this._stallDetector.checkProgress(currentTime, this._stateMachine.currentState === 'PLAYING');
        this._recoveryManager.reset();
      },
      onProgress: (ranges) => {
        const snap = this._bufferingTracker.update(ranges, this.currentTime, this.duration);
        this._telemetry.onBufferingUpdate(snap.bufferedAheadSeconds);
        this._delivery.evaluateBuffer({
          bufferedAheadSeconds: snap.bufferedAheadSeconds,
          playbackState: this._stateMachine.currentState,
        });
      },
      onEnded: () => {
        this._telemetry.onEnded();
        if (this._stateMachine.canTransitionTo('ENDED')) {
          const prev = this._stateMachine.currentState;
          this._stateMachine.transitionTo('ENDED', 'Playback reached media end');
          this.emitStateChange(prev, 'ENDED');
          this._events.emit('ended', {
            duration: this.duration,
            totalPlaybackTimeMs: this._telemetry.getSnapshot().startupLatencyMs,
            timestamp: Date.now(),
          });
        }
      },
      onError: (err) => {
        this.handleError(err, 'Adapter encountered an error');
      },
    };
  }

  private handleError(err: unknown, contextMsg: string): void {
    const vmeErr =
      err instanceof VmeError
        ? err
        : new VmeError({
            category: 'PLAYBACK',
            code: 'ERR_PLAYBACK_FAILURE',
            message: `${contextMsg}: ${err instanceof Error ? err.message : String(err)}`,
            isRetryable: true,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });

    this._telemetry.onError(vmeErr.message);

    if (this._stateMachine.canTransitionTo('ERROR')) {
      const prev = this._stateMachine.currentState;
      this._stateMachine.transitionTo('ERROR', vmeErr.message);
      this.emitStateChange(prev, 'ERROR');
    }

    this._events.emit('error', { error: vmeErr, state: this._stateMachine.currentState, timestamp: Date.now() });
  }

  private emitStateChange(previousState: PlaybackState, currentState: PlaybackState): void {
    this._events.emit('statechange', { previousState, currentState, timestamp: Date.now() });
  }

  private throwIfDisposed(): void {
    if (this._isDisposed) {
      throw new VmeError({
        category: 'PLAYBACK',
        code: 'ERR_PLAYBACK_DISPOSED',
        message: 'PlaybackController has been disposed',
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

    if (this._adapter) {
      await this._adapter.dispose();
    }

    await this._delivery.dispose();
    this._qos.dispose();

    const prev = this._stateMachine.currentState;
    this._stateMachine.transitionTo('DISPOSED', 'Controller disposed');
    this.emitStateChange(prev, 'DISPOSED');

    this._events.emit('disposed', { timestamp: Date.now() });
    this._events.dispose();
    this._bufferingTracker.reset();
    this._stallDetector.reset();
    this._recoveryManager.reset();
    this._currentSource = null;
  }
}
