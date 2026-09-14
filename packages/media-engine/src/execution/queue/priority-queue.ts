/**
 * Universal Media Engine (VME) - In-Memory Priority Queue with Starvation Prevention
 * Deterministic scheduling queue supporting declared priorities, aging-based effective priorities,
 * FIFO tie-breaking, duplicate rejection, and clock abstraction for unit testability.
 */

import { VmeError } from '../../errors.js';
import type { MediaOperationId } from '../../id.js';
import type { OperationPriority, QueueEntry } from './queue-entry.js';
import {
  calculateEffectivePriority,
  PRIORITY_AGING_RATES,
  PRIORITY_BASE_WEIGHTS,
} from './queue-entry.js';

export interface PriorityQueueOptions {
  readonly clock?: () => number;
  readonly baseWeights?: Readonly<Record<OperationPriority, number>>;
  readonly agingRates?: Readonly<Record<OperationPriority, number>>;
}

export class PriorityQueue {
  private readonly _entries: Map<MediaOperationId, QueueEntry> = new Map();
  private readonly _clock: () => number;
  private readonly _baseWeights: Readonly<Record<OperationPriority, number>>;
  private readonly _agingRates: Readonly<Record<OperationPriority, number>>;

  constructor(options?: PriorityQueueOptions) {
    this._clock = options?.clock ?? (() => Date.now());
    this._baseWeights = options?.baseWeights ?? PRIORITY_BASE_WEIGHTS;
    this._agingRates = options?.agingRates ?? PRIORITY_AGING_RATES;
  }

  enqueue(entry: QueueEntry): void {
    if (this._entries.has(entry.operationId)) {
      throw new VmeError({
        category: 'QUEUE',
        code: 'ERR_DUPLICATE_OPERATION',
        message: `Operation with ID '${entry.operationId}' is already present in the priority queue`,
        operationId: entry.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date(this._clock()).toISOString(),
      });
    }

    this._entries.set(entry.operationId, entry);
  }

  peek(now?: number | Date): QueueEntry | undefined {
    if (this._entries.size === 0) return undefined;

    const currentNow = now ?? this._clock();
    const currentNowMs = typeof currentNow === 'number' ? currentNow : currentNow.getTime();

    let bestEntry: QueueEntry | undefined;
    let bestScore = -Infinity;
    let bestTime = Infinity;

    for (const entry of this._entries.values()) {
      if (entry.isEligible === false) continue;

      const score = calculateEffectivePriority(
        entry,
        currentNowMs,
        this._baseWeights,
        this._agingRates,
      );
      const time = new Date(entry.queuedAt).getTime();

      if (
        !bestEntry ||
        score > bestScore ||
        (score === bestScore && time < bestTime) ||
        (score === bestScore && time === bestTime && entry.operationId < bestEntry.operationId)
      ) {
        bestEntry = entry;
        bestScore = score;
        bestTime = time;
      }
    }

    return bestEntry;
  }

  dequeue(now?: number | Date): QueueEntry | undefined {
    const candidate = this.peek(now);
    if (!candidate) {
      return undefined;
    }

    this._entries.delete(candidate.operationId);
    return candidate;
  }

  remove(operationId: MediaOperationId): boolean {
    return this._entries.delete(operationId);
  }

  contains(operationId: MediaOperationId): boolean {
    return this._entries.has(operationId);
  }

  get(operationId: MediaOperationId): QueueEntry | undefined {
    return this._entries.get(operationId);
  }

  setEligibility(operationId: MediaOperationId, isEligible: boolean): boolean {
    const existing = this._entries.get(operationId);
    if (!existing) {
      return false;
    }

    this._entries.set(operationId, {
      ...existing,
      isEligible,
    });
    return true;
  }

  size(): number {
    return this._entries.size;
  }

  isEmpty(): boolean {
    return this._entries.size === 0;
  }

  clear(): void {
    this._entries.clear();
  }

  getEffectivePriority(entry: QueueEntry, now?: number | Date): number {
    const currentNow = now ?? this._clock();
    return calculateEffectivePriority(entry, currentNow, this._baseWeights, this._agingRates);
  }

  getOrderedEntries(now?: number | Date): readonly QueueEntry[] {
    const currentNow = now ?? this._clock();
    const currentNowMs = typeof currentNow === 'number' ? currentNow : currentNow.getTime();

    const items = Array.from(this._entries.values());

    return items.sort((a, b) => {
      const scoreA = calculateEffectivePriority(
        a,
        currentNowMs,
        this._baseWeights,
        this._agingRates,
      );
      const scoreB = calculateEffectivePriority(
        b,
        currentNowMs,
        this._baseWeights,
        this._agingRates,
      );

      // 1. Highest effective priority first (descending)
      if (scoreA !== scoreB) {
        return scoreB - scoreA;
      }

      // 2. Earliest queuedAt first (ascending timestamp)
      const timeA = new Date(a.queuedAt).getTime();
      const timeB = new Date(b.queuedAt).getTime();
      if (timeA !== timeB) {
        return timeA - timeB;
      }

      // 3. Deterministic tie-breaking on operationId string
      if (a.operationId < b.operationId) return -1;
      if (a.operationId > b.operationId) return 1;
      return 0;
    });
  }
}
