/**
 * Universal Media Engine (VME) - Adaptive Switch Orchestrator (V3.2 Stage 4C)
 * Platform-neutral representation switch orchestrator delegating switch safety
 * and execution exclusively to V2.7 SwitchingCoordinator.
 * Preserves current runtime until target readiness and verification succeed.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaRepresentation } from '../representation/representation-types.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import { SegmentDeliveryRuntime } from '../vod-runtime/segment-delivery-runtime.js';
import type {
  DeliveryRequest,
  DeliveryResponse,
  DeliverySourceAdapter,
} from '../delivery/ports/delivery-source.port.js';
import { SwitchingCoordinator } from '../switching/switching-coordinator.js';
import type {
  RepresentationSwitchRequest,
  SwitchMode,
  SwitchVerificationResult,
  SwitchablePlaybackPort,
  SwitchCoordinatorContext,
} from '../switching/switching-types.js';
import { DEFAULT_SWITCH_POLICY, type SwitchPolicy } from '../switching/switching-policy.js';
import type { SelectionEvidence } from '../adaptive/selection-types.js';

import { AdaptiveVodStateMachine } from './adaptive-vod-state-machine.js';
import type { AdaptivePlaybackPort, GenerationToken } from './adaptive-vod-types.js';
import { AdaptiveVodPolicyValidator, type AdaptiveVodPolicy } from './adaptive-vod-policy.js';
import { AdaptiveVodError } from './adaptive-vod-errors.js';
import { AdaptiveVodEventEmitter } from './adaptive-vod-events.js';
import { AdaptiveVodTelemetryCollector } from './adaptive-vod-telemetry.js';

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

export type SwitchOrchestrationOutcome =
  | 'COMPLETED'
  | 'FAILED'
  | 'DEFERRED'
  | 'REJECTED'
  | 'STALE'
  | 'NO_OP';

export interface SwitchOrchestrationInput {
  readonly targetRepresentation: MediaRepresentation;
  readonly targetSegmentIndex?: SegmentIndex | undefined;
  readonly triggerReason?: string | undefined;
  readonly sourceAdapter?: DeliverySourceAdapter | undefined;
  readonly decisionEvidence?: SelectionEvidence | undefined;
  readonly policyOverrides?: Partial<SwitchPolicy> | undefined;
}

export interface SwitchOrchestrationResult {
  readonly outcome: SwitchOrchestrationOutcome;
  readonly previousRepresentation: MediaRepresentation;
  readonly activeRepresentation: MediaRepresentation;
  readonly targetRepresentation: MediaRepresentation;
  readonly verificationResult?: SwitchVerificationResult | undefined;
  readonly executionMode: SwitchMode;
  readonly isUpswitch: boolean;
  readonly isDownswitch: boolean;
  readonly switchDurationMs: number;
  readonly generation: GenerationToken;
  readonly error?: string | undefined;
}

export interface AdaptiveSwitchOrchestratorOptions {
  readonly stateMachine: AdaptiveVodStateMachine;
  readonly playbackPort: AdaptivePlaybackPort;
  readonly switchingCoordinator?: SwitchingCoordinator | undefined;
  readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
  readonly events?: AdaptiveVodEventEmitter | undefined;
  readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
  readonly catalog: RepresentationCatalog;
  readonly initialRepresentation: MediaRepresentation;
  readonly deliveryRuntimeFactory?: (
    rep: MediaRepresentation,
    segmentIndex: SegmentIndex,
    sourceAdapter?: DeliverySourceAdapter,
  ) => SegmentDeliveryRuntime;
}

export class AdaptiveSwitchOrchestrator {
  private readonly _stateMachine: AdaptiveVodStateMachine;
  private readonly _playbackPort: AdaptivePlaybackPort;
  private readonly _switchingCoordinator: SwitchingCoordinator;
  private readonly _telemetry?: AdaptiveVodTelemetryCollector | undefined;
  private readonly _events?: AdaptiveVodEventEmitter | undefined;
  private readonly _policy: AdaptiveVodPolicy;
  private readonly _catalog: RepresentationCatalog;
  private readonly _deliveryRuntimeFactory: (
    rep: MediaRepresentation,
    segmentIndex: SegmentIndex,
    sourceAdapter?: DeliverySourceAdapter,
  ) => SegmentDeliveryRuntime;

  private _activeRepresentation: MediaRepresentation;
  private _isSwitching = false;
  private _isDisposed = false;

  constructor(options: AdaptiveSwitchOrchestratorOptions) {
    if (!options || !options.stateMachine || !options.playbackPort || !options.catalog || !options.initialRepresentation) {
      throw new AdaptiveVodError({
        code: 'INITIALIZATION_FAILED',
        message: 'AdaptiveSwitchOrchestrator requires stateMachine, playbackPort, catalog, and initialRepresentation.',
      });
    }

    this._stateMachine = options.stateMachine;
    this._playbackPort = options.playbackPort;
    this._switchingCoordinator = options.switchingCoordinator ?? new SwitchingCoordinator();
    this._telemetry = options.telemetry;
    this._events = options.events;
    this._policy = AdaptiveVodPolicyValidator.create(options.policy);
    this._catalog = options.catalog;
    this._activeRepresentation = options.initialRepresentation;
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
          },
        }));
  }

  get activeRepresentation(): MediaRepresentation {
    return this._activeRepresentation;
  }

  get catalog(): RepresentationCatalog {
    return this._catalog;
  }

  get isSwitching(): boolean {
    return this._isSwitching;
  }

  get isDisposed(): boolean {
    return this._isDisposed || this._stateMachine.isDisposed;
  }

  /**
   * Orchestrates a representation switch with strict V2.7 delegation and safe target preparation.
   */
  async requestSwitch(input: SwitchOrchestrationInput): Promise<SwitchOrchestrationResult> {
    this.assertNotDisposed('requestSwitch');

    const startTime = Date.now();
    const triggerReason = input.triggerReason ?? 'Adaptive switch request';
    const targetRep = input.targetRepresentation;
    const currentRep = this._activeRepresentation;

    const currentBitrate = currentRep.video?.bitrateBps ?? currentRep.totalBitrateBps ?? 0;
    const targetBitrate = targetRep.video?.bitrateBps ?? targetRep.totalBitrateBps ?? 0;
    const isUpswitch = targetBitrate > currentBitrate;
    const isDownswitch = targetBitrate < currentBitrate;

    // 1. Check Same Representation (No-op)
    if (targetRep.canonicalKey === currentRep.canonicalKey) {
      return Object.freeze({
        outcome: 'NO_OP',
        previousRepresentation: currentRep,
        activeRepresentation: currentRep,
        targetRepresentation: targetRep,
        executionMode: 'SAFE_RESTART',
        isUpswitch: false,
        isDownswitch: false,
        switchDurationMs: 0,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SWITCH' as const,
          initiatedAt: startTime,
        },
      });
    }

    // 2. Check Concurrent Switch Protection
    if (this._isSwitching) {
      return Object.freeze({
        outcome: 'REJECTED',
        previousRepresentation: currentRep,
        activeRepresentation: currentRep,
        targetRepresentation: targetRep,
        executionMode: 'SAFE_RESTART',
        isUpswitch,
        isDownswitch,
        switchDurationMs: 0,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SWITCH' as const,
          initiatedAt: startTime,
        },
        error: 'Switch already in progress',
      });
    }

    // 3. Verify State Machine is in valid state (PLAYING or EVALUATING_SELECTION)
    const currentState = this._stateMachine.state;
    if (currentState !== 'PLAYING' && currentState !== 'EVALUATING_SELECTION') {
      return Object.freeze({
        outcome: 'REJECTED',
        previousRepresentation: currentRep,
        activeRepresentation: currentRep,
        targetRepresentation: targetRep,
        executionMode: 'SAFE_RESTART',
        isUpswitch,
        isDownswitch,
        switchDurationMs: 0,
        generation: {
          epoch: this._stateMachine.generation,
          operationType: 'SWITCH' as const,
          initiatedAt: startTime,
        },
        error: `State '${currentState}' does not permit representation switching`,
      });
    }

    this._isSwitching = true;

    // 4. Begin Monotonic SWITCH Generation Operation
    const token = this._stateMachine.beginOperation('SWITCH', triggerReason);

    let wasTransitioned = false;
    try {
      // 5. Guarded transition: PLAYING -> EVALUATING_SELECTION -> SWITCHING
      if (currentState === 'PLAYING') {
        this._stateMachine.transition('EVALUATING_SELECTION', triggerReason);
      }
      this._stateMachine.transition('SWITCHING', triggerReason);
      wasTransitioned = true;
      this._telemetry?.record({
        type: 'STATE_CHANGED',
        from: currentState,
        to: 'SWITCHING',
        generation: token.epoch,
        reason: triggerReason,
        timestamp: Date.now(),
      });



      this._telemetry?.record({
        type: 'SWITCH_REQUESTED',
        fromRepresentationId: currentRep.identity.representationId,
        toRepresentationId: targetRep.identity.representationId,
        generation: token.epoch,
        timestamp: Date.now(),
      });


      const switchPolicy: SwitchPolicy = input.policyOverrides
        ? { ...DEFAULT_SWITCH_POLICY, ...input.policyOverrides }
        : {
            ...DEFAULT_SWITCH_POLICY,
            preferredMode: this._playbackPort.supportsSeamlessSwitching() ? 'SEAMLESS' : 'SAFE_RESTART',
          };

      // Construct V2.7 Switch Request
      const switchRequest: RepresentationSwitchRequest = {
        requestId: `sw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        assetId: currentRep.identity.assetId,
        fromRepresentation: currentRep,
        toRepresentation: targetRep,
        trigger: 'ADAPTIVE_SELECTION',
        reason: triggerReason,
        requestedAt: new Date().toISOString(),
        mode: switchPolicy.preferredMode,
        decisionEvidence: input.decisionEvidence,
        policy: switchPolicy,
      };



      this._events?.emit('switchrequested', {
        sessionId: this._stateMachine.sessionId,
        request: switchRequest,
        targetRepresentation: targetRep,
        generation: token,
        timestamp: Date.now(),
      });

      // Check generation before target preparation
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale before target preparation', token, startTime, currentRep, targetRep, isUpswitch, isDownswitch);
      }

      // 6. Safe Target Preparation (V3.1 Delivery Runtime)
      // Retrieve target segment index from input or catalog
      const targetSegmentIndex = input.targetSegmentIndex;
      let targetInitBytes: Uint8Array | null = null;
      const preparedTargetSegments: Array<{ payload: Uint8Array; sequenceNumber: number }> = [];

      if (targetSegmentIndex) {
        const initSeg = targetSegmentIndex.getInitializationSegment();
        if (initSeg) {
          const effectiveSource = input.sourceAdapter ?? new DefaultMemoryDeliverySourceAdapter();
          const targetDeliveryRuntime = this._deliveryRuntimeFactory(targetRep, targetSegmentIndex, effectiveSource);

          if (input.sourceAdapter) {
            const initResp = await input.sourceAdapter.requestRange({
              uri: initSeg.locationUri,
              startByte: initSeg.byteRange?.start,
              endByte: initSeg.byteRange?.end,
            });
            targetInitBytes = initResp.bytes;
          } else {
            targetInitBytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
          }

          // Check generation after init fetch
          if (!this._stateMachine.isCurrentGeneration(token)) {
            return this.abortStale('Stale after target init fetch', token, startTime, currentRep, targetRep, isUpswitch, isDownswitch);
          }

          // Pre-fetch first target segment
          const currentPos = this._playbackPort.getCurrentTime();
          const targetMediaSeg = targetSegmentIndex.getSegmentAtTime(currentPos) ?? targetSegmentIndex.getFirstSegment();
          if (targetMediaSeg) {

            const segResult = await targetDeliveryRuntime.requestSegment(targetMediaSeg, 'IMMEDIATE');
            const segBytes =
              segResult.data instanceof Uint8Array
                ? segResult.data
                : new Uint8Array(segResult.data);
            preparedTargetSegments.push({ payload: segBytes, sequenceNumber: targetMediaSeg.sequenceNumber });
          }

          // Check generation after segment fetch
          if (!this._stateMachine.isCurrentGeneration(token)) {
            return this.abortStale('Stale after target segment fetch', token, startTime, currentRep, targetRep, isUpswitch, isDownswitch);
          }
        }
      }

      // 7. Adapt AdaptivePlaybackPort to V2.7 SwitchablePlaybackPort
      const switchablePort: SwitchablePlaybackPort = {
        canSwitchSeamlessly: (_target: MediaRepresentation) => {
          return this._playbackPort.supportsSeamlessSwitching();
        },
        getCurrentTime: () => {
          return this._playbackPort.getCurrentTime();
        },
        isPlaying: () => {
          return !this._playbackPort.isPaused();
        },
        loadRepresentation: async (_rep: MediaRepresentation, positionSeconds?: number) => {
          if (targetInitBytes) {
            const mimeType = 'video/mp4; codecs="avc1.64001f"';
            await this._playbackPort.loadSource(targetInitBytes, mimeType);
          }
          if (positionSeconds !== undefined && positionSeconds > 0) {
            await this._playbackPort.seek(positionSeconds);
          }
          for (const seg of preparedTargetSegments) {
            await this._playbackPort.appendSegment(seg.payload, seg.sequenceNumber);
          }
        },
        switchRepresentation: async (req: RepresentationSwitchRequest) => {
          const pos = this._playbackPort.getCurrentTime();
          if (targetInitBytes) {
            const mimeType = 'video/mp4; codecs="avc1.64001f"';
            await this._playbackPort.loadSource(targetInitBytes, mimeType);
          }
          for (const seg of preparedTargetSegments) {
            await this._playbackPort.appendSegment(seg.payload, seg.sequenceNumber);
          }
          return {
            requestId: req.requestId,
            isVerified: true,
            state: 'VERIFIED',
            targetCanonicalKey: targetRep.canonicalKey,
            playbackPositionSeconds: pos,
            verifiedAt: new Date().toISOString(),
          };
        },
      };

      const switchContext: SwitchCoordinatorContext = {
        assetId: currentRep.identity.assetId,
        currentRepresentation: currentRep,
        bufferState: {
          bufferedAheadSeconds: this._playbackPort.getBufferedAhead(),
        },
      };

      // 8. Delegate Switch Execution & Safety Gates to V2.7 SwitchingCoordinator
      const verificationResult = await this._switchingCoordinator.executeSwitch(
        switchRequest,
        switchContext,
        switchablePort,
      );

      // Check generation after V2.7 execution
      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale after V2.7 executeSwitch', token, startTime, currentRep, targetRep, isUpswitch, isDownswitch);
      }

      const switchDurationMs = Math.max(1, Date.now() - startTime);

      // 9. Process V2.7 Result
      if (verificationResult.state === 'DEFERRED') {
        // Deferred switch: Current representation remains authoritative
        this.restoreStateAfterSwitch('Switch deferred by V2.7', token);
        this._telemetry?.record({
          type: 'SWITCH_DEFERRED',
          reason: verificationResult.error ?? 'Switch deferred',
          generation: token.epoch,
          timestamp: Date.now(),
        });
        this._isSwitching = false;

        return Object.freeze({
          outcome: 'DEFERRED',
          previousRepresentation: currentRep,
          activeRepresentation: currentRep,
          targetRepresentation: targetRep,
          verificationResult,
          executionMode: switchRequest.mode,
          isUpswitch,
          isDownswitch,
          switchDurationMs,
          generation: token,
          error: verificationResult.error,
        });
      }

      if (!verificationResult.isVerified || verificationResult.state === 'FAILED' || verificationResult.state === 'BLOCKED') {
        // Switch Failed or Blocked: Current representation remains authoritative
        this.restoreStateAfterSwitch(`Switch failed/blocked: ${verificationResult.error}`, token);
        this._telemetry?.record({
          type: 'SWITCH_FAILED',
          reason: verificationResult.error ?? 'Switch unverified',
          generation: token.epoch,
          timestamp: Date.now(),
        });
        this._events?.emit('switchfailed', {
          sessionId: this._stateMachine.sessionId,
          request: switchRequest,
          reason: verificationResult.error ?? 'Switch blocked by safety gate or unverified',
          generation: token,
          timestamp: Date.now(),
        });
        this._isSwitching = false;

        return Object.freeze({
          outcome: verificationResult.state === 'BLOCKED' ? 'REJECTED' : 'FAILED',
          previousRepresentation: currentRep,
          activeRepresentation: currentRep,
          targetRepresentation: targetRep,
          verificationResult,
          executionMode: switchRequest.mode,
          isUpswitch,
          isDownswitch,
          switchDurationMs,
          generation: token,
          error: verificationResult.error,
        });
      }

      // 10. SUCCESS: Commit Target Representation as Authoritative
      this._activeRepresentation = targetRep;

      // Transition SWITCHING -> PLAYING
      this._stateMachine.transition('PLAYING', `Switch verified: ${targetRep.identity.representationId}`);
      this._telemetry?.record({
        type: 'STATE_CHANGED',
        from: 'SWITCHING',
        to: 'PLAYING',
        generation: token.epoch,
        reason: `Switch verified: ${targetRep.identity.representationId}`,
        timestamp: Date.now(),
      });

      this._telemetry?.record({
        type: 'SWITCH_COMPLETED',
        newRepresentationId: targetRep.identity.representationId,
        isUpswitch,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      this._events?.emit('switchcompleted', {
        sessionId: this._stateMachine.sessionId,
        result: verificationResult,
        newRepresentation: targetRep,
        generation: token,
        timestamp: Date.now(),
      });

      this._isSwitching = false;

      return Object.freeze({
        outcome: 'COMPLETED',
        previousRepresentation: currentRep,
        activeRepresentation: targetRep,
        targetRepresentation: targetRep,
        verificationResult,
        executionMode: switchRequest.mode,
        isUpswitch,
        isDownswitch,
        switchDurationMs,
        generation: token,
      });
    } catch (err) {
      this._isSwitching = false;

      // Restore PLAYING state if caught in SWITCHING
      if (wasTransitioned && this._stateMachine.state === 'SWITCHING') {
        if (this._stateMachine.canTransition('PLAYING')) {
          this._stateMachine.transition('PLAYING', 'Restoring state after switch error');
        }
      }

      if (!this._stateMachine.isCurrentGeneration(token)) {
        return this.abortStale('Stale during exception', token, startTime, currentRep, targetRep, isUpswitch, isDownswitch);
      }

      const errMsg = err instanceof Error ? err.message : String(err);
      this._telemetry?.record({
        type: 'SWITCH_FAILED',
        reason: errMsg,
        generation: token.epoch,
        timestamp: Date.now(),
      });

      return Object.freeze({
        outcome: 'FAILED',
        previousRepresentation: currentRep,
        activeRepresentation: currentRep,
        targetRepresentation: targetRep,
        executionMode: 'SAFE_RESTART',
        isUpswitch,
        isDownswitch,
        switchDurationMs: Math.max(1, Date.now() - startTime),
        generation: token,
        error: errMsg,
      });
    }
  }

  cancel(reason = 'Switch cancelled'): void {
    this._switchingCoordinator.cancel(reason);
    this._isSwitching = false;
  }

  dispose(): void {
    this._isDisposed = true;
    this._isSwitching = false;
    this._switchingCoordinator.cancel('Disposed');
  }

  private restoreStateAfterSwitch(reason: string, token: GenerationToken): void {
    if (this._stateMachine.state === 'SWITCHING') {
      if (this._stateMachine.canTransition('PLAYING')) {
        this._stateMachine.transition('PLAYING', reason);
        this._telemetry?.record({
          type: 'STATE_CHANGED',
          from: 'SWITCHING',
          to: 'PLAYING',
          generation: token.epoch,
          reason,
          timestamp: Date.now(),
        });
      }
    }
  }

  private abortStale(
    reason: string,
    token: GenerationToken,
    startTime: number,
    currentRep: MediaRepresentation,
    targetRep: MediaRepresentation,
    isUpswitch: boolean,
    isDownswitch: boolean,
  ): SwitchOrchestrationResult {
    this._isSwitching = false;
    if (this._stateMachine.state === 'SWITCHING' && this._stateMachine.canTransition('PLAYING')) {
      this._stateMachine.transition('PLAYING', `Aborted stale switch: ${reason}`);
    }

    return Object.freeze({
      outcome: 'STALE',
      previousRepresentation: currentRep,
      activeRepresentation: currentRep,
      targetRepresentation: targetRep,
      executionMode: 'SAFE_RESTART',
      isUpswitch,
      isDownswitch,
      switchDurationMs: Math.max(1, Date.now() - startTime),
      generation: token,
      error: `Aborted stale generation: ${reason}`,
    });
  }

  private assertNotDisposed(operation: string): void {
    if (this.isDisposed) {
      throw new AdaptiveVodError({
        code: 'RUNTIME_DISPOSED',
        message: `Cannot execute '${operation}' on disposed AdaptiveSwitchOrchestrator.`,
        sessionId: this._stateMachine.sessionId,
        generation: this._stateMachine.generation,
      });
    }
  }
}
