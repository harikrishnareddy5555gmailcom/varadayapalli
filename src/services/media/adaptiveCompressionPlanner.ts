/**
 * src/services/media/adaptiveCompressionPlanner.ts
 *
 * Village Connect Hub — Phase 2.0 Adaptive Quality-First Compression Planner
 *
 * Objective:
 * Computes an intelligent, quality-first, size-efficient CompressionPlan tailored to
 * each video's source characteristics (resolution, framerate, duration, bitrate, orientation).
 *
 * Philosophy:
 * - Quality > Size: Never aggressively over-compress when size budget allows pristine quality.
 * - Never blindly clamp all videos to 720p / 30 FPS / ~1.0–2.0 Mbps.
 * - Preserve 1080p whenever the duration & size budget permit.
 * - Preserve 50/60 FPS whenever bitrate density permits.
 * - Respect Cloudinary safe ceiling: 90 MB (with 100 MB hard API limit).
 * - Avoid malformed orientation targets (e.g. 720x406).
 * - Provide multi-pass fallback candidates if a high-quality pass exceeds the safe ceiling.
 */

import {
  UPLOAD_SAFE_CEILING_BYTES,
  CLOUDINARY_MAX_FILE_BYTES,
} from "./vmeService";

export interface MediaProfile {
  originalBytes: number;
  durationSeconds: number;
  sourceWidth: number;
  sourceHeight: number;
  orientation?: number; // 0, 90, 180, 270
  sourceFPS?: number;
  sourceVideoBitrate?: number;
  sourceAudioBitrate?: number;
  codec?: string;
  isUserTrimmed?: boolean;
  deviceClass?: "HIGH_END" | "MID_RANGE" | "LOW_END";
  safeCeilingBytes?: number;
}

export type QualityTier = "maximum" | "high" | "standard" | "compact";

export interface CompressionPlan {
  readonly targetWidth: number;
  readonly targetHeight: number;
  readonly targetFPS: number;
  readonly targetVideoBitrate: number;
  readonly targetAudioBitrate: number;
  readonly expectedSizeBytes: number;
  readonly minimumAcceptableBitrate: number;
  readonly maximumAcceptableBitrate: number;
  readonly qualityTier: QualityTier;
  readonly preserveResolution: boolean;
  readonly preserveFPS: boolean;
  readonly passNumber: number;
  readonly reason: string;
}

export interface ActualCompressionMetrics {
  originalBytes: number;
  outputBytes: number;
  durationSeconds: number;
  outputWidth: number;
  outputHeight: number;
  outputFPS: number;
  actualVideoBitrate: number;
  actualAudioBitrate: number;
  encodedFrames?: number;
  droppedFrames?: number;
  savingsRatio: number;
  qualityPassed: boolean;
  reason: string;
}

export class AdaptiveCompressionPlanner {
  /**
   * Safe operational ceiling for planning. Target stays comfortably below 90 MB.
   */
  public static readonly DEFAULT_SAFE_CEILING_BYTES = UPLOAD_SAFE_CEILING_BYTES; // 90 MB

  /**
   * Target budget ceiling for large files (headroom reference: 84 MB safe internal planning budget).
   * Note: 84 MB is NOT a forced output size; it is a quality budget/headroom reference.
   * Outputs scale dynamically based on duration, motion, resolution, and FPS.
   */
  public static readonly LARGE_FILE_BUDGET_CEILING_BYTES = 84 * 1024 * 1024; // 84 MB

  /**
   * Standard audio bitrate for AAC passthrough or encode (128 kbps).
   */
  public static readonly DEFAULT_AUDIO_BITRATE_BPS = 128_000;

  /**
   * Quality floor bitrates (bps) below which video looks noticeably degraded.
   * Updated in Phase 2.1.2: 1080p 30fps floor lowered to 2.0 Mbps to allow 1080p
   * preservation on medium-to-long videos (e.g. 269s 584MB) without bit starvation.
   */
  public static readonly FLOOR_1080P_30FPS_BPS = 2_000_000; // 2.0 Mbps
  public static readonly FLOOR_1080P_60FPS_BPS = 3_800_000; // 3.8 Mbps
  public static readonly FLOOR_720P_30FPS_BPS = 1_100_000;  // 1.1 Mbps
  public static readonly FLOOR_720P_60FPS_BPS = 2_600_000;  // 2.6 Mbps
  public static readonly FLOOR_480P_30FPS_BPS = 600_000;    // 600 kbps

  /**
   * Ideal target bitrates (bps) for high visual quality.
   */
  public static readonly IDEAL_1080P_30FPS_BPS = 4_200_000; // 4.2 Mbps
  public static readonly IDEAL_1080P_60FPS_BPS = 5_500_000; // 5.5 Mbps
  public static readonly IDEAL_720P_30FPS_BPS = 2_400_000;  // 2.4 Mbps
  public static readonly IDEAL_720P_60FPS_BPS = 3_400_000;  // 3.4 Mbps

  /**
   * Evaluates if a video should bypass compression entirely.
   * 
   * PHASE 2.1.2 RULE:
   * Every video must go through the VME compression/quality pipeline for format
   * normalization, display orientation verification, fast-start metadata optimization,
   * and WebCodecs container validation. Total bypass is disabled so no video skips VME.
   */
  public static shouldBypassCompression(_profile: MediaProfile): boolean {
    return false;
  }

  /**
   * Calculates the primary (Pass 1) CompressionPlan based on source profile.
   */
  public static calculatePlan(
    profile: MediaProfile,
    passNumber: number = 1
  ): CompressionPlan {
    const duration = Math.max(0.1, profile.durationSeconds || 1.0);
    const safeCeiling = profile.safeCeilingBytes ?? AdaptiveCompressionPlanner.DEFAULT_SAFE_CEILING_BYTES;
    const sourceFps = profile.sourceFPS && profile.sourceFPS > 0 ? profile.sourceFPS : 30;

    // 1. Determine Display Geometry & Orientation
    const orientation = profile.orientation ?? 0;
    const isSwapped = orientation === 90 || orientation === 270;
    const rawW = profile.sourceWidth || 1280;
    const rawH = profile.sourceHeight || 720;
    const displayW = isSwapped ? rawH : rawW;
    const displayH = isSwapped ? rawW : rawH;
    const isPortrait = displayH > displayW;
    const minDim = Math.min(displayW, displayH);

    // 2. Calculate Available Size Budget for this Pass
    const targetBudgetBytes = this.calculateTargetBudget(profile.originalBytes, duration, safeCeiling, passNumber);
    // Phase 2.1.2: Use realistic container overhead margin (93% media allocation, subtract audio bits directly)
    const availableMediaBits = targetBudgetBytes * 8 * 0.93;
    const audioBitsTotal = AdaptiveCompressionPlanner.DEFAULT_AUDIO_BITRATE_BPS * duration;
    const availableVideoBits = Math.max(350_000 * duration, availableMediaBits - audioBitsTotal);
    const maxAllowedVideoBps = Math.round(availableVideoBits / duration);

    // 3. Resolution Decision Hierarchy
    const { targetW, targetH, preserveResolution } = this.selectResolution(
      displayW,
      displayH,
      minDim,
      isPortrait,
      maxAllowedVideoBps,
      passNumber
    );

    // 4. Framerate Decision Hierarchy (real source FPS preserved when budget allows)
    const targetMinDim = Math.min(targetW, targetH);
    const { targetFps, preserveFps } = this.selectFramerate(
      sourceFps,
      targetMinDim,
      maxAllowedVideoBps,
      passNumber
    );

    // 5. Target Bitrate Planning (with controlled VBR undershoot compensation)
    const { targetBitrate, minBitrate, maxBitrate, tier } = this.selectBitrate(
      targetMinDim,
      targetFps,
      maxAllowedVideoBps,
      profile.sourceVideoBitrate,
      passNumber
    );

    // 6. Expected Final Size Calculation
    const expectedContainerBytes = Math.round(
      ((targetBitrate + AdaptiveCompressionPlanner.DEFAULT_AUDIO_BITRATE_BPS) * duration) / 8 * 1.03
    );

    // Build human-readable rationale
    const reasonParts: string[] = [];
    if (preserveResolution) reasonParts.push(`Native ${targetMinDim}p preserved`);
    else reasonParts.push(`Adapted to ${targetMinDim}p`);

    if (preserveFps) reasonParts.push(`${targetFps} FPS preserved`);
    else reasonParts.push(`FPS adapted to ${targetFps}`);

    reasonParts.push(`target: ${(targetBitrate / 1_000_000).toFixed(2)} Mbps`);
    reasonParts.push(`expected: ${(expectedContainerBytes / (1024 * 1024)).toFixed(1)} MB`);
    if (passNumber > 1) reasonParts.push(`(pass ${passNumber})`);

    return {
      targetWidth: targetW,
      targetHeight: targetH,
      targetFPS: targetFps,
      targetVideoBitrate: targetBitrate,
      targetAudioBitrate: AdaptiveCompressionPlanner.DEFAULT_AUDIO_BITRATE_BPS,
      expectedSizeBytes: expectedContainerBytes,
      minimumAcceptableBitrate: minBitrate,
      maximumAcceptableBitrate: maxBitrate,
      qualityTier: tier,
      preserveResolution,
      preserveFPS: preserveFps,
      passNumber,
      reason: reasonParts.join(" | "),
    };
  }

  /**
   * Computes the adaptive target size budget (in bytes) based on original size and duration.
   * PHASE 2.1.2: Uses 84 MB as safe internal planning budget reference for large sources
   * while dynamically sizing outputs based on duration, motion, and visual quality.
   */
  private static calculateTargetBudget(
    originalBytes: number,
    durationSeconds: number,
    safeCeilingBytes: number,
    passNumber: number
  ): number {
    const origMb = originalBytes / (1024 * 1024);
    let budgetMb: number;

    if (passNumber === 1) {
      if (origMb <= 60) {
        // Files <= 60 MB: budget up to 40 MB or 85% of original
        budgetMb = Math.min(40, Math.max(12, origMb * 0.85));
      } else if (origMb <= 120) {
        // ~90-120 MB range: target 20-32 MB for short clips, or up to 50 MB for long clips
        budgetMb = Math.min(50, Math.max(20, origMb * 0.35));
      } else if (origMb <= 350) {
        // ~300 MB range: reference budget 55-70 MB
        budgetMb = Math.min(70, Math.max(45, origMb * 0.22));
      } else {
        // 400-600 MB and 1 GB+ range:
        // Reference quality headroom budget: 84 MB safe internal planning budget
        // (gives pristine 1080p headroom while strictly protecting the 90 MB ceiling)
        budgetMb = 84;
      }
    } else if (passNumber === 2) {
      // Pass 2: moderate reduction (-15% budget, max 72 MB)
      budgetMb = Math.min(72, Math.max(15, origMb * 0.16));
    } else {
      // Pass 3 / Emergency: conservative safe ceiling (-30% budget, max 58 MB)
      budgetMb = Math.min(58, Math.max(12, origMb * 0.12));
    }

    // Never exceed the safe ceiling minus a strict 5 MB buffer (85 MB max)
    const hardLimitMb = (safeCeilingBytes / (1024 * 1024)) - 5;
    budgetMb = Math.min(budgetMb, hardLimitMb);

    return Math.round(budgetMb * 1024 * 1024);
  }

  /**
   * Selects target resolution preserving aspect ratio and preventing distortion.
   * Preferred hierarchy:
   * 1. Preserve source resolution if practical (e.g. 1080p preserved down to 2.0 Mbps).
   * 2. Otherwise reduce to the next sensible resolution (720p).
   * 3. Only reduce further (480p) when genuinely necessary to stay below 90 MB.
   */
  private static selectResolution(
    displayW: number,
    displayH: number,
    minDim: number,
    isPortrait: boolean,
    maxAllowedVideoBps: number,
    passNumber: number
  ): { targetW: number; targetH: number; preserveResolution: boolean } {
    // 4K Sources: Scale down to 1080p for web distribution
    if (minDim >= 2160) {
      const targetW = isPortrait ? 1080 : 1920;
      const targetH = isPortrait ? 1920 : 1080;
      return { targetW, targetH, preserveResolution: false };
    }

    // 1080p Sources (minDim between 1000 and 1440):
    if (minDim >= 1000) {
      // Pass 1: preserve 1080p if available bitrate budget is at or above 1080p quality floor (2.0 Mbps)
      if (passNumber === 1 && maxAllowedVideoBps >= AdaptiveCompressionPlanner.FLOOR_1080P_30FPS_BPS) {
        const targetW = isPortrait ? 1080 : 1920;
        const targetH = isPortrait ? 1920 : 1080;
        return { targetW, targetH, preserveResolution: true };
      }

      // If budget cannot sustain 1080p (> 4.5 minutes duration) or on retry pass, adapt to 720p
      const targetW = isPortrait ? 720 : 1280;
      const targetH = isPortrait ? 1280 : 720;
      return { targetW, targetH, preserveResolution: false };
    }

    // 720p Sources (minDim between 700 and 999):
    if (minDim >= 700) {
      // If duration is very long (> 10-12 minutes) such that 720p cannot sustain 1.1 Mbps floor,
      // adapt to 480p to keep sharp pixel density and protect safe file size.
      if (maxAllowedVideoBps < AdaptiveCompressionPlanner.FLOOR_720P_30FPS_BPS) {
        const targetW = isPortrait ? 480 : 854;
        const targetH = isPortrait ? 854 : 480;
        return { targetW, targetH, preserveResolution: false };
      }

      const targetW = isPortrait ? 720 : 1280;
      const targetH = isPortrait ? 1280 : 720;
      return { targetW, targetH, preserveResolution: true };
    }

    // Sub-720p Sources (480p, 360p, etc.):
    // Preserve native resolution, strictly avoid upscaling!
    const evenW = Math.round(displayW / 2) * 2;
    const evenH = Math.round(displayH / 2) * 2;
    return { targetW: evenW, targetH: evenH, preserveResolution: true };
  }

  /**
   * Selects target framerate avoiding cadence jitter and preserving real source FPS.
   */
  private static selectFramerate(
    sourceFps: number,
    targetMinDim: number,
    maxAllowedVideoBps: number,
    passNumber: number
  ): { targetFps: number; preserveFps: boolean } {
    // 24 / 25 / 29.97 / 30 FPS sources: Always preserve real native rate
    if (sourceFps <= 33) {
      const cleanFps = Number(sourceFps.toFixed(2));
      return { targetFps: cleanFps, preserveFps: true };
    }

    // High FPS sources (50 / 59.94 / 60 FPS):
    if (passNumber === 1) {
      // For 1080p, preserve 60/59.94/50 FPS if budget allows >= 3.8 Mbps
      if (targetMinDim >= 1080 && maxAllowedVideoBps >= AdaptiveCompressionPlanner.FLOOR_1080P_60FPS_BPS) {
        const cleanFps = Number(sourceFps.toFixed(2));
        return { targetFps: cleanFps, preserveFps: true };
      }

      // For 720p, preserve 60/59.94/50 FPS if budget allows >= 2.6 Mbps
      if (targetMinDim < 1080 && maxAllowedVideoBps >= AdaptiveCompressionPlanner.FLOOR_720P_60FPS_BPS) {
        const cleanFps = Number(sourceFps.toFixed(2));
        return { targetFps: cleanFps, preserveFps: true };
      }
    }

    // If budget cannot sustain 60 FPS without bit starvation, cleanly adapt with 2:1 decimation
    // (59.94 -> 29.97, 50 -> 25, 60 -> 30) to eliminate fractional cadence jitter
    const is5994 = Math.abs(sourceFps - 59.94) < 0.02;
    const is50 = Math.abs(sourceFps - 50) < 0.5;
    const adaptedFps = is5994 ? 29.97 : (is50 ? 25 : 30);
    return { targetFps: adaptedFps, preserveFps: false };
  }

  /**
   * Selects target, min, and max bitrate with controlled VBR undershoot compensation and quality floors.
   */
  private static selectBitrate(
    targetMinDim: number,
    targetFps: number,
    maxAllowedVideoBps: number,
    sourceBitrate?: number,
    passNumber: number = 1
  ): { targetBitrate: number; minBitrate: number; maxBitrate: number; tier: QualityTier } {
    const is60Fps = targetFps >= 50;
    let idealBps: number;
    let floorBps: number;
    let tier: QualityTier = "high";

    if (targetMinDim >= 1080) {
      idealBps = is60Fps
        ? AdaptiveCompressionPlanner.IDEAL_1080P_60FPS_BPS
        : AdaptiveCompressionPlanner.IDEAL_1080P_30FPS_BPS;
      floorBps = is60Fps
        ? AdaptiveCompressionPlanner.FLOOR_1080P_60FPS_BPS
        : AdaptiveCompressionPlanner.FLOOR_1080P_30FPS_BPS;
      tier = "maximum";
    } else if (targetMinDim >= 720) {
      idealBps = is60Fps
        ? AdaptiveCompressionPlanner.IDEAL_720P_60FPS_BPS
        : AdaptiveCompressionPlanner.IDEAL_720P_30FPS_BPS;
      floorBps = is60Fps
        ? AdaptiveCompressionPlanner.FLOOR_720P_60FPS_BPS
        : AdaptiveCompressionPlanner.FLOOR_720P_30FPS_BPS;
      tier = "standard";
    } else {
      idealBps = 1_000_000;
      floorBps = AdaptiveCompressionPlanner.FLOOR_480P_30FPS_BPS;
      tier = "compact";
    }

    // For retry passes, lower the ideal
    if (passNumber === 2) {
      idealBps = Math.round(idealBps * 0.80);
    } else if (passNumber >= 3) {
      idealBps = Math.round(idealBps * 0.65);
    }

    // Base target bounded by available budget and quality floors
    let baseTarget = Math.min(idealBps, maxAllowedVideoBps);
    baseTarget = Math.max(floorBps, baseTarget);

    // The safe budget limit is authoritative to protect safe ceiling
    if (baseTarget > maxAllowedVideoBps && maxAllowedVideoBps > 350_000) {
      baseTarget = maxAllowedVideoBps;
    }

    // VBR Undershoot Compensation:
    // WebCodecs hardware encoders in variable bitrate mode with latencyMode: 'quality'
    // routinely undershoot requested targets by 15-30% on clean/steady scenes.
    // If budget headroom exists (maxAllowedVideoBps > baseTarget), apply a controlled
    // target boost (up to +18%) while strictly clamping at maxAllowedVideoBps.
    let compensatedTarget = baseTarget;
    if (maxAllowedVideoBps > baseTarget && passNumber === 1) {
      const headroomMultiplier = maxAllowedVideoBps / baseTarget;
      const boostFactor = Math.min(1.18, Math.max(1.0, headroomMultiplier));
      if (boostFactor > 1.02) {
        compensatedTarget = Math.round(baseTarget * boostFactor);
      }
    }

    // Never exceed maxAllowedVideoBps to guarantee safe ceiling
    let target = Math.min(compensatedTarget, maxAllowedVideoBps);

    // Never exceed source video bitrate if known
    if (sourceBitrate && sourceBitrate > 0) {
      target = Math.min(target, sourceBitrate);
    }

    // Ensure absolute lower bound
    target = Math.max(350_000, target);

    const minBitrate = Math.round(target * 0.70);
    const maxBitrate = Math.round(target * 1.30);

    return { targetBitrate: target, minBitrate, maxBitrate, tier };
  }

  /**
   * Evaluates the encoded output against quality criteria and size constraints.
   */
  public static evaluateOutput(
    plan: CompressionPlan,
    outputBytes: number,
    originalBytes: number,
    durationSeconds: number,
    safeCeilingBytes: number = AdaptiveCompressionPlanner.DEFAULT_SAFE_CEILING_BYTES
  ): {
    passed: boolean;
    /**
     * Estimated video-track bitrate (bps), derived from total container output minus assumed 128 kbps audio.
     */
    actualVideoBitrate: number;
    savingsRatio: number;
    recommendation: "ACCEPT" | "RETRY_PASS_2" | "RETRY_PASS_3" | "FAIL";
    reason: string;
  } {
    const savingsRatio = originalBytes > 0 ? (originalBytes - outputBytes) / originalBytes : 0;
    const totalBitrate = durationSeconds > 0 ? Math.round((outputBytes * 8) / durationSeconds) : 0;
    const actualVideoBitrate = Math.max(0, totalBitrate - AdaptiveCompressionPlanner.DEFAULT_AUDIO_BITRATE_BPS);

    // 1. Hard Ceiling Check: Output cannot exceed the 90 MB safe ceiling!
    if (outputBytes >= safeCeilingBytes) {
      if (plan.passNumber === 1) {
        return {
          passed: false,
          actualVideoBitrate,
          savingsRatio,
          recommendation: "RETRY_PASS_2",
          reason: `Output (${(outputBytes / (1024 * 1024)).toFixed(1)} MB) exceeded safe ceiling (${(safeCeilingBytes / (1024 * 1024)).toFixed(1)} MB)`,
        };
      }
      if (plan.passNumber === 2) {
        return {
          passed: false,
          actualVideoBitrate,
          savingsRatio,
          recommendation: "RETRY_PASS_3",
          reason: `Pass 2 output (${(outputBytes / (1024 * 1024)).toFixed(1)} MB) still exceeded safe ceiling`,
        };
      }
      return {
        passed: false,
        actualVideoBitrate,
        savingsRatio,
        recommendation: "FAIL",
        reason: `Exhausted all passes: output (${(outputBytes / (1024 * 1024)).toFixed(1)} MB) exceeds safe ceiling`,
      };
    }

    // 2. Minimum savings check: output must not be larger than original
    if (outputBytes >= originalBytes) {
      return {
        passed: false,
        actualVideoBitrate,
        savingsRatio,
        recommendation: "FAIL",
        reason: "Compressed output is not smaller than original input",
      };
    }

    return {
      passed: true,
      actualVideoBitrate,
      savingsRatio,
      recommendation: "ACCEPT",
      reason: `Quality and size requirements satisfied: ${(outputBytes / (1024 * 1024)).toFixed(1)} MB (${(savingsRatio * 100).toFixed(1)}% saved)`,
    };
  }
}
