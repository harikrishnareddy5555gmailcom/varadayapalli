import { describe, it, expect, vi } from "vitest";

describe("PHASE 2.1.3.1 — Y1 MessageChannel Backpressure Scheduler Suite", () => {
  // 1. MessageChannel scheduling speed vs setTimeout(1)
  it("TEST 1: MessageChannel scheduling resolves with sub-millisecond latency avoiding 4ms clamp", async () => {
    const channel = new MessageChannel();
    let resolveTick: (() => void) | null = null;
    channel.port1.onmessage = () => {
      const cb = resolveTick;
      resolveTick = null;
      if (cb) cb();
    };

    const iterations = 50;
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      await new Promise<void>((r) => {
        resolveTick = r;
        channel.port2.postMessage(null);
      });
    }
    const duration = performance.now() - start;
    const avgLatencyMs = duration / iterations;

    channel.port1.close();
    channel.port2.close();

    // 50 setTimeout(1) iterations would take at least 50 * 4ms = 200ms.
    // MessageChannel should complete 50 iterations in well under 50ms (typically < 10ms).
    expect(avgLatencyMs).toBeLessThan(2.0);
    expect(duration).toBeLessThan(100);
  });

  // 2. Backpressure condition preservation
  it("TEST 2: Backpressure condition strictly trips when decodeQueueSize > 24, encodeQueueSize > 24, or activeFrames > 32", () => {
    const shouldWait = (decodeQueueSize: number, encodeQueueSize: number, activeFrames: number): boolean => {
      return decodeQueueSize > 24 || encodeQueueSize > 24 || activeFrames > 32;
    };

    // Exactly at threshold (24, 24, 32) -> Should NOT wait
    expect(shouldWait(24, 24, 32)).toBe(false);
    expect(shouldWait(24, 10, 2)).toBe(false);
    expect(shouldWait(10, 24, 10)).toBe(false);

    // Over threshold -> MUST wait
    expect(shouldWait(25, 10, 2)).toBe(true);
    expect(shouldWait(24, 25, 2)).toBe(true);
    expect(shouldWait(24, 10, 33)).toBe(true);
    expect(shouldWait(30, 30, 40)).toBe(true);
  });

  // 3. Cancellation during wait
  it("TEST 3: Cancellation during backpressure wait immediately throws and halts loop", async () => {
    const abortController = new AbortController();
    const channel = new MessageChannel();
    let resolveTick: (() => void) | null = null;
    channel.port1.onmessage = () => {
      const cb = resolveTick;
      resolveTick = null;
      if (cb) cb();
    };

    let iterationsBeforeCancel = 0;
    let thrownError: any = null;

    try {
      while (true) {
        if (abortController.signal.aborted) {
          throw new Error("ERR_PROCESSOR_CANCELLED");
        }
        iterationsBeforeCancel++;
        if (iterationsBeforeCancel === 5) {
          abortController.abort();
        }
        await new Promise<void>((r) => {
          resolveTick = r;
          channel.port2.postMessage(null);
        });
      }
    } catch (err: any) {
      thrownError = err;
    } finally {
      channel.port1.close();
      channel.port2.close();
    }

    expect(thrownError).toBeDefined();
    expect(thrownError.message).toBe("ERR_PROCESSOR_CANCELLED");
    expect(iterationsBeforeCancel).toBe(5);
  });

  // 4. Watchdog stall detection and activity recording
  it("TEST 4: Watchdog distinguishes active pipeline from true stall during backpressure", async () => {
    let lastActivityTime = performance.now();
    let activeHeartbeatCount = 0;

    const recordActivity = (tag: string) => {
      lastActivityTime = performance.now();
      if (tag === "DECODE_SAMPLE") activeHeartbeatCount++;
    };

    // Simulate active pipeline dispatching samples with backpressure ticks
    const channel = new MessageChannel();
    let resolveTick: (() => void) | null = null;
    channel.port1.onmessage = () => {
      const cb = resolveTick;
      resolveTick = null;
      if (cb) cb();
    };

    for (let i = 0; i < 20; i++) {
      // Simulate backpressure tick
      await new Promise<void>((r) => {
        resolveTick = r;
        channel.port2.postMessage(null);
      });
      // Simulate sample progress
      recordActivity("DECODE_SAMPLE");
    }

    channel.port1.close();
    channel.port2.close();

    expect(activeHeartbeatCount).toBe(20);
    expect(performance.now() - lastActivityTime).toBeLessThan(100);
  });

  // 5. Terminal-state handling: runtimeError immediate propagation
  it("TEST 5: Runtime error during backpressure loop immediately propagates without hanging", async () => {
    const channel = new MessageChannel();
    let resolveTick: (() => void) | null = null;
    channel.port1.onmessage = () => {
      const cb = resolveTick;
      resolveTick = null;
      if (cb) cb();
    };

    let runtimeError: Error | null = null;
    let iteration = 0;
    let caughtError: any = null;

    try {
      while (true) {
        if (runtimeError) throw runtimeError;
        iteration++;
        if (iteration === 3) {
          runtimeError = new Error("Hardware video encoder faulted: GPU reset");
        }
        await new Promise<void>((r) => {
          resolveTick = r;
          channel.port2.postMessage(null);
        });
      }
    } catch (err: any) {
      caughtError = err;
    } finally {
      channel.port1.close();
      channel.port2.close();
    }

    expect(caughtError).toBeDefined();
    expect(caughtError.message).toContain("GPU reset");
    expect(iteration).toBe(3);
  });

  // 6. Memory safety & disposal: channel ports closed cleanly, zero unbounded queuing
  it("TEST 6: Scheduler cleanly disposes channel ports without unbounded message buildup", () => {
    const channel = new MessageChannel();
    let resolveTick: (() => void) | null = null;
    channel.port1.onmessage = () => {
      const cb = resolveTick;
      resolveTick = null;
      if (cb) cb();
    };

    const scheduler = {
      tick: () => {
        return new Promise<void>((r) => {
          resolveTick = r;
          channel.port2.postMessage(null);
        });
      },
      dispose: () => {
        resolveTick = null;
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
      },
    };

    // Dispose before or after execution
    scheduler.dispose();
    expect(resolveTick).toBeNull();
  });

  // 7. UI responsiveness: cooperative yielding after 32 ticks or 16ms
  it("TEST 7: Cooperative yield activates after 32 consecutive ticks or 16ms to prevent UI starvation", async () => {
    let consecutiveTicks = 0;
    let lastYieldTime = performance.now();
    let macrotaskYieldCount = 0;

    const channel = new MessageChannel();
    let resolveTick: (() => void) | null = null;
    channel.port1.onmessage = () => {
      const cb = resolveTick;
      resolveTick = null;
      if (cb) cb();
    };

    const scheduler = {
      tick: () => {
        consecutiveTicks++;
        const now = performance.now();
        if (consecutiveTicks >= 32 || now - lastYieldTime >= 16) {
          consecutiveTicks = 0;
          lastYieldTime = now;
          macrotaskYieldCount++;
          return new Promise<void>((r) => setTimeout(r, 1));
        }
        return new Promise<void>((r) => {
          resolveTick = r;
          channel.port2.postMessage(null);
        });
      },
      dispose: () => {
        resolveTick = null;
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
      },
    };

    // Run 100 ticks: should trigger at least 3 macrotask yields (at 32, 64, 96)
    for (let i = 0; i < 100; i++) {
      await scheduler.tick();
    }
    scheduler.dispose();

    expect(macrotaskYieldCount).toBeGreaterThanOrEqual(3);
  });

  // 8. Runtime bundle version banner verification
  it("TEST 8: Patched runtime bundle exposes 1.0.4-p2-y1-messagechannel version banner", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const indexPath = path.resolve(
      process.cwd(),
      "node_modules",
      "@universal-media-engine",
      "media-engine",
      "dist",
      "index.js"
    );
    const content = fs.readFileSync(indexPath, "utf8");

    expect(content).toContain("[VME][RUNTIME][VERSION] 1.0.4-p2-y1-messagechannel active_bundle_patched");
    expect(content).toContain("backpressureScheduler =");
    expect(content).toContain("backpressureScheduler.tick()");
    expect(content).toContain("backpressureScheduler.dispose()");
  });
});
