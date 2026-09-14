/**
 * Universal Media Engine (VME) - WebCodecsWorkerBackend
 * Concrete MediaProcessingBackend implementation executing WebCodecs transcoding inside a dedicated Web Worker.
 */

import { WebCodecsProbe } from '../../adapters/browser/webcodecs/webcodecs-probe.js';
import type { MediaAnalysis } from '../../analysis.js';
import { VmeError } from '../../errors.js';
import type { OperationContext } from '../../orchestration/context.js';
import type { ProcessingPlan } from '../../plan.js';
import type {
  VideoTranscoderExecutionResult,
  VideoTranscoderPort,
} from '../../ports/video-transcoder.port.js';
import type { MediaRuntime } from '../../runtime/media-runtime.js';
import type { MediaPayload } from '../../source.js';
import type {
  BackendCapabilities,
  BackendTranscodeRequest,
  BackendTranscodeResult,
  MediaProcessingBackend,
  VideoProcessingDelegate,
} from '../processing-backend.js';
import {
  PipelineWorkerController,
} from './pipeline-worker-controller.js';
import {
  PipelineWorkerPool,
  type PipelineWorkerPoolOptions,
} from './pipeline-worker-pool.js';

export interface WebCodecsWorkerBackendOptions extends PipelineWorkerPoolOptions {
  readonly controller?: PipelineWorkerController | undefined;
}

export class WebCodecsWorkerBackend implements MediaProcessingBackend, VideoTranscoderPort, VideoProcessingDelegate {
  readonly id = 'webcodecs-worker';
  readonly name = 'WebCodecs Worker Processing Backend';
  readonly version = '1.0.0';

  private readonly _pool: PipelineWorkerPool | null = null;
  private readonly _singleController: PipelineWorkerController | null = null;
  private _isDisposed = false;

  constructor(options?: WebCodecsWorkerBackendOptions) {
    if (options?.controller) {
      this._singleController = options.controller;
    } else {
      this._pool = new PipelineWorkerPool(options);
    }
  }

  get maxConcurrency(): number {
    return this._pool ? this._pool.maxConcurrency : 1;
  }

  async queryCapabilities(runtime?: MediaRuntime): Promise<BackendCapabilities> {
    const isWorkerSupported = PipelineWorkerController.isSupported();
    const isWebCodecsSupported = WebCodecsProbe.isWebCodecsAvailable();
    const isAvailable = isWorkerSupported && isWebCodecsSupported;

    const systemMetrics = runtime ? await runtime.getSystemMetrics() : undefined;

    const baseCapabilities: BackendCapabilities = {
      backendId: this.id,
      backendName: this.name,
      supportedMediaKinds: ['video', 'audio'],
      supportedVideoCodecs: isAvailable ? ['avc1.42E01E', 'avc1.4D401F', 'avc1.640028', 'vp09.00.10.08'] : [],
      supportedAudioCodecs: isAvailable ? ['mp4a.40.2', 'opus'] : [],
      supportedImageFormats: [],
      supportedContainers: ['mp4', 'webm'],
      isHardwareAccelerated: systemMetrics?.isHardwareAccelerated ?? false,
      runsOffMainThread: true,
      supportsZeroCopy: true,
      maxConcurrentOperations: this.maxConcurrency,
    };

    return baseCapabilities;
  }

  async supportsPlan(
    plan: ProcessingPlan,
    _source: MediaAnalysis,
    _runtime?: MediaRuntime,
  ): Promise<boolean> {
    if (this._isDisposed) {
      return false;
    }

    if (!PipelineWorkerController.isSupported() || !WebCodecsProbe.isWebCodecsAvailable()) {
      return false;
    }

    const targetFormat = plan.targetOutputs[0]?.format ?? 'mp4';
    const isSupportedContainer = ['mp4', 'video/mp4', 'webm', 'video/webm'].includes(targetFormat);

    return isSupportedContainer;
  }

  getVideoProcessor(): VideoProcessingDelegate {
    return this;
  }

  async transcode(
    payloadOrRequest: MediaPayload | BackendTranscodeRequest,
    planArg?: ProcessingPlan,
    contextArg?: OperationContext,
    segmentArg?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult> {
    if (this._isDisposed) {
      throw new VmeError({
        category: 'INTERNAL',
        code: 'ERR_WORKER_TERMINATED',
        message: 'WebCodecsWorkerBackend has been disposed',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    let payload: MediaPayload;
    let plan: ProcessingPlan;
    let context: OperationContext;
    let segment: { startTimeSeconds: number; endTimeSeconds: number } | undefined;

    if ('payload' in payloadOrRequest && 'plan' in payloadOrRequest && 'context' in payloadOrRequest) {
      const req = payloadOrRequest as BackendTranscodeRequest;
      payload = req.payload;
      plan = req.plan;
      context = req.context;
      segment = req.segment;
    } else {
      payload = payloadOrRequest as MediaPayload;
      plan = planArg!;
      context = contextArg!;
      segment = segmentArg;
    }

    context.throwIfCancelled();

    if (this._pool) {
      return await this._pool.transcode(payload, plan, context, segment);
    } else if (this._singleController) {
      return await this._singleController.transcode(payload, plan, context, segment);
    }

    throw new VmeError({
      category: 'INTERNAL',
      code: 'ERR_WORKER_UNAVAILABLE',
      message: 'No worker pool or controller available in WebCodecsWorkerBackend',
      operationId: context.operationId,
      isRetryable: false,
      hasFallback: true,
      timestamp: new Date().toISOString(),
    });
  }

  async dispose(): Promise<void> {
    this._isDisposed = true;
    if (this._pool) {
      await this._pool.dispose();
    } else if (this._singleController) {
      await this._singleController.dispose();
    }
  }
}
