/**
 * Universal Media Engine (VME) - Bounded Reason-Specific Replanning Policy (VME-2L)
 * Evaluates quality gate failure diagnostics and produces targeted declarative plan modifications.
 *
 * Invariants:
 * - Bounded to maximum 2 processing attempts (Initial Attempt 1 -> Replan Attempt 2 -> Stop).
 * - Infinite retry loops are mathematically impossible.
 * - Replanning is reason-specific:
 *   - A/V sync failures reject current timing strategy without arbitrary timeline offsets or timestamp guessing.
 *   - Generic playback failures do NOT automatically downgrade codec; codec compatibility strategy is requested
 *     ONLY when the root cause explicitly identifies a codec/decoder incompatibility.
 *   - Environmental signals (GPU compositor, CI, background tab) produce NO_MEDIA_QUALITY_REPLAN and never degrade media.
 *   - Visual quality failures boost bitrate (+30%).
 *   - Frame integrity failures adjust frame queue pacing.
 */

import type { QualityDiagnostic } from '../contracts/quality-evidence.js';
import type { QualityProcessingPlan, TargetAudioPlan, TargetVideoPlan } from './contracts/processing-plan.js';
import { ReplanLimitExceededError } from './planning-errors.js';
import type { PlanningReason } from './planning-reasons.js';

export type QualityFailureCategory =
  | 'FRAME_INTEGRITY_FAILURE'
  | 'AV_SYNC_FAILURE'
  | 'VISUAL_QUALITY_BELOW_FLOOR'
  | 'AUDIO_QUALITY_BELOW_FLOOR'
  | 'CODEC_COMPATIBILITY_FAILURE'
  | 'GENERIC_PLAYBACK_FAILURE'
  | 'OUTPUT_INTEGRITY_FAILURE'
  | 'ENVIRONMENT_FAILURE';

export interface ReplanningDirective {
  readonly failureCategory: QualityFailureCategory;
  readonly reasonMessage: string;
  readonly videoModifications?: Partial<TargetVideoPlan> | undefined;
  readonly audioModifications?: Partial<TargetAudioPlan> | undefined;
  readonly planningReasons: readonly PlanningReason[];
}

export class BoundedReplanPolicy {
  static readonly MAX_ATTEMPTS = 2;

  /**
   * Evaluates quality diagnostics from Attempt 1 and produces targeted replanning directives.
   * Throws ReplanLimitExceededError if current attempt >= MAX_ATTEMPTS.
   */
  static evaluateReplan(
    currentPlan: QualityProcessingPlan,
    diagnostics: readonly QualityDiagnostic[],
  ): ReplanningDirective {
    if (currentPlan.attemptIndex >= this.MAX_ATTEMPTS) {
      throw new ReplanLimitExceededError(currentPlan.attemptIndex + 1, this.MAX_ATTEMPTS, {
        planId: currentPlan.planId,
      });
    }

    // Identify primary failure category from diagnostics with root-cause attribution
    const primaryFailure = this.classifyPrimaryFailure(diagnostics);

    switch (primaryFailure) {
      case 'VISUAL_QUALITY_BELOW_FLOOR': {
        // Boost target video bitrate by 30%
        const currentTarget = currentPlan.targetVideo.bitrateRange.targetBps;
        const boostedTarget = Math.round(currentTarget * 1.30);
        return {
          failureCategory: 'VISUAL_QUALITY_BELOW_FLOOR',
          reasonMessage: 'Visual quality fell below contract floor. Boosting video bitrate target by +30%.',
          videoModifications: {
            bitrateRange: {
              minBps: Math.round(boostedTarget * 0.85),
              targetBps: boostedTarget,
              maxBps: Math.round(boostedTarget * 1.20),
            },
          },
          planningReasons: [
            {
              code: 'REPLAN_REASON_VISUAL_BOOST',
              description: `Replanned video bitrate from ${Math.round(currentTarget / 1000)}k to ${Math.round(boostedTarget / 1000)}k (+30%).`,
            },
          ],
        };
      }

      case 'AUDIO_QUALITY_BELOW_FLOOR': {
        // Boost audio bitrate to 160 kbps or 192 kbps
        const currentAudioBitrate = currentPlan.targetAudio.bitrateBps;
        const boostedAudio = Math.max(160_000, currentAudioBitrate + 32_000);
        return {
          failureCategory: 'AUDIO_QUALITY_BELOW_FLOOR',
          reasonMessage: 'Audio fidelity below contract floor. Boosting audio bitrate configuration.',
          audioModifications: {
            bitrateBps: boostedAudio,
          },
          planningReasons: [
            {
              code: 'REPLAN_REASON_AUDIO_ADJUST',
              description: `Replanned audio bitrate from ${Math.round(currentAudioBitrate / 1000)}k to ${Math.round(boostedAudio / 1000)}k.`,
            },
          ],
        };
      }

      case 'CODEC_COMPATIBILITY_FAILURE': {
        // Explicit codec/decoder compatibility failure -> Request compatibility-oriented baseline profile
        return {
          failureCategory: 'CODEC_COMPATIBILITY_FAILURE',
          reasonMessage: 'Codec/decoder incompatibility explicitly verified by telemetry. Requesting compatibility-oriented baseline profile.',
          videoModifications: {
            codec: 'avc1.42e01f', // Constrained Baseline L3.1
            profileLevel: 'baseline',
          },
          planningReasons: [
            {
              code: 'REPLAN_REASON_CODEC_COMPATIBILITY',
              description: 'Requested compatibility-oriented codec profile due to verified decoder incompatibility.',
            },
          ],
        };
      }

      case 'GENERIC_PLAYBACK_FAILURE': {
        // Generic playback stall without proven codec incompatibility -> Do NOT downgrade codec
        return {
          failureCategory: 'GENERIC_PLAYBACK_FAILURE',
          reasonMessage: 'Generic playback issue detected without verified codec incompatibility. Preserving media quality and requesting pipeline diagnostics.',
          planningReasons: [
            {
              code: 'REPLAN_REASON_PLAYBACK_DIAGNOSTIC',
              description: 'Generic playback issue flagged; maintaining media encoding parameters without automatic codec downgrade.',
            },
          ],
        };
      }

      case 'AV_SYNC_FAILURE': {
        // A/V sync failure -> Reject current timing strategy WITHOUT arbitrary timeline offsets or timestamp guessing
        return {
          failureCategory: 'AV_SYNC_FAILURE',
          reasonMessage: 'A/V duration delta exceeded policy limit. Rejecting current timing strategy without arbitrary timestamp modification.',
          planningReasons: [
            {
              code: 'REPLAN_REASON_REJECT_TIMING_STRATEGY',
              description: 'Rejected current timing strategy due to A/V desync; requesting timing-preserving alternative without arbitrary offset guessing.',
            },
          ],
        };
      }

      case 'FRAME_INTEGRITY_FAILURE': {
        // Frame loss detected in encoder/muxer -> enforce strict frame scheduler queue
        return {
          failureCategory: 'FRAME_INTEGRITY_FAILURE',
          reasonMessage: 'Frame integrity violated. Adjusting frame scheduler queue pacing.',
          planningReasons: [
            {
              code: 'REPLAN_REASON_CONTAINER_ADJUST',
              description: 'Enforcing strict frame scheduler queue pacing to eliminate frame loss.',
            },
          ],
        };
      }

      case 'OUTPUT_INTEGRITY_FAILURE': {
        return {
          failureCategory: 'OUTPUT_INTEGRITY_FAILURE',
          reasonMessage: 'Container structure invalid. Requesting container serialization remediation.',
          planningReasons: [
            {
              code: 'REPLAN_REASON_CONTAINER_ADJUST',
              description: 'Requesting 64-bit co64 box layout and sample table rebuilding.',
            },
          ],
        };
      }

      case 'ENVIRONMENT_FAILURE':
      default: {
        // Environmental limitations (GPU compositor, CI, background tab) -> NEVER degrade media quality
        return {
          failureCategory: 'ENVIRONMENT_FAILURE',
          reasonMessage: 'Environmental/display compositor or CI signal observed; no media quality replan needed.',
          planningReasons: [
            {
              code: 'NO_MEDIA_QUALITY_REPLAN',
              description: 'Environmental limitation (GPU compositor / CI / background tab) detected; preserving configured media quality.',
            },
          ],
        };
      }
    }
  }

  private static classifyPrimaryFailure(diagnostics: readonly QualityDiagnostic[]): QualityFailureCategory {
    // 1. Check for environmental root causes first (environmental signals must NEVER degrade media)
    for (const d of diagnostics) {
      if (d.rootCause === 'GPU_COMPOSITOR' || d.rootCause === 'CI_ENVIRONMENT' || d.rootCause === 'BACKGROUND_TAB') {
        return 'ENVIRONMENT_FAILURE';
      }
    }

    // 2. Check for structural / timing / fidelity defects
    for (const d of diagnostics) {
      if (d.code.includes('FRAME_INTEGRITY')) return 'FRAME_INTEGRITY_FAILURE';
      if (d.code.includes('AV_SYNC')) return 'AV_SYNC_FAILURE';
      if (d.code.includes('VISUAL_QUALITY')) return 'VISUAL_QUALITY_BELOW_FLOOR';
      if (d.code.includes('AUDIO')) return 'AUDIO_QUALITY_BELOW_FLOOR';
      if (d.code.includes('CONTAINER')) return 'OUTPUT_INTEGRITY_FAILURE';
      if (d.code.includes('PLAYBACK') || d.code.includes('CODEC')) {
        // Only classify as CODEC_COMPATIBILITY_FAILURE if root cause explicitly confirms VME_CODEC
        if (d.rootCause === 'VME_CODEC' || d.code.includes('CODEC_INCOMPATIBLE')) {
          return 'CODEC_COMPATIBILITY_FAILURE';
        }
        return 'GENERIC_PLAYBACK_FAILURE';
      }
    }

    return 'VISUAL_QUALITY_BELOW_FLOOR';
  }
}
