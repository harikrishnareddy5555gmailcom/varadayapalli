/**
 * Universal Media Engine (VME) - UniversalMediaEngine Facade
 * High-performance, framework-independent media processing engine.
 * Integrates auto-wiring of WebCodecs Worker/Direct backends, backend selection,
 * adaptive planning, memory governance, quality verification, and execution control.
 */

import { BrowserMediaAnalyzer } from './adapters/browser-media.analyzer.js';
import { BrowserSourceAdapter } from './adapters/browser-source.adapter.js';
import type { MediaAnalysis } from './analysis.js';
import type { MediaArtifact } from './artifact.js';
import { BackendRegistry } from './backends/backend-registry.js';
import { DefaultBackendSelector, type BackendSelector } from './backends/backend-selector.js';
import type { MediaProcessingBackend } from './backends/processing-backend.js';
import { WebCodecsDirectBackend } from './backends/webcodecs/webcodecs-direct-backend.js';
import { WebCodecsWorkerBackend } from './backends/webcodecs/webcodecs-worker-backend.js';
import { BrowserPlaybackAdapter } from './adapters/browser/playback/browser-playback.adapter.js';
import { PlaybackController, type PlaybackControllerOptions } from './playback/index.js';
import type {
  AnalyzeOptions,
  BatchProcessOptions,
  EngineProcessingResult,
  MediaEngineConfig,
  MediaInputSource,
  PlanOptions,
  ProcessOptions,
  ThumbnailOptions,
  UploadOptions,
  UploadResult,
  ValidateOptions,
  VmeEngineOptions,
} from './config.js';
import { VmeError } from './errors.js';
import type { CancelResult, PauseResult, ResumeResult } from './execution/control/control-result.js';
import { ExecutionController } from './execution/control/execution-control.js';
import type { EventFilter, OperationEventListener } from './execution/events/event-publisher.js';
import { OperationEventPublisher } from './execution/events/event-publisher.js';
import type { PersistedOperationRecord, RecoveryScanResult, SourceReferenceMetadata } from './execution/persistence/persisted-record.js';
import { RecoveryEngine } from './execution/persistence/recovery-engine.js';
import { ProgressCalculator } from './execution/progress/progress-calculator.js';
import type { ProgressSnapshot } from './execution/progress/progress-types.js';
import { VIDEO_TRANSCODE_PROGRESS_POLICY } from './execution/progress/progress-types.js';
import { PriorityQueue } from './execution/queue/priority-queue.js';
import type { QueueEntry } from './execution/queue/queue-entry.js';
import { Scheduler } from './execution/scheduler/scheduler.js';
import { OperationStateMachine } from './execution/state-machine/operation-instance.js';
import { TERMINAL_OPERATION_STATES } from './execution/state-machine/operation-state.js';
import type { MediaOperationId } from './id.js';
import {
  createEventId,
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createProcessingPlanId,
} from './id.js';
import { createOperationContext, type OperationContext } from './orchestration/context.js';
import type { OperationOrchestrationResult } from './orchestration/orchestrator.js';
import { OperationOrchestrator } from './orchestration/orchestrator.js';
import type { ProcessingPlan } from './plan.js';
import { ProcessingPlanner } from './planning/planner.js';
import type { MediaStorageAdapter } from './ports/storage.port.js';
import type { VideoTranscoderExecutionResult, VideoTranscoderPort } from './ports/video-transcoder.port.js';
import { MediaProcessor } from './processor/processor.js';
import type { ProcessingResult } from './result.js';
import type {
  EngineLifecycleState,
  OperationHandle,
  OperationStatusSnapshot,
  SubmitOperationRequest,
} from './sdk/engine-types.js';
import type { MediaPayload, MediaSource, OutputPayload } from './source.js';
import type { ValidationResult } from './validation.js';
import { MediaValidator } from './validation/validator.js';

export class BackendDelegatingTranscoderAdapter implements VideoTranscoderPort {
  constructor(private readonly selector: BackendSelector) {}

  async transcode(
    payload: MediaPayload,
    plan: ProcessingPlan,
    context: OperationContext,
    segment?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderExecutionResult> {
    const analysis = { mediaType: 'video', container: { format: 'mp4' } } as unknown as MediaAnalysis;
    const decision = await this.selector.selectBackend(plan, analysis);
    if (!decision) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_NO_ELIGIBLE_BACKEND',
        message: 'No eligible media processing backend found for plan',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const backend = decision.selectedBackend;
    if ('transcode' in backend && typeof (backend as unknown as VideoTranscoderPort).transcode === 'function') {
      return (backend as unknown as VideoTranscoderPort).transcode(payload, plan, context, segment);
    }

    throw new VmeError({
      category: 'CAPABILITY',
      code: 'ERR_BACKEND_NO_TRANSCODER',
      message: `Selected backend '${backend.id}' does not implement VideoTranscoderPort`,
      operationId: context.operationId,
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }
}

export class UniversalMediaEngine {
  private readonly orchestrator: OperationOrchestrator;
  private readonly _queue: PriorityQueue;
  private readonly _scheduler: Scheduler;
  private readonly _eventPublisher: OperationEventPublisher;
  private readonly _executionController: ExecutionController;
  private readonly _recoveryEngine?: RecoveryEngine | undefined;
  private readonly _clock: () => number;
  private readonly _backendsToDispose: MediaProcessingBackend[] = [];

  private readonly _stateMachines: Map<MediaOperationId, OperationStateMachine> = new Map();
  private readonly _progressCalculators: Map<MediaOperationId, ProgressCalculator> = new Map();
  private readonly _results: Map<MediaOperationId, OperationOrchestrationResult> = new Map();
  private readonly _sources: Map<MediaOperationId, MediaSource> = new Map();
  private readonly _options: Map<MediaOperationId, ProcessOptions | undefined> = new Map();
  private readonly _metadata: Map<MediaOperationId, Readonly<Record<string, unknown>> | undefined> = new Map();

  private _lifecycleState: EngineLifecycleState = 'ready';
  private _isScheduling = false;
  private _eventSeq = 1;

  readonly config: MediaEngineConfig;
  readonly options: VmeEngineOptions;

  constructor(optionsOrConfig?: VmeEngineOptions | MediaEngineConfig) {
    const opts = optionsOrConfig ?? {};
    this.options = opts as VmeEngineOptions;
    this._clock = opts.clock ?? (() => Date.now());

    // 1. Initialize Backend Registry & Selector
    const backendRegistry = new BackendRegistry();

    const enableWorker = (opts as VmeEngineOptions).enableWorker ?? true;
    const pref = (opts as VmeEngineOptions).backendPreference ?? 'auto';

    if (enableWorker && pref !== 'direct') {
      const workerBackend = new WebCodecsWorkerBackend({
        ...((opts as VmeEngineOptions).workerUrl ? { workerUrl: (opts as VmeEngineOptions).workerUrl } : {}),
        ...((opts as VmeEngineOptions).workerFactory ? { workerFactory: (opts as VmeEngineOptions).workerFactory } : {}),
        ...((opts as VmeEngineOptions).maxConcurrentProcessing !== undefined
          ? { maxConcurrency: (opts as VmeEngineOptions).maxConcurrentProcessing }
          : {}),
      });
      backendRegistry.register(workerBackend);
      this._backendsToDispose.push(workerBackend);
    }

    if (pref !== 'worker') {
      const directBackend = new WebCodecsDirectBackend();
      backendRegistry.register(directBackend);
      this._backendsToDispose.push(directBackend);
    }

    if ((opts as VmeEngineOptions).customBackends) {
      for (const custom of (opts as VmeEngineOptions).customBackends!) {
        backendRegistry.register(custom);
        this._backendsToDispose.push(custom);
      }
    }

    const backendSelector = new DefaultBackendSelector({
      registry: backendRegistry,
    });

    // 2. Wire core ports
    const analyzer = opts.analyzer ?? new BrowserMediaAnalyzer();
    const planner = opts.planner ?? new ProcessingPlanner();
    const processor =
      opts.processor ??
      new MediaProcessor({
        videoTranscoder: new BackendDelegatingTranscoderAdapter(backendSelector),
      });
    const validator = opts.validator ?? new MediaValidator();

    this.config = {
      analyzer,
      planner,
      processor,
      validator,
      ...(opts.eventSink ? { eventSink: opts.eventSink } : {}),
      ...(opts.defaultCapabilities ? { defaultCapabilities: opts.defaultCapabilities } : {}),
      ...(opts.defaultQualityPolicy ? { defaultQualityPolicy: opts.defaultQualityPolicy } : {}),
      ...(opts.defaultResourcePolicy ? { defaultResourcePolicy: opts.defaultResourcePolicy } : {}),
      ...(opts.defaultRetryPolicy ? { defaultRetryPolicy: opts.defaultRetryPolicy } : {}),
      ...(opts.persistence ? { persistence: opts.persistence } : {}),
      ...(opts.maxConcurrentProcessing !== undefined ? { maxConcurrentProcessing: opts.maxConcurrentProcessing } : {}),
      ...(opts.maxConcurrentUploads !== undefined ? { maxConcurrentUploads: opts.maxConcurrentUploads } : {}),
      ...(opts.maxMemoryBudgetBytes !== undefined ? { maxMemoryBudgetBytes: opts.maxMemoryBudgetBytes } : {}),
      ...(opts.progressWeightPolicy ? { progressWeightPolicy: opts.progressWeightPolicy } : {}),
      ...(opts.clock ? { clock: opts.clock } : {}),
    };

    this.orchestrator = new OperationOrchestrator(this.config);

    this._queue = new PriorityQueue({ clock: this._clock });
    this._scheduler = new Scheduler({
      queue: this._queue,
      maxConcurrentProcessing: this.config.maxConcurrentProcessing ?? 2,
      maxConcurrentUploads: this.config.maxConcurrentUploads ?? 2,
      ...(this.config.maxMemoryBudgetBytes !== undefined
        ? { maxMemoryBudgetBytes: this.config.maxMemoryBudgetBytes }
        : {}),
      clock: this._clock,
    });

    this._eventPublisher = new OperationEventPublisher();

    if (this.config.eventSink) {
      this._eventPublisher.subscribe((event) => {
        void this.config.eventSink?.emit({
          id: createEventId(`evt_sink_${this._eventSeq++}`),
          type: 'processing.progress',
          version: '1.0',
          timestamp: event.timestamp,
          sequenceNumber: event.sequenceNumber,
          operationId: event.operationId,
          payload: { event },
        });
      });
    }

    this._executionController = new ExecutionController({
      queue: this._queue,
      scheduler: this._scheduler,
      eventPublisher: this._eventPublisher,
      ...(this.config.persistence ? { persistence: this.config.persistence } : {}),
      clock: this._clock,
    });

    if (this.config.persistence) {
      this._recoveryEngine = new RecoveryEngine(this.config.persistence, {
        clock: this._clock,
      });
    }
  }

  static create<T extends typeof UniversalMediaEngine>(this: T, options?: VmeEngineOptions): InstanceType<T> {
    return new this(options) as InstanceType<T>;
  }

  static createDefaultBrowserEngine<T extends typeof UniversalMediaEngine>(
    this: T,
    overrides?: Partial<VmeEngineOptions>,
  ): InstanceType<T> {
    return new this(overrides) as InstanceType<T>;
  }

  getState(): EngineLifecycleState {
    return this._lifecycleState;
  }

  private _assertActive(): void {
    if (this._lifecycleState === 'disposing' || this._lifecycleState === 'disposed') {
      throw new VmeError({
        category: 'CONFIGURATION',
        code: 'ERR_ENGINE_DISPOSED',
        message: `Engine cannot accept requests in lifecycle state '${this._lifecycleState}'`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date(this._clock()).toISOString(),
      });
    }
  }

  // --- Input Normalization ---

  static normalizeInputSource(source: MediaInputSource): MediaSource {
    if (!source) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_MEDIA_SOURCE',
        message: 'Provided source is null or undefined',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    // Already a MediaSource
    if (typeof source === 'object' && 'sourceType' in source && ('payload' in source || 'uri' in source)) {
      return source as MediaSource;
    }

    // If source is a File (DOM)
    if (typeof File !== 'undefined' && source instanceof File) {
      return BrowserSourceAdapter.fromFile(source);
    }

    // If source is a Blob (DOM)
    if (typeof Blob !== 'undefined' && source instanceof Blob) {
      return BrowserSourceAdapter.fromBlob(source);
    }

    // If source is Uint8Array or ArrayBuffer
    if (source instanceof Uint8Array || source instanceof ArrayBuffer) {
      const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
      const inMemPayload: MediaPayload = {
        kind: 'buffer',
        sizeBytes: bytes.byteLength,
        mimeType: 'video/mp4',
        readRange: async (s: number, e: number) => bytes.subarray(s, e),
      };
      return {
        sourceType: 'custom',
        payload: inMemPayload,
        sizeBytes: bytes.byteLength,
        mimeType: 'video/mp4',
      };
    }

    // If source is already a MediaPayload or ByteReadablePayload
    if (typeof source === 'object' && 'readRange' in source && typeof source.readRange === 'function') {
      const p = source as MediaPayload;
      return {
        sourceType: p.kind === 'blob' ? 'blob' : 'custom',
        payload: p,
        ...(p.sizeBytes !== undefined ? { sizeBytes: p.sizeBytes } : {}),
        ...(p.mimeType !== undefined ? { mimeType: p.mimeType } : {}),
      };
    }

    throw new VmeError({
      category: 'SOURCE',
      code: 'ERR_INVALID_MEDIA_SOURCE',
      message: 'Unrecognized input source type provided to UniversalMediaEngine',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }

  // --- Primary Public API Operations ---

  async analyze(source: MediaInputSource, options?: AnalyzeOptions | ProcessOptions): Promise<MediaAnalysis> {
    this._assertActive();
    const mediaSource = UniversalMediaEngine.normalizeInputSource(source);
    return this.orchestrator.analyzeSource(mediaSource, options);
  }

  async plan(source: MediaInputSource | MediaAnalysis, options?: PlanOptions | ProcessOptions): Promise<ProcessingPlan> {
    this._assertActive();
    let analysis: MediaAnalysis;
    if ('mediaType' in source && 'container' in source) {
      analysis = source as MediaAnalysis;
    } else {
      analysis = await this.analyze(source as MediaInputSource, options);
    }

    const context = createOperationContext({
      operationId: createMediaOperationId(`plan_${Date.now()}`),
      assetId: createMediaAssetId(`asset_${Date.now()}`),
      ...(options?.signal ? { signal: options.signal } : {}),
    });

    return this.config.planner.createPlan(
      {
        analysis,
        capabilities: this.config.defaultCapabilities ?? {
          hasWebCodecs: true,
          hasWebWorkers: true,
          hasOffscreenCanvas: true,
          hasWasm: true,
          hardwareAcceleration: 'full',
          supportedEncoders: ['avc1.42E01E', 'avc1.4D401F'],
          supportedDecoders: ['avc1.42E01E', 'avc1.4D401F'],
        },
        qualityPolicy: options?.qualityPolicy ?? this.config.defaultQualityPolicy ?? {
          qualityTarget: 'balanced',
          requireAudio: false,
          requireFrameIntegrity: true,
          requireTimestampIntegrity: true,
          requireAvSync: false,
        },
        resourcePolicy: options?.resourcePolicy ?? this.config.defaultResourcePolicy ?? {
          maxWorkers: 2,
          maxConcurrency: 2,
          cpuPreference: 'balanced',
          processingTimePreference: 'balanced',
          batteryPreference: 'preserve',
          thermalPreference: 'cool',
          networkPreference: 'any',
        },
        retryPolicy: options?.retryPolicy ?? this.config.defaultRetryPolicy ?? {
          maxAttempts: 3,
          backoffMs: 1000,
          backoffFactor: 2,
          maxBackoffMs: 5000,
          retryableErrorCategories: [],
          enableResume: true,
          enableFallback: true,
          enableReplanning: true,
        },
      },
      context,
    );
  }

  async process(
    source: MediaInputSource,
    options?: ProcessOptions,
  ): Promise<EngineProcessingResult & OperationOrchestrationResult> {
    this._assertActive();
    const mediaSource = UniversalMediaEngine.normalizeInputSource(source);

    const orchResult = await this.orchestrator.executeOperation(mediaSource, options);

    const produced = orchResult.processingResult.producedArtifacts?.[0];
    const artifact: MediaArtifact = produced ?? {
      id: createMediaArtifactId(`art_${Date.now()}`),
      role: 'processed',
      mimeType: orchResult.processingResult.actualFormat ? `video/${orchResult.processingResult.actualFormat}` : 'video/mp4',
      sizeBytes: 0,
      provenance: {
        assetId: orchResult.asset.id,
        createdAt: new Date().toISOString(),
        version: 1,
      },
    };

    const outPayload: OutputPayload = artifact.payload ?? {
      kind: 'blob',
      sizeBytes: artifact.sizeBytes,
      mimeType: artifact.mimeType,
      readRange: async (s: number, e: number) => new Uint8Array(Math.max(0, e - s)),
    };

    const mime = artifact.mimeType || 'video/mp4';
    const size = artifact.sizeBytes;
    const dur =
      orchResult.validationResult?.metrics?.videoDurationSeconds ??
      (orchResult.validationResult as any)?.metrics?.durationSeconds ??
      (orchResult.validationResult as any)?.metadata?.durationSeconds ??
      orchResult.analysis?.durationSeconds ??
      0;

    const engineResult: EngineProcessingResult & OperationOrchestrationResult = {
      operationId: orchResult.operation.id,
      assetId: orchResult.asset.id,
      artifact,
      payload: outPayload,
      mimeType: mime,
      sizeBytes: size,
      durationSeconds: dur,
      isCertified: orchResult.validationResult?.status === 'VALID' || (orchResult.validationResult as any)?.isCertified === true || orchResult.operation.completedAt !== undefined,
      metrics: orchResult.validationResult?.metrics,
      toBlob: async () => {
        if ('blob' in outPayload && (outPayload as unknown as { blob: unknown }).blob instanceof Blob) {
          return (outPayload as unknown as { blob: Blob }).blob;
        }
        const buf = await outPayload.readRange(0, size);
        return new Blob([buf as BlobPart], { type: mime });
      },
      toArrayBuffer: async () => {
        const buf = await outPayload.readRange(0, size);
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
      },
      operation: orchResult.operation,
      asset: orchResult.asset,
      analysis: orchResult.analysis,
      plan: orchResult.plan,
      processingResult: orchResult.processingResult,
      validationResult: orchResult.validationResult,
    };

    return engineResult;
  }

  /**
   * High-performance batch processing for multiple videos (e.g. 2 to 10+ WhatsApp-style parallel status uploads).
   * Automatically pipelines multiple videos concurrently across the worker pool while tracking individual and overall batch progress.
   */
  async processBatch(
    sources: MediaInputSource[],
    options?: BatchProcessOptions,
  ): Promise<Array<EngineProcessingResult & OperationOrchestrationResult>> {
    this._assertActive();

    if (!Array.isArray(sources) || sources.length === 0) {
      return [];
    }

    const totalCount = sources.length;
    let completedCount = 0;
    const progressPerItem = new Array<number>(totalCount).fill(0);

    const emitBatchProgress = () => {
      if (options?.onBatchProgress) {
        const sumProgress = progressPerItem.reduce((acc, val) => acc + val, 0);
        const overallRatio = totalCount > 0 ? sumProgress / totalCount : 1;
        options.onBatchProgress(completedCount, totalCount, overallRatio);
      }
    };

    // Emit initial batch progress (0%)
    emitBatchProgress();

    // Launch all items concurrently through the pool
    const tasks = sources.map(async (src, index) => {
      const itemOptions: ProcessOptions = {
        ...options,
        onProgress: (prog) => {
          const ratio = prog.percentage !== undefined ? prog.percentage / 100 : (prog as any).progressRatio ?? 0;
          progressPerItem[index] = ratio;
          if (options?.onItemProgress) {
            options.onItemProgress(index, prog);
          }
          emitBatchProgress();
        },
      };

      const result = await this.process(src, itemOptions);
      completedCount++;
      progressPerItem[index] = 1.0;
      emitBatchProgress();
      return result;
    });

    return Promise.all(tasks);
  }

  async validate(
    processingResultOrOutput: ProcessingResult | OutputPayload | MediaArtifact,
    options?: ValidateOptions | ProcessOptions,
  ): Promise<ValidationResult> {
    this._assertActive();
    let procResult: ProcessingResult;

    if ('producedArtifacts' in processingResultOrOutput && 'actualFormat' in processingResultOrOutput) {
      procResult = processingResultOrOutput as ProcessingResult;
    } else if ('role' in processingResultOrOutput && 'id' in processingResultOrOutput) {
      const art = processingResultOrOutput as MediaArtifact;
      procResult = {
        operationId: art.provenance.producingOperationId ?? createMediaOperationId(`op_val_${Date.now()}`),
        planId: art.provenance.processingPlanId ?? createProcessingPlanId('plan_val'),
        producedArtifacts: [art],
        actualFormat: 'mp4',
        processingMetrics: { executionTimeMs: 1 },
        warnings: [],
      };
    } else {
      const payload = processingResultOrOutput as OutputPayload;
      const art: MediaArtifact = {
        id: createMediaArtifactId(`art_val_${Date.now()}`),
        role: 'processed',
        mimeType: payload.mimeType,
        sizeBytes: payload.sizeBytes,
        payload,
        provenance: {
          assetId: createMediaAssetId('asset_val'),
          createdAt: new Date().toISOString(),
          version: 1,
        },
      };
      procResult = {
        operationId: createMediaOperationId(`op_val_${Date.now()}`),
        planId: createProcessingPlanId('plan_val'),
        producedArtifacts: [art],
        actualFormat: 'mp4',
        processingMetrics: { executionTimeMs: 1 },
        warnings: [],
      };
    }

    return this.orchestrator.validateResult(procResult, options);
  }

  async createThumbnail(source: MediaInputSource, options?: ThumbnailOptions): Promise<OutputPayload> {
    this._assertActive();
    const mediaSource = UniversalMediaEngine.normalizeInputSource(source);

    if (mediaSource.mimeType?.startsWith('image/')) {
      return mediaSource.payload as OutputPayload;
    }

    const targetFormat = options?.format ?? 'image/jpeg';
    const targetWidth = options?.width ?? 320;
    const targetHeight = options?.height ?? 180;

    const thumbnailPlan: ProcessingPlan = {
      id: createProcessingPlanId(`plan_thumb_${Date.now()}`),
      assetId: createMediaAssetId('asset_thumb'),
      planVersion: '1.0.0',
      strategy: 'extract_thumbnail',
      targetOutputs: [
        {
          role: 'thumbnail',
          format: targetFormat.includes('png') ? 'png' : targetFormat.includes('webp') ? 'webp' : 'jpeg',
          resolution: { width: targetWidth, height: targetHeight },
        },
      ],
      qualityPolicy: {
        qualityTarget: 'balanced',
        requireAudio: false,
        requireFrameIntegrity: true,
        requireTimestampIntegrity: true,
        requireAvSync: false,
      },
      resourcePolicy: {
        maxWorkers: 1,
        maxConcurrency: 1,
        cpuPreference: 'balanced',
        processingTimePreference: 'balanced',
        batteryPreference: 'preserve',
        thermalPreference: 'cool',
        networkPreference: 'any',
      },
      retryPolicy: {
        maxAttempts: 1,
        backoffMs: 1000,
        backoffFactor: 2,
        maxBackoffMs: 5000,
        retryableErrorCategories: [],
        enableResume: true,
        enableFallback: true,
        enableReplanning: true,
      },
      capabilitiesUsed: {},
      isImmutable: true,
    };

    const ctx = createOperationContext({
      operationId: createMediaOperationId(`op_thumb_${Date.now()}`),
      assetId: thumbnailPlan.assetId,
      ...(mediaSource.payload ? { sourcePayload: mediaSource.payload } : {}),
      ...(options?.signal ? { signal: options.signal } : {}),
    });

    const res = await this.config.processor.process(thumbnailPlan, ctx);
    const art = res.producedArtifacts?.[0];
    return (art?.payload ?? {
      kind: 'blob',
      sizeBytes: art?.sizeBytes ?? 0,
      mimeType: art?.mimeType ?? 'image/jpeg',
      readRange: async (s: number, e: number) => new Uint8Array(Math.max(0, e - s)),
    }) as OutputPayload;
  }

  async upload(
    artifact: MediaArtifact,
    storageAdapter?: MediaStorageAdapter,
    options?: UploadOptions,
  ): Promise<UploadResult> {
    this._assertActive();
    const adapter = storageAdapter ?? options?.storageAdapter ?? this.options.defaultStorageAdapter;

    if (!adapter) {
      throw new VmeError({
        category: 'STORAGE',
        code: 'ERR_STORAGE_ADAPTER_NOT_CONFIGURED',
        message: 'No storage adapter configured or provided for upload operation',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const payload: OutputPayload = artifact.payload ?? {
      kind: 'blob',
      sizeBytes: artifact.sizeBytes,
      mimeType: artifact.mimeType,
      readRange: async (s: number, e: number) => new Uint8Array(Math.max(0, e - s)),
    };

    const metadata = options?.metadata ?? {
      filename: `vme_upload_${Date.now()}.${artifact.mimeType?.includes('png') ? 'png' : 'mp4'}`,
      mimeType: artifact.mimeType || 'video/mp4',
      sizeBytes: artifact.sizeBytes,
    };

    return adapter.upload(payload, metadata, options?.signal);
  }

  // --- Orchestrated Async Execution APIs (VME-1D.7) ---

  async submit(request: SubmitOperationRequest): Promise<OperationHandle> {
    this._assertActive();

    const operationId = request.operationId ?? createMediaOperationId(`op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

    if (this._stateMachines.has(operationId) || this._queue.contains(operationId)) {
      throw new VmeError({
        category: 'QUEUE',
        code: 'ERR_DUPLICATE_OPERATION',
        message: `Operation '${operationId}' already exists in engine`,
        operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date(this._clock()).toISOString(),
      });
    }

    const sm = new OperationStateMachine({
      operationId,
      initialState: 'queued',
    });

    const calc = new ProgressCalculator({
      operationId,
      policy: this.config.progressWeightPolicy ?? VIDEO_TRANSCODE_PROGRESS_POLICY,
      initialState: 'queued',
      clock: this._clock,
    });

    const nowIso = new Date(this._clock()).toISOString();
    const declaredPriority = request.priority ?? 'NORMAL';

    const queueEntry: QueueEntry = {
      operationId,
      assetId: request.assetId,
      declaredPriority,
      queuedAt: nowIso,
      isEligible: true,
      ...(request.metadata ? { metadata: request.metadata } : {}),
    };

    this._stateMachines.set(operationId, sm);
    this._progressCalculators.set(operationId, calc);
    this._sources.set(operationId, request.source);
    this._options.set(operationId, request.options);
    this._metadata.set(operationId, request.metadata);

    this._executionController.registerStateMachine(sm);
    this._executionController.registerProgressCalculator(calc, operationId);
    this._queue.enqueue(queueEntry);

    if (this.config.persistence) {
      const sourceRef: SourceReferenceMetadata = request.sourceReference ?? {
        referenceType: request.source.sourceType === 'url' ? 'durable_storage' : 'ephemeral_browser_file',
        identifier: request.source.uri ?? request.source.filename ?? String(request.assetId),
      };

      const record: PersistedOperationRecord = {
        operationId,
        assetId: request.assetId,
        state: 'queued',
        declaredPriority,
        queuedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
        overallProgress: 0.0,
        attempt: 1,
        sourceReference: sourceRef,
        sourceRecoveryStatus: sourceRef.referenceType === 'ephemeral_browser_file' ? 'RECOVERY_BLOCKED' : 'RECOVERABLE',
        ...(request.metadata ? { metadata: request.metadata } : {}),
      };

      await this.config.persistence.saveOperation(record);
    }

    this._eventPublisher.publish({
      eventId: createEventId(`evt_${this._eventSeq++}`),
      operationId,
      type: 'queued',
      timestamp: nowIso,
      sequenceNumber: this._eventSeq,
      overallProgress: 0.0,
    });

    this._triggerScheduler();

    return {
      operationId,
      assetId: request.assetId,
    };
  }

  async getStatus(operationId: MediaOperationId): Promise<OperationStatusSnapshot | undefined> {
    const sm = this._stateMachines.get(operationId);
    const calc = this._progressCalculators.get(operationId);

    if (sm && calc) {
      const snapshot = calc.getSnapshot();
      const entry = this._queue.get(operationId);
      const queueEntry = entry ?? (await this.config.persistence?.getOperation(operationId));

      const isTerminal = TERMINAL_OPERATION_STATES.has(sm.state as 'completed' | 'cancelled');
      const isPaused = sm.state === 'paused';

      return {
        operationId,
        assetId: queueEntry?.assetId ?? ('' as unknown as import('./id.js').MediaAssetId),
        state: sm.state,
        currentStage: snapshot.stage,
        overallProgress: snapshot.overallProgress,
        stageProgress: snapshot.stageProgress,
        attempt: snapshot.attempt,
        declaredPriority: queueEntry?.declaredPriority ?? 'NORMAL',
        queuedAt: queueEntry?.queuedAt ?? new Date(this._clock()).toISOString(),
        updatedAt: snapshot.timestamp,
        canPause: !isTerminal && !isPaused,
        canResume: isPaused,
        canCancel: !isTerminal,
      };
    }

    if (this.config.persistence) {
      const persisted = await this.config.persistence.getOperation(operationId);
      if (persisted) {
        const isTerminal = TERMINAL_OPERATION_STATES.has(persisted.state as 'completed' | 'cancelled');
        const isPaused = persisted.state === 'paused';

        return {
          operationId: persisted.operationId,
          assetId: persisted.assetId,
          state: persisted.state,
          currentStage: persisted.currentStage,
          overallProgress: persisted.overallProgress,
          stageProgress: persisted.stageProgress,
          attempt: persisted.attempt,
          declaredPriority: persisted.declaredPriority,
          queuedAt: persisted.queuedAt,
          updatedAt: persisted.updatedAt,
          canPause: !isTerminal && !isPaused,
          canResume: isPaused,
          canCancel: !isTerminal,
          error: persisted.lastError,
        };
      }
    }

    return undefined;
  }

  getProgress(operationId: MediaOperationId): ProgressSnapshot | undefined {
    return this._progressCalculators.get(operationId)?.getSnapshot();
  }

  async pause(operationId: MediaOperationId, reason?: string): Promise<PauseResult> {
    const res = await this._executionController.pause(operationId, reason);
    this._triggerScheduler();
    return res;
  }

  async resume(operationId: MediaOperationId): Promise<ResumeResult> {
    const res = await this._executionController.resume(operationId);
    this._triggerScheduler();
    return res;
  }

  async cancel(operationId: MediaOperationId | string, reason?: string): Promise<CancelResult> {
    const opId = typeof operationId === 'string' ? (operationId as unknown as MediaOperationId) : operationId;
    const res = await this._executionController.cancel(opId, reason);
    this._triggerScheduler();
    return res;
  }

  async reattachSource(
    operationId: MediaOperationId,
    sourceRefOrSource: SourceReferenceMetadata | MediaSource,
    maybeSource?: MediaSource,
  ): Promise<boolean> {
    this._assertActive();
    const source = maybeSource ?? (sourceRefOrSource as MediaSource);
    const sourceRef = maybeSource ? (sourceRefOrSource as SourceReferenceMetadata) : undefined;

    this._sources.set(operationId, source);

    if (this.config.persistence) {
      const existing = await this.config.persistence.getOperation(operationId);
      if (existing) {
        await this.config.persistence.updateOperation({
          ...existing,
          ...(sourceRef ? { sourceReference: sourceRef } : {}),
          sourceRecoveryStatus: 'RECOVERABLE',
          updatedAt: new Date(this._clock()).toISOString(),
        });
      }
    }

    return true;
  }

  subscribe(
    listener: OperationEventListener,
    filter?: EventFilter,
  ): () => void {
    return this._eventPublisher.subscribe(listener, filter);
  }

  async getResult(operationId: MediaOperationId): Promise<OperationOrchestrationResult | undefined> {
    return this._results.get(operationId);
  }

  async recover(): Promise<RecoveryScanResult> {
    this._assertActive();

    if (!this._recoveryEngine || !this.config.persistence) {
      throw new VmeError({
        category: 'CONFIGURATION',
        code: 'ERR_PERSISTENCE_NOT_CONFIGURED',
        message: 'Cannot run recovery scan without configured persistence adapter',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date(this._clock()).toISOString(),
      });
    }

    this._lifecycleState = 'recovering';
    const scanResult = await this._recoveryEngine.scan();

    const reconstructed = this._recoveryEngine.reconstructQueueEntries(scanResult);
    for (const entry of reconstructed) {
      if (!this._stateMachines.has(entry.operationId)) {
        const sm = new OperationStateMachine({
          operationId: entry.operationId,
          initialState: 'queued',
        });
        const calc = new ProgressCalculator({
          operationId: entry.operationId,
          policy: this.config.progressWeightPolicy ?? VIDEO_TRANSCODE_PROGRESS_POLICY,
          initialState: 'queued',
          clock: this._clock,
        });

        this._stateMachines.set(entry.operationId, sm);
        this._progressCalculators.set(entry.operationId, calc);

        this._executionController.registerStateMachine(sm);
        this._executionController.registerProgressCalculator(calc, entry.operationId);
        this._queue.enqueue(entry);
      }
    }

    this._lifecycleState = 'ready';
    this._triggerScheduler();

    return scanResult;
  }

  private _triggerScheduler(): void {
    if (this._isScheduling || this._lifecycleState !== 'ready') {
      return;
    }

    this._isScheduling = true;

    try {
      while (true) {
        const decisions = this._scheduler.schedule();
        if (decisions.length === 0) {
          break;
        }

        for (const dec of decisions) {
          const source = this._sources.get(dec.operationId);
          const options = this._options.get(dec.operationId);

          if (!source) {
            this._scheduler.release(dec.operationId);
            continue;
          }

          void this._executeScheduledOperation(dec.operationId, source, options);
        }
      }
    } finally {
      this._isScheduling = false;
    }
  }

  private async _executeScheduledOperation(
    operationId: MediaOperationId,
    source: MediaSource,
    options?: ProcessOptions,
  ): Promise<void> {
    const sm = this._stateMachines.get(operationId);
    const calc = this._progressCalculators.get(operationId);

    if (!sm) {
      this._scheduler.release(operationId);
      return;
    }

    try {
      if (sm.canTransitionTo('analyzing')) {
        sm.transition('analyzing');
      }
      this._publishStateEvent(operationId, 'stageStarted', 0.05);

      const result = await this.orchestrator.executeOperation(source, {
        ...options,
      });

      this._results.set(operationId, result);

      if (result.validationResult?.status === 'VALID' || result.operation.completedAt !== undefined) {
        if (sm.canTransitionTo('planned')) sm.transition('planned');
        if (sm.canTransitionTo('processing')) sm.transition('processing');
        if (sm.canTransitionTo('validating')) sm.transition('validating');
        if (sm.canTransitionTo('completed')) sm.transition('completed');
        calc?.complete();
        this._publishStateEvent(operationId, 'completed', 1.0);
      } else {
        if (sm.canTransitionTo('failed')) {
          sm.transition('failed');
        }
        this._publishStateEvent(operationId, 'failed', calc?.getSnapshot().overallProgress ?? 0);
      }

      if (this.config.persistence) {
        const existing = await this.config.persistence.getOperation(operationId);
        if (existing) {
          await this.config.persistence.updateOperation({
            ...existing,
            state: sm.state,
            overallProgress: calc?.getSnapshot().overallProgress ?? 1.0,
            updatedAt: new Date(this._clock()).toISOString(),
          });
        }
      }
    } catch (err) {
      if (sm.canTransitionTo('failed')) {
        sm.transition('failed');
        this._publishStateEvent(operationId, 'failed', calc?.getSnapshot().overallProgress ?? 0, err instanceof VmeError ? err : undefined);
      }
    } finally {
      this._scheduler.release(operationId);
      this._triggerScheduler();
    }
  }

  private _publishStateEvent(
    operationId: MediaOperationId,
    type: import('./execution/events/lifecycle-events.js').OperationLifecycleEventType,
    overallProgress: number,
    error?: VmeError,
  ): void {
    this._eventPublisher.publish({
      eventId: createEventId(`evt_${this._eventSeq++}`),
      operationId,
      type,
      timestamp: new Date(this._clock()).toISOString(),
      sequenceNumber: this._eventSeq,
      overallProgress,
      ...(error ? { error } : {}),
    });
  }

  createPlaybackController(
    source?: unknown,
    options?: PlaybackControllerOptions,
  ): PlaybackController {
    const adapter =
      options?.adapter ??
      (typeof document !== 'undefined' ? new BrowserPlaybackAdapter() : undefined);
    const controller = new PlaybackController(
      adapter ? { ...options, adapter } : options,
    );
    if (source) {
      controller.load(source).catch((err: unknown) => {
        console.error('Initial playback load failed in createPlaybackController:', err);
      });
    }
    return controller;
  }

  async dispose(): Promise<void> {
    if (this._lifecycleState === 'disposing' || this._lifecycleState === 'disposed') {
      return;
    }

    this._lifecycleState = 'disposing';

    for (const backend of this._backendsToDispose) {
      try {
        if (backend.dispose) {
          await backend.dispose();
        }
      } catch {
        // Ignore backend dispose errors
      }
    }
    this._backendsToDispose.length = 0;

    this._lifecycleState = 'disposed';
  }
}

// 100% Backward-compatible MediaEngine alias
export class MediaEngine extends UniversalMediaEngine {}
