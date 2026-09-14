/**
 * Universal Media Engine (VME) - Queue Entry Models & Effective Priority Calculation
 * Strongly typed queue entries, priority levels, base weights, and aging rates.
 */

import type { MediaAssetId, MediaOperationId } from '../../id.js';

export type OperationPriority = 'HIGH' | 'NORMAL' | 'LOW' | 'BACKGROUND';

export const PRIORITY_BASE_WEIGHTS: Readonly<Record<OperationPriority, number>> = {
  HIGH: 1000,
  NORMAL: 500,
  LOW: 200,
  BACKGROUND: 50,
} as const;

export const PRIORITY_AGING_RATES: Readonly<Record<OperationPriority, number>> = {
  HIGH: 1.0,
  NORMAL: 2.0,
  LOW: 3.0,
  BACKGROUND: 4.0,
} as const;

export interface QueueEntry {
  readonly operationId: MediaOperationId;
  readonly assetId: MediaAssetId;
  readonly declaredPriority: OperationPriority;
  readonly queuedAt: string; // ISO-8601 string
  readonly isEligible?: boolean | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export function calculateEffectivePriority(
  entry: QueueEntry,
  now: number | Date = Date.now(),
  baseWeights: Readonly<Record<OperationPriority, number>> = PRIORITY_BASE_WEIGHTS,
  agingRates: Readonly<Record<OperationPriority, number>> = PRIORITY_AGING_RATES,
): number {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const queuedAtMs = new Date(entry.queuedAt).getTime();
  const waitingTimeSeconds = Math.max(0, (nowMs - queuedAtMs) / 1000);

  const baseWeight = baseWeights[entry.declaredPriority] ?? 500;
  const agingRate = agingRates[entry.declaredPriority] ?? 2.0;

  return baseWeight + agingRate * waitingTimeSeconds;
}
