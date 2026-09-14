/**
 * Universal Media Engine (VME) - Adaptive Candidate Scorer (V2.6)
 * Pure deterministic multi-factor scoring for representation candidates.
 * Prioritizes: Playback Safety > Decoder Compatibility > Buffer Stability > Network Sustainability > QoS > Quality.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaRepresentation, RepresentationCompatibility } from '../representation/representation-types.js';
import type {
  BufferSignal,
  QoSSignal,
  SelectionCandidate,
  SelectionReasonCode,
  ThroughputSignal,
} from './selection-types.js';
import type { SelectionPolicy } from './selection-policy.js';

export interface ScoreInput {
  readonly representation: MediaRepresentation;
  readonly compatibility: RepresentationCompatibility;
  readonly throughput?: ThroughputSignal | undefined;
  readonly buffer?: BufferSignal | undefined;
  readonly qos?: QoSSignal | undefined;
  readonly currentRepresentation?: MediaRepresentation | undefined;
  readonly policy: SelectionPolicy;
}

export class SelectionScorer {
  /**
   * Evaluates and scores a candidate representation deterministically.
   * Returns a complete SelectionCandidate with score in [0, 100].
   */
  static evaluateCandidate(input: ScoreInput): SelectionCandidate {
    const { representation, compatibility, throughput, buffer, qos, currentRepresentation, policy } = input;
    const reasons: SelectionReasonCode[] = [];
    const details: string[] = [];

    // 1. Decoder Compatibility Check
    if (compatibility.overallStatus === 'UNSUPPORTED') {
      reasons.push('DECODER_UNSUPPORTED');
      return {
        representation,
        compatibility,
        isSustainable: false,
        isBufferSafe: false,
        isQoSSafe: false,
        score: 0,
        reasons,
        details: 'Explicitly unsupported by device decoder/platform capabilities',
      };
    }
    reasons.push('DECODER_COMPATIBLE');

    // 2. Network Sustainability Evaluation
    const repBitrate = Math.max(1, representation.totalBitrateBps || (representation.video?.bitrateBps ?? 1_000_000));
    const throughputBps = throughput && Number.isFinite(throughput.estimatedBps) && throughput.estimatedBps > 0
      ? throughput.estimatedBps
      : 0;
    const confidence = throughput && Number.isFinite(throughput.confidence) ? throughput.confidence : 0;

    let networkScore = 50; // Neutral default when no throughput signal exists
    let isSustainable = true;

    if (throughputBps > 0) {
      const ratio = throughputBps / repBitrate;
      if (ratio >= policy.upswitchThroughputMargin) {
        // Generous headroom: sustainable, score normalized so higher resolutions can compete
        networkScore = Math.min(90, 75 + Math.min(15, (ratio - policy.upswitchThroughputMargin) * 5));
        reasons.push('THROUGHPUT_SUSTAINABLE');
        details.push(`Sustainable network headroom (${ratio.toFixed(2)}x required bitrate)`);
      } else if (ratio >= 1.0) {
        // Barely sustainable
        networkScore = 50 + (ratio - 1.0) * 25;
        reasons.push('THROUGHPUT_SUSTAINABLE');
        details.push(`Adequate throughput (${ratio.toFixed(2)}x required bitrate)`);
      } else {
        // Unsustainable
        networkScore = Math.max(0, ratio * 20);
        isSustainable = false;
        reasons.push('THROUGHPUT_INSUFFICIENT');
        details.push(`Throughput below required bitrate (${ratio.toFixed(2)}x)`);
      }

      if (confidence < policy.minThroughputConfidence) {
        reasons.push('THROUGHPUT_LOW_CONFIDENCE');
      }
    }

    // 3. Buffer Safety Evaluation
    const bufferSeconds = buffer && Number.isFinite(buffer.bufferedAheadSeconds) && buffer.bufferedAheadSeconds >= 0
      ? buffer.bufferedAheadSeconds
      : 5.0; // Assume moderate buffer if unmeasured
    let bufferScore = 50;
    let isBufferSafe = true;

    if (buffer) {
      if (bufferSeconds <= policy.criticalBufferThresholdSeconds || buffer.isBufferCritical) {
        isBufferSafe = false;
        reasons.push('BUFFER_CRITICAL');
        // In critical buffer, lower bitrates get massive priority to drain safely
        const bitratePenalty = (repBitrate / 1_000_000) * 30;
        bufferScore = Math.max(0, 100 - bitratePenalty);
        details.push(`Buffer critical (${bufferSeconds.toFixed(1)}s ahead)`);
      } else if (buffer.isBufferLow || bufferSeconds < policy.minBufferForUpswitchSeconds) {
        reasons.push('BUFFER_LOW');
        bufferScore = 40 + (bufferSeconds / policy.minBufferForUpswitchSeconds) * 30;
        details.push(`Buffer low (${bufferSeconds.toFixed(1)}s ahead)`);
      } else {
        reasons.push('BUFFER_HEALTHY');
        bufferScore = Math.min(100, 70 + (bufferSeconds - policy.minBufferForUpswitchSeconds) * 5);
        details.push(`Buffer healthy (${bufferSeconds.toFixed(1)}s ahead)`);
      }
    }

    // 4. QoS Conditions
    let qosScore = 70;
    let isQoSSafe = true;

    if (qos) {
      if (qos.classification === 'EXCELLENT' || qos.classification === 'GOOD') {
        qosScore = 90;
        reasons.push('QOS_STABLE');
      } else if (qos.classification === 'DEGRADED' || qos.classification === 'POOR' || qos.classification === 'FAILED') {
        isQoSSafe = false;
        reasons.push('QOS_DEGRADED');

        const rootCauses = qos.rootCauses ?? [];
        if (rootCauses.includes('NETWORK_LIMITATION') || rootCauses.includes('BUFFER_STARVATION')) {
          reasons.push('NETWORK_LIMITATION');
          // Penalize high bitrates
          qosScore = Math.max(0, 70 - (repBitrate / 100_000));
        } else if (rootCauses.includes('DECODER_LIMITATION')) {
          reasons.push('DECODER_LIMITATION');
          // Penalize high resolution / frame rate
          const height = representation.video?.height ?? 1080;
          qosScore = Math.max(0, 80 - (height / 15));
        } else if (rootCauses.includes('RESOURCE_PRESSURE')) {
          reasons.push('RESOURCE_PRESSURE');
          qosScore = 30;
        } else if (rootCauses.includes('ENVIRONMENT_LIMITATION')) {
          // Environment-only limitation (e.g. background tab / compositor throttled) does NOT degrade media score
          qosScore = 70;
          isQoSSafe = true;
        } else {
          qosScore = 30;
        }
      }
    }

    // 5. Visual Quality & Resolution Weight
    const height = representation.video?.height ?? 720;
    const resolutionScore = isSustainable && isBufferSafe && isQoSSafe
      ? Math.min(100, (height / 1080) * 80 + (repBitrate / 8_000_000) * 20)
      : (height / 1080) * 20;

    // 6. Current Representation Stability Affinity Bonus
    let affinityBonus = 0;
    const isCurrent = Boolean(
      currentRepresentation && currentRepresentation.canonicalKey === representation.canonicalKey,
    );

    if (isCurrent && isSustainable && isBufferSafe && isQoSSafe) {
      affinityBonus = 12; // Moderate stability bonus to prevent rapid churning
      reasons.push('CURRENT_REPRESENTATION_SAFE');
    }

    // 7. Weighted Composite Score
    // Weights: Safety (50%), Stability (30%), Quality (20%)
    const safetyComponent = (networkScore * 0.5 + bufferScore * 0.5) * policy.safetyWeight;
    const stabilityComponent = (qosScore + affinityBonus) * policy.stabilityWeight;
    const qualityComponent = resolutionScore * policy.qualityWeight;

    const rawComposite = safetyComponent + stabilityComponent + qualityComponent;
    const finalScore = Math.round(Math.max(0, Math.min(100, rawComposite)) * 10) / 10;

    return {
      representation,
      compatibility,
      isSustainable,
      isBufferSafe,
      isQoSSafe,
      score: finalScore,
      reasons,
      details: details.join('; ') || 'Standard evaluation',
    };
  }
}
