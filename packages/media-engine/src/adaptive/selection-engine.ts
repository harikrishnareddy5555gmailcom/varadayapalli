/**
 * Universal Media Engine (VME) - Adaptive Selection Engine (V2.6)
 * Deterministic, explainable decision engine evaluating certified representations against
 * runtime capabilities, network throughput, buffer health, QoS signals, and selection policies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { RepresentationMatcher } from '../representation/representation-matcher.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import {
  DEFAULT_BALANCED_POLICY,
  SelectionPolicyValidator,
  type SelectionPolicy,
} from './selection-policy.js';
import { SelectionScorer } from './selection-score.js';
import { SelectionHistory } from './selection-history.js';
import {
  SelectionEventEmitter,
  type SelectionEventListener,
  type SelectionEventSubscription,
  type SelectionEventType,
} from './selection-events.js';
import type {
  RecommendedAction,
  RepresentationSelectionDecision,
  SelectionCandidate,
  SelectionContext,
  SelectionDecisionType,
  SelectionEvidence,
  SelectionReasonCode,
} from './selection-types.js';

export interface SelectionEngineOptions {
  readonly defaultPolicy?: SelectionPolicy | undefined;
  readonly maxHistorySize?: number | undefined;
}

export class SelectionEngine {
  private readonly _defaultPolicy: SelectionPolicy;
  private readonly _history: SelectionHistory;
  private readonly _events = new SelectionEventEmitter();

  constructor(options?: SelectionEngineOptions) {
    this._defaultPolicy = options?.defaultPolicy ?? DEFAULT_BALANCED_POLICY;
    SelectionPolicyValidator.validate(this._defaultPolicy);
    this._history = new SelectionHistory(options?.maxHistorySize ?? 20);
  }

  get history(): SelectionHistory {
    return this._history;
  }

  on<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription {
    return this._events.on(type, listener);
  }

  once<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription {
    return this._events.once(type, listener);
  }

  /**
   * Evaluates certified representations in context and produces a deterministic selection decision.
   */
  evaluate(context: SelectionContext): RepresentationSelectionDecision {
    SelectionEngine.validateContext(context);

    const policy = context.policy ?? this._defaultPolicy;
    SelectionPolicyValidator.validate(policy);

    // 1. Gather candidates (strictly from certifiedRepresentations or catalog.getCertified)
    let rawCandidates: readonly MediaRepresentation[] = [];
    if (context.certifiedRepresentations && context.certifiedRepresentations.length > 0) {
      rawCandidates = context.certifiedRepresentations;
    } else if (context.catalog && !context.catalog.isDisposed) {
      rawCandidates = context.catalog.getCertified(context.assetId);
    }

    const totalCandidateCount = rawCandidates.length;

    // 2. Strict Certification Gate: Exclude anything not CERTIFIED
    const certifiedCandidates = rawCandidates.filter(
      (r) => r.lifecycleState === 'CERTIFIED' && r.certificationState === 'CERTIFIED',
    );

    const throughput = context.throughputEstimate;
    const buffer = context.bufferState;
    const qos = context.playbackQoS;

    const evidence: SelectionEvidence = {
      throughputBps: throughput?.estimatedBps ?? 0,
      throughputConfidence: throughput?.confidence ?? 0,
      bufferAheadSeconds: buffer?.bufferedAheadSeconds ?? 0,
      qosScore: qos?.score,
      qosClassification: qos?.classification,
      totalCandidateCount,
      certifiedCandidateCount: certifiedCandidates.length,
      compatibleCandidateCount: 0,
      sustainableCandidateCount: 0,
    };

    // 3. Handle Empty Certified List
    if (certifiedCandidates.length === 0) {
      const reasonCodes: readonly SelectionReasonCode[] = totalCandidateCount === 0
        ? ['INSUFFICIENT_EVIDENCE']
        : ['CERTIFIED_ONLY', 'NO_SAFE_CANDIDATE'];

      const decision: RepresentationSelectionDecision = Object.freeze({
        decision: (totalCandidateCount === 0 ? 'INSUFFICIENT_EVIDENCE' : 'NO_SAFE_REPRESENTATION') as SelectionDecisionType,
        selectedRepresentation: undefined,
        currentRepresentation: context.currentRepresentation,
        recommendedAction: 'WAIT_FOR_EVIDENCE',
        reason: totalCandidateCount === 0
          ? 'No media representations provided in context or catalog'
          : 'No certified representations found (uncertified/rejected representations cannot be selected)',
        reasonCodes,
        confidence: 1.0,
        candidates: [],
        evidence: Object.freeze(evidence),
        evaluatedAt: new Date().toISOString(),
      });

      this._history.recordDecision(decision);
      this._events.emit('selectionevaluated', { decision });
      return decision;
    }

    // 4. Score and Evaluate each certified candidate
    const scoredCandidates: SelectionCandidate[] = [];

    for (const rep of certifiedCandidates) {
      const compatibility = RepresentationMatcher.evaluate(
        rep,
        context.runtimeCapabilities,
        context.constraints,
      );

      const candidate = SelectionScorer.evaluateCandidate({
        representation: rep,
        compatibility,
        throughput,
        buffer,
        qos,
        currentRepresentation: context.currentRepresentation,
        policy,
      });

      scoredCandidates.push(candidate);
    }

    // Count compatible & sustainable candidates for evidence snapshot
    (evidence as any).compatibleCandidateCount = scoredCandidates.filter((c) => c.compatibility.isCompatible).length;
    (evidence as any).sustainableCandidateCount = scoredCandidates.filter((c) => c.isSustainable).length;

    // 5. Deterministic sorting: Score descending, Height descending, Bitrate descending, Canonical Key ascending
    const sortedCandidates = [...scoredCandidates].sort((a, b) => {
      if (a.score !== b.score) {
        return b.score - a.score;
      }
      const aHeight = a.representation.video?.height ?? 0;
      const bHeight = b.representation.video?.height ?? 0;
      if (aHeight !== bHeight) {
        return bHeight - aHeight;
      }
      const aBitrate = a.representation.totalBitrateBps ?? a.representation.video?.bitrateBps ?? 0;
      const bBitrate = b.representation.totalBitrateBps ?? b.representation.video?.bitrateBps ?? 0;
      if (aBitrate !== bBitrate) {
        return bBitrate - aBitrate;
      }
      return a.representation.canonicalKey.localeCompare(b.representation.canonicalKey);
    });

    const topCandidate = sortedCandidates[0]!;

    // 6. Handle case where all candidates are incompatible / score == 0
    if (topCandidate.score === 0 || !topCandidate.compatibility.isCompatible) {
      const reasonCodes: readonly SelectionReasonCode[] = ['DECODER_UNSUPPORTED', 'NO_SAFE_CANDIDATE'];
      const decision: RepresentationSelectionDecision = Object.freeze({
        decision: 'NO_SAFE_REPRESENTATION',
        selectedRepresentation: undefined,
        currentRepresentation: context.currentRepresentation,
        recommendedAction: 'HALT',
        reason: 'All available certified representations are incompatible with current device capabilities',
        reasonCodes,
        confidence: 1.0,
        candidates: Object.freeze(sortedCandidates),
        evidence: Object.freeze(evidence),
        evaluatedAt: new Date().toISOString(),
      });

      this._history.recordDecision(decision);
      this._events.emit('selectionevaluated', { decision });
      return decision;
    }

    // 7. Evaluate against Current Representation (Hysteresis, Upswitch & Downswitch protection)
    const currentRep = context.currentRepresentation;
    const currentCandidate = currentRep
      ? sortedCandidates.find((c) => c.representation.canonicalKey === currentRep.canonicalKey)
      : undefined;

    let decisionType: SelectionDecisionType = 'SELECT';
    let recommendedAction: RecommendedAction = 'SWITCH';
    let finalSelectedRep: MediaRepresentation = topCandidate.representation;
    const finalReasonCodes: SelectionReasonCode[] = [...topCandidate.reasons];
    let finalReason = topCandidate.details;

    if (currentRep && currentCandidate) {
      const currentBitrate = currentRep.totalBitrateBps ?? currentRep.video?.bitrateBps ?? 1_000_000;
      const proposedBitrate = topCandidate.representation.totalBitrateBps ?? topCandidate.representation.video?.bitrateBps ?? 1_000_000;
      const isUpswitch = proposedBitrate > currentBitrate;
      const isDownswitch = proposedBitrate < currentBitrate;

      if (topCandidate.representation.canonicalKey === currentRep.canonicalKey) {
        // Top candidate is already current representation
        decisionType = 'KEEP_CURRENT';
        recommendedAction = 'MAINTAIN';
        finalReason = 'Current representation remains optimal and sustainable';
        finalReasonCodes.push('CURRENT_REPRESENTATION_SAFE');
      } else if (isUpswitch) {
        // Upswitch safety checks:
        // 1. Throughput margin check
        const throughputBps = throughput?.estimatedBps ?? 0;
        const confidence = throughput?.confidence ?? 0;
        const bufferAhead = buffer?.bufferedAheadSeconds ?? 0;

        const hasHeadroom = throughputBps >= proposedBitrate * policy.upswitchThroughputMargin;
        const hasBuffer = bufferAhead >= policy.minBufferForUpswitchSeconds;
        const hasConfidence = confidence >= policy.minThroughputConfidence;

        if (!hasHeadroom) {
          decisionType = 'KEEP_CURRENT';
          recommendedAction = 'MAINTAIN';
          finalSelectedRep = currentRep;
          finalReasonCodes.push('UPSWITCH_HEADROOM_INSUFFICIENT', 'CURRENT_REPRESENTATION_SAFE');
          finalReason = `Upswitch to ${topCandidate.representation.identity.label} blocked: insufficient network headroom (${throughputBps} bps < ${Math.round(proposedBitrate * policy.upswitchThroughputMargin)} bps required)`;
        } else if (!hasBuffer) {
          decisionType = 'KEEP_CURRENT';
          recommendedAction = 'MAINTAIN';
          finalSelectedRep = currentRep;
          finalReasonCodes.push('UPSWITCH_BUFFER_INSUFFICIENT', 'CURRENT_REPRESENTATION_SAFE');
          finalReason = `Upswitch to ${topCandidate.representation.identity.label} blocked: buffer ahead (${bufferAhead.toFixed(1)}s < ${policy.minBufferForUpswitchSeconds}s required)`;
        } else if (!hasConfidence) {
          decisionType = 'KEEP_CURRENT';
          recommendedAction = 'MAINTAIN';
          finalSelectedRep = currentRep;
          finalReasonCodes.push('THROUGHPUT_LOW_CONFIDENCE', 'CURRENT_REPRESENTATION_SAFE');
          finalReason = `Upswitch to ${topCandidate.representation.identity.label} held: throughput confidence too low (${confidence.toFixed(2)})`;
        } else {
          // Check Hysteresis Hold Count
          const consecutive = this._history.trackProposedCandidate(topCandidate.representation.canonicalKey);

          if (consecutive < policy.hysteresisHoldEvaluations) {
            decisionType = 'KEEP_CURRENT';
            recommendedAction = 'MAINTAIN';
            finalSelectedRep = currentRep;
            finalReasonCodes.push('HYSTERESIS_ACTIVE', 'CURRENT_REPRESENTATION_SAFE');
            finalReason = `Upswitch to ${topCandidate.representation.identity.label} held by hysteresis (${consecutive}/${policy.hysteresisHoldEvaluations} required evaluations)`;
            this._events.emit('selectionheld', {
              currentKey: currentRep.canonicalKey,
              proposedKey: topCandidate.representation.canonicalKey,
              holdCount: consecutive,
              requiredHolds: policy.hysteresisHoldEvaluations,
            });
          } else {
            // Upswitch confirmed!
            decisionType = 'SELECT';
            recommendedAction = 'SWITCH';
            finalReason = `Safe upswitch to ${topCandidate.representation.identity.label} with proven headroom and buffer health`;
          }
        }
      } else if (isDownswitch) {
        // Downswitch: immediate if buffer is critical or network degraded
        decisionType = 'SELECT';
        recommendedAction = buffer?.isBufferCritical || (buffer && buffer.bufferedAheadSeconds <= policy.criticalBufferThresholdSeconds)
          ? 'FALLBACK_LOWEST'
          : 'SWITCH';
        finalReason = `Downswitch to ${topCandidate.representation.identity.label} for playback safety and buffer recovery`;
      }
    } else if (!currentRep) {
      // Startup selection: select top candidate
      decisionType = 'SELECT';
      recommendedAction = 'SWITCH';
      finalReason = `Initial startup selection: ${topCandidate.representation.identity.label}`;
    }

    const decision: RepresentationSelectionDecision = Object.freeze({
      decision: decisionType,
      selectedRepresentation: finalSelectedRep,
      currentRepresentation: context.currentRepresentation,
      recommendedAction,
      reason: finalReason,
      reasonCodes: Object.freeze(Array.from(new Set(finalReasonCodes))),
      confidence: Math.max(0.1, Math.min(1.0, (throughput?.confidence ?? 0.8))),
      candidates: Object.freeze(sortedCandidates),
      evidence: Object.freeze(evidence),
      evaluatedAt: new Date().toISOString(),
    });

    // Record decision and emit events
    this._history.recordDecision(decision);
    this._events.emit('selectionevaluated', { decision });

    if (currentRep && decision.selectedRepresentation && currentRep.canonicalKey !== decision.selectedRepresentation.canonicalKey) {
      this._events.emit('selectionchanged', {
        fromKey: currentRep.canonicalKey,
        toKey: decision.selectedRepresentation.canonicalKey,
        reason: decision.reason,
      });
    }

    return decision;
  }

  private static validateContext(context: SelectionContext): void {
    if (!context) {
      throw new Error('SelectionContext is required');
    }
    if (!context.assetId || typeof context.assetId !== 'string' || context.assetId.trim() === '') {
      throw new Error('SelectionContext requires a valid non-empty assetId');
    }
  }
}
