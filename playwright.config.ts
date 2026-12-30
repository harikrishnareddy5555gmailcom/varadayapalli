import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E configuration for Village.
 * Chromium only — real browser verification of the VME 1.1 processing path.
 * jsdom tests (vitest) are kept separate and are NOT browser tests.
 */
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/results",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 180_000,
  reporter: [["list"], ["html", { outputFolder: "e2e/report", open: "never" }]],
  use: {
    baseURL: "http://localhost:8081",
    trace: "on-first-retry",
    viewport: { width: 1280, height: 720 },
    headless: true,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
      },
    },
  ],
  // Dev server is already running externally; no webServer block needed
});
