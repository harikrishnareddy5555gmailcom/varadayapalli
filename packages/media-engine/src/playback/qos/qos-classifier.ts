/**
 * Universal Media Engine (VME) - QoS Deterministic Classifier & Score Engine (V2.3)
 * Calculates deterministic QoS scores and overall classifications with strict failure priority.
 * Pure platform-agnostic TypeScript.
 */

import type {
  DimensionEvaluation,
  DimensionWeights,
  NormalizedPlaybackSignals,
  QoSClassification,
  QoSDimension,
} from './qos-types.js';

export interface QoSClassifierOptions {
  readonly weights?: DimensionWeights | undefined;
}

export class QoSClassifier {
  private readonly _weights: Required<DimensionWeights>;

  constructor(options?: QoSClassifierOptions) {
    this._weights = {
      STARTUP: options?.weights?.STARTUP ?? 0.15,
      BUFFERING: options?.weights?.BUFFERING ?? 0.15,
      PLAYBACK_STABILITY: options?.weights?.PLAYBACK_STABILITY ?? 0.25,
      SEEKING: options?.weights?.SEEKING ?? 0.10,
      DELIVERY: options?.weights?.DELIVERY ?? 0.10,
      NETWORK: options?.weights?.NETWORK ?? 0.05,
      DECODER: options?.weights?.DECODER ?? 0.10,
      RESOURCE: options?.weights?.RESOURCE ?? 0.05,
      COMPLETION: options?.weights?.COMPLETION ?? 0.05,
    };
  }

  get weights(): Required<DimensionWeights> {
    return { ...this._weights };
  }

  /**
   * Computes the deterministic weighted QoS score (0.0 to 100.0).
   * Formula: Score = sum(weight_i * dimensionScore_i)
   */
  calculateQoSScore(dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>): number {
    let totalWeight = 0;
    let weightedScoreSum = 0;

    for (const [dimKey, weight] of Object.entries(this._weights) as [QoSDimension, number][]) {
      const evaluation = dimensions[dimKey];
      if (evaluation && Number.isFinite(evaluation.score)) {
        weightedScoreSum += Math.max(0, Math.min(100, evaluation.score)) * weight;
        totalWeight += weight;
      }
    }

    if (totalWeight <= 0) {
      return 0;
    }

    const rawScore = weightedScoreSum / totalWeight;
    return Number(Math.max(0, Math.min(100, rawScore)).toFixed(2));
  }

  /**
   * Deterministically classifies overall session quality respecting fatal failure precedence.
   */
  classify(
    dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>,
    playback: NormalizedPlaybackSignals,
    calculatedScore: number,
  ): { overallClassification: QoSClassification; hasFatalFailure: boolean } {
    // 1. Check for fatal failure precedence
    const hasFatalPlaybackError = playback.errorCount > 0;
    const hasFatalCompletion = dimensions.COMPLETION.classification === 'FAILED';
    const hasFatalStall = dimensions.PLAYBACK_STABILITY.classification === 'FAILED';

    if (hasFatalPlaybackError || hasFatalCompletion || hasFatalStall) {
      return {
        overallClassification: 'FAILED',
        hasFatalFailure: true,
      };
    }

    // 2. Check for severe degradation preventing EXCELLENT/GOOD
    let poorCount = 0;
    let degradedCount = 0;

    for (const evaluation of Object.values(dimensions)) {
      if (evaluation.classification === 'POOR') {
        poorCount++;
      } else if (evaluation.classification === 'DEGRADED') {
        degradedCount++;
      }
    }

    if (poorCount >= 2 || (poorCount >= 1 && degradedCount >= 2)) {
      return {
        overallClassification: 'POOR',
        hasFatalFailure: false,
      };
    }

    if (poorCount === 1 || degradedCount >= 3) {
      return {
        overallClassification: 'DEGRADED',
        hasFatalFailure: false,
      };
    }

    // 3. Threshold score mapping
    if (calculatedScore >= 88 && degradedCount === 0) {
      return { overallClassification: 'EXCELLENT', hasFatalFailure: false };
    }

    if (calculatedScore >= 70 && degradedCount <= 2) {
      return { overallClassification: 'GOOD', hasFatalFailure: false };
    }

    if (calculatedScore >= 45) {
      return { overallClassification: 'DEGRADED', hasFatalFailure: false };
    }

    if (calculatedScore >= 20) {
      return { overallClassification: 'POOR', hasFatalFailure: false };
    }

    return { overallClassification: 'FAILED', hasFatalFailure: false };
  }
}
