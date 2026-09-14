/**
 * Universal Media Engine (VME) - Adaptive VOD Startup Coordinator (V3.2 Stage 4A)
 * Orchestrates deterministic startup lifecycle:
 * IDLE -> INITIALIZING -> SELECTING_INITIAL -> LOADING_INIT -> BUFFERING_STARTUP -> READY -> PLAYING.
 * Strictly delegates representation selection to V2.6 SelectionEngine, segment delivery to V3.1 SegmentDeliveryRuntime,
 * and playback commands to AdaptivePlaybackPort.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import type { DeliverySourceAdapter } from '../delivery/ports/delivery-source.port.js';
import { SelectionEngine } from '../adaptive/selection-engine.js';
import { SegmentDeliveryRuntime } from '../vod-runtime/segment-delivery-runtime.js';
import { AdaptiveVodStateMachine } from './adaptive-vod-state-machine.js';
import type { AdaptivePlaybackPort } from './adaptive-vod-types.js';
import { AdaptiveVodPolicyValidator, type AdaptiveVodPolicy } from './adaptive-vod-policy.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';
import { AdaptiveVodEventEmitter } from './adaptive-vod-events.js';
import { AdaptiveVodTelemetryCollector } from './adaptive-vod-telemetry.js';
import type { DeliveryRequest, DeliveryResponse } from '../delivery/ports/delivery-source.port.js';

class DefaultMemoryDeliverySourceAdapter implements DeliverySourceAdapter {
  async requestRange(_request: DeliveryRequest): Promise<DeliveryResponse> {
    return {
      bytes: new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x6d, 0x6f, 0x6f, 0x66]),
      durationMs: 5,
      status: 206,
    };
  }
  async dispose(): Promise<void> {}
}

export interface AdaptiveStartupCoordinatorOptions {

  readonly stateMachine: AdaptiveVodStateMachine;
  readonly playbackPort: AdaptivePlaybackPort;
  readonly selectionEngine?: SelectionEngine | undefined;
  readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
  readonly events?: AdaptiveVodEventEmitter | undefined;
  readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
  readonly autoPlay?: boolean | undefined;
  readonly deliveryRuntimeFactory?: (
    representation: MediaRepresentation,
    segmentIndex: SegmentIndex,
    sourceAdapter?: DeliverySourceAdapter,
  ) => SegmentDeliveryRuntime;
}

export interface StartupExecutionInput {
  readonly assetId: MediaAssetId;
  readonly catalog: RepresentationCatalog;
  readonly segmentIndices: ReadonlyMap<RepresentationId, SegmentIndex>;
  readonly sourceAdapter?: DeliverySourceAdapter | undefined;
  readonly existingDeliveryRuntime?: SegmentDeliveryRuntime | undefined;
}

export interface StartupExecutionResult {
  readonly selectedRepresentation: MediaRepresentation;
  readonly deliveryRuntime: SegmentDeliveryRuntime;
  readonly startupDurationMs: number;
  readonly isPlaying: boolean;
}

export class AdaptiveStartupCoordinator {
  private readonly _stateMachine: AdaptiveVodStateMachine;
  private readonly _playbackPort: AdaptivePlaybackPort;
  private readonly _selectionEngine: SelectionEngine;
  private readonly _telemetry?: AdaptiveVodTelemetryCollector | undefined;
  private readonly _events?: AdaptiveVodEventEmitter | undefined;
  private readonly _policy: AdaptiveVodPolicy;
  private readonly _autoPlay: boolean;
  private readonly _deliveryRuntimeFactory: (
    representation: MediaRepresentation,
    segmentIndex: SegmentIndex,
    sourceAdapter?: DeliverySourceAdapter,
  ) => SegmentDeliveryRuntime;

  private _isStarting = false;
  private _isDisposed = false;

  constructor(options: AdaptiveStartupCoordinatorOptions) {
    if (!options || !options.stateMachine || !options.playbackPort) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveStartupCoordinator requires stateMachine and playbackPort.',
      });
    }

    this._stateMachine = options.stateMachine;
    this._playbackPort = options.playbackPort;
    this._selectionEngine = options.selectionEngine ?? new SelectionEngine();
    this._telemetry = options.telemetry;
    this._events = options.events;
    this._policy = AdaptiveVodPolicyValidator.create(options.policy);
    this._autoPlay = options.autoPlay ?? true;
    this._deliveryRuntimeFactory =
      options.deliveryRuntimeFactory ??
      ((rep, segIndex, src) =>
        new SegmentDeliveryRuntime({
          representation: rep,
          segmentIndex: segIndex,
          sourceAdapter: src,
          policy: {
            startupMinBufferSeconds: this._policy.startupMinBufferSeconds,
            targetBufferSeconds: this._policy.targetBufferSeconds,
            minBufferSeconds: this._policy.minBufferSeconds,
            maxBufferSeconds: this._policy.maxBufferSeconds,
            criticalThresholdSeconds: this._policy.criticalBufferSeconds,
            maxRetries: this._policy.maxRetries,
            maxConcurrentRequests: this._policy.maxConcurrentRequests,
          },
        }));
  }

  get isStarting(): boolean {
    return this._isStarting;
  }

  get isDisposed(): boolean {
    return this._isDisposed || this._stateMachine.isDisposed;
  }

  /**
   * Executes the full deterministic VOD startup sequence.
   */
  async start(input: StartupExecutionInput): Promise<StartupExecutionResult> {
    this.assertNotDisposed('start');

    if (this._isStarting) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'Startup operation is already in progress.',
        sessionId: this._stateMachine.sessionId,
        generation: this._stateMachine.generation,
      });
    }

    if (!input || !input.assetId || !input.catalog || !input.segmentIndices) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'StartupExecutionInput requires assetId, catalog, and segmentIndices.',
        sessionId: this._stateMachine.sessionId,
        generation: this._stateMachine.generation,
      });
    }

    const startTime = Date.now();
    this._isStarting = true;

    // 1. Begin Monotonic STARTUP generation operation
    const token = this._stateMachine.beginOperation('STARTUP', 'Adaptive VOD startup initiated');

    try {
      // 2. Transition: IDLE -> INITIALIZING
      this._stateMachine.transition('INITIALIZING', 'Starting adaptive session initialization');
      this._telemetry?.record({
        type: 'STARTUP_STARTED',
        generation: token.epoch,
        timestamp: startTime,
      });
      this._telemetry?.record({
        type: 'STATE_CHANGED',
        from: 'IDLE',
        to: 'INITIALIZING',
        generation: token.epoch,
        reason: 'Starting adaptive session initialization',
        timestamp: startTime,
      });
      this._events?.emit('sessioninitialized', {
        sessionId: this._stateMachine.sessionId,
        assetId: input.assetId,
        generation: token.epoch,
        timestamp: startTime,
      });

      // 3. Certified Representation Verification
      const certifiedReps = input.catalog.getCertified(input.assetId);
      if (!certifiedReps || certifiedReps.length === 0) {
        throw new AdaptiveVodError({
          code: 'NO_CERTIFIED_REPRESENTATIONS',
          message: `Asset '${input.assetId}' has zero certified representations in catalog.`,
          sessionId: this._stateMachine.sessionId,
          generation: token.epoch,
          context: { assetId: input.assetId },
        });
      }

      // Check generation before async continuation
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale before selection');
      }

      // 4. Transition: INITIALIZING -> SELECTING_INITIAL
      this._stateMachine.transition('SELECTING_INITIAL', 'Selecting initial representation via V2.6');
      this._telemetry?.record({
        type: 'STATE_CHANGED',
        from: 'INITIALIZING',
        to: 'SELECTING_INITIAL',
        generation: token.epoch,
        reason: 'Selecting initial representation via V2.6',
        timestamp: Date.now(),
      });

      // 5. Delegate Representation Selection to V2.6 SelectionEngine
      const decision = this._selectionEngine.evaluate({
        assetId: input.assetId,
        catalog: input.catalog,
        certifiedRepresentations: certifiedReps,
        bufferState: {
          bufferedAheadSeconds: 0,
          targetBufferSeconds: this._policy.startupMinBufferSeconds,
          isStartup: true,
          isBufferLow: true,
          isBufferCritical: true,
          stallCount: 0,
        },
      });


      // Check generation after selection evaluation
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale after selection');
      }

      if (decision.decision === 'INSUFFICIENT_EVIDENCE') {
        throw new AdaptiveVodError({
          code: 'WAITING_FOR_EVIDENCE',
          message: `V2.6 reported insufficient evidence for initial selection on asset '${input.assetId}'.`,
          sessionId: this._stateMachine.sessionId,
          generation: token.epoch,
          context: { decision },
        });
      }

      const selectedRep = decision.selectedRepresentation;
      if (!selectedRep) {
        throw new AdaptiveVodError({
          code: 'NO_SAFE_REPRESENTATION',
          message: `V2.6 could not select a safe certified representation. Reason: ${decision.reason}`,
          sessionId: this._stateMachine.sessionId,
          generation: token.epoch,
          context: { decision },
        });
      }

      // 6. Enforce Strict Certification & Asset Bounds
      if (
        selectedRep.lifecycleState !== 'CERTIFIED' ||
        selectedRep.certificationState !== 'CERTIFIED' ||
        selectedRep.identity.assetId !== input.assetId
      ) {
        throw new AdaptiveVodError({
          code: 'NO_SAFE_REPRESENTATION',
          message: `Selected representation '${selectedRep.identity.representationId}' failed certification or asset matching.`,
          sessionId: this._stateMachine.sessionId,
          generation: token.epoch,
          context: { selectedRep },
        });
      }

      this._telemetry?.record({
        type: 'SELECTION_EVALUATED',
        decisionReason: decision.reason,
        targetRepresentationId: selectedRep.identity.representationId,
        generation: token.epoch,
        timestamp: Date.now(),
      });
      this._events?.emit('initialrepresentationselected', {
        sessionId: this._stateMachine.sessionId,
        representation: selectedRep,
        decision,
        generation: token,
        timestamp: Date.now(),
      });

      // 7. Transition: SELECTING_INITIAL -> LOADING_INIT
      this._stateMachine.transition('LOADING_INIT', `Loading init data for representation '${selectedRep.identity.representationId}'`);
      this._telemetry?.record({
        type: 'STATE_CHANGED',
        from: 'SELECTING_INITIAL',
        to: 'LOADING_INIT',
        generation: token.epoch,
        reason: `Loading init data for representation '${selectedRep.identity.representationId}'`,
        timestamp: Date.now(),
      });

      // 8. Locate Segment Index & Initialization Segment
      const segmentIndex = input.segmentIndices.get(selectedRep.identity.representationId);
      if (!segmentIndex) {
        throw new AdaptiveVodError({
          code: 'INIT_SEGMENT_DELIVERY_FAILED',
          message: `Missing SegmentIndex for representation '${selectedRep.identity.representationId}'.`,
          sessionId: this._stateMachine.sessionId,
          generation: token.epoch,
        });
      }

      const initSegment = segmentIndex.getInitializationSegment();
      if (!initSegment) {
        throw new AdaptiveVodError({
          code: 'INIT_SEGMENT_DELIVERY_FAILED',
          message: `Missing InitializationSegment in SegmentIndex for representation '${selectedRep.identity.representationId}'.`,
          sessionId: this._stateMachine.sessionId,
          generation: token.epoch,
        });
      }

      // 9. Instantiate V3.1 SegmentDeliveryRuntime
      const effectiveSourceAdapter = input.sourceAdapter ?? new DefaultMemoryDeliverySourceAdapter();
      const deliveryRuntime =
        input.existingDeliveryRuntime ??
        this._deliveryRuntimeFactory(selectedRep, segmentIndex, effectiveSourceAdapter);

      // 10. Load Source / Init Segment via Delivery Source & Playback Port
      let initBytes: Uint8Array;
      if (input.sourceAdapter) {
        const resp = await input.sourceAdapter.requestRange({
          uri: initSegment.locationUri,
          startByte: initSegment.byteRange?.start,
          endByte: initSegment.byteRange?.end,
        });
        initBytes = resp.bytes;
      } else {
        // Fallback synthetic header if in memory / stub mode
        initBytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
      }


      // Check generation after async init fetch
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale after init segment fetch');
      }

      const mimeType = 'video/mp4; codecs="avc1.64001f"';
      await this._playbackPort.loadSource(initBytes, mimeType);

      // Check generation after playback port load
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale after loadSource');
      }

      this._events?.emit('initsegmentloaded', {
        sessionId: this._stateMachine.sessionId,
        representationId: selectedRep.identity.representationId,
        byteLength: initBytes.byteLength,
        generation: token,
        timestamp: Date.now(),
      });

      // 11. Transition: LOADING_INIT -> BUFFERING_STARTUP
      this._stateMachine.transition('BUFFERING_STARTUP', 'Priming startup buffer');
      this._telemetry?.record({
        type: 'STATE_CHANGED',
        from: 'LOADING_INIT',
        to: 'BUFFERING_STARTUP',
        generation: token.epoch,
        reason: 'Priming startup buffer',
        timestamp: Date.now(),
      });

      // 12. Deliver & Append Initial Media Segments until startupMinBufferSeconds is satisfied
      let bufferedSeconds = 0;
      let seq = 1;
      const targetStartupBuffer = this._policy.startupMinBufferSeconds;

      while (bufferedSeconds < targetStartupBuffer) {
        const seg = segmentIndex.getSegmentBySequence(seq);
        if (!seg) {
          // If no more segments exist, but we have some buffered or total duration is shorter, break
          break;
        }

        this._events?.emit('startupbuffering', {
          sessionId: this._stateMachine.sessionId,
          bufferedAheadSeconds: bufferedSeconds,
          targetBufferSeconds: targetStartupBuffer,
          generation: token,
          timestamp: Date.now(),
        });

        const deliveryResult = await deliveryRuntime.requestSegment(seg, 'IMMEDIATE');

        // Check generation after segment fetch
        if (!this._stateMachine.isCurrentGeneration(token)) {
          return this.abortStale(`Stale after delivery of segment ${seq}`);
        }

        const appendBytes =
          deliveryResult.data instanceof Uint8Array
            ? deliveryResult.data
            : new Uint8Array(deliveryResult.data);

        await this._playbackPort.appendSegment(appendBytes, seg.sequenceNumber);

        // Check generation after append
        if (!this._stateMachine.isCurrentGeneration(token)) {
          return this.abortStale(`Stale after appending segment ${seq}`);
        }

        const segDuration = seg.durationSeconds ?? 2.0;
        bufferedSeconds += segDuration;
        seq++;
      }


      const startupDurationMs = Math.max(1, Date.now() - startTime);

      // 13. Transition: BUFFERING_STARTUP -> READY
      this._stateMachine.transition('READY', 'Startup buffer target satisfied');
      this._telemetry?.record({
        type: 'STARTUP_COMPLETED',
        durationMs: startupDurationMs,
        representationId: selectedRep.identity.representationId,
        generation: token.epoch,
        timestamp: Date.now(),
      });
      this._telemetry?.record({
        type: 'STATE_CHANGED',
        from: 'BUFFERING_STARTUP',
        to: 'READY',
        generation: token.epoch,
        reason: 'Startup buffer target satisfied',
        timestamp: Date.now(),
      });
      this._events?.emit('ready', {
        sessionId: this._stateMachine.sessionId,
        activeRepresentation: selectedRep,
        bufferedAheadSeconds: bufferedSeconds,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      // 14. Optional Auto-Play -> Transition: READY -> PLAYING
      let isPlaying = false;
      if (this._autoPlay) {
        await this._playbackPort.play();

        // Check generation after play()
        if (!this._stateMachine.isCurrentGeneration(token)) {
          return this.abortStale('Stale after play');
        }

        this._stateMachine.transition('PLAYING', 'Playback auto-started successfully');
        isPlaying = true;
        this._telemetry?.record({
          type: 'PLAY_STARTED',
          playheadSeconds: this._playbackPort.getCurrentTime(),
          generation: token.epoch,
          timestamp: Date.now(),
        });
        this._telemetry?.record({
          type: 'STATE_CHANGED',
          from: 'READY',
          to: 'PLAYING',
          generation: token.epoch,
          reason: 'Playback auto-started successfully',
          timestamp: Date.now(),
        });
        this._events?.emit('playing', {
          sessionId: this._stateMachine.sessionId,
          playheadSeconds: this._playbackPort.getCurrentTime(),
          activeRepresentationId: selectedRep.identity.representationId,
          generation: token.epoch,
          timestamp: Date.now(),
        });
      }

      this._isStarting = false;

      return Object.freeze({
        selectedRepresentation: selectedRep,
        deliveryRuntime,
        startupDurationMs,
        isPlaying,
      });
    } catch (err) {
      this._isStarting = false;

      // If token is stale, do not mutate state machine or record failure
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale during exception handling');
      }

      const vodError =
        err instanceof AdaptiveVodError
          ? err
          : new AdaptiveVodError({
              code: 'STARTUP_BUFFER_FAILED',
              message: err instanceof Error ? err.message : String(err),
              sessionId: this._stateMachine.sessionId,
              generation: token.epoch,
              cause: err instanceof Error ? err.message : String(err),
            });

      this._telemetry?.record({
        type: 'STARTUP_FAILED',
        error: vodError.message,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      this._events?.emit('failed', {
        sessionId: this._stateMachine.sessionId,
        error: vodError,
        stateBeforeFailure: this._stateMachine.state,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      if (this._stateMachine.canTransition('FAILED')) {
        this._stateMachine.transition('FAILED', vodError.message);
      }

      throw vodError;
    }
  }

  cancel(reason = 'Startup cancelled'): void {
    if (this._isStarting) {
      this._isStarting = false;
      this._stateMachine.invalidateGeneration(reason);
      this._events?.emit('cancelled', {
        sessionId: this._stateMachine.sessionId,
        reason,
        generation: this._stateMachine.generation,
        timestamp: Date.now(),
      });
    }
  }

  dispose(): void {
    this._isDisposed = true;
    this.cancel('Disposing AdaptiveStartupCoordinator');
  }

  private assertNotDisposed(operation: string): void {
    if (this.isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: `Cannot execute '${operation}' on disposed AdaptiveStartupCoordinator.`,
        sessionId: this._stateMachine.sessionId,
        generation: this._stateMachine.generation,
      });
    }
  }

  private abortStale(reason: string): never {
    throw new AdaptiveVodError({
      code: 'RUNTIME_DISPOSED',
      message: `Operation aborted due to stale generation epoch: ${reason}`,
      sessionId: this._stateMachine.sessionId,
      generation: this._stateMachine.generation,
    });
  }
}
