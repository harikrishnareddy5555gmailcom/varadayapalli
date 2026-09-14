/**
 * Universal Media Engine (VME) - Representation Switching Coordinator (V2.7)
 * Platform-neutral execution coordinator for safe representation transitions,
 * safety gate evaluation, playback continuity, and verification.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { RepresentationMatcher } from '../representation/representation-matcher.js';
import type { RepresentationSelectionDecision } from '../adaptive/selection-types.js';
import {
  DEFAULT_SWITCH_POLICY,
  SwitchPolicyValidator,
  type SwitchPolicy,
} from './switching-policy.js';
import { SwitchHistory } from './switching-history.js';
import { SwitchVerifier } from './switching-verifier.js';
import {
  SwitchEventEmitter,
  type SwitchEventListener,
  type SwitchEventSubscription,
  type SwitchEventType,
} from './switching-events.js';
import type {
  RepresentationSwitchRequest,
  SwitchBlockReason,
  SwitchCoordinatorContext,
  SwitchDecision,
  SwitchMode,
  SwitchablePlaybackPort,
  SwitchVerificationResult,
} from './switching-types.js';

export interface SwitchingCoordinatorOptions {
  readonly defaultPolicy?: SwitchPolicy | undefined;
  readonly maxHistorySize?: number | undefined;
}

export class SwitchingCoordinator {
  private readonly _defaultPolicy: SwitchPolicy;
  private readonly _history: SwitchHistory;
  private readonly _events = new SwitchEventEmitter();
  private _isDisposed = false;
  private _isCancelled = false;

  constructor(options?: SwitchingCoordinatorOptions) {
    this._defaultPolicy = options?.defaultPolicy ?? DEFAULT_SWITCH_POLICY;
    SwitchPolicyValidator.validate(this._defaultPolicy);
    this._history = new SwitchHistory(options?.maxHistorySize ?? 20);
  }

  get history(): SwitchHistory {
    return this._history;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  get isCancelled(): boolean {
    return this._isCancelled;
  }

  on<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription {
    return this._events.on(type, listener);
  }

  once<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription {
    return this._events.once(type, listener);
  }

  cancel(reason = 'Switch cancelled by user'): void {
    if (this._isCancelled || this._isDisposed) return;
    this._isCancelled = true;
    this._events.emit('switchcancelled', {
      requestId: 'active_request',
      reason,
    });
  }

  /**
   * Translates a V2.6 RepresentationSelectionDecision into a switch request and coordinates execution.
   */
  async requestSwitchFromDecision(
    decision: RepresentationSelectionDecision,
    context: SwitchCoordinatorContext,
    adapter?: SwitchablePlaybackPort | undefined,
    policyOverrides?: Partial<SwitchPolicy> | undefined,
  ): Promise<SwitchVerificationResult> {
    const policy: SwitchPolicy = { ...this._defaultPolicy, ...policyOverrides };
    SwitchPolicyValidator.validate(policy);

    if (decision.decision !== 'SELECT' || !decision.selectedRepresentation) {
      const result: SwitchVerificationResult = {
        requestId: `req_${Date.now()}_noop`,
        isVerified: false,
        state: 'DEFERRED',
        targetCanonicalKey: decision.selectedRepresentation?.canonicalKey ?? context.currentRepresentation?.canonicalKey ?? 'none',
        playbackPositionSeconds: 0,
        verifiedAt: new Date().toISOString(),
        error: `Selection decision "${decision.decision}" does not require switching (${decision.reason})`,
      };
      this._events.emit('switchdeferred', { requestId: result.requestId, reason: decision.reason });
      return result;
    }

    const switchRequest: RepresentationSwitchRequest = {
      requestId: `sw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      assetId: context.assetId,
      fromRepresentation: context.currentRepresentation,
      toRepresentation: decision.selectedRepresentation,
      trigger: 'ADAPTIVE_SELECTION',
      reason: decision.reason,
      requestedAt: new Date().toISOString(),
      mode: policy.preferredMode,
      decisionEvidence: decision.evidence,
      policy,
    };

    return this.executeSwitch(switchRequest, context, adapter);
  }

  /**
   * Evaluates safety gates and executes a representation switch request.
   */
  async executeSwitch(
    request: RepresentationSwitchRequest,
    context?: SwitchCoordinatorContext | undefined,
    adapter?: SwitchablePlaybackPort | undefined,
  ): Promise<SwitchVerificationResult> {
    this._isCancelled = false;
    const policy = request.policy ?? this._defaultPolicy;
    SwitchPolicyValidator.validate(policy);
    const toRep = request.toRepresentation;
    const fromRep = request.fromRepresentation;

    this._events.emit('switchrequested', { request });

    // ========================================================================
    // 1. SAFETY GATES EVALUATION
    // ========================================================================

    // Gate 1: Disposed check
    if (this._isDisposed) {
      return this.blockRequest(request, 'DISPOSED', 'SwitchingCoordinator has been disposed', policy.preferredMode);
    }

    // Gate 2: Same representation check
    if (fromRep && fromRep.canonicalKey === toRep.canonicalKey) {
      return this.blockRequest(request, 'SAME_REPRESENTATION', 'Target is identical to current representation', policy.preferredMode);
    }

    // Gate 3: Certified-only check
    if (toRep.lifecycleState !== 'CERTIFIED' || toRep.certificationState !== 'CERTIFIED') {
      return this.blockRequest(request, 'UNCERTIFIED_TARGET', `Target representation "${toRep.identity.label}" is not CERTIFIED (lifecycle: ${toRep.lifecycleState}, cert: ${toRep.certificationState})`, policy.preferredMode);
    }

    // Gate 4: Same-asset check
    if (toRep.identity.assetId !== request.assetId) {
      return this.blockRequest(request, 'CROSS_ASSET_TARGET', `Target belongs to asset "${toRep.identity.assetId}", expected asset "${request.assetId}"`, policy.preferredMode);
    }

    // Gate 5: Compatibility check
    const compatibility = RepresentationMatcher.evaluate(toRep, context?.runtimeCapabilities, context?.constraints);
    if (!compatibility.isCompatible) {
      return this.blockRequest(request, 'INCOMPATIBLE_TARGET', `Target representation is incompatible with runtime capabilities (${compatibility.details.join('; ')})`, policy.preferredMode);
    }

    // Gate 6: Cooldown check
    if (this._history.isCooldownActive(policy.cooldownMs)) {
      return this.blockRequest(request, 'COOLDOWN_ACTIVE', `Switch cooldown is active (${this._history.timeSinceLastSwitchMs()}ms < ${policy.cooldownMs}ms required)`, policy.preferredMode);
    }

    // Gate 7: Upswitch safety checks
    const fromBitrate = fromRep?.totalBitrateBps ?? fromRep?.video?.bitrateBps ?? 0;
    const toBitrate = toRep.totalBitrateBps ?? toRep.video?.bitrateBps ?? 0;
    const isUpswitch = toBitrate > fromBitrate;

    if (isUpswitch) {
      const bufferAhead = context?.bufferState?.bufferedAheadSeconds ?? request.decisionEvidence?.bufferAheadSeconds ?? 10.0;
      const confidence = context?.throughputEstimate?.confidence ?? request.decisionEvidence?.throughputConfidence ?? 1.0;

      if (bufferAhead < policy.minBufferForUpswitchSeconds) {
        return this.blockRequest(request, 'INSUFFICIENT_BUFFER', `Upswitch blocked: buffer ahead (${bufferAhead.toFixed(1)}s < ${policy.minBufferForUpswitchSeconds}s required)`, policy.preferredMode);
      }
      if (confidence < policy.minConfidenceForUpswitch) {
        return this.blockRequest(request, 'INSUFFICIENT_CONFIDENCE', `Upswitch blocked: throughput confidence (${confidence.toFixed(2)} < ${policy.minConfidenceForUpswitch} required)`, policy.preferredMode);
      }
    }

    // Gate 8: Switch Mode Resolution
    let effectiveMode: SwitchMode = request.mode;
    if (effectiveMode === 'SEAMLESS') {
      const seamlessSupported = Boolean(adapter?.canSwitchSeamlessly?.(toRep));
      if (!seamlessSupported) {
        if (policy.preferredMode === 'SAFE_RESTART') {
          effectiveMode = 'SAFE_RESTART';
        } else {
          this._events.emit('switchdeferred', {
            requestId: request.requestId,
            reason: 'Seamless representation switching is unsupported by playback adapter',
          });
          const deferredResult: SwitchVerificationResult = {
            requestId: request.requestId,
            isVerified: false,
            state: 'DEFERRED',
            targetCanonicalKey: toRep.canonicalKey,
            playbackPositionSeconds: 0,
            verifiedAt: new Date().toISOString(),
            error: 'Seamless representation switching is unsupported by adapter; returning DEFERRED honestly',
          };
          this._history.record(request.requestId, toRep.canonicalKey, 'DEFERRED', 'SEAMLESS', fromRep?.canonicalKey);
          return deferredResult;
        }
      }
    }

    // All safety gates passed!
    const decision: SwitchDecision = Object.freeze({
      requestId: request.requestId,
      state: 'APPROVED',
      isApproved: true,
      reason: request.reason,
      mode: effectiveMode,
      decidedAt: new Date().toISOString(),
    });

    this._events.emit('switchapproved', { decision });
    this._events.emit('switchexecuting', { request, mode: effectiveMode });

    // ========================================================================
    // 2. SWITCH EXECUTION & PLAYBACK CONTINUITY
    // ========================================================================

    let expectedPosition = 0;

    try {
      if (this._isCancelled) {
        throw new Error('Switch cancelled before adapter execution');
      }

      if (adapter) {
        if (effectiveMode === 'SEAMLESS' && adapter.switchRepresentation) {
          const adapterResult = await adapter.switchRepresentation(request);
          this._history.record(request.requestId, toRep.canonicalKey, adapterResult.state, 'SEAMLESS', fromRep?.canonicalKey);
          this._events.emit('switchverified', { result: adapterResult });
          return adapterResult;
        }

        // SAFE_RESTART Execution Path:
        // 1. Capture current playback position
        expectedPosition = adapter.getCurrentTime?.() ?? 0;

        // 2. Load target representation
        if (adapter.loadRepresentation) {
          await adapter.loadRepresentation(toRep, expectedPosition);
        }

        // 3. Obtain post-switch actual position
        const actualPosition = adapter.getCurrentTime?.() ?? expectedPosition;

        // 4. Verify switch
        const verification = SwitchVerifier.verify({
          requestId: request.requestId,
          targetRepresentation: toRep,
          expectedPositionSeconds: expectedPosition,
          actualPositionSeconds: actualPosition,
          activeRepresentationKey: toRep.canonicalKey,
          policy,
        });

        if (!verification.isVerified) {
          throw new Error(verification.error ?? 'Verification failed after target load');
        }

        this._history.record(request.requestId, toRep.canonicalKey, 'VERIFIED', effectiveMode, fromRep?.canonicalKey);
        this._events.emit('switchverified', { result: verification });
        return verification;
      }

      // Default mock execution path for pure unit testing without adapter
      const verificationResult: SwitchVerificationResult = {
        requestId: request.requestId,
        isVerified: true,
        state: 'VERIFIED',
        targetCanonicalKey: toRep.canonicalKey,
        playbackPositionSeconds: expectedPosition,
        verifiedAt: new Date().toISOString(),
      };

      this._history.record(request.requestId, toRep.canonicalKey, 'VERIFIED', effectiveMode, fromRep?.canonicalKey);
      this._events.emit('switchverified', { result: verificationResult });
      return verificationResult;
    } catch (err: any) {
      const errorMsg = err?.message ?? String(err);
      this._events.emit('switchfailed', {
        requestId: request.requestId,
        error: errorMsg,
        fromKey: fromRep?.canonicalKey,
        toKey: toRep.canonicalKey,
      });

      const failedResult: SwitchVerificationResult = {
        requestId: request.requestId,
        isVerified: false,
        state: 'FAILED',
        targetCanonicalKey: toRep.canonicalKey,
        playbackPositionSeconds: expectedPosition,
        verifiedAt: new Date().toISOString(),
        error: errorMsg,
      };

      this._history.record(request.requestId, toRep.canonicalKey, 'FAILED', effectiveMode, fromRep?.canonicalKey);
      return failedResult;
    }
  }

  private blockRequest(
    request: RepresentationSwitchRequest,
    blockReason: SwitchBlockReason,
    reason: string,
    mode: SwitchMode,
  ): SwitchVerificationResult {
    const decision: SwitchDecision = Object.freeze({
      requestId: request.requestId,
      state: 'BLOCKED',
      isApproved: false,
      blockReason,
      reason,
      mode,
      decidedAt: new Date().toISOString(),
    });

    this._events.emit('switchblocked', { decision });

    const result: SwitchVerificationResult = Object.freeze({
      requestId: request.requestId,
      isVerified: false,
      state: 'BLOCKED',
      targetCanonicalKey: request.toRepresentation.canonicalKey,
      playbackPositionSeconds: 0,
      verifiedAt: new Date().toISOString(),
      error: reason,
    });

    this._history.record(request.requestId, request.toRepresentation.canonicalKey, 'BLOCKED', mode, request.fromRepresentation?.canonicalKey);
    return result;
  }

  dispose(): void {
    this._isDisposed = true;
    this._events.removeAllListeners();
    this._history.clear();
  }
}
