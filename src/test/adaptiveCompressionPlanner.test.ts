import { describe, it, expect } from "vitest";
import {
  AdaptiveCompressionPlanner,
  type MediaProfile,
} from "@/services/media/adaptiveCompressionPlanner";

describe("Phase 2.0 AdaptiveCompressionPlanner Unit Tests", () => {
  const MB = 1024 * 1024;

  // 1. 90 MB source
  it("TEST 1: 90 MB source (60s, 1080p 30fps) plans aggressive reduction to ~15-28 MB while preserving quality", () => {
    const profile: MediaProfile = {
      originalBytes: 90 * MB,
      durationSeconds: 60,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 30,
      sourceVideoBitrate: 12_000_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1920);
    expect(plan.targetHeight).toBe(1080);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.targetFPS).toBe(30);
    expect(plan.preserveFPS).toBe(true);
    // Expected size between 15 MB and 30 MB
    expect(plan.expectedSizeBytes).toBeGreaterThanOrEqual(14 * MB);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(32 * MB);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(2_500_000);
  });

  // 2. 300 MB source
  it("TEST 2: 300 MB source (120s, 1080p 30fps) plans high quality 1080p within 40-65 MB range", () => {
    const profile: MediaProfile = {
      originalBytes: 300 * MB,
      durationSeconds: 120,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 30,
      sourceVideoBitrate: 20_000_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1920);
    expect(plan.targetHeight).toBe(1080);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.expectedSizeBytes).toBeGreaterThanOrEqual(38 * MB);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(68 * MB);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(2_800_000);
  });

  // 3. 500 MB source
  it("TEST 3: 500 MB source (270s, 1080p 60fps) plans safely below 90 MB ceiling and adapts 60->30fps for duration", () => {
    const profile: MediaProfile = {
      originalBytes: 500 * MB,
      durationSeconds: 270,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 60,
      sourceVideoBitrate: 15_000_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(85 * MB);
    expect(plan.expectedSizeBytes).toBeGreaterThanOrEqual(55 * MB);
    // Over 270s, 60fps at 1080p would starve bits, so it adapts to 30fps and 720p or 1080p
    expect(plan.targetFPS).toBe(30);
  });

  // 4. 1 GB source
  it("TEST 4: 1 GB source (600s, 1080p 30fps) stays strictly under 90 MB safe ceiling", () => {
    const profile: MediaProfile = {
      originalBytes: 1024 * MB,
      durationSeconds: 600,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 30,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.expectedSizeBytes).toBeLessThan(82 * MB);
    // Adapts to 720p to maintain solid BPP over 10 minutes
    expect(plan.targetHeight).toBe(720);
    expect(plan.targetWidth).toBe(1280);
  });

  // 5. Short video (10s, high bitrate)
  it("TEST 5: Short video (10s, 1080p 60fps) preserves 1080p and 60fps", () => {
    const profile: MediaProfile = {
      originalBytes: 80 * MB,
      durationSeconds: 10,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 60,
      sourceVideoBitrate: 64_000_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1920);
    expect(plan.targetHeight).toBe(1080);
    expect(plan.targetFPS).toBe(60);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.preserveFPS).toBe(true);
    expect(plan.expectedSizeBytes).toBeLessThan(15 * MB);
  });

  // 6. Long video (900s, 15 minutes)
  it("TEST 6: Long video (900s) maintains acceptable bitrate floor and safe size", () => {
    const profile: MediaProfile = {
      originalBytes: 400 * MB,
      durationSeconds: 900,
      sourceWidth: 1280,
      sourceHeight: 720,
      sourceFPS: 30,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.expectedSizeBytes).toBeLessThan(85 * MB);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(350_000);
  });

  // 7. 4K source
  it("TEST 7: 4K source (3840x2160) scales down to 1080p without distortion", () => {
    const profile: MediaProfile = {
      originalBytes: 450 * MB,
      durationSeconds: 60,
      sourceWidth: 3840,
      sourceHeight: 2160,
      sourceFPS: 30,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1920);
    expect(plan.targetHeight).toBe(1080);
    expect(plan.preserveResolution).toBe(false);
  });

  // 8. 720p native source
  it("TEST 8: 720p native source is never upscaled to 1080p", () => {
    const profile: MediaProfile = {
      originalBytes: 80 * MB,
      durationSeconds: 60,
      sourceWidth: 1280,
      sourceHeight: 720,
      sourceFPS: 30,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1280);
    expect(plan.targetHeight).toBe(720);
    expect(plan.preserveResolution).toBe(true);
  });

  // 9. Sub-720p native source (480p)
  it("TEST 9: Sub-720p native source (854x480) preserves native resolution without upscaling", () => {
    const profile: MediaProfile = {
      originalBytes: 30 * MB,
      durationSeconds: 60,
      sourceWidth: 854,
      sourceHeight: 480,
      sourceFPS: 30,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(854);
    expect(plan.targetHeight).toBe(480);
    expect(plan.preserveResolution).toBe(true);
  });

  // 10. Portrait video (1080x1920)
  it("TEST 10: Portrait video (1080x1920) preserves vertical orientation and never yields 720x406", () => {
    const profile: MediaProfile = {
      originalBytes: 150 * MB,
      durationSeconds: 45,
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceFPS: 30,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
    expect(plan.targetHeight).toBeGreaterThan(plan.targetWidth);
    // Explicitly verify it's not malformed 720x406 or 406x720
    expect(plan.targetWidth).not.toBe(406);
    expect(plan.targetHeight).not.toBe(406);
  });

  // 11. Portrait with 90 degree metadata
  it("TEST 11: Portrait video with 90 degree rotation correctly identifies display orientation", () => {
    const profile: MediaProfile = {
      originalBytes: 150 * MB,
      durationSeconds: 45,
      sourceWidth: 1920,
      sourceHeight: 1080,
      orientation: 90, // Display is 1080x1920
      sourceFPS: 30,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
  });

  // 12. 60 FPS source with budget
  it("TEST 12: 60 FPS source (720p 60fps, 40s) preserves 60 FPS when budget allows", () => {
    const profile: MediaProfile = {
      originalBytes: 120 * MB,
      durationSeconds: 40,
      sourceWidth: 1280,
      sourceHeight: 720,
      sourceFPS: 60,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetFPS).toBe(60);
    expect(plan.preserveFPS).toBe(true);
  });

  // 13. Multi-pass: Pass 2 tighter budget
  it("TEST 13: Pass 2 produces a more conservative plan than Pass 1", () => {
    const profile: MediaProfile = {
      originalBytes: 500 * MB,
      durationSeconds: 180,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 60,
    };

    const pass1 = AdaptiveCompressionPlanner.calculatePlan(profile, 1);
    const pass2 = AdaptiveCompressionPlanner.calculatePlan(profile, 2);

    expect(pass2.expectedSizeBytes).toBeLessThan(pass1.expectedSizeBytes);
    expect(pass2.targetVideoBitrate).toBeLessThan(pass1.targetVideoBitrate);
    expect(pass2.passNumber).toBe(2);
  });

  // 14. Multi-pass: Pass 3 safe ceiling budget
  it("TEST 14: Pass 3 enforces maximum safe ceiling reduction", () => {
    const profile: MediaProfile = {
      originalBytes: 600 * MB,
      durationSeconds: 200,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 30,
    };

    const pass3 = AdaptiveCompressionPlanner.calculatePlan(profile, 3);
    expect(pass3.expectedSizeBytes).toBeLessThanOrEqual(58 * MB);
    expect(pass3.passNumber).toBe(3);
  });

  // 15. Output evaluation: Successful pass
  it("TEST 15: Output evaluation accepts valid compressed file < safe ceiling", () => {
    const plan = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 300 * MB,
      durationSeconds: 120,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });

    const evalResult = AdaptiveCompressionPlanner.evaluateOutput(
      plan,
      50 * MB, // output 50 MB
      300 * MB,
      120
    );

    expect(evalResult.passed).toBe(true);
    expect(evalResult.recommendation).toBe("ACCEPT");
    expect(evalResult.savingsRatio).toBeCloseTo(0.833, 2);
  });

  // 16. Output evaluation: Oversized output triggers Pass 2 retry
  it("TEST 16: Output evaluation triggers RETRY_PASS_2 when Pass 1 exceeds safe ceiling", () => {
    const plan = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 500 * MB,
      durationSeconds: 250,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }, 1);

    const evalResult = AdaptiveCompressionPlanner.evaluateOutput(
      plan,
      94 * MB, // exceeds 90 MB safe ceiling!
      500 * MB,
      250
    );

    expect(evalResult.passed).toBe(false);
    expect(evalResult.recommendation).toBe("RETRY_PASS_2");
  });

  // 17. Output evaluation: Pass 2 failure triggers Pass 3 retry
  it("TEST 17: Output evaluation triggers RETRY_PASS_3 when Pass 2 still exceeds safe ceiling", () => {
    const plan = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 500 * MB,
      durationSeconds: 250,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }, 2);

    const evalResult = AdaptiveCompressionPlanner.evaluateOutput(
      plan,
      92 * MB, // still exceeds 90 MB
      500 * MB,
      250
    );

    expect(evalResult.passed).toBe(false);
    expect(evalResult.recommendation).toBe("RETRY_PASS_3");
  });

  // 18. Output evaluation: Exhausted passes fails cleanly
  it("TEST 18: Output evaluation fails when Pass 3 still exceeds safe ceiling", () => {
    const plan = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 800 * MB,
      durationSeconds: 400,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }, 3);

    const evalResult = AdaptiveCompressionPlanner.evaluateOutput(
      plan,
      95 * MB, // still exceeds 90 MB
      800 * MB,
      400
    );

    expect(evalResult.passed).toBe(false);
    expect(evalResult.recommendation).toBe("FAIL");
  });

  // 19. Bypass check: Product requirement: Every video goes through VME pipeline
  it("TEST 19: Product requirement: every video goes through VME pipeline (no bypass permitted)", () => {
    const shouldBypass = AdaptiveCompressionPlanner.shouldBypassCompression({
      originalBytes: 10 * MB,
      durationSeconds: 60, // 1.3 Mbps
      sourceWidth: 1280,
      sourceHeight: 720,
      sourceVideoBitrate: 1_300_000,
    });

    expect(shouldBypass).toBe(false);
  });

  // 20. Bypass check: Trimmed video never bypasses
  it("TEST 20: User trimmed video never skips compression regardless of size", () => {
    const shouldBypass = AdaptiveCompressionPlanner.shouldBypassCompression({
      originalBytes: 8 * MB,
      durationSeconds: 30,
      sourceWidth: 1280,
      sourceHeight: 720,
      isUserTrimmed: true,
    });

    expect(shouldBypass).toBe(false);
  });

  // =========================================================================
  // PHASE 2.1.2 ADAPTIVE COMPRESSION QUALITY FIX VALIDATION SUITE
  // =========================================================================

  // CASE A: 584.16 MB, 269.54s, 1080x1920 (portrait), 60 FPS, 17.34 Mbps
  it("CASE A: 584.16 MB / 269.54s / 1080x1920 portrait / 60 FPS preserves 1080p, adapts 60->30fps, uses ~2.0-2.4 Mbps", () => {
    const profile: MediaProfile = {
      originalBytes: 584.16 * MB,
      durationSeconds: 269.54,
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceFPS: 60,
      sourceVideoBitrate: 17_340_000,
      orientation: 0,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    // 1. Resolution: 1080p portrait preserved (1080x1920), NOT crushed to 720p!
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
    expect(plan.preserveResolution).toBe(true);

    // 2. FPS: Adapted 60 -> 30 for 269.5s duration to prevent bit starvation
    expect(plan.targetFPS).toBe(30);
    expect(plan.preserveFPS).toBe(false);

    // 3. Bitrate: Substantially higher than the old ~1.06 Mbps (around 2.0-2.4 Mbps)
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(2_000_000);
    expect(plan.targetVideoBitrate).toBeLessThanOrEqual(2_500_000);

    // 4. Output size: Safely below 85 MB, not leaving 66 MB unused like the old 24 MB output!
    expect(plan.expectedSizeBytes).toBeGreaterThan(60 * MB);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(85 * MB);
  });

  // CASE B: 378 MB real video (180s, 1080x1920 portrait, 30 FPS)
  it("CASE B: 378 MB real video (180s, 1080x1920 portrait, 30 FPS) preserves 1080p and 30 FPS with generous bitrate", () => {
    const profile: MediaProfile = {
      originalBytes: 378 * MB,
      durationSeconds: 180,
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceFPS: 30,
      sourceVideoBitrate: 17_600_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.targetFPS).toBe(30);
    expect(plan.preserveFPS).toBe(true);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(3_000_000);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(85 * MB);
  });

  // CASE C: 1 GB 4K source (180s, 3840x2160, 30 FPS, 47.72 Mbps)
  it("CASE C: 1 GB 4K source (180s, 3840x2160, 30 FPS) downscales to 1080p and stays safely under 85 MB", () => {
    const profile: MediaProfile = {
      originalBytes: 1024 * MB,
      durationSeconds: 180,
      sourceWidth: 3840,
      sourceHeight: 2160,
      sourceFPS: 30,
      sourceVideoBitrate: 47_720_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1920);
    expect(plan.targetHeight).toBe(1080);
    expect(plan.targetFPS).toBe(30);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(85 * MB);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(3_000_000);
  });

  // CASE D: 330 MB short high-bitrate video (60s, 1080x1920 portrait, 60 FPS, 46.10 Mbps)
  it("CASE D: 330 MB / 60s / 1080p60 preserves 1080p and 60 FPS under generous short-duration budget", () => {
    const profile: MediaProfile = {
      originalBytes: 330 * MB,
      durationSeconds: 60,
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceFPS: 60,
      sourceVideoBitrate: 46_100_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.targetFPS).toBe(60);
    expect(plan.preserveFPS).toBe(true);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(5_000_000);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(80 * MB);
  });

  // CASE E: 338.19 MB / 156s / 1080x1920 portrait / 30 FPS / 17.34 Mbps
  it("CASE E: 338.19 MB / 156s preserves 1080p and 30 FPS", () => {
    const profile: MediaProfile = {
      originalBytes: 338.19 * MB,
      durationSeconds: 156,
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceFPS: 30,
      sourceVideoBitrate: 17_340_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.targetFPS).toBe(30);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(3_200_000);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(80 * MB);
  });

  // CASE F: 275.87 MB / 146.2s / 1080x1920 portrait / 30 FPS / 15.09 Mbps
  it("CASE F: 275.87 MB / 146.2s preserves 1080p and 30 FPS", () => {
    const profile: MediaProfile = {
      originalBytes: 275.87 * MB,
      durationSeconds: 146.2,
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceFPS: 30,
      sourceVideoBitrate: 15_090_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.targetFPS).toBe(30);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(3_000_000);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(75 * MB);
  });

  // CASE G: 157.19 MB / 72s / 1080x1920 portrait / 30 FPS / 17.46 Mbps
  it("CASE G: 157.19 MB / 72s preserves 1080p and 30 FPS with high visual quality", () => {
    const profile: MediaProfile = {
      originalBytes: 157.19 * MB,
      durationSeconds: 72,
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceFPS: 30,
      sourceVideoBitrate: 17_460_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    expect(plan.targetWidth).toBe(1080);
    expect(plan.targetHeight).toBe(1920);
    expect(plan.preserveResolution).toBe(true);
    expect(plan.targetFPS).toBe(30);
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(4_000_000);
    expect(plan.expectedSizeBytes).toBeLessThanOrEqual(60 * MB);
  });

  // Real Fractional FPS Preservation: 59.94, 29.97, 24
  it("Real fractional FPS: preserves 59.94, 29.97, and 24 FPS without cadence jitter", () => {
    // 29.97 FPS preserved
    const plan29 = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 200 * MB,
      durationSeconds: 60,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 29.97,
    });
    expect(plan29.targetFPS).toBe(29.97);
    expect(plan29.preserveFPS).toBe(true);

    // 24 FPS preserved
    const plan24 = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 200 * MB,
      durationSeconds: 60,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 24,
    });
    expect(plan24.targetFPS).toBe(24);
    expect(plan24.preserveFPS).toBe(true);

    // 59.94 FPS on short video preserved
    const plan59 = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 150 * MB,
      durationSeconds: 20,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 59.94,
    });
    expect(plan59.targetFPS).toBe(59.94);
    expect(plan59.preserveFPS).toBe(true);

    // 59.94 FPS on long video cleanly decimates to 29.97 (not 30!)
    const plan59Long = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 500 * MB,
      durationSeconds: 300,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 59.94,
    });
    expect(plan59Long.targetFPS).toBe(29.97);
    expect(plan59Long.preserveFPS).toBe(false);
  });

  // VBR Undershoot Compensation
  it("VBR undershoot compensation: boosts encoder target by up to +18% within maxAllowedVideoBps ceiling", () => {
    const profile: MediaProfile = {
      originalBytes: 200 * MB,
      durationSeconds: 60,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFPS: 30,
      sourceVideoBitrate: 26_000_000,
    };

    const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
    // Base 1080p30 target is ~4.5 Mbps. With +18% compensation, target is ~5.3 Mbps.
    expect(plan.targetVideoBitrate).toBeGreaterThanOrEqual(4_800_000);
    // And expected container size stays strictly bounded
    expect(plan.expectedSizeBytes).toBeLessThan(65 * MB);
  });

  // Output size safety: < 90 MB accepted, >= 90 MB rejected
  it("Output size safety: strictly accepts < 90 MB and rejects >= 90 MB", () => {
    const plan = AdaptiveCompressionPlanner.calculatePlan({
      originalBytes: 500 * MB,
      durationSeconds: 200,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });

    const safeEval = AdaptiveCompressionPlanner.evaluateOutput(plan, 84 * MB, 500 * MB, 200);
    expect(safeEval.passed).toBe(true);
    expect(safeEval.recommendation).toBe("ACCEPT");

    const ceilingEval = AdaptiveCompressionPlanner.evaluateOutput(plan, 90 * MB, 500 * MB, 200);
    expect(ceilingEval.passed).toBe(false);
    expect(ceilingEval.recommendation).toBe("RETRY_PASS_2");

    const oversizedEval = AdaptiveCompressionPlanner.evaluateOutput(plan, 94 * MB, 500 * MB, 200);
    expect(oversizedEval.passed).toBe(false);
    expect(oversizedEval.recommendation).toBe("RETRY_PASS_2");
  });
});

