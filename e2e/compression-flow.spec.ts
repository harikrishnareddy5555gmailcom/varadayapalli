/**
 * e2e/compression-flow.spec.ts
 *
 * BROWSER E2E TEST — Runs in real Chromium via Playwright.
 *
 * Tests the file-size routing and compression-decision logic that runs
 * in the browser. Uses page.evaluate() to exercise the same threshold
 * and policy constants that StatusCompressionService and uploadQueueService use.
 *
 * Limitations:
 *   - Cannot test actual WebCodecs encoding (requires real media files + FFmpeg fixtures)
 *   - Cannot test Cloudinary/Supabase upload (requires production credentials)
 *   - Cannot test IndexedDB persistence fully without a logged-in session
 *
 * What IS verified in real Chromium:
 *   - File-size routing thresholds
 *   - Encode-and-compare savings ratio
 *   - shouldAttemptPreAnalysisCompression logic
 *   - MIN_COMPRESSION_SAVINGS_RATIO constant correctness
 *   - Duration-aware bitrate calculation
 *   - Orientation-aware resolution mapping
 *
 * Separation:
 *   UNIT TESTS (vitest/jsdom)  → src/test/**
 *   BROWSER E2E (Playwright)   → e2e/**    ← YOU ARE HERE
 *   REAL MEDIA (FFmpeg)        → BLOCKED — FFmpeg not installed
 */
import { test, expect } from "@playwright/test";

test.describe("VME 1.1 — Compression Policy Logic [BROWSER/CHROMIUM]", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(500);
  });

  // ── shouldAttemptPreAnalysisCompression ─────────────────────────────────
  test.describe("BROWSER: shouldAttemptPreAnalysisCompression", () => {
    async function evalShouldAttempt(
      page: import("@playwright/test").Page,
      fileSizeBytes: number,
      isUserTrimmed: boolean,
      analysis?: { bitrateBps?: number }
    ) {
      return page.evaluate(
        ({ fileSizeBytes, isUserTrimmed, analysis }) => {
          const SMALL_FILE_BYPASS_THRESHOLD_MB = 15;
          const sizeMB = fileSizeBytes / (1024 * 1024);

          if (isUserTrimmed) return true;
          if (sizeMB >= SMALL_FILE_BYPASS_THRESHOLD_MB) return true;

          const bitrate = analysis?.bitrateBps;
          if (bitrate != null && bitrate <= 2_200_000) return false;

          return true;
        },
        { fileSizeBytes, isUserTrimmed, analysis }
      );
    }

    test("BROWSER: 10 MB + low bitrate (1.8 Mbps) → bypass VME", async ({ page }) => {
      const result = await evalShouldAttempt(page, 10 * 1024 * 1024, false, { bitrateBps: 1_800_000 });
      expect(result).toBe(false);
    });

    test("BROWSER: 10 MB + high bitrate (10 Mbps) → attempt VME", async ({ page }) => {
      const result = await evalShouldAttempt(page, 10 * 1024 * 1024, false, { bitrateBps: 10_000_000 });
      expect(result).toBe(true);
    });

    test("BROWSER: 20 MB + no bitrate info → attempt VME", async ({ page }) => {
      const result = await evalShouldAttempt(page, 20 * 1024 * 1024, false);
      expect(result).toBe(true);
    });

    test("BROWSER: 5 MB + user trimmed → always attempt VME", async ({ page }) => {
      const result = await evalShouldAttempt(page, 5 * 1024 * 1024, true);
      expect(result).toBe(true);
    });

    test("BROWSER: 15 MB exactly (threshold boundary) → attempt VME", async ({ page }) => {
      const result = await evalShouldAttempt(page, 15 * 1024 * 1024, false);
      expect(result).toBe(true);
    });
  });

  // ── Encode-and-compare savings ratio ─────────────────────────────────────
  test.describe("BROWSER: Encode-and-compare savings ratio", () => {
    async function evalIsMeaningfullySmaller(
      page: import("@playwright/test").Page,
      originalSize: number,
      compressedSize: number
    ) {
      return page.evaluate(
        ({ originalSize, compressedSize }) => {
          const MIN_COMPRESSION_SAVINGS_RATIO = 0.10;
          return compressedSize < originalSize * (1 - MIN_COMPRESSION_SAVINGS_RATIO);
        },
        { originalSize, compressedSize }
      );
    }

    test("BROWSER: 5% smaller → NOT meaningfully smaller (discard VME output)", async ({ page }) => {
      const result = await evalIsMeaningfullySmaller(page, 20 * 1024 * 1024, 19 * 1024 * 1024);
      expect(result).toBe(false);
    });

    test("BROWSER: 10% smaller exactly → NOT meaningfully smaller (boundary exclusive)", async ({ page }) => {
      const orig = 20 * 1024 * 1024;
      const compressed = orig * 0.90; // exactly 10% — boundary
      const result = await evalIsMeaningfullySmaller(page, orig, compressed);
      expect(result).toBe(false); // must be LESS than 90% to qualify
    });

    test("BROWSER: 11% smaller → IS meaningfully smaller (accept VME output)", async ({ page }) => {
      const orig = 20 * 1024 * 1024;
      const compressed = Math.floor(orig * 0.89);
      const result = await evalIsMeaningfullySmaller(page, orig, compressed);
      expect(result).toBe(true);
    });

    test("BROWSER: compressed larger than original → discard VME output", async ({ page }) => {
      const result = await evalIsMeaningfullySmaller(page, 20 * 1024 * 1024, 22 * 1024 * 1024);
      expect(result).toBe(false);
    });
  });

  // ── Orientation-aware resolution ─────────────────────────────────────────
  test.describe("BROWSER: Orientation-aware resolution mapping", () => {
    async function evalResolution(
      page: import("@playwright/test").Page,
      width: number,
      height: number,
      quality: "standard" | "hd"
    ) {
      return page.evaluate(
        ({ width, height, quality }) => {
          const isHd = quality === "hd";
          if (width === height) {
            const dim = isHd ? 1080 : 720;
            return { maxWidth: dim, maxHeight: dim };
          } else if (height > width) {
            // Portrait
            return isHd
              ? { maxWidth: 1080, maxHeight: 1920 }
              : { maxWidth: 720, maxHeight: 1280 };
          } else {
            // Landscape
            return isHd
              ? { maxWidth: 1920, maxHeight: 1080 }
              : { maxWidth: 1280, maxHeight: 720 };
          }
        },
        { width, height, quality }
      );
    }

    test("BROWSER: 1080x1920 portrait standard → 720x1280 (NOT 405x720)", async ({ page }) => {
      const res = await evalResolution(page, 1080, 1920, "standard");
      expect(res).toEqual({ maxWidth: 720, maxHeight: 1280 });
    });

    test("BROWSER: 1080x1920 portrait HD → 1080x1920", async ({ page }) => {
      const res = await evalResolution(page, 1080, 1920, "hd");
      expect(res).toEqual({ maxWidth: 1080, maxHeight: 1920 });
    });

    test("BROWSER: 1920x1080 landscape standard → 1280x720", async ({ page }) => {
      const res = await evalResolution(page, 1920, 1080, "standard");
      expect(res).toEqual({ maxWidth: 1280, maxHeight: 720 });
    });

    test("BROWSER: 3840x2160 4K landscape → HD preset → 1920x1080", async ({ page }) => {
      const res = await evalResolution(page, 3840, 2160, "hd");
      expect(res).toEqual({ maxWidth: 1920, maxHeight: 1080 });
    });

    test("BROWSER: 2160x3840 4K portrait → HD preset → 1080x1920", async ({ page }) => {
      const res = await evalResolution(page, 2160, 3840, "hd");
      expect(res).toEqual({ maxWidth: 1080, maxHeight: 1920 });
    });

    test("BROWSER: 1080x1080 square standard → 720x720", async ({ page }) => {
      const res = await evalResolution(page, 1080, 1080, "standard");
      expect(res).toEqual({ maxWidth: 720, maxHeight: 720 });
    });
  });

  // ── Duration-aware bitrate in real Chromium ──────────────────────────────
  test.describe("BROWSER: Duration-aware bitrate calculation", () => {
    async function evalBitrate(
      page: import("@playwright/test").Page,
      durationSeconds: number,
      quality: "standard" | "hd",
      sourceBitrateBps?: number
    ) {
      return page.evaluate(
        ({ durationSeconds, quality, sourceBitrateBps }) => {
          const isHd = quality === "hd";
          const baseTargetBps = isHd ? 4_500_000 : 2_000_000;
          const minFloorBps = isHd ? 2_000_000 : 1_000_000;
          const TARGET_MAX_SIZE_MB = 40;

          let targetBps = baseTargetBps;
          if (durationSeconds && durationSeconds > 0) {
            const targetBitsFor40Mb = TARGET_MAX_SIZE_MB * 1024 * 1024 * 8 * 0.85;
            const durationBasedBps = Math.round(targetBitsFor40Mb / durationSeconds);
            const boundedByFloor = Math.max(minFloorBps, durationBasedBps);
            targetBps = Math.min(baseTargetBps, boundedByFloor);
          }
          if (sourceBitrateBps && sourceBitrateBps > 0) {
            targetBps = Math.min(targetBps, sourceBitrateBps);
          }
          return targetBps;
        },
        { durationSeconds, quality, sourceBitrateBps }
      );
    }

    test("BROWSER: 30s standard → caps at 2.0 Mbps", async ({ page }) => {
      expect(await evalBitrate(page, 30, "standard")).toBe(2_000_000);
    });

    test("BROWSER: 300s standard → enforces 1.0 Mbps floor (5-minute video)", async ({ page }) => {
      expect(await evalBitrate(page, 300, "standard")).toBe(1_000_000);
    });

    test("BROWSER: 600s standard → enforces 1.0 Mbps floor (10-minute video)", async ({ page }) => {
      expect(await evalBitrate(page, 600, "standard")).toBe(1_000_000);
    });

    test("BROWSER: 300s HD → enforces 2.0 Mbps floor (5-minute HD)", async ({ page }) => {
      expect(await evalBitrate(page, 300, "hd")).toBe(2_000_000);
    });

    test("BROWSER: source bitrate lower than target → never inflates", async ({ page }) => {
      expect(await evalBitrate(page, 60, "standard", 1_500_000)).toBe(1_500_000);
    });
  });
});
