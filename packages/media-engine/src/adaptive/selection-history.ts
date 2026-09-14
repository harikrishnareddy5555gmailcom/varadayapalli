/**
 * Universal Media Engine (VME) - Adaptive Selection History & Hysteresis Tracker (V2.6)
 * Bounded in-memory history tracking recent recommendations to prevent rapid oscillation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { RepresentationSelectionDecision } from './selection-types.js';

export interface SelectionHistoryEntry {
  readonly timestamp: number;
  readonly selectedCanonicalKey?: string | undefined;
  readonly decisionType: string;
  readonly recommendedAction: string;
  readonly score: number;
}

export class SelectionHistory {
  private readonly _maxEntries: number;
  private readonly _entries: SelectionHistoryEntry[] = [];
  private _consecutiveCandidateKey?: string | undefined;
  private _consecutiveCandidateCount = 0;

  constructor(maxEntries = 20) {
    this._maxEntries = Math.max(5, Math.min(maxEntries, 50));
  }

  get size(): number {
    return this._entries.length;
  }

  get entries(): readonly SelectionHistoryEntry[] {
    return [...this._entries];
  }

  get consecutiveCandidateCount(): number {
    return this._consecutiveCandidateCount;
  }

  get consecutiveCandidateKey(): string | undefined {
    return this._consecutiveCandidateKey;
  }

  /**
   * Tracks consecutive proposals of a candidate key across evaluation cycles.
   * Returns current consecutive proposal count.
   */
  trackProposedCandidate(proposedKey?: string | undefined): number {
    if (proposedKey && proposedKey === this._consecutiveCandidateKey) {
      this._consecutiveCandidateCount++;
    } else {
      this._consecutiveCandidateKey = proposedKey;
      this._consecutiveCandidateCount = proposedKey ? 1 : 0;
    }
    return this._consecutiveCandidateCount;
  }

  /**
   * Records a new selection decision into bounded history.
   */
  recordDecision(decision: RepresentationSelectionDecision): void {
    const key = decision.selectedRepresentation?.canonicalKey;

    const entry: SelectionHistoryEntry = {
      timestamp: Date.now(),
      selectedCanonicalKey: key,
      decisionType: decision.decision,
      recommendedAction: decision.recommendedAction,
      score: decision.candidates[0]?.score ?? 0,
    };

    this._entries.push(entry);
    if (this._entries.length > this._maxEntries) {
      this._entries.shift();
    }
  }

  /**
   * Determines if a candidate switch is experiencing rapid back-and-forth oscillation.
   */
  isOscillating(proposedKey: string, windowSize = 4): boolean {
    if (this._entries.length < windowSize || !proposedKey) {
      return false;
    }

    const recent = this._entries.slice(-windowSize);
    const keys = recent.map((e) => e.selectedCanonicalKey).filter(Boolean) as string[];

    if (keys.length < windowSize) return false;

    // Check for alternating patterns like [A, B, A, B] or [B, A, B, A]
    let alternating = true;
    for (let i = 2; i < keys.length; i++) {
      if (keys[i] !== keys[i - 2] || keys[i] === keys[i - 1]) {
        alternating = false;
        break;
      }
    }

    return alternating;
  }

  clear(): void {
    this._entries.length = 0;
    this._consecutiveCandidateKey = undefined;
    this._consecutiveCandidateCount = 0;
  }
}
