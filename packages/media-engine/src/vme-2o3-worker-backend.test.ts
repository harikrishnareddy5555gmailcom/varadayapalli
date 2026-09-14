/**
 * Universal Media Engine (VME) - VME-2O.3 Unit Tests
 * Tests for Worker Protocol, Message Validation, PipelineWorkerController Lifecycle,
 * WebCodecsWorkerBackend SPI, BackendSelector Priority Ordering, and Cancellation.
 */

import { describe, expect, it, vi } from 'vitest';
import { BackendRegistry } from './backends/backend-registry.js';
import { DefaultBackendSelector } from './backends/backend-selector.js';
import type { MediaProcessingBackend } from './backends/processing-backend.js';
import { PipelineWorkerController } from './backends/webcodecs/pipeline-worker-controller.js';
import { WebCodecsDirectBackend } from './backends/webcodecs/webcodecs-direct-backend.js';
import { InMemoryBytePayload } from './backends/webcodecs/worker-pipeline-executor.js';
import {
  createMessageId,
  deserializeVmeError,
  isWorkerMessage,
  serializeVmeError,
  validateWorkerMessage,
  WORKER_PROTOCOL_VERSION,
  type InitAckMessage,
  type InitWorkerCommand,
  type TranscodeErrorMessage,
  type TranscodeProgressMessage,
  type TranscodeSuccessMessage,
} from './backends/webcodecs/worker-protocol.js';
import { WebCodecsWorkerBackend } from './backends/webcodecs/webcodecs-worker-backend.js';
import { VmeError } from './errors.js';
import { createMediaAssetId, createMediaOperationId } from './id.js';
import { createOperationContext } from './orchestration/context.js';
import type { ProcessingPlan } from './plan.js';
import type { MediaPayload } from './source.js';

describe('VME-2O.3: WebCodecs Worker Architecture & Processing Backend', () => {
  describe('1. Worker Protocol & Message Validation', () => {
    it('creates valid typed worker messages', () => {
      const initCmd: InitWorkerCommand = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId('test'),
        operationId: 'op_init_test',
        type: 'INIT',
        protocolTime: Date.now(),
      };

      expect(isWorkerMessage(initCmd)).toBe(true);
      const validated = validateWorkerMessage(initCmd);
      expect(validated.type).toBe('INIT');
      expect(validated.protocolVersion).toBe(WORKER_PROTOCOL_VERSION);
    });

    it('rejects malformed messages, unknown types, and invalid versions', () => {
      expect(isWorkerMessage(null)).toBe(false);
      expect(isWorkerMessage('not-an-object')).toBe(false);
      expect(isWorkerMessage({ type: 'UNKNOWN' })).toBe(false);

      expect(() => validateWorkerMessage(null)).toThrow(/non-null object/);
      expect(() =>
        validateWorkerMessage({
          protocolVersion: '99.0.0',
          messageId: 'm1',
          operationId: 'op1',
          type: 'INIT',
          protocolTime: 12345,
        }),
      ).toThrow(/Unsupported worker protocol version/);

      expect(() =>
        validateWorkerMessage({
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: '',
          operationId: 'op1',
          type: 'INIT',
          protocolTime: 12345,
        }),
      ).toThrow(/missing valid messageId/);

      expect(() =>
        validateWorkerMessage({
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: 'm1',
          operationId: '',
          type: 'INIT',
          protocolTime: 12345,
        }),
      ).toThrow(/missing valid operationId/);

      expect(() =>
        validateWorkerMessage({
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: 'm1',
          operationId: 'op1',
          type: 'INVALID_TYPE' as any,
          protocolTime: 12345,
        }),
      ).toThrow(/Unknown worker message type/);

      expect(() =>
        validateWorkerMessage({
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: 'm1',
          operationId: 'op1',
          type: 'INIT',
          protocolTime: 'invalid-time' as any,
        }),
      ).toThrow(/missing valid protocolTime/);
    });

    it('serializes and deserializes VmeError faithfully', () => {
      const origError = new VmeError({
        category: 'PROCESSING',
        code: 'ERR_TEST_CODE',
        message: 'A critical processing failure',
        operationId: createMediaOperationId('op_err_1'),
        isRetryable: false,
        hasFallback: true,
        timestamp: '2026-08-28T12:00:00.000Z',
        cause: 'Underlying codec issue',
        context: { bufferSize: 1024 },
      });

      const serialized = serializeVmeError(origError);
      expect(serialized.category).toBe('PROCESSING');
      expect(serialized.code).toBe('ERR_TEST_CODE');
      expect(serialized.message).toBe('A critical processing failure');
      expect(serialized.operationId).toBe('op_err_1');
      expect(serialized.isRetryable).toBe(false);
      expect(serialized.hasFallback).toBe(true);
      expect(serialized.cause).toBe('Underlying codec issue');
      expect(serialized.context).toEqual({ bufferSize: 1024 });

      const restored = deserializeVmeError(serialized);
      expect(restored).toBeInstanceOf(VmeError);
      expect(restored.category).toBe('PROCESSING');
      expect(restored.code).toBe('ERR_TEST_CODE');
      expect(restored.operationId).toBe('op_err_1');
      expect(restored.cause).toBe('Underlying codec issue');
      expect(restored.context).toEqual({ bufferSize: 1024 });
    });

    it('serializes generic Error objects into structured VmeError format', () => {
      const genericErr = new TypeError('Cannot read property of undefined');
      const serialized = serializeVmeError(genericErr, 'op_fallback');

      expect(serialized.category).toBe('INTERNAL');
      expect(serialized.code).toBe('ERR_WORKER_EXECUTION_FAILED');
      expect(serialized.message).toBe('Cannot read property of undefined');
      expect(serialized.operationId).toBe('op_fallback');
    });
  });

  describe('2. PipelineWorkerController & Lifecycle State Machine', () => {
    it('initializes in CREATING state and transitions to READY on INIT_ACK', async () => {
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
                  isHardwareAccelerated: false,
                  runsOffMainThread: true,
                  supportsZeroCopy: true,
                  maxConcurrentOperations: 1,
                },
              };
              for (const fn of listeners['message'] || []) {
                fn({ data: ack });
              }
            }, 5);
          }
        },
        terminate: vi.fn(),
      };

      const controller = new PipelineWorkerController({
        workerFactory: () => mockWorker,
      });

      expect(controller.state).toBe('CREATING');
      const caps = await controller.start();

      expect(controller.state).toBe('READY');
      expect(caps.backendId).toBe('webcodecs-worker');
      expect(caps.runsOffMainThread).toBe(true);
      expect(controller.capabilities).toEqual(caps);
    });

    it('transitions to WORKER_FAILURE on initialization timeout', async () => {
      const mockWorker: any = {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        postMessage: vi.fn(),
        terminate: vi.fn(),
      };

      const controller = new PipelineWorkerController({
        workerFactory: () => mockWorker,
        timeoutMs: 25,
      });

      await expect(controller.start()).rejects.toThrow(/Worker failed to initialize within 25ms/);
      expect(controller.state).toBe('WORKER_FAILURE');
      expect(mockWorker.terminate).toHaveBeenCalled();
    });

    it('executes transcode command and receives progress and success', async () => {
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
                  supportedMediaKinds: ['video'],
                  supportedVideoCodecs: ['avc1.42E01E'],
                  supportedAudioCodecs: ['mp4a.40.2'],
                  supportedImageFormats: [],
                  supportedContainers: ['mp4'],
                  isHardwareAccelerated: false,
                  runsOffMainThread: true,
                  supportsZeroCopy: true,
                  maxConcurrentOperations: 1,
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: ack });
              }
            }, 2);
          } else if (msg.type === 'TRANSCODE_START') {
            setTimeout(() => {
              // Emit progress
              const prog: TranscodeProgressMessage = {
                protocolVersion: WORKER_PROTOCOL_VERSION,
                messageId: createMessageId('prog'),
                operationId: msg.operationId,
                type: 'TRANSCODE_PROGRESS',
                protocolTime: Date.now(),
                progress: {
                  stage: 'processing',
                  processedFrames: 15,
                  totalFrames: 30,
                  progressRatio: 0.5,
                  throughputFps: 60,
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: prog });
              }

              // Emit success
              const succ: TranscodeSuccessMessage = {
                protocolVersion: WORKER_PROTOCOL_VERSION,
                messageId: createMessageId('succ'),
                operationId: msg.operationId,
                type: 'TRANSCODE_SUCCESS',
                protocolTime: Date.now(),
                result: {
                  outputBuffer: new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112]).buffer,
                  outputSizeBytes: 8,
                  durationSeconds: 1.0,
                  totalFramesProcessed: 30,
                  hasAudioTrack: false,
                  mimeType: 'video/mp4',
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: succ });
              }
            }, 10);
          }
        },
        terminate: vi.fn(),
      };

      const emittedEvents: any[] = [];
      const controller = new PipelineWorkerController({
        workerFactory: () => mockWorker,
      });

      const mockPayload: MediaPayload = {
        kind: 'blob',
        sizeBytes: 1024,
        mimeType: 'video/mp4',
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };

      const plan = {
        id: 'plan_worker_test' as import('./id.js').ProcessingPlanId,
        strategy: 'transcode',
        targetOutputs: [{ format: 'mp4' }],
      } as unknown as ProcessingPlan;

      const context = createOperationContext({
        operationId: createMediaOperationId('op_worker_test'),
        assetId: createMediaAssetId('asset_worker_test'),
        eventSink: {
          emit: (e) => {
            emittedEvents.push(e);
          },
        },
      });

      const result = await controller.transcode(mockPayload, plan, context);

      expect(result.outputSizeBytes).toBe(8);
      expect(result.durationSeconds).toBe(1.0);
      expect(result.totalFramesProcessed).toBe(30);
      expect(result.hasAudioTrack).toBe(false);
      expect(result.payload?.mimeType).toBe('video/mp4');
      expect(controller.state).toBe('IDLE');
      expect(emittedEvents.length).toBeGreaterThan(0);
      expect(emittedEvents[0].type).toBe('processing.progress');
    });

    it('handles worker error response gracefully and returns to IDLE', async () => {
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
                  supportedMediaKinds: ['video'],
                  supportedVideoCodecs: ['avc1.42E01E'],
                  supportedAudioCodecs: [],
                  supportedImageFormats: [],
                  supportedContainers: ['mp4'],
                  isHardwareAccelerated: false,
                  runsOffMainThread: true,
                  supportsZeroCopy: true,
                  maxConcurrentOperations: 1,
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: ack });
              }
            }, 2);
          } else if (msg.type === 'TRANSCODE_START') {
            setTimeout(() => {
              const err: TranscodeErrorMessage = {
                protocolVersion: WORKER_PROTOCOL_VERSION,
                messageId: createMessageId('err'),
                operationId: msg.operationId,
                type: 'TRANSCODE_ERROR',
                protocolTime: Date.now(),
                error: {
                  category: 'PROCESSING',
                  code: 'ERR_DECODER_INIT_FAILED',
                  message: 'Hardware decoder creation failed inside worker',
                  operationId: msg.operationId,
                  isRetryable: false,
                  hasFallback: true,
                  timestamp: new Date().toISOString(),
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: err });
              }
            }, 5);
          }
        },
        terminate: vi.fn(),
      };

      const controller = new PipelineWorkerController({
        workerFactory: () => mockWorker,
      });

      const mockPayload: MediaPayload = {
        kind: 'blob',
        sizeBytes: 1024,
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };

      const plan = { id: 'plan_err' } as unknown as ProcessingPlan;
      const context = createOperationContext({
        operationId: createMediaOperationId('op_err_test'),
        assetId: createMediaAssetId('asset_err_test'),
      });

      await expect(controller.transcode(mockPayload, plan, context)).rejects.toThrow(
        /Hardware decoder creation failed inside worker/,
      );
      expect(controller.state).toBe('IDLE');
    });

    it('cancels in-flight operation cleanly on context abort signal', async () => {
      const listeners: Record<string, ((e: any) => void)[]> = {};
      let cancelCommandReceived = false;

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
                  supportedMediaKinds: ['video'],
                  supportedVideoCodecs: ['avc1.42E01E'],
                  supportedAudioCodecs: [],
                  supportedImageFormats: [],
                  supportedContainers: ['mp4'],
                  isHardwareAccelerated: false,
                  runsOffMainThread: true,
                  supportsZeroCopy: true,
                  maxConcurrentOperations: 1,
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: ack });
              }
            }, 2);
          } else if (msg.type === 'TRANSCODE_CANCEL') {
            cancelCommandReceived = true;
          }
        },
        terminate: vi.fn(),
      };

      const controller = new PipelineWorkerController({
        workerFactory: () => mockWorker,
      });

      const abortCtrl = new AbortController();
      const context = createOperationContext({
        operationId: createMediaOperationId('op_cancel_test'),
        assetId: createMediaAssetId('asset_cancel_test'),
        signal: abortCtrl.signal,
      });

      const mockPayload: MediaPayload = {
        kind: 'blob',
        sizeBytes: 1024,
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };
      const plan = { id: 'plan_cancel' } as unknown as ProcessingPlan;

      const transcodePromise = controller.transcode(mockPayload, plan, context);

      // Abort after a small delay
      setTimeout(() => {
        abortCtrl.abort();
      }, 10);

      await expect(transcodePromise).rejects.toThrow(/Worker transcode was cancelled/);
      expect(cancelCommandReceived).toBe(true);
      expect(controller.state).toBe('IDLE');
    });

    it('disposes worker cleanly and rejects subsequent operations', async () => {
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
                  supportedMediaKinds: ['video'],
                  supportedVideoCodecs: ['avc1.42E01E'],
                  supportedAudioCodecs: [],
                  supportedImageFormats: [],
                  supportedContainers: ['mp4'],
                  isHardwareAccelerated: false,
                  runsOffMainThread: true,
                  supportsZeroCopy: true,
                  maxConcurrentOperations: 1,
                },
              };
              for (const fn of [...(listeners['message'] || [])]) {
                fn({ data: ack });
              }
            }, 2);
          }
        },
        terminate: vi.fn(),
      };

      const controller = new PipelineWorkerController({
        workerFactory: () => mockWorker,
      });

      await controller.start();
      await controller.dispose();
      expect(controller.state).toBe('DISPOSED');
      expect(mockWorker.terminate).toHaveBeenCalled();

      const mockPayload: MediaPayload = {
        kind: 'blob',
        sizeBytes: 1024,
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };
      const plan = { id: 'plan_disposed' } as unknown as ProcessingPlan;
      const context = createOperationContext({
        operationId: createMediaOperationId('op_disposed'),
        assetId: createMediaAssetId('asset_disposed'),
      });

      await expect(controller.transcode(mockPayload, plan, context)).rejects.toThrow(
        /Cannot execute transcode on terminated worker/,
      );
    });

    it('queues concurrent transcode calls and executes them sequentially without ERR_WORKER_BUSY', async () => {
      const listeners: Record<string, ((e: any) => void)[]> = {};
      let activeOperationsCount = 0;
      let maxConcurrentEncountered = 0;
      const completedOps: string[] = [];

      const mockWorker: any = {
        addEventListener: (event: string, fn: any) => {
          listeners[event] = listeners[event] || [];
          listeners[event]!.push(fn);
        },
        removeEventListener: (event: string, fn: any) => {
          if (listeners[event]) {
            listeners[event] = listeners[event]!.filter((f: any) => f !== fn);
          }
        },
        postMessage: (msg: any) => {
          if (msg.type === 'INIT') {
            setTimeout(() => {
              const ack = {
                protocolVersion: WORKER_PROTOCOL_VERSION,
                messageId: createMessageId('ack'),
                operationId: msg.operationId,
                type: 'INIT_ACK',
                protocolTime: Date.now(),
                capabilities: {
                  isHardwareAccelerated: true,
                  maxConcurrentOperations: 1,
                },
              };
              for (const fn of [...(listeners['message'] || [])]) fn({ data: ack });
            }, 2);
          } else if (msg.type === 'TRANSCODE_START') {
            activeOperationsCount++;
            if (activeOperationsCount > maxConcurrentEncountered) {
              maxConcurrentEncountered = activeOperationsCount;
            }
            setTimeout(() => {
              activeOperationsCount--;
              completedOps.push(msg.operationId);
              const succ = {
                protocolVersion: WORKER_PROTOCOL_VERSION,
                messageId: createMessageId('succ'),
                operationId: msg.operationId,
                type: 'TRANSCODE_SUCCESS',
                protocolTime: Date.now(),
                result: {
                  outputBuffer: new Uint8Array([0, 0, 0, 20]).buffer,
                  outputSizeBytes: 4,
                  durationSeconds: 1.0,
                  totalFramesProcessed: 10,
                  hasAudioTrack: false,
                  mimeType: 'video/mp4',
                },
              };
              for (const fn of [...(listeners['message'] || [])]) fn({ data: succ });
            }, 15);
          }
        },
        terminate: vi.fn(),
      };

      const controller = new PipelineWorkerController({ workerFactory: () => mockWorker });
      const payload: MediaPayload = {
        kind: 'blob',
        sizeBytes: 1024,
        mimeType: 'video/mp4',
        readRange: vi.fn().mockResolvedValue(new Uint8Array(10)),
      };
      const plan = { id: 'plan_queue' } as unknown as ProcessingPlan;
      const ctx1 = createOperationContext({
        operationId: createMediaOperationId('op_1'),
        assetId: createMediaAssetId('asset_1'),
      });
      const ctx2 = createOperationContext({
        operationId: createMediaOperationId('op_2'),
        assetId: createMediaAssetId('asset_2'),
      });

      // Call transcode simultaneously on both jobs
      const [res1, res2] = await Promise.all([
        controller.transcode(payload, plan, ctx1),
        controller.transcode(payload, plan, ctx2),
      ]);

      expect(res1.outputSizeBytes).toBe(4);
      expect(res2.outputSizeBytes).toBe(4);
      expect(maxConcurrentEncountered).toBe(1); // Worker never ran concurrent operations simultaneously
      expect(completedOps).toEqual(['op_1', 'op_2']); // Completed strictly in FIFO order
      expect(controller.state).toBe('IDLE');
    });
  });

  describe('3. WebCodecsWorkerBackend SPI Implementation', () => {
    it('satisfies MediaProcessingBackend and VideoTranscoderPort interface', async () => {
      const backend = new WebCodecsWorkerBackend();

      expect(backend.id).toBe('webcodecs-worker');
      expect(backend.name).toBe('WebCodecs Worker Processing Backend');
      expect(backend.version).toBe('1.0.0');

      const caps = await backend.queryCapabilities();
      expect(caps.backendId).toBe('webcodecs-worker');
      expect(caps.runsOffMainThread).toBe(true);
      expect(caps.supportedContainers).toContain('mp4');
      expect(caps.supportedContainers).toContain('webm');
      expect(caps.supportsZeroCopy).toBe(true);
    });

    it('evaluates supportsPlan for mp4 and webm containers', async () => {
      const backend = new WebCodecsWorkerBackend();
      const mockAnalysis = { mediaType: 'video' } as unknown as import('./analysis.js').MediaAnalysis;

      const mp4Plan = {
        id: 'plan_mp4',
        targetOutputs: [{ format: 'mp4' }],
      } as unknown as ProcessingPlan;

      const unsupportedPlan = {
        id: 'plan_mkv',
        targetOutputs: [{ format: 'mkv' }],
      } as unknown as ProcessingPlan;

      const isMp4Supported = await backend.supportsPlan(mp4Plan, mockAnalysis);
      const isMkvSupported = await backend.supportsPlan(unsupportedPlan, mockAnalysis);

      expect(isMkvSupported).toBe(false);
      expect(typeof isMp4Supported).toBe('boolean');
    });
  });

  describe('4. BackendSelector Priority & Fallback Ordering', () => {
    it('ranks Worker backend as primary over Direct backend when both are eligible', async () => {
      const registry = new BackendRegistry();

      const directBackend = new WebCodecsDirectBackend();
      const workerBackend = new WebCodecsWorkerBackend();

      // Register direct backend first, worker backend second
      registry.register(directBackend);
      registry.register(workerBackend);

      // Create mock overrides that simulate both being supported in test env
      const mockWorkerBackend: MediaProcessingBackend = {
        id: 'webcodecs-worker',
        name: 'WebCodecs Worker Processing Backend',
        version: '1.0.0',
        queryCapabilities: vi.fn().mockResolvedValue({
          backendId: 'webcodecs-worker',
          backendName: 'WebCodecs Worker Processing Backend',
          supportedMediaKinds: ['video', 'audio'],
          supportedVideoCodecs: ['avc1.42E01E'],
          supportedAudioCodecs: ['mp4a.40.2'],
          supportedImageFormats: [],
          supportedContainers: ['mp4'],
          isHardwareAccelerated: false,
          runsOffMainThread: true,
          supportsZeroCopy: true,
          maxConcurrentOperations: 1,
        }),
        supportsPlan: vi.fn().mockResolvedValue(true),
      };

      const mockDirectBackend: MediaProcessingBackend = {
        id: 'webcodecs-direct',
        name: 'WebCodecs Direct Processing Backend',
        version: '1.0.0',
        queryCapabilities: vi.fn().mockResolvedValue({
          backendId: 'webcodecs-direct',
          backendName: 'WebCodecs Direct Processing Backend',
          supportedMediaKinds: ['video', 'audio'],
          supportedVideoCodecs: ['avc1.42E01E'],
          supportedAudioCodecs: ['mp4a.40.2'],
          supportedImageFormats: [],
          supportedContainers: ['mp4'],
          isHardwareAccelerated: false,
          runsOffMainThread: false,
          supportsZeroCopy: true,
          maxConcurrentOperations: 2,
        }),
        supportsPlan: vi.fn().mockResolvedValue(true),
      };

      const testRegistry = new BackendRegistry();
      testRegistry.register(mockDirectBackend);
      testRegistry.register(mockWorkerBackend);

      const selector = new DefaultBackendSelector({ registry: testRegistry });
      const plan = { id: 'plan_select' } as unknown as ProcessingPlan;
      const analysis = { mediaType: 'video' } as unknown as import('./analysis.js').MediaAnalysis;

      const decision = await selector.selectBackend(plan, analysis);
      expect(decision).toBeDefined();
      expect(decision?.selectedBackend.id).toBe('webcodecs-worker');
      expect(decision?.capabilities.runsOffMainThread).toBe(true);
      expect(decision?.fallbackBackends.length).toBe(1);
      expect(decision?.fallbackBackends[0]?.id).toBe('webcodecs-direct');
    });

    it('falls back to Direct backend when Worker backend does not support plan or runtime', async () => {
      const mockWorkerBackend: MediaProcessingBackend = {
        id: 'webcodecs-worker',
        name: 'WebCodecs Worker Processing Backend',
        version: '1.0.0',
        queryCapabilities: vi.fn().mockResolvedValue({
          backendId: 'webcodecs-worker',
          backendName: 'WebCodecs Worker Processing Backend',
          supportedMediaKinds: ['video'],
          supportedVideoCodecs: [],
          supportedAudioCodecs: [],
          supportedImageFormats: [],
          supportedContainers: ['mp4'],
          isHardwareAccelerated: false,
          runsOffMainThread: true,
          supportsZeroCopy: true,
          maxConcurrentOperations: 1,
        }),
        supportsPlan: vi.fn().mockResolvedValue(false), // Worker unsupported
      };

      const mockDirectBackend: MediaProcessingBackend = {
        id: 'webcodecs-direct',
        name: 'WebCodecs Direct Processing Backend',
        version: '1.0.0',
        queryCapabilities: vi.fn().mockResolvedValue({
          backendId: 'webcodecs-direct',
          backendName: 'WebCodecs Direct Processing Backend',
          supportedMediaKinds: ['video'],
          supportedVideoCodecs: ['avc1.42E01E'],
          supportedAudioCodecs: ['mp4a.40.2'],
          supportedImageFormats: [],
          supportedContainers: ['mp4'],
          isHardwareAccelerated: false,
          runsOffMainThread: false,
          supportsZeroCopy: true,
          maxConcurrentOperations: 2,
        }),
        supportsPlan: vi.fn().mockResolvedValue(true),
      };

      const testRegistry = new BackendRegistry();
      testRegistry.register(mockWorkerBackend);
      testRegistry.register(mockDirectBackend);

      const selector = new DefaultBackendSelector({ registry: testRegistry });
      const plan = { id: 'plan_fallback' } as unknown as ProcessingPlan;
      const analysis = { mediaType: 'video' } as unknown as import('./analysis.js').MediaAnalysis;

      const decision = await selector.selectBackend(plan, analysis);
      expect(decision).toBeDefined();
      expect(decision?.selectedBackend.id).toBe('webcodecs-direct');
      expect(decision?.capabilities.runsOffMainThread).toBe(false);
      expect(decision?.fallbackBackends.length).toBe(0);
    });
  });

  describe('5. InMemoryBytePayload & Bounded Slices', () => {
    it('reads arbitrary byte ranges correctly', async () => {
      const data = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80]);
      const payload = new InMemoryBytePayload(data, 'video/mp4');

      expect(payload.sizeBytes).toBe(8);
      expect(payload.mimeType).toBe('video/mp4');

      const slice1 = await payload.readRange(0, 4);
      expect(Array.from(slice1)).toEqual([10, 20, 30, 40]);

      const slice2 = await payload.readRange(4, 8);
      expect(Array.from(slice2)).toEqual([50, 60, 70, 80]);

      const slice3 = await payload.readRange(2, 6);
      expect(Array.from(slice3)).toEqual([30, 40, 50, 60]);
    });

    it('throws VmeError on invalid slice boundaries', async () => {
      const data = new Uint8Array([1, 2, 3, 4]);
      const payload = new InMemoryBytePayload(data);

      await expect(payload.readRange(-1, 2)).rejects.toThrow(VmeError);
      await expect(payload.readRange(2, 1)).rejects.toThrow(VmeError);
      await expect(payload.readRange(4, 8)).rejects.toThrow(VmeError);
    });
  });
});
