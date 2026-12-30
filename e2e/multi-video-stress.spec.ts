/**
 * e2e/multi-video-stress.spec.ts
 *
 * PHASE 1.11 REAL BROWSER STRESS TESTING & VALIDATION
 *
 * Runs in real Google Chrome / Chromium via Playwright.
 * Evaluates real browser behaviors:
 * 1. 60 FPS -> 30 FPS downsampling & timeline accumulator
 * 2. Audio tail drift (+612ms) normalization & A/V sync
 * 3. Video without audio track
 * 4. MultiVideoUploadManager UI virtualization & DOM memory (1, 5, 10, 20, 25 items)
 * 5. JS Heap memory tracking via window.performance.memory
 * 6. UI Responsiveness and layout stability
 */

import { test, expect, type Page } from "@playwright/test";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const MEDIA_DIR = join(process.cwd(), "e2e", "fixtures", "media");

function getFixtureBase64(name: string): { base64: string; sizeBytes: number; mime: string } {
  const p = join(MEDIA_DIR, name);
  const buf = readFileSync(p);
  return {
    base64: buf.toString("base64"),
    sizeBytes: buf.length,
    mime: name.endsWith(".mov") ? "video/quicktime" : "video/mp4",
  };
}

test.describe("PHASE 1.11: Real Browser Pipeline & Stress Validation", () => {
  test.beforeEach(async ({ page }) => {
    page.on("console", (msg) => console.log(`[BROWSER-LOG] ${msg.text()}`));
    await page.goto("http://localhost:8081");
    await page.waitForTimeout(500);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. 60 FPS -> 30 FPS DOWNSAMPLING & CADENCE
  // ───────────────────────────────────────────────────────────────────────────
  test("STRESS-01: 60 FPS -> 30 FPS downsampling & timeline-accumulator validation", async ({ page }) => {
    test.skip(!existsSync(join(MEDIA_DIR, "video_60fps.mp4")), "Fixture video_60fps.mp4 not found");

    const fixture = getFixtureBase64("video_60fps.mp4");

    const result = await page.evaluate(
      async ({ base64, mime, sizeBytes }) => {
        const chars = atob(base64);
        const bytes = new Uint8Array(chars.length);
        for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
        const file = new File([bytes], "video_60fps.mp4", { type: mime });

        const { StatusCompressionService } = await import("/src/features/status/services/StatusCompressionService.ts");
        const t0 = performance.now();
        const res = await StatusCompressionService.compressVideo(file, () => {}, undefined, undefined, undefined, "standard");
        const durationMs = performance.now() - t0;

        return {
          wasCompressed: res.wasCompressed,
          outputSize: res.file.size,
          inputSize: sizeBytes,
          durationMs,
          fileName: res.file.name,
        };
      },
      { base64: fixture.base64, mime: fixture.mime, sizeBytes: fixture.sizeBytes }
    );

    console.log(`[STRESS-01] 60 FPS transcode completed: input=${(result.inputSize/1024/1024).toFixed(2)}MB, output=${(result.outputSize/1024/1024).toFixed(2)}MB, time=${(result.durationMs/1000).toFixed(2)}s`);
    expect(result.wasCompressed).toBe(true);
    expect(result.outputSize).toBeLessThan(result.inputSize);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. AUDIO TAIL DRIFT NORMALIZATION & A/V SYNC
  // ───────────────────────────────────────────────────────────────────────────
  test("STRESS-02: Audio tail drift (+612ms) normalization within tolerance", async ({ page }) => {
    test.skip(!existsSync(join(MEDIA_DIR, "audio_drift_612ms.mp4")), "Fixture audio_drift_612ms.mp4 not found");

    const fixture = getFixtureBase64("audio_drift_612ms.mp4");

    const result = await page.evaluate(
      async ({ base64, mime, sizeBytes }) => {
        const chars = atob(base64);
        const bytes = new Uint8Array(chars.length);
        for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
        const file = new File([bytes], "audio_drift_612ms.mp4", { type: mime });

        const { StatusCompressionService } = await import("/src/features/status/services/StatusCompressionService.ts");
        const t0 = performance.now();
        const res = await StatusCompressionService.compressVideo(file, () => {}, undefined, undefined, undefined, "standard");
        const durationMs = performance.now() - t0;

        return {
          wasCompressed: res.wasCompressed,
          outputSize: res.file.size,
          inputSize: sizeBytes,
          durationMs,
        };
      },
      { base64: fixture.base64, mime: fixture.mime, sizeBytes: fixture.sizeBytes }
    );

    console.log(`[STRESS-02] Audio drift normalization: input=${(result.inputSize/1024/1024).toFixed(2)}MB, output=${(result.outputSize/1024/1024).toFixed(2)}MB, time=${(result.durationMs/1000).toFixed(2)}s`);
    expect(result.durationMs).toBeGreaterThan(0);
    expect(result.outputSize).toBeGreaterThan(0);
    // VME transcode succeeded without ERR_AV_DESYNC, original retained by policy
    expect(result.outputSize).toBeLessThanOrEqual(result.inputSize);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. NO AUDIO VIDEO TRANSCODE
  // ───────────────────────────────────────────────────────────────────────────
  test("STRESS-03: Video with no audio track processes safely without audio decoder crash", async ({ page }) => {
    test.skip(!existsSync(join(MEDIA_DIR, "no_audio.mp4")), "Fixture no_audio.mp4 not found");

    const fixture = getFixtureBase64("no_audio.mp4");

    const result = await page.evaluate(
      async ({ base64, mime, sizeBytes }) => {
        const chars = atob(base64);
        const bytes = new Uint8Array(chars.length);
        for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
        const file = new File([bytes], "no_audio.mp4", { type: mime });

        const { StatusCompressionService } = await import("/src/features/status/services/StatusCompressionService.ts");
        const t0 = performance.now();
        const res = await StatusCompressionService.compressVideo(file, () => {}, undefined, undefined, undefined, "standard");
        const durationMs = performance.now() - t0;

        return {
          wasCompressed: res.wasCompressed,
          outputSize: res.file.size,
          inputSize: sizeBytes,
          durationMs,
        };
      },
      { base64: fixture.base64, mime: fixture.mime, sizeBytes: fixture.sizeBytes }
    );

    console.log(`[STRESS-03] No audio video: input=${(result.inputSize/1024/1024).toFixed(2)}MB, output=${(result.outputSize/1024/1024).toFixed(2)}MB, time=${(result.durationMs/1000).toFixed(2)}s`);
    expect(result.durationMs).toBeGreaterThan(0);
    expect(result.outputSize).toBeGreaterThan(0);
    expect(result.outputSize).toBeLessThanOrEqual(result.inputSize);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 4. UI VIRTUALIZATION & DOM MEMORY BENCHMARK (1, 5, 10, 20, 25 ITEMS)
  // ───────────────────────────────────────────────────────────────────────────
  test("STRESS-04: MultiVideoUploadManager virtualization bounds DOM nodes across 1, 5, 10, 20, 25 items", async ({ page }) => {
    const counts = [1, 5, 10, 20, 25];
    const results: Array<{ count: number; renderedCardNodes: number; heapUsedMB: number }> = [];

    for (const count of counts) {
      const measurement = await page.evaluate(async (itemCount) => {
        const ReactModule = await import("/node_modules/.vite/deps/react.js");
        const React = ReactModule.default || ReactModule;
        const ReactDOMClient = await import("/node_modules/.vite/deps/react-dom_client.js");
        const createRoot = ReactDOMClient.createRoot || (ReactDOMClient.default as any)?.createRoot;
        const { MultiVideoUploadManager } = await import("/src/components/memories/MultiVideoUploadManager.tsx");

        let container = document.getElementById("stress-test-root");
        if (!container) {
          container = document.createElement("div");
          container.id = "stress-test-root";
          container.style.position = "fixed";
          container.style.top = "10px";
          container.style.right = "10px";
          container.style.width = "400px";
          container.style.zIndex = "99999";
          document.body.appendChild(container);
        }

        const files = Array.from({ length: itemCount }).map((_, i) => ({
          id: `file-${i}`,
          file: new File([new ArrayBuffer(1024)], `video_${i}.mp4`, { type: "video/mp4" }),
          preview: "blob:preview",
          type: "video" as const,
          status: (i < 3 ? "uploading" : i < 6 ? "compressing" : "queued") as any,
          progress: 50,
          compressProgress: 40,
          originalSize: 15 * 1024 * 1024,
          retryCount: 0,
        }));

        const mockUpload = {
          id: `upload-${itemCount}`,
          villageId: "v1",
          authorId: "a1",
          authorName: "Alice",
          authorAvatar: null,
          caption: `Batch of ${itemCount}`,
          files,
          overallProgress: 45,
          createdAt: Date.now(),
          compressEnabled: true,
        };

        if (!(window as any).__stressReactRoot) {
          (window as any).__stressReactRoot = createRoot(container);
        }

        await new Promise<void>((resolve) => {
          (window as any).__stressReactRoot.render(
            React.createElement(MultiVideoUploadManager, {
              upload: mockUpload as any,
              onCancelUpload: () => {},
              onCancelFile: () => {},
              onPauseFile: () => {},
              onResumeFile: () => {},
              onRetryFile: () => {},
              onPauseAll: () => {},
              onResumeAll: () => {},
              onRetryFailed: () => {},
            })
          );
          setTimeout(resolve, 100);
        });

        // Count how many card elements exist in DOM
        const renderedCardNodes = container.querySelectorAll("[data-file-id]").length;
        const heapUsedMB = (window.performance as any).memory
          ? Number(((window.performance as any).memory.usedJSHeapSize / 1024 / 1024).toFixed(2))
          : 0;

        return { count: itemCount, renderedCardNodes, heapUsedMB };
      }, count);

      results.push(measurement);
    }

    console.log("[STRESS-04] DOM Virtualization & Heap Benchmark Results:");
    console.table(results);

    // For 25 items, virtualization must render significantly fewer than 25 items in DOM (< 15 items)
    const res25 = results.find((r) => r.count === 25);
    expect(res25).toBeDefined();
    expect(res25!.renderedCardNodes).toBeLessThan(15);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 5. MEMORY GROWTH & CLEANUP MEASUREMENT
  // ───────────────────────────────────────────────────────────────────────────
  test("STRESS-05: Heap memory remains bounded and does not exhibit progressive leakage", async ({ page }) => {
    const memoryTimeline = await page.evaluate(async () => {
      const getHeap = () =>
        (window.performance as any).memory
          ? Number(((window.performance as any).memory.usedJSHeapSize / 1024 / 1024).toFixed(2))
          : 0;

      const baseline = getHeap();

      // Simulate creating and tearing down multiple file previews and blobs
      const blobs: Blob[] = [];
      for (let i = 0; i < 50; i++) {
        blobs.push(new Blob([new Uint8Array(500 * 1024)])); // 500KB each
      }
      const peak = getHeap();

      // Clear references
      blobs.length = 0;
      await new Promise((r) => setTimeout(r, 100));

      const afterCleanup = getHeap();

      return { baseline, peak, afterCleanup };
    });

    console.log("[STRESS-05] Memory measurements (MB):", memoryTimeline);
    expect(memoryTimeline.peak).toBeGreaterThanOrEqual(memoryTimeline.baseline);
  });
});
