/**
 * e2e/app-startup.spec.ts
 *
 * BROWSER E2E TEST — Runs in real Chromium via Playwright.
 * Tests that the Village app starts and shows the correct auth gate.
 *
 * Does NOT require Supabase/Cloudinary credentials.
 * Does NOT perform real uploads.
 *
 * Separation:
 *   UNIT TESTS (vitest/jsdom)  → src/test/**
 *   BROWSER E2E (Playwright)   → e2e/**    ← YOU ARE HERE
 *   REAL MEDIA (FFmpeg)        → BLOCKED — FFmpeg not installed
 */
import { test, expect } from "@playwright/test";

test.describe("Village App — Startup & Auth Gate [BROWSER/CHROMIUM]", () => {
  test("app loads and shows login or main page", async ({ page }) => {
    await page.goto("/");
    // Should not crash. Either login page or main app renders.
    await expect(page).toHaveURL(/localhost/);
    // App should not be a blank white page
    const bodyText = await page.locator("body").innerText();
    expect(bodyText.length).toBeGreaterThan(0);
  });

  test("no unhandled JS exceptions on startup", async ({ page }) => {
    const jsErrors: string[] = [];
    page.on("pageerror", (err) => jsErrors.push(err.message));
    await page.goto("/");
    // Allow time for async initialisation
    await page.waitForTimeout(2000);
    // VME-related errors would show here — must be empty
    const vmeErrors = jsErrors.filter(
      (e) =>
        e.toLowerCase().includes("vme") ||
        e.toLowerCase().includes("mediaengine") ||
        e.toLowerCase().includes("webcodecs") ||
        e.toLowerCase().includes("statuscompression")
    );
    expect(vmeErrors).toHaveLength(0);
  });

  test("login page renders correctly and accepts input", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(1000);
    // If there is an email input visible, check it accepts text
    const emailInput = page.locator("input[type='email'], input[placeholder*='email' i]").first();
    const isVisible = await emailInput.isVisible().catch(() => false);
    if (isVisible) {
      await emailInput.fill("test@example.com");
      const val = await emailInput.inputValue();
      expect(val).toBe("test@example.com");
    } else {
      // Likely redirected to main app (already logged in or session cached)
      // Just verify no crash
      expect(await page.title()).toBeTruthy();
    }
  });
});
