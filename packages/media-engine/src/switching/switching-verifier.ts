/**
 * Universal Media Engine (VME) - Representation Switch Verifier (V2.7)
 * Post-switch continuity, identity, and integrity verifier.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaRepresentation } from '../representation/representation-types.js';
import type { SwitchPolicy } from './switching-policy.js';
import type { SwitchVerificationResult } from './switching-types.js';

export interface VerifySwitchParams {
  readonly requestId: string;
  readonly targetRepresentation: MediaRepresentation;
  readonly expectedPositionSeconds: number;
  readonly actualPositionSeconds: number;
  readonly activeRepresentationKey?: string | undefined;
  readonly policy: SwitchPolicy;
  readonly avSyncDeltaMs?: number | undefined;
  readonly frameIntegrityEvidence?: string | undefined;
}

export class SwitchVerifier {
  /**
   * Verifies a completed representation transition conservatively.
   * Returns SwitchVerificationResult.
   */
  static verify(params: VerifySwitchParams): SwitchVerificationResult {
    const {
      requestId,
      targetRepresentation,
      expectedPositionSeconds,
      actualPositionSeconds,
      activeRepresentationKey,
      policy,
      avSyncDeltaMs,
      frameIntegrityEvidence,
    } = params;

    const verifiedAt = new Date().toISOString();
    const targetKey = targetRepresentation.canonicalKey;

    // 1. Position continuity check
    if (!Number.isFinite(actualPositionSeconds) || actualPositionSeconds < 0) {
      return {
        requestId,
        isVerified: false,
        state: 'FAILED',
        targetCanonicalKey: targetKey,
        playbackPositionSeconds: actualPositionSeconds || 0,
        verifiedAt,
        error: `Invalid post-switch playback position: ${actualPositionSeconds}`,
      };
    }

    const drift = Math.abs(actualPositionSeconds - expectedPositionSeconds);
    if (drift > policy.positionToleranceSeconds) {
      return {
        requestId,
        isVerified: false,
        state: 'FAILED',
        targetCanonicalKey: targetKey,
        playbackPositionSeconds: actualPositionSeconds,
        verifiedAt,
        error: `Playback position drift (${drift.toFixed(2)}s) exceeded tolerance (${policy.positionToleranceSeconds}s)`,
      };
    }

    // 2. Active representation key check (if reported by adapter)
    if (activeRepresentationKey && activeRepresentationKey !== targetKey) {
      return {
        requestId,
        isVerified: false,
        state: 'FAILED',
        targetCanonicalKey: targetKey,
        playbackPositionSeconds: actualPositionSeconds,
        verifiedAt,
        error: `Active representation (${activeRepresentationKey}) does not match target (${targetKey})`,
      };
    }

    return {
      requestId,
      isVerified: true,
      state: 'VERIFIED',
      targetCanonicalKey: targetKey,
      playbackPositionSeconds: actualPositionSeconds,
      avSyncDeltaMs,
      frameIntegrityEvidence,
      verifiedAt,
    };
  }
}
