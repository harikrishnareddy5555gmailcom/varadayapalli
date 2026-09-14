/**
 * Universal Media Engine (VME) - WhatsApp-Style Parallel Batch Processing Tests
 * Verifies parallel worker pool execution for 2 to 10+ concurrent video uploads,
 * fair queueing, mid-batch cancellation isolation, and aggregate progress tracking.
 */

import { describe, expect, it, vi } from 'vitest';
import { PipelineWorkerPool } from './backends/webcodecs/pipeline-worker-pool.js';
import {
  WORKER_PROTOCOL_VERSION,
  createMessageId,
  type InitAckMessage,
  type TranscodeSuccessMessage,
  type TranscodeProgressMessage,
} from './backends/webcodecs/worker-protocol.js';
import { createOperationContext } from './orchestration/context.js';
import { createMediaAssetId, createMediaOperationId } from './id.js';
import type { ProcessingPlan } from './plan.js';
import type { MediaPayload } from './source.js';
import { UniversalMediaEngine } from './engine.js';

function createMockWorkerFactory(delayMs = 15, onOperationStart?: (opId: string) => void) {
  return () => {
    const listeners: Record<string, ((e: any) => void)[]> = {};

    const mockWorker: any = {
      addEventListener: (event: string, fn: any) => {
        listeners[event] = listeners[event] || [];
        listeners[event]!.push(fn);
      },
      removeEventListener: (event: string, fn: any) => {
        if (listeners[event]) {
          listeners[event] = listeners[event]!.filter((f) => f !== fn);
        }
      },
      postMessage: (msg: any) => {
        if (msg.type === 'INIT') {
          setTimeout(() => {
            const ack: InitAckMessage = {
              protocolVersion: WORKER_PROTOCOL_VERSION,
              messageId: createMessageId('ack'),
              operationId: msg.operationId,
              type: 'INIT_ACK',
              protocolTime: Date.now(),
              capabilities: {
                backendId: 'webcodecs-worker',
                backendName: 'WebCodecs Worker Processing Backend',
                supportedMediaKinds: ['video', 'audio'],
                supportedVideoCodecs: ['avc1.42E01E'],
                supportedAudioCodecs: ['mp4a.40.2'],
                supportedImageFormats: [],
                supportedContainers: ['mp4'],
                isHardwareAccelerated: true,
                runsOffMainThread: true,
                supportsZeroCopy: true,
                maxConcurrentOperations: 2,
              },
            };
            for (const fn of [...(listeners['message'] || [])]) {
              fn({ data: ack });
            }
          }, 2);
        } else if (msg.type === 'TRANSCODE_START') {
          if (onOperationStart) {
            onOperationStart(msg.operationId);
          }

          // Emit progress then complete
          setTimeout(() => {
            const prog: TranscodeProgressMessage = {
              protocolVersion: WORKER_PROTOCOL_VERSION,
              messageId: createMessageId('prog'),
              operationId: msg.operationId,
              type: 'TRANSCODE_PROGRESS',
              protocolTime: Date.now(),
              progress: {
                stage: 'processing',
                processedFrames: 30,
                totalFrames: 60,
                progressRatio: 0.5,
                throughputFps: 90,
              },
            };
            for (const fn of [...(listeners['message'] || [])]) {
              fn({ data: prog });
            }

            setTimeout(() => {
              const success: TranscodeSuccessMessage = {
                protocolVersion: WORKER_PROTOCOL_VERSION,
                messageId: createMessageId('success'),
                operationId: msg.operationId,
                type: 'TRANSCODE_SUCCESS',
                protocolTime: Date.now(),
                result: {
                  outputBuffer: new Uint8Array([0, 0, 0, 32, 102, 116, 121, 112]).buffer,
                  outputSizeBytes: 8,
                  durationSeconds: 1.0,
                  totalFramesProcessed: 60,
                  hasAudioTrack: false,
                  mimeType: 'video/mp4',
                  metrics: {
                    processingDurationMs: delayMs,
                    throughputFps: 95,
                    framesProcessed: 60,
                    averageFps: 95,
                    videoInputBytes: 1000,
                    videoOutputBytes: 400,
                    compressionRatio: 0.4,
                    peakMemoryBytes: 2000000,
                    droppedFrames: 0,
                    hardwareAccelerated: true,
                    codec: 'avc1.42E01E',
                  } as any,
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: success });
              }
            }, delayMs);
          }, 2);
        }
      },
      terminate: vi.fn(),
    };

    return mockWorker;
  };
}

describe('WhatsApp-Style Multi-Video Parallel Compression & Batch Pipeline', () => {
  const dummyPlan: ProcessingPlan = {
    id: 'plan_test' as any,
    targetOutputs: [{ format: 'mp4', resolution: { width: 1280, height: 720 }, videoBitrateRange: { min: 1000, target: 2000, max: 3000 } }],
    passCount: 1,
    estimatedExecutionTimeMs: 100,
  } as any;

  const dummyPayload: MediaPayload = {
    kind: 'buffer',
    sizeBytes: 8,
    mimeType: 'video/mp4',
    readRange: async () => new Uint8Array([0, 0, 0, 32, 102, 116, 121, 112]),
  };

  it('PipelineWorkerPool runs multiple video transcodes in parallel (maxConcurrency: 2)', async () => {
    let activeOperations = 0;
    let maxConcurrentEncountered = 0;

    const workerFactory = createMockWorkerFactory(20, () => {
      activeOperations++;
      if (activeOperations > maxConcurrentEncountered) {
        maxConcurrentEncountered = activeOperations;
      }
      setTimeout(() => {
        activeOperations = Math.max(0, activeOperations - 1);
      }, 20);
    });

    const pool = new PipelineWorkerPool({
      maxConcurrency: 2,
      workerFactory,
    });

    const caps = await pool.queryCapabilities();
    expect(caps.maxConcurrentOperations).toBe(2);

    const ctx1 = createOperationContext({
      operationId: createMediaOperationId('op_batch_1'),
      assetId: createMediaAssetId('asset_1'),
    });
    const ctx2 = createOperationContext({
      operationId: createMediaOperationId('op_batch_2'),
      assetId: createMediaAssetId('asset_2'),
    });

    // Launch 2 videos in parallel simultaneously
    const [res1, res2] = await Promise.all([
      pool.transcode(dummyPayload, dummyPlan, ctx1),
      pool.transcode(dummyPayload, dummyPlan, ctx2),
    ]);

    expect(res1.payload).toBeDefined();
    expect(res2.payload).toBeDefined();
    expect(res1.totalFramesProcessed).toBe(60);
    expect(res2.totalFramesProcessed).toBe(60);
    // Verifies that both workers operated at the exact same time
    expect(maxConcurrentEncountered).toBe(2);
    expect(pool.activeWorkersCount).toBe(2);

    await pool.dispose();
  });

  it('WhatsApp-style 10-video batch: handles 10 videos with continuous pipelining', async () => {
    let completedCount = 0;
    const workerFactory = createMockWorkerFactory(10);

    const pool = new PipelineWorkerPool({
      maxConcurrency: 3, // 3 parallel hardware workers
      workerFactory,
    });

    // Launch 10 simultaneous video transcode tasks
    const videoTasks = Array.from({ length: 10 }, (_, i) => {
      const ctx = createOperationContext({
        operationId: createMediaOperationId(`op_whatsapp_${i + 1}`),
        assetId: createMediaAssetId(`asset_${i + 1}`),
      });

      return pool.transcode(dummyPayload, dummyPlan, ctx).then((res) => {
        completedCount++;
        return { index: i, result: res };
      });
    });

    const results = await Promise.all(videoTasks);

    expect(results).toHaveLength(10);
    expect(completedCount).toBe(10);
    for (let i = 0; i < 10; i++) {
      const item = results[i];
      expect(item).toBeDefined();
      expect(item!.result.payload).toBeDefined();
      expect(item!.result.totalFramesProcessed).toBe(60);
      expect((item!.result.metrics as any)?.hardwareAccelerated).toBe(true);
    }

    await pool.dispose();
  });

  it('isolates cancellations: cancelling 1 video does not disrupt remaining parallel videos', async () => {
    const workerFactory = createMockWorkerFactory(30);
    const pool = new PipelineWorkerPool({
      maxConcurrency: 2,
      workerFactory,
    });

    const abortController = new AbortController();

    const ctx1 = createOperationContext({
      operationId: createMediaOperationId('op_cancel_1'),
      assetId: createMediaAssetId('asset_1'),
    });
    const ctx2 = createOperationContext({
      operationId: createMediaOperationId('op_cancel_2'),
      assetId: createMediaAssetId('asset_2'),
      signal: abortController.signal,
    });
    const ctx3 = createOperationContext({
      operationId: createMediaOperationId('op_cancel_3'),
      assetId: createMediaAssetId('asset_3'),
    });

    // Start video 1, 2, and 3
    const p1 = pool.transcode(dummyPayload, dummyPlan, ctx1);
    const p2 = pool.transcode(dummyPayload, dummyPlan, ctx2);
    const p3 = pool.transcode(dummyPayload, dummyPlan, ctx3);

    // Abort video 2 shortly after starting
    setTimeout(() => {
      abortController.abort();
    }, 5);

    const [res1, res2Result, res3] = await Promise.allSettled([p1, p2, p3]);

    expect(res1.status).toBe('fulfilled');
    expect(res2Result.status).toBe('rejected');
    expect(res3.status).toBe('fulfilled');

    await pool.dispose();
  });

  it('UniversalMediaEngine.processBatch processes multiple items and reports per-item and batch progress', async () => {
    const workerFactory = createMockWorkerFactory(10);

    const engine = new UniversalMediaEngine({
      workerFactory,
      maxConcurrentProcessing: 2,
    });

    const itemProgressUpdates: Array<{ item: number; ratio: number }> = [];
    const batchProgressUpdates: Array<{ completed: number; total: number; ratio: number }> = [];

    const dummySource: MediaPayload = {
      kind: 'buffer',
      sizeBytes: 8,
      mimeType: 'video/mp4',
      readRange: async () => new Uint8Array([0, 0, 0, 32, 102, 116, 121, 112]),
    };

    const batchResults = await engine.processBatch([dummySource, dummySource, dummySource], {
      onItemProgress: (itemIndex, prog) => {
        const ratio = prog.percentage !== undefined ? prog.percentage / 100 : (prog as any).progressRatio ?? 0;
        itemProgressUpdates.push({ item: itemIndex, ratio });
      },
      onBatchProgress: (completed, total, ratio) => {
        batchProgressUpdates.push({ completed, total, ratio });
      },
    });

    expect(batchResults).toHaveLength(3);
    for (const res of batchResults) {
      expect(res.operationId).toBeDefined();
      expect(res.mimeType).toBe('video/mp4');
      const blob = await res.toBlob();
      expect(blob).toBeDefined();
    }

    // Progress callbacks were invoked
    expect(batchProgressUpdates.length).toBeGreaterThan(0);
    const finalBatch = batchProgressUpdates[batchProgressUpdates.length - 1];
    expect(finalBatch).toBeDefined();
    expect(finalBatch!.completed).toBe(3);
    expect(finalBatch!.total).toBe(3);
    expect(finalBatch!.ratio).toBe(1);

    await engine.dispose();
  });
});
