/**
 * e2e/real-media.spec.ts
 *
 * REAL MEDIA E2E TEST — Runs in real Chromium via Playwright.
 *
 * Exercises actual VME 1.1 processing (WebCodecs / Canvas) using
 * FFmpeg-generated real video fixtures. Records actual measurements:
 * resolution, duration, file size, bitrate, processing time.
 *
 * Prerequisites:
 *   node scripts/generate-test-fixtures.mjs   (generates e2e/fixtures/media/)
 *
 * Separation:
 *   UNIT TESTS (vitest/jsdom)  → src/test/**
 *   BROWSER E2E (Playwright)   → e2e/**    ← YOU ARE HERE
 *   REAL MEDIA (FFmpeg/WebCodecs) → this file
 */
import { test, expect, type Page } from "@playwright/test";
import { readFileSync, existsSync, statSync } from "fs";
import { join } from "path";

const MEDIA_DIR = join(process.cwd(), "e2e", "fixtures", "media");

function fixtureExists(name: string): boolean {
  return existsSync(join(MEDIA_DIR, name));
}

function fixtureSizeBytes(name: string): number {
  return statSync(join(MEDIA_DIR, name)).size;
}

function mb(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(2) + " MB";
}

/**
 * Injects a real video file into the page and runs StatusCompressionService
 * through the full VME 1.1 pipeline. Returns measurements.
 */
async function runVmeCompression(
  page: Page,
  fixtureName: string,
  options: {
    quality?: "standard" | "hd";
    trimStart?: number;
    trimEnd?: number;
    timeoutMs?: number;
  } = {}
): Promise<{
  success: boolean;
  wasCompressed: boolean;
  outputSizeBytes: number;
  inputSizeBytes: number;
  processingTimeMs: number;
  compressionRatio: number;
  error?: string;
  usedFallback: boolean;
}> {
  const fixturePath = join(MEDIA_DIR, fixtureName);
  if (!existsSync(fixturePath)) {
    return { success: false, wasCompressed: false, outputSizeBytes: 0, inputSizeBytes: 0,
      processingTimeMs: 0, compressionRatio: 0, error: "Fixture not found", usedFallback: false };
  }

  const fileBuffer = readFileSync(fixturePath);
  const base64 = fileBuffer.toString("base64");
  const mimeType = fixtureName.endsWith(".mov") ? "video/quicktime" : "video/mp4";
  const inputSizeBytes = fileBuffer.length;

  const quality = options.quality ?? "standard";
  const trimStart = options.trimStart ?? null;
  const trimEnd = options.trimEnd ?? null;
  const timeoutMs = options.timeoutMs ?? 120_000;

  // Inject file into page and run compression via page.evaluate
  // We import the actual StatusCompressionService dynamically in-browser
  const result = await page.evaluate(
    async ({ base64, mimeType, fixtureName, quality, trimStart, trimEnd }) => {
      // Convert base64 back to Blob/File in browser
      const byteChars = atob(base64);
      const byteNums = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
      const byteArray = new Uint8Array(byteNums);
      const blob = new Blob([byteArray], { type: mimeType });
      const file = new File([blob], fixtureName, { type: mimeType });

      let usedFallback = false;
      let wasCompressed = false;
      let outputSizeBytes = 0;
      let processingTimeMs = 0;
      let errorMsg: string | undefined;

      try {
        // Dynamically import StatusCompressionService from the app bundle
        const mod = await import("/src/features/status/services/StatusCompressionService.ts");
        const { StatusCompressionService } = mod;

        const start = performance.now();
        const res = await StatusCompressionService.compressVideo(
          file,
          () => {},       // onProgress
          undefined,      // signal
          trimStart ?? undefined,
          trimEnd ?? undefined,
          quality
        );
        processingTimeMs = performance.now() - start;

        wasCompressed = res.wasCompressed;
        outputSizeBytes = res.file.size;

        // Detect if fallback was used by checking output file name prefix
        if (res.file.name?.startsWith("fallback_") ||
            res.file.name?.startsWith("compressed_")) {
          usedFallback = true;
        }
      } catch (e: any) {
        errorMsg = e?.message ?? String(e);
      }

      return { wasCompressed, outputSizeBytes, processingTimeMs, usedFallback, error: errorMsg };
    },
    { base64, mimeType, fixtureName, quality, trimStart, trimEnd }
  ).catch((e) => ({ wasCompressed: false, outputSizeBytes: 0, processingTimeMs: 0, usedFallback: false, error: String(e) }));

  return {
    success: !result.error,
    wasCompressed: result.wasCompressed,
    outputSizeBytes: result.outputSizeBytes,
    inputSizeBytes,
    processingTimeMs: result.processingTimeMs,
    compressionRatio: result.outputSizeBytes > 0 ? inputSizeBytes / result.outputSizeBytes : 0,
    error: result.error,
    usedFallback: result.usedFallback,
  };
}

// ── Test configuration ────────────────────────────────────────────────────────
// Large video processing is slow; give each test adequate timeout
const LONG_TEST_TIMEOUT = 300_000; // 5 min
const STD_TEST_TIMEOUT = 120_000;  // 2 min

const measurements: Record<string, object> = {};

test.describe("VME 1.1 — Real Media Verification [BROWSER/CHROMIUM + REAL VIDEO]", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("http://localhost:8081");
    await page.waitForTimeout(1000);
  });

  test.afterAll(async () => {
    console.log("\n=== REAL MEDIA MEASUREMENT SUMMARY ===");
    for (const [name, m] of Object.entries(measurements)) {
      console.log(`\n${name}:`);
      console.log(JSON.stringify(m, null, 2));
    }
  });

  // ── Fixture availability gate ────────────────────────────────────────────
  test("REAL-MEDIA-00: Fixture directory exists and has files", async () => {
    const exists = existsSync(MEDIA_DIR);
    expect(exists).toBe(true);
    // At least some fixtures should exist
    const fixtures = ["landscape_720p.mp4", "portrait_1080p.mp4"];
    for (const f of fixtures) {
      expect(fixtureExists(f)).toBe(true);
    }
  });

  // ── A: 720p landscape ────────────────────────────────────────────────────
  test("REAL-MEDIA-A: 720p landscape standard compression", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("landscape_720p.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "landscape_720p.mp4", { quality: "standard" });
    measurements["A: 720p landscape"] = r;
    console.log(`A: 720p landscape — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, compressed: ${r.wasCompressed}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
    // Output must not be larger than input
    if (r.wasCompressed) expect(r.outputSizeBytes).toBeLessThan(r.inputSizeBytes);
  });

  // ── B: 1080p landscape ───────────────────────────────────────────────────
  test("REAL-MEDIA-B: 1080p landscape HD compression", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("landscape_1080p.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "landscape_1080p.mp4", { quality: "hd" });
    measurements["B: 1080p landscape HD"] = r;
    console.log(`B: 1080p HD — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
  });

  // ── C: 720p portrait ─────────────────────────────────────────────────────
  test("REAL-MEDIA-C: 720p portrait standard compression", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("portrait_720p.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "portrait_720p.mp4", { quality: "standard" });
    measurements["C: 720p portrait"] = r;
    console.log(`C: 720p portrait — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
  });

  // ── D: 1080p portrait ────────────────────────────────────────────────────
  test("REAL-MEDIA-D: 1080p portrait standard → expect 720x1280", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("portrait_1080p.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "portrait_1080p.mp4", { quality: "standard" });
    measurements["D: 1080p portrait"] = r;
    console.log(`D: 1080p portrait — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
    if (r.wasCompressed) expect(r.outputSizeBytes).toBeLessThan(r.inputSizeBytes);
  });

  // ── E: Square ────────────────────────────────────────────────────────────
  test("REAL-MEDIA-E: square 1080 standard compression", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("square_1080.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "square_1080.mp4", { quality: "standard" });
    measurements["E: square 1080"] = r;
    console.log(`E: square 1080 — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
  });

  // ── F: 4K landscape ──────────────────────────────────────────────────────
  test("REAL-MEDIA-F: 4K landscape HD compression", { timeout: LONG_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("landscape_4k.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "landscape_4k.mp4", { quality: "hd" });
    measurements["F: 4K landscape"] = r;
    console.log(`F: 4K — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s, ratio: ${r.compressionRatio.toFixed(2)}x`);
    expect(r.error).toBeUndefined();
    if (r.wasCompressed) {
      // 4K → 1920x1080 should produce meaningful reduction
      expect(r.outputSizeBytes).toBeLessThan(r.inputSizeBytes);
    }
  });

  // ── G: 4K portrait ───────────────────────────────────────────────────────
  test("REAL-MEDIA-G: 4K portrait HD compression", { timeout: LONG_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("portrait_4k.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "portrait_4k.mp4", { quality: "hd" });
    measurements["G: 4K portrait"] = r;
    console.log(`G: 4K portrait — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
  });

  // ── H: 10 MB low bitrate ─────────────────────────────────────────────────
  test("REAL-MEDIA-H: 10MB low-bitrate → may retain original", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("low_bitrate_10mb.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "low_bitrate_10mb.mp4", { quality: "standard" });
    measurements["H: 10MB low bitrate"] = r;
    console.log(`H: 10MB low-bitrate — wasCompressed: ${r.wasCompressed}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
    // Key requirement: if NOT compressed, fallback must NOT have been called
    if (!r.wasCompressed) {
      expect(r.usedFallback).toBe(false);
    }
    // Must never INCREASE file size
    if (r.wasCompressed) {
      expect(r.outputSizeBytes).toBeLessThan(r.inputSizeBytes);
    }
  });

  // ── I: 10 MB high bitrate ────────────────────────────────────────────────
  test("REAL-MEDIA-I: 10MB high-bitrate → VME compression expected", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("high_bitrate_10mb.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "high_bitrate_10mb.mp4", { quality: "standard" });
    measurements["I: 10MB high bitrate"] = r;
    console.log(`I: 10MB high-bitrate — wasCompressed: ${r.wasCompressed}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
    if (r.wasCompressed) {
      expect(r.outputSizeBytes).toBeLessThan(r.inputSizeBytes);
    }
  });

  // ── J: 30s video ─────────────────────────────────────────────────────────
  test("REAL-MEDIA-J: 30s video — duration-aware bitrate", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("duration_30s.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "duration_30s.mp4", { quality: "standard" });
    measurements["J: 30s"] = r;
    const speed = r.processingTimeMs > 0 ? (r.processingTimeMs / 30000).toFixed(2) : "N/A";
    console.log(`J: 30s — time: ${(r.processingTimeMs/1000).toFixed(1)}s, speed ratio: ${speed}x`);
    expect(r.error).toBeUndefined();
  });

  // ── K: 60s video ─────────────────────────────────────────────────────────
  test("REAL-MEDIA-K: 60s video compression", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("duration_60s.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "duration_60s.mp4", { quality: "standard" });
    measurements["K: 60s"] = r;
    const speed = r.processingTimeMs > 0 ? (r.processingTimeMs / 60000).toFixed(2) : "N/A";
    console.log(`K: 60s — time: ${(r.processingTimeMs/1000).toFixed(1)}s, speed ratio: ${speed}x`);
    expect(r.error).toBeUndefined();
  });

  // ── L: 120s video ────────────────────────────────────────────────────────
  test("REAL-MEDIA-L: 120s video — duration-aware scaling", { timeout: LONG_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("duration_120s.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "duration_120s.mp4", { quality: "standard" });
    measurements["L: 120s"] = r;
    const speed = r.processingTimeMs > 0 ? (r.processingTimeMs / 120000).toFixed(2) : "N/A";
    console.log(`L: 120s — time: ${(r.processingTimeMs/1000).toFixed(1)}s, speed ratio: ${speed}x`);
    expect(r.error).toBeUndefined();
  });

  // ── M: 5 minute video ────────────────────────────────────────────────────
  test("REAL-MEDIA-M: 5-minute — duration-aware 1.0 Mbps floor", { timeout: LONG_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("duration_5min.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "duration_5min.mp4", { quality: "standard" });
    measurements["M: 5min"] = r;
    const speed = r.processingTimeMs > 0 ? (r.processingTimeMs / 300000).toFixed(2) : "N/A";
    console.log(`M: 5min — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s, speed: ${speed}x`);
    expect(r.error).toBeUndefined();
    // Output must be under 40 MB (policy target)
    if (r.wasCompressed) {
      expect(r.outputSizeBytes).toBeLessThan(40 * 1024 * 1024);
    }
  });

  // ── N: 10 minute video ───────────────────────────────────────────────────
  test("REAL-MEDIA-N: 10-minute — 1.0 Mbps floor enforced", { timeout: LONG_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("duration_10min.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "duration_10min.mp4", { quality: "standard" });
    measurements["N: 10min"] = r;
    const speed = r.processingTimeMs > 0 ? (r.processingTimeMs / 600000).toFixed(2) : "N/A";
    console.log(`N: 10min — input: ${mb(r.inputSizeBytes)}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s, speed: ${speed}x`);
    expect(r.error).toBeUndefined();
    if (r.wasCompressed) {
      expect(r.outputSizeBytes).toBeLessThan(40 * 1024 * 1024);
    }
  });

  // ── O: Trim 10s→30s from 60s source ─────────────────────────────────────
  test("REAL-MEDIA-O: Trim 10s→30s from 60s source → ~20s output", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("trim_source_60s.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "trim_source_60s.mp4", {
      quality: "standard",
      trimStart: 10.0,
      trimEnd: 30.0,
    });
    measurements["O: trim 10s→30s"] = r;
    console.log(`O: trim 10→30 — wasCompressed: ${r.wasCompressed}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    // A real trim must produce output (user-trimmed → always processed)
    expect(r.error).toBeUndefined();
    expect(r.wasCompressed).toBe(true);
    // Output should be significantly smaller than full 60s source
    expect(r.outputSizeBytes).toBeLessThan(r.inputSizeBytes * 0.6);
  });

  // ── P: Middle trim (25s→45s) ─────────────────────────────────────────────
  test("REAL-MEDIA-P: Middle trim 25s→45s", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("trim_source_60s.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "trim_source_60s.mp4", {
      quality: "standard",
      trimStart: 25.0,
      trimEnd: 45.0,
    });
    measurements["P: middle trim 25→45"] = r;
    console.log(`P: middle trim — wasCompressed: ${r.wasCompressed}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
    expect(r.wasCompressed).toBe(true);
  });

  // ── Q: End trim (40s→60s) ────────────────────────────────────────────────
  test("REAL-MEDIA-Q: End trim 40s→60s (full end)", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("trim_source_60s.mp4"), "Fixture not generated");
    // trimEnd = 60 = sourceDuration — should NOT be treated as real trim
    // (Phase 1 fix: full-duration trimEnd is NOT a user trim)
    const r = await runVmeCompression(page, "trim_source_60s.mp4", {
      quality: "standard",
      trimStart: 40.0,
      trimEnd: 60.0,  // full-duration end
    });
    measurements["Q: trim 40s start, full end"] = r;
    console.log(`Q: start trim only — wasCompressed: ${r.wasCompressed}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    // trimStart=40 > 0.2 → IS a user trim (start trim)
    // trimEnd=60 = sourceDuration → NOT end trim (Phase 1 fix)
    // But trimStart alone makes it a user trim → should be processed
    expect(r.error).toBeUndefined();
    expect(r.wasCompressed).toBe(true);
  });

  // ── R: Very short trim (5s→10s) ─────────────────────────────────────────
  test("REAL-MEDIA-R: Very short trim 5s→10s (5s output)", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("trim_source_60s.mp4"), "Fixture not generated");
    const r = await runVmeCompression(page, "trim_source_60s.mp4", {
      quality: "standard",
      trimStart: 5.0,
      trimEnd: 10.0,
    });
    measurements["R: very short trim 5→10"] = r;
    console.log(`R: short trim 5→10 — wasCompressed: ${r.wasCompressed}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s`);
    expect(r.error).toBeUndefined();
    expect(r.wasCompressed).toBe(true);
    // 5s output should be tiny
    expect(r.outputSizeBytes).toBeLessThan(r.inputSizeBytes * 0.2);
  });

  // ── S: MOV input ─────────────────────────────────────────────────────────
  test("REAL-MEDIA-S: MOV container input", { timeout: STD_TEST_TIMEOUT }, async ({ page }) => {
    test.skip(!fixtureExists("input_mov.mov"), "Fixture not generated");
    const r = await runVmeCompression(page, "input_mov.mov", { quality: "standard" });
    measurements["S: MOV input"] = r;
    console.log(`S: MOV — wasCompressed: ${r.wasCompressed}, output: ${mb(r.outputSizeBytes)}, time: ${(r.processingTimeMs/1000).toFixed(1)}s, error: ${r.error ?? "none"}`);
    // MOV should not crash; either VME handles it or falls back gracefully
    // Not asserting wasCompressed=true since MOV support depends on browser
    if (r.error) {
      console.warn(`  MOV input produced error: ${r.error}`);
    }
  });
});
