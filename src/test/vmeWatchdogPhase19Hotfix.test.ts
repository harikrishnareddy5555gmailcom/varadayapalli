import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  hardwareSerializer,
  setVmeWatchdogStallThresholdForTest,
  getVmeWatchdogStallThreshold,
  compressVideo,
  UPLOAD_SAFE_CEILING_BYTES,
  VmeTerminalState,
} from '@/services/media/vmeService';
import { compressionRegistry, getCompressionKey } from '@/services/media/compressionRegistry';

describe('Phase 1.9 Hotfix — VME Watchdog False-Positive Stall & True Abort Propagation Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hardwareSerializer.resetForTest();
    compressionRegistry.resetForTest();
    setVmeWatchdogStallThresholdForTest(null);
  });

  // TEST 1: Real-world regression: 557MB-style scenario with continuous WebCodecs activity does NOT trigger watchdog
  it('TEST 1: Real-world regression: 557MB / 7856 frames scenario with continuous activity does NOT trigger watchdog', async () => {
    // 100ms stall threshold for fast test execution
    setVmeWatchdogStallThresholdForTest(100);

    const totalSimulatedFrames = 7856;
    let framesProcessed = 0;
    let chunksEncoded = 0;
    const taskStartTime = Date.now();

    // Run simulated long-running job through serializer
    const longRunningJob = hardwareSerializer.run(async (recordActivity, taskSignal) => {
      // Simulate 8 iteration loops with heartbeats every 20ms, total time = 160ms (> 100ms threshold)
      for (let step = 0; step < 8; step++) {
        if (taskSignal.aborted) {
          throw new Error('Task was aborted');
        }
        await new Promise((r) => setTimeout(r, 20)); // 20ms < 100ms stall threshold

        // Simulate real WebCodecs pipeline milestones
        framesProcessed += Math.floor(totalSimulatedFrames / 8);
        chunksEncoded += Math.floor(totalSimulatedFrames / 8);

        // Heartbeats corresponding to real pipeline work
        recordActivity('DECODE_FRAME', { frameIndex: framesProcessed });
        recordActivity('ENCODE_FRAME', { frameIndex: framesProcessed });
        recordActivity('ENCODE_CHUNK', { chunkIndex: chunksEncoded });
        recordActivity('FRAME_CLOSE', { closedCount: framesProcessed });
      }

      return {
        outputBytes: 23984986,
        outputDuration: 269.5,
        totalFrames: totalSimulatedFrames,
        status: 'VALID',
      };
    }, undefined, 'real-video-557mb-job');

    const result = await longRunningJob;
    const totalElapsed = Date.now() - taskStartTime;

    expect(totalElapsed).toBeGreaterThanOrEqual(130); // Ran well beyond the 100ms threshold
    expect(result.status).toBe('VALID');
    expect(result.outputBytes).toBe(23984986);
    expect(result.totalFrames).toBe(7856);
    await new Promise((r) => setTimeout(r, 60));
    expect(hardwareSerializer.activeJobs).toBe(0);
  });

  // TEST 2: True stall detection: 30s (or test threshold) of genuine inactivity aborts VME and propagates signal
  it('TEST 2: True stall detection: Genuine inactivity triggers watchdog stall and aborts underlying VME signal', async () => {
    setVmeWatchdogStallThresholdForTest(60); // 60ms stall threshold

    let signalWasAborted = false;
    let abortReason: any = null;

    const stalledTask = hardwareSerializer.run(async (recordActivity, taskSignal) => {
      taskSignal.addEventListener('abort', () => {
        signalWasAborted = true;
        abortReason = taskSignal.reason;
      });

      // Initial progress occurs
      recordActivity('DECODE_FRAME', { frameIndex: 1 });
      recordActivity('ENCODE_FRAME', { frameIndex: 1 });

      // Then ALL activity stops completely (e.g. GPU encoder hangs)
      return new Promise((resolve, reject) => {
        taskSignal.addEventListener('abort', () => {
          reject(new Error(`[VME][WATCHDOG][STALL] VME compression stalled: ${taskSignal.reason}`));
        });
      });
    }, undefined, 'hung-video-job');

    let thrownError: any = null;
    try {
      await stalledTask;
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeDefined();
    expect(thrownError.message).toContain('[VME][WATCHDOG][STALL]');
    expect(signalWasAborted).toBe(true);
    expect(abortReason).toBeDefined();

    // Serializer slot must be released back to 0
    await new Promise((r) => setTimeout(r, 60));
    expect(hardwareSerializer.activeJobs).toBe(0);
  });

  // TEST 3: Stalled task releases slot and does NOT block next queued video
  it('TEST 3: Stalled task releases serializer slot and allows next queued video to proceed', async () => {
    setVmeWatchdogStallThresholdForTest(80); // 80ms stall threshold

    let task1Aborted = false;
    let task2Started = false;
    let task2Completed = false;

    // Task 1: Stalls and hangs
    const task1 = hardwareSerializer.run(async (recordActivity, taskSignal) => {
      taskSignal.addEventListener('abort', () => {
        task1Aborted = true;
      });
      recordActivity('START');
      return new Promise(() => {}); // never resolves, zero activity
    }, undefined, 'task-1-stall');

    // Task 2: Queued behind Task 1
    const task2 = hardwareSerializer.run(async (recordActivity, taskSignal) => {
      task2Started = true;
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => setTimeout(r, 15));
        recordActivity('PROGRESS', i);
      }
      task2Completed = true;
      return { id: 'task-2', status: 'SUCCESS' };
    }, undefined, 'task-2-healthy');

    // Task 1 must reject with stall
    await expect(task1).rejects.toThrow('[VME][WATCHDOG][STALL]');
    expect(task1Aborted).toBe(true);

    // Task 2 must now run and succeed
    const task2Result = await task2;
    expect(task2Started).toBe(true);
    expect(task2Completed).toBe(true);
    expect(task2Result.status).toBe('SUCCESS');

    // Serializer activeCount returns to 0
    await new Promise((r) => setTimeout(r, 60));
    expect(hardwareSerializer.activeJobs).toBe(0);
  });

  // TEST 4: "Long but healthy" test: Total elapsed duration > threshold is NOT a stall
  it('TEST 4: "Long but healthy": Total elapsed duration > threshold does not stall when activity is continuous', async () => {
    setVmeWatchdogStallThresholdForTest(150); // 150ms stall threshold

    const jobStart = Date.now();
    let heartbeatsCount = 0;

    const healthyLongJob = hardwareSerializer.run(async (recordActivity) => {
      // Runs for ~200ms (> 150ms threshold) with frequent heartbeats every 20ms
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 20)); // 20ms << 150ms
        recordActivity('FRAME_PROGRESS', { frame: i * 100 });
        heartbeatsCount++;
      }
      return 'HEALTHY_COMPLETION';
    }, undefined, 'long-healthy-job');

    const result = await healthyLongJob;
    const elapsed = Date.now() - jobStart;

    expect(elapsed).toBeGreaterThanOrEqual(150);
    expect(heartbeatsCount).toBe(10);
    expect(result).toBe('HEALTHY_COMPLETION');
  });

  // TEST 5: Terminal state machine & late callback safety: Late callbacks after stall are ignored and cannot resurrect job
  it('TEST 5: Late callbacks after stall are ignored with warning and cannot resurrect terminal job', async () => {
    setVmeWatchdogStallThresholdForTest(40); // 40ms threshold

    const consoleWarnSpy = vi.spyOn(console, 'warn');
    let capturedRecordActivity: any = null;

    const stalledTask = hardwareSerializer.run(async (recordActivity) => {
      capturedRecordActivity = recordActivity;
      // Stalls
      return new Promise(() => {});
    }, undefined, 'late-callback-test');

    await expect(stalledTask).rejects.toThrow('[VME][WATCHDOG][STALL]');

    // Now invoke late activity callback after job was declared WATCHDOG_STALLED
    expect(capturedRecordActivity).toBeDefined();
    capturedRecordActivity('LATE_DECODE_FRAME', { frame: 9999 });

    // Verify warning was logged
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[VME][WATCHDOG][LATE_CALLBACK_IGNORED]')
    );

    consoleWarnSpy.mockRestore();
  });

  // TEST 6: Flow-control backpressure wait without forward progress correctly stalls
  it('TEST 6: Flow-control backpressure wait without forward progress correctly triggers stall', async () => {
    setVmeWatchdogStallThresholdForTest(60); // 60ms threshold

    const backpressureHangingTask = hardwareSerializer.run(async (recordActivity, taskSignal) => {
      // Simulate decoder emitting backpressure wait log continuously without producing frames
      const timer = setInterval(() => {
        if (taskSignal.aborted) {
          clearInterval(timer);
          return;
        }
        console.log('[VME][ENCODE][WAIT] reason=encodeQueueSize decodeQueueSize=0 encodeQueueSize=26 activeFrameCount=26');
      }, 10);

      return new Promise((_, reject) => {
        taskSignal.addEventListener('abort', () => {
          clearInterval(timer);
          reject(new Error(`[VME][WATCHDOG][STALL] Stalled in backpressure`));
        });
      });
    }, undefined, 'backpressure-hang-job');

    await expect(backpressureHangingTask).rejects.toThrow('[VME][WATCHDOG][STALL]');
  });

  // TEST 7: Scoped console interception recognizes genuine VME activity logs as heartbeats
  it('TEST 7: Scoped console interception recognizes [VME][DECODE] and [PIPELINE] logs as heartbeats', async () => {
    setVmeWatchdogStallThresholdForTest(150); // 150ms threshold

    const job = hardwareSerializer.run(async (recordActivity, taskSignal) => {
      // Does not call recordActivity directly, but logs WebCodecs pipeline logs
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => setTimeout(r, 20)); // 20ms << 150ms
        console.log(`[VME][DECODE][FRAME] frameIndex=${i * 50}/1000 ptsUs=${i * 33333} activeFrames=2`);
        console.log(`[PIPELINE] Processed & Encoded ${i * 50}/1000 frames`);
      }
      return 'CONSOLE_LOG_HEARTBEAT_SUCCESS';
    }, undefined, 'console-log-heartbeat-job');

    const result = await job;
    expect(result).toBe('CONSOLE_LOG_HEARTBEAT_SUCCESS');
  });

  // TEST 8: CompressionRegistry safety: Stalled job rejects all attached callers and cleans in-flight entry
  it('TEST 8: CompressionRegistry safety: Stalled job rejects attached callers, leaves cache clean, and allows retry', async () => {
    const file = new File(['mock video data'], 'test_stall_dedup.mp4', { type: 'video/mp4' });
    const key = getCompressionKey(file, 'standard');

    let executionCount = 0;

    const executeStallFn = async (onProgress: (pct: number) => void, signal: AbortSignal) => {
      executionCount++;
      if (executionCount === 1) {
        // First run: simulate watchdog stall
        throw new Error('[VME][WATCHDOG][STALL] VME compression stalled: no progress for 30000ms');
      } else {
        // Second run (retry): succeeds
        return {
          file: new File(['compressed data'], 'compressed.mp4', { type: 'video/mp4' }),
          wasCompressed: true,
        };
      }
    };

    // Caller 1 launches compression
    const caller1Promise = compressionRegistry.run(file, executeStallFn, { quality: 'standard' });

    // Caller 2 attaches to the in-flight compression
    const caller2Promise = compressionRegistry.run(file, executeStallFn, { quality: 'standard' });

    // Both callers must receive the exact same watchdog stall error
    await expect(caller1Promise).rejects.toThrow('[VME][WATCHDOG][STALL]');
    await expect(caller2Promise).rejects.toThrow('[VME][WATCHDOG][STALL]');

    // In-flight registry must be cleared
    expect(compressionRegistry.hasInFlight(key)).toBe(false);

    // Stalled result must NOT be cached as completed
    expect(compressionRegistry.hasCompleted(key)).toBe(false);
    expect(compressionRegistry.getCompleted(key)).toBeNull();

    // Subsequent retry must create a fresh job that succeeds
    const retryResult = await compressionRegistry.run(file, executeStallFn, { quality: 'standard' });
    expect(retryResult.wasCompressed).toBe(true);
    expect(compressionRegistry.hasCompleted(key)).toBe(true);
  });

  // TEST 9: Persistent VME heartbeat patch: verifies dist/index.js contains all 13 authoritative heartbeat events idempotently
  it('TEST 9: Persistent VME heartbeat patch: verifies dist/index.js contains all required heartbeat hooks idempotently', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { patchMediaEngine } = await import('../../scripts/patch-media-engine.mjs');

    // Running patcher must be idempotent and succeed
    const patchResult = patchMediaEngine({ silent: true });
    expect(patchResult.exists).toBe(true);
    expect(patchResult.alreadyPatched).toBe(true);

    const indexPath = path.resolve('node_modules', '@universal-media-engine', 'media-engine', 'dist', 'index.js');
    expect(fs.existsSync(indexPath)).toBe(true);
    const content = fs.readFileSync(indexPath, 'utf8');

    // All authoritative forward-progress heartbeat event types must exist in the bundle
    const expectedEvents = [
      'ENCODE_CHUNK',
      'ENCODE_FRAME',
      'FRAME_CLOSE',
      'DECODE_FRAME',
      'DECODE_SAMPLE',
      'DECODE_FLUSH',
      'DECODE_COMPLETE',
      'ENCODE_FLUSH_START',
      'ENCODE_FLUSH_COMPLETE',
      'AUDIO_SAMPLE',
      'AUDIO_FLUSH',
      'MUX_START',
      'MUX_FINALIZE',
    ];

    for (const evt of expectedEvents) {
      expect(content).toContain(`"${evt}"`);
    }
  });

  // TEST 10: Clean install survival: package.json postinstall hook is configured to re-patch media-engine automatically
  it('TEST 10: Clean install survival: package.json includes postinstall hook running patch-media-engine.mjs', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const pkgPath = path.resolve('package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

    expect(pkg.scripts).toBeDefined();
    expect(pkg.scripts.postinstall).toBe('node ./scripts/patch-media-engine.mjs');
  });
});
