/**
 * Universal Media Engine (VME) - Adaptive VOD Session Facade (V3.2 Stage 5C)
 * Thin composition root and public SDK boundary for adaptive VOD playback.
 * Hardened lifecycle ownership, playback command routing, playback event bridging,
 * rebuffer stall delegation, feedback timer lifecycle, snapshot consistency,
 * deterministic event ordering, and safe disposal.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { SegmentDeliveryRuntime } from '../vod-runtime/segment-delivery-runtime.js';

import { AdaptiveVodStateMachine } from './adaptive-vod-state-machine.js';
import {
  AdaptiveVodEventEmitter,
  type AdaptiveVodEventType,
  type AdaptiveVodEventListener,
  type AdaptiveVodEventSubscription,
} from './adaptive-vod-events.js';
import { AdaptiveVodTelemetryCollector } from './adaptive-vod-telemetry.js';
import { AdaptiveVodPolicyValidator, type AdaptiveVodPolicy } from './adaptive-vod-policy.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';
import { AdaptiveStartupCoordinator } from './adaptive-startup-coordinator.js';
import { AdaptiveFeedbackCoordinator } from './adaptive-feedback-coordinator.js';
import { AdaptiveSwitchOrchestrator } from './adaptive-switch-orchestrator.js';
import { AdaptiveSeekCoordinator } from './adaptive-seek-coordinator.js';
import { AdaptiveRebufferCoordinator } from './adaptive-rebuffer-coordinator.js';
import type {
  AdaptiveVodState,
  GenerationToken,
  AdaptivePlaybackPort,
  AdaptiveVodTelemetrySnapshot,
} from './adaptive-vod-types.js';
import type { PlaybackStateSnapshot } from './adaptive-playback-port.js';
import type {
  IAdaptiveVodSession,
  AdaptiveVodSessionOptions,
  AdaptiveVodSessionSnapshot,
  SessionStartupOptions,
  SessionStartupResult,
  SessionSeekOptions,
  SessionSeekResult,
  SessionSwitchOptions,
  SessionSwitchResult,
} from './adaptive-vod-session-types.js';

export class AdaptiveVodSession implements IAdaptiveVodSession {
  private readonly _sessionId: string;
  private readonly _assetId: MediaAssetId;
  private readonly _createdAt: string;
  private readonly _policy: AdaptiveVodPolicy;
  private readonly _options: AdaptiveVodSessionOptions;

  private readonly _stateMachine: AdaptiveVodStateMachine;
  private readonly _telemetry: AdaptiveVodTelemetryCollector;
  private readonly _events: AdaptiveVodEventEmitter;
  private readonly _playbackPort: AdaptivePlaybackPort;
  private readonly _startupCoordinator: AdaptiveStartupCoordinator;

  private _feedbackCoordinator?: AdaptiveFeedbackCoordinator | undefined;
  private _switchOrchestrator?: AdaptiveSwitchOrchestrator | undefined;
  private _seekCoordinator?: AdaptiveSeekCoordinator | undefined;
  private _rebufferCoordinator?: AdaptiveRebufferCoordinator | undefined;
  private _deliveryRuntime?: SegmentDeliveryRuntime | undefined;

  private _activeRepresentation: MediaRepresentation | null = null;
  private _isDisposed = false;
  private readonly _ownsPlaybackPort: boolean;
  private readonly _ownsEvents: boolean;

  constructor(options: AdaptiveVodSessionOptions) {
    if (!options) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveVodSession requires options.',
      });
    }

    if (!options.assetId) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveVodSession requires a valid assetId.',
      });
    }

    if (!options.catalog) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveVodSession requires a valid representation catalog.',
      });
    }

    if (!options.segmentIndices || options.segmentIndices.size === 0) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveVodSession requires a non-empty segmentIndices map.',
      });
    }

    this._options = options;
    this._assetId = options.assetId;
    this._sessionId =
      options.sessionId ??
      `vod_session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this._createdAt = new Date().toISOString();
    this._policy = AdaptiveVodPolicyValidator.create(options.policy);

    // Event Emitter initialization (distinguish owned vs external)
    if (options.events) {
      this._events = options.events;
      this._ownsEvents = false;
    } else {
      this._events = new AdaptiveVodEventEmitter();
      this._ownsEvents = true;
    }

    // Telemetry Collector initialization (distinguish owned vs external)
    if (options.telemetry) {
      this._telemetry = options.telemetry;
    } else {
      this._telemetry = new AdaptiveVodTelemetryCollector({
        sessionId: this._sessionId,
        assetId: this._assetId,
      });
    }

    // State Machine initialization (Authoritative lifecycle & generation owner)
    this._stateMachine = new AdaptiveVodStateMachine({
      sessionId: this._sessionId,
    });

    // Playback Port initialization
    if (!options.playbackAdapter) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveVodSession requires a valid playbackAdapter port.',
      });
    }
    this._playbackPort = options.playbackAdapter;
    this._ownsPlaybackPort = true;

    // Startup Coordinator initialization
    this._startupCoordinator = new AdaptiveStartupCoordinator({
      stateMachine: this._stateMachine,
      playbackPort: this._playbackPort,
      selectionEngine: options.selectionEngine,
      telemetry: this._telemetry,
      events: this._events,
      policy: this._policy,
      autoPlay: options.autoPlay ?? true,
    });
  }

  /**
   * Factory method to create an Adaptive VOD Session instance.
   */
  static create(options: AdaptiveVodSessionOptions): AdaptiveVodSession {
    return new AdaptiveVodSession(options);
  }

  // ============================================================================
  // 1. PUBLIC PROPERTIES & GETTERS
  // ============================================================================

  get sessionId(): string {
    return this._sessionId;
  }

  get assetId(): MediaAssetId {
    return this._assetId;
  }

  get createdAt(): string {
    return this._createdAt;
  }

  get policy(): AdaptiveVodPolicy {
    return this._policy;
  }

  get state(): AdaptiveVodState {
    return this._stateMachine.state;
  }

  get generation(): GenerationToken {
    return Object.freeze({
      epoch: this._stateMachine.generation,
      operationType: 'STARTUP',
      initiatedAt: Date.now(),
    });
  }

  get activeRepresentation(): MediaRepresentation | null {
    return this._activeRepresentation;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  // ============================================================================
  // 2. PUBLIC SNAPSHOTS
  // ============================================================================

  getSnapshot(): AdaptiveVodSessionSnapshot {
    let playhead = 0;
    let buffered = 0;
    let paused = true;
    let ended = false;
    let duration = 0;

    if (!this._isDisposed) {
      try {
        playhead = this._playbackPort.getCurrentTime?.() ?? 0;
        buffered = this._playbackPort.getBufferedAhead?.() ?? 0;
        paused = this._playbackPort.isPaused?.() ?? true;
        ended = this._playbackPort.isEnded?.() ?? false;
      } catch {
        // Port read fallback
      }
    }

    const currentState = this._stateMachine.state;
    const isRebuffering = currentState === 'REBUFFERING';

    return Object.freeze({
      sessionId: this._sessionId,
      assetId: this._assetId,
      createdAt: this._createdAt,
      state: currentState,
      generationEpoch: this._stateMachine.generation,
      activeRepresentation: this._activeRepresentation,
      currentPlayheadSeconds: playhead,
      durationSeconds: duration,
      bufferedAheadSeconds: buffered,
      isPaused: paused,
      isEnded: ended,
      isRebuffering,
      isDisposed: this._isDisposed,
      policy: this._policy,
    });
  }

  getTelemetrySnapshot(): AdaptiveVodTelemetrySnapshot {
    return this._telemetry.snapshot();
  }

  getPlaybackSnapshot(): PlaybackStateSnapshot {
    if (this._playbackPort.getSnapshot) {
      const snap = this._playbackPort.getSnapshot();
      if (snap && typeof snap === 'object' && 'currentTimeSeconds' in snap) {
        return snap as PlaybackStateSnapshot;
      }
    }

    return Object.freeze({
      currentTimeSeconds: this._playbackPort.getCurrentTime?.() ?? 0,
      durationSeconds: 0,
      paused: this._playbackPort.isPaused?.() ?? true,
      ended: this._playbackPort.isEnded?.() ?? false,
      bufferedRanges: [],
      playbackRate: 1.0,
      currentRepresentationId: this._activeRepresentation?.identity.representationId,
      timestamp: Date.now(),
    });
  }

  // ============================================================================
  // 3. LIFECYCLE & STARTUP COMMAND
  // ============================================================================

  async start(options?: SessionStartupOptions): Promise<SessionStartupResult> {
    this.throwIfDisposed();

    if (this._stateMachine.state !== 'IDLE') {
      return {
        outcome: 'REJECTED',
        activeRepresentation: this._activeRepresentation,
        startupDurationMs: 0,
        isPlaying: this._stateMachine.state === 'PLAYING',
        generation: this.generation,
        error: `Cannot start session from state '${this._stateMachine.state}'. Expected 'IDLE'.`,
      };
    }

    try {
      const startupResult = await this._startupCoordinator.start({
        assetId: this._assetId,
        catalog: this._options.catalog,
        segmentIndices: this._options.segmentIndices,
        sourceAdapter: options?.sourceAdapter ?? this._options.sourceAdapter,
      });

      if (this._isDisposed) {
        return {
          outcome: 'CANCELLED',
          activeRepresentation: null,
          startupDurationMs: startupResult.startupDurationMs,
          isPlaying: false,
          generation: this.generation,
          error: 'Session disposed during startup.',
        };
      }

      this._activeRepresentation = startupResult.selectedRepresentation;
      this._deliveryRuntime = startupResult.deliveryRuntime;

      // Initialize remaining coordinators once active representation & delivery runtime exist
      this.initializeCoordinators(this._activeRepresentation, this._deliveryRuntime);

      return {
        outcome: 'COMPLETED',
        activeRepresentation: this._activeRepresentation,
        startupDurationMs: startupResult.startupDurationMs,
        isPlaying: startupResult.isPlaying,
        generation: this.generation,
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      return {
        outcome: 'FAILED',
        activeRepresentation: null,
        startupDurationMs: 0,
        isPlaying: false,
        generation: this.generation,
        error: errorMessage,
      };
    }
  }

  // ============================================================================
  // 4. PLAYBACK COMMANDS
  // ============================================================================

  async play(): Promise<void> {
    this.throwIfDisposed();

    const currentState = this._stateMachine.state;
    if (currentState === 'PLAYING') {
      return; // Idempotent no-op
    }

    if (currentState === 'PAUSED' || currentState === 'READY') {
      this._stateMachine.transition('PLAYING', 'User play requested');
      try {
        await this._playbackPort.play();
      } catch (portErr: unknown) {
        // Playback port rejected play command
        const msg = portErr instanceof Error ? portErr.message : String(portErr);
        this._stateMachine.transition('FAILED', `Playback port play failure: ${msg}`);
        throw new AdaptiveVodError({
          code: 'INITIALIZATION_FAILED',
          message: `Playback port play failed: ${msg}`,
          cause: msg,
        });
      }

      this._telemetry.record({
        type: 'STATE_CHANGED',
        from: currentState,
        to: 'PLAYING',
        generation: this._stateMachine.generation,
        reason: 'User play requested',
        timestamp: Date.now(),
      });

      this._events.emit('playing', {
        sessionId: this._sessionId,
        playheadSeconds: this._playbackPort.getCurrentTime?.() ?? 0,
        activeRepresentationId:
          this._activeRepresentation?.identity.representationId ??
          ('rep_unknown' as RepresentationId),
        generation: this._stateMachine.generation,
        timestamp: Date.now(),
      });
      return;
    }

    throw new AdaptiveVodError({
      code: 'INVALID_STATE_TRANSITION',
      message: `Cannot play from state '${currentState}'.`,
      context: { currentState },
    });
  }

  async pause(): Promise<void> {
    this.throwIfDisposed();

    const currentState = this._stateMachine.state;
    if (currentState === 'PAUSED') {
      return; // Idempotent no-op
    }

    if (currentState === 'PLAYING' || currentState === 'READY') {
      if (currentState === 'PLAYING') {
        this._stateMachine.transition('PAUSED', 'User pause requested');
        this._telemetry.record({
          type: 'STATE_CHANGED',
          from: currentState,
          to: 'PAUSED',
          generation: this._stateMachine.generation,
          reason: 'User pause requested',
          timestamp: Date.now(),
        });
      }
      try {
        await this._playbackPort.pause();
      } catch {
        // Best effort pause
      }

      this._events.emit('paused', {
        sessionId: this._sessionId,
        playheadSeconds: this._playbackPort.getCurrentTime?.() ?? 0,
        generation: this._stateMachine.generation,
        timestamp: Date.now(),
      });
      return;
    }

    throw new AdaptiveVodError({
      code: 'INVALID_STATE_TRANSITION',
      message: `Cannot pause from state '${currentState}'.`,
      context: { currentState },
    });
  }

  async seek(targetTimeSeconds: number, options?: SessionSeekOptions): Promise<SessionSeekResult> {
    this.throwIfDisposed();

    if (!this._seekCoordinator || !this._activeRepresentation) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'Seek coordinator is not initialized. Session must be started before seeking.',
      });
    }

    const segIndex = this._options.segmentIndices.get(
      this._activeRepresentation.identity.representationId,
    );

    const seekResult = await this._seekCoordinator.seek({
      targetTimeSeconds,
      reason: options?.reason,
      segmentIndex: segIndex,
    });

    if (this._isDisposed) {
      return {
        outcome: 'CANCELLED',
        requestedPositionSeconds: targetTimeSeconds,
        actualPositionSeconds: this._playbackPort.getCurrentTime?.() ?? 0,
        seekDurationMs: seekResult.seekDurationMs,
        generation: seekResult.generation,
        isPlaying: false,
        error: 'Session disposed during seek.',
      };
    }

    const isPlaying =
      seekResult.restoredState === 'PLAYING' ||
      !this._playbackPort.isPaused();

    return {
      outcome: seekResult.outcome,
      requestedPositionSeconds: seekResult.targetTimeSeconds,
      actualPositionSeconds: seekResult.actualTimeSeconds,
      seekDurationMs: seekResult.seekDurationMs,
      generation: seekResult.generation,
      isPlaying,
      error: seekResult.error,
    };
  }

  async requestSwitch(
    targetRepresentationId: RepresentationId,
    options?: SessionSwitchOptions,
  ): Promise<SessionSwitchResult> {
    this.throwIfDisposed();

    if (!this._switchOrchestrator || !this._activeRepresentation) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'Switch orchestrator is not initialized. Session must be started before switching.',
      });
    }

    const targetRepresentation = this._options.catalog.get(targetRepresentationId);
    if (!targetRepresentation) {
      return {
        outcome: 'REJECTED',
        targetRepresentationId,
        activeRepresentation: this._activeRepresentation,
        isSeamless: false,
        generation: this.generation,
        error: `Target representation '${targetRepresentationId}' not found in catalog.`,
      };
    }

    const targetSegIndex = this._options.segmentIndices.get(targetRepresentationId);

    const switchResult = await this._switchOrchestrator.requestSwitch({
      targetRepresentation,
      triggerReason: options?.reason,
      targetSegmentIndex: targetSegIndex,
    });

    if (!this._isDisposed && switchResult.outcome === 'COMPLETED') {
      this._activeRepresentation = switchResult.activeRepresentation;
      this._feedbackCoordinator?.setActiveRepresentation(switchResult.activeRepresentation);
    }

    return {
      outcome: switchResult.outcome,
      targetRepresentationId,
      activeRepresentation: this._activeRepresentation ?? targetRepresentation,
      isSeamless: switchResult.executionMode === 'SEAMLESS',
      generation: switchResult.generation,
      error: switchResult.error,
    };
  }

  // ============================================================================
  // 5. EVENT SUBSCRIPTIONS
  // ============================================================================

  on<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): AdaptiveVodEventSubscription {
    return this._events.on(type, listener);
  }

  off<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): void {
    this._events.off(type, listener);
  }

  once<T extends AdaptiveVodEventType>(
    type: T,
    listener: AdaptiveVodEventListener<T>,
  ): void {
    this._events.once(type, listener);
  }

  // ============================================================================
  // 6. TEARDOWN & DISPOSAL
  // ============================================================================

  async dispose(): Promise<void> {
    if (this._isDisposed) {
      return;
    }

    this._isDisposed = true;

    // 1. Detach platform port event listeners immediately
    try {
      this._playbackPort.setEventListener(() => {});
    } catch {
      // Port listener detach safe ignore
    }

    // 2. Stop and dispose continuous background feedback timer
    this._feedbackCoordinator?.stop();
    this._feedbackCoordinator?.dispose();

    // 3. Invalidate and cancel pending coordinator operations
    this._seekCoordinator?.cancel();
    this._seekCoordinator?.dispose();

    this._rebufferCoordinator?.cancel();
    this._rebufferCoordinator?.dispose();

    this._switchOrchestrator?.cancel();
    this._switchOrchestrator?.dispose();

    this._startupCoordinator.cancel();
    this._startupCoordinator.dispose();

    // 4. Dispose active delivery runtime
    this._deliveryRuntime?.dispose();

    const previousState = this._stateMachine.state;

    // 5. Transition state machine to terminal DISPOSED
    if (this._stateMachine.state !== 'DISPOSED') {
      this._stateMachine.transition('DISPOSED', 'Session disposed');
    }

    // 6. Dispose playback port if owned
    if (this._ownsPlaybackPort) {
      try {
        await this._playbackPort.dispose();
      } catch {
        // Port disposal ignore
      }
    }

    // 7. Record disposal telemetry
    this._telemetry.record({
      type: 'STATE_CHANGED',
      from: previousState,
      to: 'DISPOSED',
      generation: this._stateMachine.generation,
      reason: 'Session disposed',
      timestamp: Date.now(),
    });

    // 8. Emit disposed event
    this._events.emit('disposed', {
      sessionId: this._sessionId,
      timestamp: Date.now(),
    });

    // 9. Clean up event listeners if owned
    if (this._ownsEvents) {
      this._events.removeAllListeners();
    }
  }

  // ============================================================================
  // 7. INTERNAL WIRING & HELPERS
  // ============================================================================

  private initializeCoordinators(
    initialRep: MediaRepresentation,
    deliveryRuntime: SegmentDeliveryRuntime,
  ): void {
    const catalog = this._options.catalog;
    const segmentIndices = this._options.segmentIndices;

    // 1. Feedback Coordinator (Continuous ABR Evaluation)
    this._feedbackCoordinator = new AdaptiveFeedbackCoordinator({
      stateMachine: this._stateMachine,
      playbackPort: this._playbackPort,
      selectionEngine: this._options.selectionEngine,
      telemetry: this._telemetry,
      events: this._events,
      policy: this._policy,
      catalog,
      initialRepresentation: initialRep,
      getThroughputEstimate: this._options.getThroughputEstimate,
      getQoSSignal: this._options.getQoSSignal,
      onSwitchRequested: async (feedbackResult) => {
        if (!this._isDisposed && feedbackResult.targetRepresentation) {
          await this.requestSwitch(feedbackResult.targetRepresentation.identity.representationId, {
            reason: feedbackResult.triggerReason,
          });
        }
      },
    });

    // 2. Switch Orchestrator (Safe Representation Handover)
    this._switchOrchestrator = new AdaptiveSwitchOrchestrator({
      stateMachine: this._stateMachine,
      playbackPort: this._playbackPort,
      switchingCoordinator: this._options.switchingCoordinator,
      catalog,
      initialRepresentation: initialRep,
      telemetry: this._telemetry,
      events: this._events,
      policy: this._policy,
    });

    // 3. Seek Coordinator (Timeline Alignment & Rep Retention)
    const initialSegIndex = segmentIndices.get(initialRep.identity.representationId);
    if (initialSegIndex) {
      this._seekCoordinator = new AdaptiveSeekCoordinator({
        stateMachine: this._stateMachine,
        playbackPort: this._playbackPort,
        deliveryRuntime,
        segmentIndex: initialSegIndex,
        policy: this._policy,
        telemetry: this._telemetry,
        events: this._events,
      });
    }

    // 4. Rebuffer Coordinator (Stall Recovery & Emergency Downswitch)
    this._rebufferCoordinator = new AdaptiveRebufferCoordinator({
      stateMachine: this._stateMachine,
      playbackPort: this._playbackPort,
      deliveryRuntime,
      initialRepresentation: initialRep,
      selectionEngine: this._options.selectionEngine,
      switchOrchestrator: this._switchOrchestrator,
      catalog,
      segmentIndexMap: new Map(segmentIndices),
      policy: this._policy,
      telemetry: this._telemetry,
      events: this._events,
    });

    // 5. Wire Platform Playback Port Events
    this._playbackPort.setEventListener((event: string, _data?: unknown) => {
      this.handlePortEvent(event);
    });

    // 6. Start continuous feedback loop once session is READY / PLAYING
    this._feedbackCoordinator.start();
  }

  private handlePortEvent(event: string): void {
    if (this._isDisposed) {
      return;
    }

    switch (event) {
      case 'play':
      case 'playing': {
        if (this._stateMachine.state === 'PAUSED' || this._stateMachine.state === 'READY') {
          try {
            const prevState = this._stateMachine.state;
            this._stateMachine.transition('PLAYING', 'Platform play event');
            this._telemetry.record({
              type: 'STATE_CHANGED',
              from: prevState,
              to: 'PLAYING',
              generation: this._stateMachine.generation,
              reason: 'Platform play event',
              timestamp: Date.now(),
            });
            this._events.emit('playing', {
              sessionId: this._sessionId,
              playheadSeconds: this._playbackPort.getCurrentTime?.() ?? 0,
              activeRepresentationId:
                this._activeRepresentation?.identity.representationId ??
                ('rep_unknown' as RepresentationId),
              generation: this._stateMachine.generation,
              timestamp: Date.now(),
            });
          } catch {
            // Ignore illegal transition race
          }
        }
        break;
      }

      case 'pause': {
        if (this._stateMachine.state === 'PLAYING') {
          try {
            this._stateMachine.transition('PAUSED', 'Platform pause event');
            this._telemetry.record({
              type: 'STATE_CHANGED',
              from: 'PLAYING',
              to: 'PAUSED',
              generation: this._stateMachine.generation,
              reason: 'Platform pause event',
              timestamp: Date.now(),
            });
            this._events.emit('paused', {
              sessionId: this._sessionId,
              playheadSeconds: this._playbackPort.getCurrentTime?.() ?? 0,
              generation: this._stateMachine.generation,
              timestamp: Date.now(),
            });
          } catch {
            // Ignore illegal transition race
          }
        }
        break;
      }

      case 'waiting':
      case 'stalled': {
        const state = this._stateMachine.state;
        if (
          state === 'PLAYING' ||
          state === 'EVALUATING_SELECTION' ||
          state === 'SWITCHING' ||
          state === 'READY'
        ) {
          void this._rebufferCoordinator?.handleRebuffer({
            triggerReason: `PORT_${event.toUpperCase()}`,
          });
        }
        break;
      }

      case 'ended': {
        if (this._stateMachine.state === 'PLAYING' || this._stateMachine.state === 'PAUSED') {
          try {
            const prevState = this._stateMachine.state;
            this._stateMachine.transition('COMPLETED', 'Media playback ended');
            this._feedbackCoordinator?.stop();
            this._telemetry.record({
              type: 'STATE_CHANGED',
              from: prevState,
              to: 'COMPLETED',
              generation: this._stateMachine.generation,
              reason: 'Media playback ended',
              timestamp: Date.now(),
            });
            this._events.emit('completed', {
              sessionId: this._sessionId,
              totalPlayDurationSeconds: this._playbackPort.getCurrentTime?.() ?? 0,
              timestamp: Date.now(),
            });
          } catch {
            // Ignore if already transitioned
          }
        }
        break;
      }

      case 'error': {
        if (this._stateMachine.state !== 'FAILED' && this._stateMachine.state !== 'DISPOSED') {
          try {
            const prevState = this._stateMachine.state;
            this._stateMachine.transition('FAILED', 'Platform playback error');
            this._feedbackCoordinator?.stop();
            this._telemetry.record({
              type: 'STATE_CHANGED',
              from: prevState,
              to: 'FAILED',
              generation: this._stateMachine.generation,
              reason: 'Platform playback error',
              timestamp: Date.now(),
            });
            this._events.emit('failed', {
              sessionId: this._sessionId,
              error: new AdaptiveVodError({
                code: 'INITIALIZATION_FAILED',
                message: 'Underlying playback port reported a fatal error.',
              }),
              stateBeforeFailure: prevState,
              generation: this._stateMachine.generation,
              timestamp: Date.now(),
            });
          } catch {
            // Ignore
          }
        }
        break;
      }
    }
  }

  private throwIfDisposed(): void {
    if (this._isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: `AdaptiveVodSession '${this._sessionId}' has been disposed.`,
      });
    }
  }
}
