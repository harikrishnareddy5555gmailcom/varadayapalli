/**
 * Universal Media Engine (VME) - Pipeline Worker Controller
 * Main-thread lifecycle manager and communication controller for WebCodecs Worker.
 */

import { BrowserBlobOutputPayload } from '../../adapters/browser/browser-video-transcoder.adapter.js';
import { BrowserSourceAdapter } from '../../adapters/browser-source.adapter.js';
import { VmeError } from '../../errors.js';
import { createEventId, createMediaOperationId } from '../../id.js';
import type { OperationContext } from '../../orchestration/context.js';
import type { ProcessingPlan } from '../../plan.js';
import type {
  VideoTranscoderExecutionResult,
} from '../../ports/video-transcoder.port.js';
import type { ByteReadablePayload, MediaPayload, OutputPayload } from '../../source.js';
import type { BackendCapabilities, BackendTranscodeResult } from '../processing-backend.js';
import {
  createMessageId,
  deserializeVmeError,
  validateWorkerMessage,
  WORKER_PROTOCOL_VERSION,
  type InitWorkerCommand,
  type TranscodeCancelCommand,
  type TranscodeStartCommand,
  type WorkerMessage,
  type WorkerSourceDescriptor,
} from './worker-protocol.js';

export type WorkerLifecycleState =
  | 'CREATING'
  | 'STARTING'
  | 'READY'
  | 'PROCESSING'
  | 'IDLE'
  | 'DISPOSING'
  | 'DISPOSED'
  | 'WORKER_FAILURE'
  | 'TERMINATED';

export interface PipelineWorkerControllerOptions {
  readonly workerUrl?: string | URL | undefined;
  readonly workerFactory?: (() => Worker) | undefined;
  readonly timeoutMs?: number | undefined;
}

export function getDefaultWorkerUrl(): URL {
  return new URL('./pipeline.worker.js', import.meta.url);
}

export class PipelineWorkerController {
  private _state: WorkerLifecycleState = 'CREATING';
  private _worker: Worker | null = null;
  private readonly _options: PipelineWorkerControllerOptions;
  private _capabilities: BackendCapabilities | null = null;
  private _activeOperationId: string | null = null;
  private _activeReject: ((reason: Error) => void) | null = null;
  private _eventSeq = 0;
  private _queue: Array<{ resolve: () => void; reject: (err: unknown) => void }> = [];
  private _isPreparing = false;

  constructor(options?: PipelineWorkerControllerOptions) {
    this._options = options ?? {};
  }

  get state(): WorkerLifecycleState {
    return this._state;
  }

  get capabilities(): BackendCapabilities | null {
    return this._capabilities;
  }

  static isSupported(): boolean {
    return typeof Worker !== 'undefined';
  }

  async start(): Promise<BackendCapabilities> {
    if (this._state === 'READY' || this._state === 'IDLE') {
      return this._capabilities!;
    }

    if (this._state === 'DISPOSED' || this._state === 'TERMINATED') {
      throw new VmeError({
        category: 'INTERNAL',
        code: 'ERR_WORKER_TERMINATED',
        message: 'Cannot start a disposed or terminated worker controller',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    this._state = 'STARTING';

    try {
      if (this._options.workerFactory) {
        this._worker = this._options.workerFactory();
      } else if (this._options.workerUrl) {
        this._worker = new Worker(this._options.workerUrl, { type: 'module' });
      } else {
        const defaultWorkerUrl = getDefaultWorkerUrl();
        this._worker = new Worker(defaultWorkerUrl, { type: 'module' });
      }
    } catch (err) {
      this._state = 'WORKER_FAILURE';
      throw new VmeError({
        category: 'INTERNAL',
        code: 'ERR_WORKER_SPAWN_FAILED',
        message: `Failed to instantiate WebCodecs Worker: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    return new Promise<BackendCapabilities>((resolve, reject) => {
      const timeoutMs = this._options.timeoutMs ?? 10000;
      const timeoutTimer = setTimeout(() => {
        this.terminate();
        this._state = 'WORKER_FAILURE';
        reject(
          new VmeError({
            category: 'INTERNAL',
            code: 'ERR_WORKER_INIT_TIMEOUT',
            message: `Worker failed to initialize within ${timeoutMs}ms`,
            isRetryable: false,
            hasFallback: true,
            timestamp: new Date().toISOString(),
          }),
        );
      }, timeoutMs);

      const handleMessage = (event: MessageEvent<unknown>) => {
        try {
          const validated = validateWorkerMessage(event.data);
          if (validated.type === 'INIT_ACK') {
            clearTimeout(timeoutTimer);
            this._capabilities = validated.capabilities;
            this._state = 'READY';
            resolve(validated.capabilities);
          } else if (validated.type === 'TRANSCODE_ERROR') {
            clearTimeout(timeoutTimer);
            this._state = 'WORKER_FAILURE';
            reject(deserializeVmeError(validated.error));
          }
        } catch (err) {
          clearTimeout(timeoutTimer);
          this._state = 'WORKER_FAILURE';
          reject(err instanceof VmeError ? err : new VmeError({
            category: 'PROCESSING',
            code: 'ERR_PROTOCOL_MALFORMED_MESSAGE',
            message: err instanceof Error ? err.message : String(err),
            isRetryable: false,
            hasFallback: true,
            timestamp: new Date().toISOString(),
          }));
        }
      };

      const handleError = (event: ErrorEvent) => {
        clearTimeout(timeoutTimer);
        this._state = 'WORKER_FAILURE';
        reject(
          new VmeError({
            category: 'INTERNAL',
            code: 'ERR_WORKER_SPAWN_FAILED',
            message: event.message || 'Worker runtime error during initialization',
            isRetryable: false,
            hasFallback: true,
            timestamp: new Date().toISOString(),
          }),
        );
      };

      this._worker!.addEventListener('message', handleMessage, { once: true });
      this._worker!.addEventListener('error', handleError, { once: true });

      const initCmd: InitWorkerCommand = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId('cmd_init'),
        operationId: 'op_init',
        type: 'INIT',
        protocolTime: Date.now(),
      };

      this._worker!.postMessage(initCmd);
    });
  }

  async transcode(
    payload: MediaPayload | ByteReadablePayload,
    plan: ProcessingPlan,
    context: OperationContext,
    segment?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult> {
    if (this._state === 'CREATING' || this._state === 'STARTING') {
      await this.start();
    }

    if (this._state === 'DISPOSED' || this._state === 'TERMINATED') {
      throw new VmeError({
        category: 'INTERNAL',
        code: 'ERR_WORKER_TERMINATED',
        message: 'Cannot execute transcode on terminated worker',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    // If worker is currently processing another transcode or preparing, wait in FIFO queue rather than failing
    if (this._state === 'PROCESSING' || this._isPreparing) {
      context.throwIfCancelled();
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          this._queue = this._queue.filter((item) => item.resolve !== resolve);
          reject(
            new VmeError({
              category: 'CANCELLATION',
              code: 'ERR_OPERATION_CANCELLED',
              message: 'Queued transcode operation was cancelled',
              operationId: context.operationId,
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            }),
          );
        };

        if (context.signal?.aborted) {
          onAbort();
          return;
        }

        context.signal?.addEventListener('abort', onAbort, { once: true });

        this._queue.push({
          resolve: () => {
            context.signal?.removeEventListener('abort', onAbort);
            resolve();
          },
          reject,
        });
      });
    }

    this._isPreparing = true;

    // Prepare source descriptor for worker
    let sourceDescriptor: WorkerSourceDescriptor;
    let transferList: Transferable[] = [];

    try {
      context.throwIfCancelled();

      const extractedBlob = BrowserSourceAdapter.extractBlob(payload as MediaPayload);

      if (extractedBlob) {
        const p = payload as MediaPayload;
        sourceDescriptor = {
          kind: 'blob',
          blob: extractedBlob,
          mimeType: p.mimeType,
          sizeBytes: p.sizeBytes ?? extractedBlob.size,
        };
      } else if (payload instanceof Blob) {
        sourceDescriptor = {
          kind: 'blob',
          blob: payload,
          mimeType: payload.type,
          sizeBytes: payload.size,
        };
      } else if ('readRange' in payload && typeof payload.readRange === 'function') {
        const p = payload as MediaPayload;
        const size = p.sizeBytes ?? 0;
        if (size > 0) {
          const allBytes = await payload.readRange(0, size);
          const arrayBuf = allBytes.buffer.slice(allBytes.byteOffset, allBytes.byteOffset + allBytes.byteLength) as ArrayBuffer;
          sourceDescriptor = {
            kind: 'buffer',
            buffer: arrayBuf,
            mimeType: p.mimeType,
            sizeBytes: size,
          };
          transferList = [arrayBuf];
        } else {
          throw new VmeError({
            category: 'SOURCE',
            code: 'ERR_INVALID_MEDIA_SOURCE',
            message: 'Zero-size source payload provided to WebCodecsWorkerBackend',
            operationId: context.operationId,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });
        }
      } else {
        throw new VmeError({
          category: 'SOURCE',
          code: 'ERR_INVALID_MEDIA_SOURCE',
          message: 'Unsupported source payload provided to WebCodecsWorkerBackend',
          operationId: context.operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      this._isPreparing = false;
      const next = this._queue.shift();
      if (next) {
        next.resolve();
      }
      throw err;
    }

    this._state = 'PROCESSING';
    this._isPreparing = false;
    this._activeOperationId = context.operationId as unknown as string;

    return new Promise<VideoTranscoderExecutionResult & BackendTranscodeResult>((resolve, reject) => {
      this._activeReject = reject;

      const cleanup = () => {
        if (this._worker) {
          this._worker.removeEventListener('message', handleMessage);
          this._worker.removeEventListener('error', handleError);
        }
        if (context.signal) {
          context.signal.removeEventListener('abort', handleAbort);
        }
        this._activeReject = null;
        this._activeOperationId = null;

        const next = this._queue.shift();
        if (next) {
          this._state = 'IDLE';
          next.resolve();
        } else {
          this._state = 'IDLE';
        }
      };

      const handleAbort = () => {
        const cancelCmd: TranscodeCancelCommand = {
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: createMessageId('cmd_cancel'),
          operationId: context.operationId as unknown as string,
          type: 'TRANSCODE_CANCEL',
          protocolTime: Date.now(),
          reason: 'Operation cancelled via OperationContext signal',
        };
        try {
          this._worker?.postMessage(cancelCmd);
        } catch {
          // Worker might already be terminated
        }
        cleanup();
        reject(
          new VmeError({
            category: 'CANCELLATION',
            code: 'ERR_OPERATION_CANCELLED',
            message: 'Worker transcode was cancelled',
            operationId: context.operationId,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
      };

      if (context.signal) {
        if (context.signal.aborted) {
          handleAbort();
          return;
        }
        context.signal.addEventListener('abort', handleAbort);
      }

      const handleMessage = (event: MessageEvent<unknown>) => {
        let msg: WorkerMessage;
        try {
          msg = validateWorkerMessage(event.data);
        } catch (err) {
          this._state = 'WORKER_FAILURE';
          cleanup();
          reject(err);
          return;
        }

        if (msg.operationId !== (context.operationId as unknown as string) && msg.type !== 'INIT_ACK') {
          // Ignore stale or foreign messages
          return;
        }

        switch (msg.type) {
          case 'TRANSCODE_PROGRESS': {
            const p = msg.progress;
            if (context.eventSink) {
              context.eventSink.emit({
                id: createEventId(`evt_prog_${Date.now()}`),
                type: 'processing.progress',
                version: '1.0.0',
                timestamp: new Date().toISOString(),
                sequenceNumber: ++this._eventSeq,
                operationId: context.operationId,
                assetId: context.assetId,
                payload: {
                  stage: p.stage,
                  percentage: Math.round(p.progressRatio * 100),
                  processedItems: p.processedFrames,
                  totalItems: p.totalFrames,
                  ...(p.throughputFps !== undefined ? { throughputFps: p.throughputFps } : {}),
                },
              });
            }
            break;
          }

          case 'TRANSCODE_SUCCESS': {
            cleanup();

            const res = msg.result;
            let outputPayload: OutputPayload;

            if (res.outputBlob) {
              outputPayload = new BrowserBlobOutputPayload(res.outputBlob, res.mimeType);
            } else if (res.outputBuffer) {
              const blob = new Blob([res.outputBuffer], { type: res.mimeType });
              outputPayload = new BrowserBlobOutputPayload(blob, res.mimeType);
            } else {
              const blob = new Blob([], { type: res.mimeType });
              outputPayload = new BrowserBlobOutputPayload(blob, res.mimeType);
            }

            resolve({
              payload: outputPayload,
              outputSizeBytes: res.outputSizeBytes,
              durationSeconds: res.durationSeconds,
              totalFramesProcessed: res.totalFramesProcessed,
              hasAudioTrack: res.hasAudioTrack,
              metrics: res.metrics,
            });
            break;
          }

          case 'TRANSCODE_ERROR': {
            cleanup();
            reject(deserializeVmeError(msg.error));
            break;
          }

          case 'CANCEL_ACK': {
            cleanup();
            reject(
              new VmeError({
                category: 'CANCELLATION',
                code: 'ERR_OPERATION_CANCELLED',
                message: 'Worker transcode was cancelled and acknowledged',
                operationId: context.operationId,
                isRetryable: false,
                hasFallback: false,
                timestamp: new Date().toISOString(),
              }),
            );
            break;
          }
        }
      };

      const handleError = (event: ErrorEvent) => {
        this._state = 'WORKER_FAILURE';
        cleanup();
        reject(
          new VmeError({
            category: 'INTERNAL',
            code: 'ERR_WORKER_EXECUTION_FAILED',
            message: event.message || 'Worker thread encountered an unhandled error',
            operationId: context.operationId,
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          }),
        );
      };

      this._worker!.addEventListener('message', handleMessage);
      this._worker!.addEventListener('error', handleError);

      const startCmd: TranscodeStartCommand = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId('cmd_start'),
        operationId: context.operationId as unknown as string,
        type: 'TRANSCODE_START',
        protocolTime: Date.now(),
        source: sourceDescriptor,
        plan,
        segment,
      };

      try {
        if (transferList.length > 0) {
          this._worker!.postMessage(startCmd, transferList);
        } else {
          this._worker!.postMessage(startCmd);
        }
      } catch (postErr) {
        this._state = 'WORKER_FAILURE';
        cleanup();
        reject(
          new VmeError({
            category: 'INTERNAL',
            code: 'ERR_WORKER_POSTMESSAGE_FAILED',
            message: `Failed to post transcode command to worker: ${postErr instanceof Error ? postErr.message : String(postErr)}`,
            operationId: context.operationId,
            isRetryable: false,
            hasFallback: true,
            timestamp: new Date().toISOString(),
          }),
        );
      }
    });
  }

  terminate(): void {
    if (this._worker) {
      try {
        this._worker.terminate();
      } catch {
        // Ignore termination errors
      }
      this._worker = null;
    }
    this._state = 'TERMINATED';
    if (this._activeReject) {
      this._activeReject(
        new VmeError({
          category: 'INTERNAL',
          code: 'ERR_WORKER_TERMINATED',
          message: 'Worker was terminated forcibly',
          ...(this._activeOperationId ? { operationId: createMediaOperationId(this._activeOperationId) } : {}),
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        }),
      );
      this._activeReject = null;
    }
  }

  async dispose(): Promise<void> {
    if (this._state === 'DISPOSED' || this._state === 'TERMINATED') {
      return;
    }

    this._state = 'DISPOSING';
    this.terminate();
    this._state = 'DISPOSED';
  }
}
