/**
 * Universal Media Engine (VME) - MediaAnalysis Contract
 * Observed media properties and technical facts. Pure observations without processing decisions.
 */
type MediaType = 'video' | 'audio' | 'image';
type FramePacingMode = 'cfr' | 'vfr' | 'unknown';
interface AudioStreamProperties {
    readonly codec?: string;
    readonly channels?: number;
    readonly sampleRateHz?: number;
    readonly bitrateBps?: number;
    readonly durationSeconds?: number;
}
interface HdrInfo {
    readonly colorSpace?: string;
    readonly transferFunction?: string;
    readonly colorMatrix?: string;
    readonly bitDepth?: number;
}
interface MediaAnalysis {
    readonly mediaType: MediaType;
    readonly mimeType: string;
    readonly sizeBytes: number;
    readonly durationSeconds?: number;
    readonly resolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly frameRate?: number;
    readonly framePacing?: FramePacingMode;
    readonly codec?: string;
    readonly container?: string;
    readonly bitrateBps?: number;
    readonly audioStreams?: readonly AudioStreamProperties[];
    readonly orientationDegrees?: number;
    readonly hdrInfo?: HdrInfo;
    readonly analyzedAt: string;
}

/**
 * Universal Media Engine (VME) - Branded ID System
 * Strongly typed, serializable, provider-independent nominal identifiers.
 */
declare const brandSymbol: unique symbol;
type Branded<T, B extends string> = T & {
    readonly [brandSymbol]: B;
};
type MediaAssetId = Branded<string, 'MediaAssetId'>;
type MediaArtifactId = Branded<string, 'MediaArtifactId'>;
type MediaOperationId = Branded<string, 'MediaOperationId'>;
type ProcessingPlanId = Branded<string, 'ProcessingPlanId'>;
type UploadJobId = Branded<string, 'UploadJobId'>;
type QueueJobId = Branded<string, 'QueueJobId'>;
type StorageReferenceId = Branded<string, 'StorageReferenceId'>;
type RepresentationSetId = Branded<string, 'RepresentationSetId'>;
type RepresentationId = Branded<string, 'RepresentationId'>;
type EventId = Branded<string, 'EventId'>;
declare function createMediaAssetId(id: string): MediaAssetId;
declare function createMediaArtifactId(id: string): MediaArtifactId;
declare function createMediaOperationId(id: string): MediaOperationId;
declare function createProcessingPlanId(id: string): ProcessingPlanId;
declare function createUploadJobId(id: string): UploadJobId;
declare function createQueueJobId(id: string): QueueJobId;
declare function createStorageReferenceId(id: string): StorageReferenceId;
declare function createRepresentationSetId(id: string): RepresentationSetId;
declare function createRepresentationId(id: string): RepresentationId;
declare function createEventId(id: string): EventId;

/**
 * Universal Media Engine (VME) - MediaSource Contract
 * Framework-independent descriptor for source media inputs.
 */
type MediaSourceType = 'browser_file' | 'blob' | 'url' | 'storage_object' | 'camera_capture' | 'stream' | 'custom';
interface ByteReadablePayload {
    readRange(start: number, end: number): Promise<Uint8Array>;
}
type MediaPayloadKind = 'blob' | 'stream' | 'buffer' | 'custom';
interface MediaPayload extends ByteReadablePayload {
    readonly kind: MediaPayloadKind;
    readonly sizeBytes?: number;
    readonly mimeType?: string;
}
type OutputPayloadKind = 'blob' | 'stream' | 'buffer' | 'file_handle' | 'custom';
interface OutputPayload extends ByteReadablePayload {
    readonly kind: OutputPayloadKind;
    readonly sizeBytes: number;
    readonly mimeType: string;
    getStream?(): ReadableStream<Uint8Array>;
    dispose?(): Promise<void> | void;
}
interface MediaSource {
    readonly sourceType: MediaSourceType;
    readonly uri?: string;
    readonly mimeType?: string;
    readonly sizeBytes?: number;
    readonly filename?: string;
    readonly metadata?: Readonly<Record<string, unknown>>;
    readonly payload?: MediaPayload;
}

/**
 * Universal Media Engine (VME) - MediaArtifact Contract
 * Physical or derived media product with complete provenance tracking.
 */

type ArtifactRole = 'original' | 'processed' | 'thumbnail' | 'poster' | 'audio' | 'video' | 'rendition' | 'preview' | 'waveform' | 'subtitle' | 'ai_derived' | 'hdr' | '360';
interface ArtifactProvenance {
    readonly assetId: MediaAssetId;
    readonly parentArtifactIds?: readonly MediaArtifactId[];
    readonly producingOperationId?: MediaOperationId;
    readonly processingPlanId?: ProcessingPlanId;
    readonly createdAt: string;
    readonly version: number;
}
interface MediaArtifact {
    readonly id: MediaArtifactId;
    readonly role: ArtifactRole;
    readonly mimeType: string;
    readonly sizeBytes: number;
    readonly provenance: ArtifactProvenance;
    readonly payload?: OutputPayload;
    readonly storageReferenceId?: StorageReferenceId;
    readonly metadata?: Readonly<Record<string, unknown>>;
}

/**
 * Universal Media Engine (VME) - CapabilityProfile Contract
 * Execution environment capability inspection facts.
 */
type HardwareAccelerationSupport = 'full' | 'partial' | 'none' | 'unknown';
type NetworkType = 'wifi' | 'cellular' | 'ethernet' | 'unknown';
interface CapabilityProfile {
    readonly hasWebCodecs: boolean;
    readonly hasWebWorkers: boolean;
    readonly hasOffscreenCanvas: boolean;
    readonly hasWasm: boolean;
    readonly hardwareAcceleration: HardwareAccelerationSupport;
    readonly supportedEncoders: readonly string[];
    readonly supportedDecoders: readonly string[];
    readonly memoryBudgetMb?: number;
    readonly cpuCores?: number;
    readonly networkType?: NetworkType;
    readonly batteryLevel?: number;
    readonly isThermalThrottled?: boolean;
}

/**
 * Universal Media Engine (VME) - Error Model
 * Structured, provider-agnostic domain error representation.
 */

type VmeErrorCategory = 'SOURCE' | 'ANALYSIS' | 'CAPABILITY' | 'PLANNING' | 'PROCESSING' | 'ENCODING' | 'VALIDATION' | 'PLAYBACK' | 'NETWORK' | 'THUMBNAIL' | 'STORAGE' | 'UPLOAD' | 'QUEUE' | 'RESOURCE' | 'CANCELLATION' | 'CONFIGURATION' | 'INTERNAL';
interface VmeErrorDetails {
    readonly category: VmeErrorCategory;
    readonly code: string;
    readonly message: string;
    readonly operationId?: MediaOperationId;
    readonly isRetryable: boolean;
    readonly hasFallback: boolean;
    readonly cause?: string;
    readonly context?: Readonly<Record<string, unknown>>;
    readonly timestamp: string;
}
declare class VmeError extends Error implements VmeErrorDetails {
    readonly category: VmeErrorCategory;
    readonly code: string;
    readonly operationId?: MediaOperationId;
    readonly isRetryable: boolean;
    readonly hasFallback: boolean;
    readonly cause?: string;
    readonly context?: Readonly<Record<string, unknown>>;
    readonly timestamp: string;
    constructor(details: VmeErrorDetails);
    toJSON(): VmeErrorDetails;
}

/**
 * Universal Media Engine (VME) - Policies (QualityPolicy, ResourcePolicy, RetryPolicy)
 * Application-independent execution rules and limits.
 */

type QualityTargetPreset = 'maximum' | 'balanced' | 'fast' | 'custom';
interface QualityPolicy {
    readonly qualityTarget: QualityTargetPreset;
    readonly targetResolution?: {
        readonly maxWidth?: number;
        readonly maxHeight?: number;
    };
    readonly targetBitrateRange?: {
        readonly minBps?: number;
        readonly maxBps?: number;
        readonly targetBps?: number;
    };
    readonly maxSizeBytes?: number;
    readonly requireAudio: boolean;
    readonly requireFrameIntegrity: boolean;
    readonly requireTimestampIntegrity: boolean;
    readonly requireAvSync: boolean;
    readonly allowedFormats?: readonly string[];
}
type CpuPreference = 'performance' | 'efficiency' | 'balanced';
type ProcessingTimePreference = 'speed' | 'quality' | 'balanced';
type BatteryPreference = 'preserve' | 'ignore';
type ThermalPreference = 'cool' | 'ignore';
type NetworkPreference = 'wifi_only' | 'unmetered_only' | 'any';
interface ResourcePolicy {
    readonly maxWorkers: number;
    readonly maxConcurrency: number;
    readonly memoryBudgetMb?: number;
    readonly cpuPreference: CpuPreference;
    readonly processingTimePreference: ProcessingTimePreference;
    readonly batteryPreference: BatteryPreference;
    readonly thermalPreference: ThermalPreference;
    readonly networkPreference: NetworkPreference;
}
interface RetryPolicy {
    readonly maxAttempts: number;
    readonly backoffMs: number;
    readonly backoffFactor: number;
    readonly maxBackoffMs: number;
    readonly retryableErrorCategories: readonly VmeErrorCategory[];
    readonly enableResume: boolean;
    readonly enableFallback: boolean;
    readonly enableReplanning: boolean;
}

/**
 * Universal Media Engine (VME) - ProcessingPlan Contract
 * Declarative intent for media processing pipeline execution.
 * Immutable after execution begins.
 */

interface TargetOutputSpec {
    readonly role: ArtifactRole;
    readonly format: string;
    readonly resolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly bitrateBps?: number;
}
interface ProcessingPlan {
    readonly id: ProcessingPlanId;
    readonly assetId: MediaAssetId;
    readonly planVersion: string;
    readonly targetOutputs: readonly TargetOutputSpec[];
    readonly strategy: string;
    readonly qualityPolicy: QualityPolicy;
    readonly resourcePolicy: ResourcePolicy;
    readonly retryPolicy: RetryPolicy;
    readonly capabilitiesUsed: Partial<CapabilityProfile>;
    readonly fallbackStrategy?: string;
    readonly decisionMetadata?: Readonly<Record<string, unknown>>;
    readonly isImmutable: true;
}

/**
 * Universal Media Engine (VME) - MediaRuntime SPI
 * Platform-independent runtime environment abstraction for capability discovery,
 * high-resolution timing, and platform concurrency primitives.
 */
type RuntimePlatform = 'browser-window' | 'browser-dedicated-worker' | 'browser-shared-worker' | 'node' | 'react-native' | 'android-native' | 'ios-native' | 'electron-renderer' | 'electron-main' | 'unknown';
interface RuntimeSystemMetrics {
    readonly platform: RuntimePlatform;
    readonly logicalCores: number;
    readonly totalMemoryBytes?: number;
    readonly availableMemoryBytes?: number;
    readonly hasSharedArrayBuffer: boolean;
    readonly hasOffscreenCanvas: boolean;
    readonly hasWebCodecs: boolean;
    readonly isHardwareAccelerated?: boolean;
}
interface RuntimeTimerHandle {
    dispose(): void;
}
interface RuntimeWorkerChannel<TIn = unknown, TOut = unknown> {
    postMessage(message: TIn, transfer?: unknown[]): void;
    onMessage(handler: (message: TOut) => void): void;
    onError(handler: (error: Error) => void): void;
    terminate(): Promise<void>;
}
interface MediaRuntime {
    readonly platform: RuntimePlatform;
    getSystemMetrics(): Promise<RuntimeSystemMetrics>;
    getHighResolutionTime(): number;
    createTimer(callback: () => void, ms: number): RuntimeTimerHandle;
    supportsWorkers(): boolean;
    spawnWorker?<TMessage, TResponse>(workerPathOrBlobUrl: string): RuntimeWorkerChannel<TMessage, TResponse>;
}

/**
 * Universal Media Engine (VME) - Event Model
 * Typed, versioned, serializable lifecycle and progress event contracts.
 */

type VmeEventType = 'asset.created' | 'analysis.started' | 'analysis.completed' | 'plan.created' | 'processing.started' | 'processing.progress' | 'processing.completed' | 'processing.failed' | 'validation.completed' | 'upload.queued' | 'upload.progress' | 'upload.completed' | 'upload.failed' | 'queue.job.dispatched' | 'queue.job.completed' | 'queue.job.failed';
interface VmeEvent {
    readonly id: EventId;
    readonly type: VmeEventType;
    readonly version: string;
    readonly timestamp: string;
    readonly sequenceNumber: number;
    readonly assetId?: MediaAssetId;
    readonly operationId?: MediaOperationId;
    readonly jobId?: UploadJobId | QueueJobId;
    readonly payload: Readonly<Record<string, unknown>>;
}

/**
 * Universal Media Engine (VME) - Event Sink Port
 * Dependency inversion port interface for receiving lifecycle events.
 */

interface VmeEventSink {
    emit(event: VmeEvent): Promise<void> | void;
}

/**
 * Universal Media Engine (VME) - OperationContext
 * Execution context carrying orchestration parameters and platform-independent cancellation signals.
 */

interface OperationContextOptions {
    readonly operationId: MediaOperationId;
    readonly assetId: MediaAssetId;
    readonly signal?: AbortSignal;
    readonly capabilities?: CapabilityProfile;
    readonly qualityPolicy?: QualityPolicy;
    readonly resourcePolicy?: ResourcePolicy;
    readonly retryPolicy?: RetryPolicy;
    readonly eventSink?: VmeEventSink;
    readonly metadata?: Readonly<Record<string, unknown>>;
    readonly sourcePayload?: MediaPayload;
}
interface OperationContext {
    readonly operationId: MediaOperationId;
    readonly assetId: MediaAssetId;
    readonly signal?: AbortSignal;
    readonly capabilities?: CapabilityProfile;
    readonly qualityPolicy?: QualityPolicy;
    readonly resourcePolicy?: ResourcePolicy;
    readonly retryPolicy?: RetryPolicy;
    readonly eventSink?: VmeEventSink;
    readonly metadata?: Readonly<Record<string, unknown>>;
    readonly sourcePayload?: MediaPayload;
    readonly isCancelled: boolean;
    throwIfCancelled(): void;
}
declare function createOperationContext(options: OperationContextOptions): OperationContext;

/**
 * Universal Media Engine (VME) - Forensic Frame Accounting & Transformation Invariants
 * Stage-by-stage frame & audio unit accounting, loss/duplication/reordering detection,
 * and transformation-aware reconciliation.
 */
type TransformationCategory = 'NO_OP_TRANSCODE' | 'SPATIAL_RESCALE' | 'TRIM' | 'FRAME_RATE_CONVERSION' | 'CUSTOM_TRANSFORMATION';
interface VideoStageAccounting {
    readonly sourceSamples: number;
    readonly decodedFrames: number;
    readonly queuedFrames: number;
    readonly dequeuedFrames: number;
    readonly processedFrames: number;
    readonly encodedSamples: number;
    readonly muxedSamples: number;
    readonly unexplainedLoss: number;
    readonly unexplainedDuplication: number;
    readonly unexplainedReordering: number;
}
interface AudioStageAccounting {
    readonly sourceSamples: number;
    readonly decodedUnits: number;
    readonly processedUnits: number;
    readonly encodedSamples: number;
    readonly muxedSamples: number;
    readonly unexplainedLoss: number;
    readonly unexplainedDuplication: number;
    readonly unexplainedReordering: number;
}
interface TransformationInvariantDescriptor {
    readonly category: TransformationCategory;
    readonly isTemporalCardinalityPreserved: boolean;
    readonly expectedSourceVideoSamples: number;
    readonly expectedOutputVideoSamples: number;
    readonly expectedSourceAudioSamples?: number | undefined;
    readonly expectedOutputAudioSamples?: number | undefined;
    readonly description?: string | undefined;
}
interface ForensicAccountingReport {
    readonly operationId: string;
    readonly transformation: TransformationCategory;
    readonly video: VideoStageAccounting;
    readonly audio: AudioStageAccounting;
    readonly isReconciled: boolean;
    readonly reconciliationDetails: readonly string[];
    readonly lastSuccessfulStage: string;
    readonly isCompleted: boolean;
    readonly isCancelled: boolean;
    readonly timestamp: string;
}
declare class TransformationInvariant {
    readonly category: TransformationCategory;
    readonly isTemporalCardinalityPreserved: boolean;
    readonly expectedSourceVideoSamples: number;
    readonly expectedOutputVideoSamples: number;
    readonly expectedSourceAudioSamples: number;
    readonly expectedOutputAudioSamples: number;
    readonly description: string;
    constructor(init: TransformationInvariantDescriptor);
    static createNoOpTranscode(totalSourceVideoSamples: number, totalSourceAudioSamples?: number): TransformationInvariant;
    static createSpatialRescale(totalSourceVideoSamples: number, totalSourceAudioSamples?: number, dimensions?: {
        from: {
            width: number;
            height: number;
        };
        to: {
            width: number;
            height: number;
        };
    }): TransformationInvariant;
    static createTrim(sourceVideoSamples: number, expectedSegmentVideoSamples: number, sourceAudioSamples?: number, expectedSegmentAudioSamples?: number): TransformationInvariant;
    static createFrameRateConversion(sourceVideoSamples: number, expectedTargetVideoSamples: number, sourceAudioSamples?: number): TransformationInvariant;
    static createCustom(category: TransformationCategory, sourceVideoSamples: number, expectedOutputVideoSamples: number, sourceAudioSamples?: number, expectedOutputAudioSamples?: number, description?: string): TransformationInvariant;
    evaluate(video: VideoStageAccounting, audio: AudioStageAccounting): {
        isReconciled: boolean;
        issues: string[];
    };
}
declare class ForensicFrameTracker {
    private readonly _operationId;
    private _sourceVideoSamples;
    private _decodedVideoFrames;
    private _queuedVideoFrames;
    private _dequeuedVideoFrames;
    private _processedVideoFrames;
    private _encodedVideoSamples;
    private _muxedVideoSamples;
    private _sourceAudioSamples;
    private _decodedAudioUnits;
    private _processedAudioUnits;
    private _encodedAudioSamples;
    private _muxedAudioSamples;
    private _unexplainedVideoLoss;
    private _unexplainedVideoDuplication;
    private _unexplainedVideoReordering;
    private _unexplainedAudioLoss;
    private _unexplainedAudioDuplication;
    private _unexplainedAudioReordering;
    private readonly _seenVideoFrameIds;
    private readonly _seenVideoPts;
    private _lastVideoDtsUs;
    private _lastVideoPtsUs;
    private readonly _seenAudioPts;
    private _lastAudioPtsUs;
    private _lastSuccessfulStage;
    private _isCompleted;
    private _isCancelled;
    constructor(operationId?: string);
    onSourceVideoSample(_index: number, _ptsUs: number, dtsUs?: number): void;
    onDecodedVideoFrame(id: string, ptsUs: number, _dtsUs?: number): void;
    onQueuedVideoFrame(_id: string): void;
    onDequeuedVideoFrame(_id: string): void;
    onProcessedVideoFrame(_id: string): void;
    onEncodedVideoSample(_id: string, _ptsUs: number): void;
    onMuxedVideoSample(ptsUs: number): void;
    onSourceAudioSample(_index: number, ptsUs: number): void;
    onDecodedAudioUnit(ptsUs: number): void;
    onProcessedAudioUnit(_ptsUs: number): void;
    onEncodedAudioSample(_ptsUs: number): void;
    onMuxedAudioSample(_ptsUs: number): void;
    onCancelled(lastStage?: string): void;
    onError(lastStage: string, _error?: Error): void;
    markCompleted(): void;
    generateReport(invariant: TransformationInvariant): ForensicAccountingReport;
}

/**
 * Universal Media Engine (VME) - ValidationResult Contract
 * Independent validation findings, checks, categories, and statuses.
 */
type ValidationStatus = 'VALID' | 'INVALID' | 'VALID_WITH_WARNINGS' | 'NOT_VERIFIABLE';
type VerificationLevel = 'STRUCTURALLY_VALID' | 'RUNTIME_DECODE_VERIFIED' | 'METADATA_ONLY_UNVERIFIED';
type ValidationSeverity = 'FATAL' | 'WARNING' | 'INFO';
type ValidationIssueCategory = 'OUTPUT_PRESENCE' | 'CONTAINER_INTEGRITY' | 'TIMELINE_DTS_PTS' | 'KEYFRAME_INTEGRITY' | 'VIDEO_STREAM' | 'AUDIO_STREAM' | 'ORIENTATION' | 'AV_SYNC' | 'SEGMENT_TRIM' | 'STREAMABILITY' | 'CODEC_CONFORMANCE';
interface ValidationIssue$1 {
    readonly code: string;
    readonly category: ValidationIssueCategory;
    readonly severity: ValidationSeverity;
    readonly message: string;
    readonly expected?: unknown;
    readonly actual?: unknown;
    readonly context?: Readonly<Record<string, unknown>>;
}
interface ValidationMetrics {
    readonly byteSize: number;
    readonly containerFormat: string;
    readonly headerSizeBytes?: number | undefined;
    readonly isFastStartStreamable?: boolean | undefined;
    readonly videoDurationSeconds?: number | undefined;
    readonly videoStartTimeSeconds?: number | undefined;
    readonly videoResolution?: {
        readonly width: number;
        readonly height: number;
    } | undefined;
    readonly videoCodec?: string | undefined;
    readonly totalVideoSamples?: number | undefined;
    readonly totalKeyframes?: number | undefined;
    readonly averageFps?: number | undefined;
    readonly hasCttsCompositionOffsets?: boolean | undefined;
    readonly isDtsMonotonic?: boolean | undefined;
    readonly isPtsMonotonic?: boolean | undefined;
    readonly audioDurationSeconds?: number | undefined;
    readonly audioStartTimeSeconds?: number | undefined;
    readonly audioCodec?: string | undefined;
    readonly audioSampleRateHz?: number | undefined;
    readonly audioChannels?: number | undefined;
    readonly durationDeltaSeconds?: number | undefined;
    readonly avStartOffsetSeconds?: number | undefined;
    readonly segmentWindowMatched?: boolean | undefined;
}
type ValidationCategory = 'readability' | 'duration' | 'frame_integrity' | 'timestamp_integrity' | 'frame_pacing' | 'av_sync' | 'resolution' | 'codec_container' | 'output_completeness' | 'bitrate' | 'quality_thresholds';
type CheckStatus = 'VALID' | 'INVALID' | 'NOT_VERIFIABLE';
type CheckSeverity = 'error' | 'warning' | 'info';
interface ValidationCheck {
    readonly category: ValidationCategory;
    readonly name?: string;
    readonly status?: CheckStatus;
    readonly passed: boolean;
    readonly message?: string;
    readonly actual?: unknown;
    readonly expected?: unknown;
    readonly severity?: CheckSeverity;
    readonly details?: Readonly<Record<string, unknown>>;
}
interface TranscodePerformanceMetrics {
    readonly inputSizeBytes: number;
    readonly outputSizeBytes: number;
    readonly compressionRatio: number;
    readonly compressionPercentage: number;
    readonly bitrateReductionPercentage?: number | undefined;
    readonly inputDurationSeconds: number;
    readonly outputDurationSeconds: number;
    readonly durationDeltaSeconds: number;
    readonly inputResolution?: {
        readonly width: number;
        readonly height: number;
    } | undefined;
    readonly outputResolution: {
        readonly width: number;
        readonly height: number;
    };
    readonly sourceBitrateBps?: number | undefined;
    readonly actualBitrateBps: number;
    readonly processingDurationMs: number;
    readonly throughputFps: number;
    readonly realtimeFactor: number;
    readonly decodedFrameCount: number;
    readonly encodedFrameCount: number;
    readonly droppedFrameCount: number;
    readonly outputSampleCount: number;
    readonly unexplainedFrameDelta: number;
    readonly avSyncOffsetMs?: number | undefined;
    readonly peakEstimatedWorkingSetBytes?: number | undefined;
    readonly forensics?: ForensicAccountingReport | undefined;
}
interface QualityGateVerdict {
    readonly isPassed: boolean;
    readonly structuralIntegrity: 'PASS' | 'FAIL';
    readonly avSyncIntegrity: 'PASS' | 'FAIL';
    readonly frameAccountingIntegrity: 'PASS' | 'FAIL';
    readonly compressionIntegrity: 'PASS' | 'FAIL' | 'NOT_APPLICABLE';
    readonly gateFailures: readonly string[];
    readonly gateWarnings: readonly string[];
}
interface ValidationResult {
    readonly status: ValidationStatus;
    readonly verificationLevel?: VerificationLevel | undefined;
    readonly issues?: readonly ValidationIssue$1[] | undefined;
    readonly metrics?: ValidationMetrics | undefined;
    readonly performanceMetrics?: TranscodePerformanceMetrics | undefined;
    readonly qualityVerdict?: QualityGateVerdict | undefined;
    readonly forensics?: ForensicAccountingReport | undefined;
    readonly checks: readonly ValidationCheck[];
    readonly validatedAt: string;
}

interface VideoTranscoderExecutionResult {
    readonly payload?: OutputPayload;
    readonly outputSizeBytes: number;
    readonly durationSeconds: number;
    readonly totalFramesProcessed?: number;
    readonly hasAudioTrack?: boolean;
    readonly metrics?: TranscodePerformanceMetrics | undefined;
}
interface VideoTranscoderPort {
    transcode(payload: MediaPayload, plan: ProcessingPlan, context: OperationContext, segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }): Promise<VideoTranscoderExecutionResult>;
}

/**
 * Universal Media Engine (VME) - ProcessingBackend SPI
 * Framework-independent, multi-media processing backend abstraction.
 */

type SupportedMediaKind = 'video' | 'audio' | 'image' | 'gif';
interface BackendCapabilities {
    readonly backendId: string;
    readonly backendName: string;
    readonly supportedMediaKinds: readonly SupportedMediaKind[];
    readonly supportedVideoCodecs: readonly string[];
    readonly supportedAudioCodecs: readonly string[];
    readonly supportedImageFormats: readonly string[];
    readonly supportedContainers: readonly string[];
    readonly isHardwareAccelerated: boolean;
    readonly runsOffMainThread: boolean;
    readonly supportsZeroCopy: boolean;
    readonly maxConcurrentOperations: number;
}
interface BackendTranscodeRequest {
    readonly payload: MediaPayload;
    readonly plan: ProcessingPlan;
    readonly context: OperationContext;
    readonly segment?: {
        readonly startTimeSeconds: number;
        readonly endTimeSeconds: number;
    };
}
interface BackendTranscodeResult {
    readonly payload?: OutputPayload | undefined;
    readonly outputSizeBytes: number;
    readonly durationSeconds: number;
    readonly totalFramesProcessed?: number | undefined;
    readonly hasAudioTrack?: boolean | undefined;
    readonly metrics?: TranscodePerformanceMetrics | undefined;
}
interface VideoProcessingDelegate {
    transcode(request: BackendTranscodeRequest): Promise<BackendTranscodeResult>;
}
interface AudioProcessingDelegate {
    transcodeAudio?(request: BackendTranscodeRequest): Promise<BackendTranscodeResult>;
}
interface ImageProcessingDelegate {
    processImage?(request: BackendTranscodeRequest): Promise<BackendTranscodeResult>;
}
interface MediaProcessingBackend {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    queryCapabilities(runtime?: MediaRuntime): Promise<BackendCapabilities>;
    supportsPlan(plan: ProcessingPlan, source: MediaAnalysis, runtime?: MediaRuntime): Promise<boolean>;
    getVideoProcessor?(): VideoProcessingDelegate | VideoTranscoderPort;
    getAudioProcessor?(): AudioProcessingDelegate;
    getImageProcessor?(): ImageProcessingDelegate;
    dispose?(): Promise<void> | void;
}
type ProcessingBackend = MediaProcessingBackend;

/**
 * Universal Media Engine (VME) - BackendRegistry
 * Lightweight runtime registry for registering, looking up, and managing processing backends.
 */

declare class BackendRegistry {
    private readonly _backends;
    register(backend: MediaProcessingBackend): void;
    get(id: string): MediaProcessingBackend | undefined;
    has(id: string): boolean;
    list(): readonly MediaProcessingBackend[];
    unregister(id: string): boolean;
    clear(): void;
}

/**
 * Universal Media Engine (VME) - BackendSelector
 * Deterministic capability-aware backend selector.
 * Prioritizes off-main-thread (Worker) execution and hardware acceleration with seamless fallback.
 */

interface BackendEvaluationRecord {
    readonly backendId: string;
    readonly isEligible: boolean;
    readonly rejectionReason?: string | undefined;
    readonly capabilities: BackendCapabilities;
}
interface BackendSelectionDecision {
    readonly selectedBackend: MediaProcessingBackend;
    readonly fallbackBackends: readonly MediaProcessingBackend[];
    readonly rationale: string;
    readonly capabilities: BackendCapabilities;
    readonly evaluationLog: readonly BackendEvaluationRecord[];
}
interface BackendSelector {
    selectBackend(plan: ProcessingPlan, source: MediaAnalysis, runtime?: MediaRuntime): Promise<BackendSelectionDecision | undefined>;
}
interface DefaultBackendSelectorOptions {
    readonly registry?: BackendRegistry | undefined;
}
declare class DefaultBackendSelector implements BackendSelector {
    private readonly registry;
    constructor(options?: DefaultBackendSelectorOptions);
    selectBackend(plan: ProcessingPlan, source: MediaAnalysis, runtime?: MediaRuntime): Promise<BackendSelectionDecision | undefined>;
}

/**
 * Universal Media Engine (VME) - Streaming Segment Types (V2.8)
 * Strongly typed domain contracts for media segments, initialization segments,
 * byte ranges, timeline validation, and segment indexes.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

/**
 * Byte range with explicit inclusive end index matching HTTP Range header semantics.
 * E.g., start: 0, end: 499 represents a 500-byte chunk.
 */
interface ByteRange {
    readonly start: number;
    readonly end: number;
}
type SegmentCertificationState = 'UNVALIDATED' | 'VALIDATED' | 'CERTIFIED' | 'REJECTED';
interface MediaSegment$1 {
    readonly segmentId: string;
    readonly canonicalKey: string;
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly representationVersion: number;
    readonly sequenceNumber: number;
    readonly startTimeSeconds: number;
    readonly durationSeconds: number;
    readonly endTimeSeconds: number;
    readonly byteRange?: ByteRange | undefined;
    readonly byteLength?: number | undefined;
    readonly mediaType: RepresentationMediaType;
    readonly container: RepresentationContainer;
    readonly isInitializationSegment: boolean;
    readonly locationUri: string;
    readonly checksum?: string | undefined;
    readonly certificationState: SegmentCertificationState;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
interface InitializationSegment {
    readonly segmentId: string;
    readonly canonicalKey: string;
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly representationVersion: number;
    readonly byteRange?: ByteRange | undefined;
    readonly byteLength?: number | undefined;
    readonly mediaType: RepresentationMediaType;
    readonly container: RepresentationContainer;
    readonly isInitializationSegment: true;
    readonly locationUri: string;
    readonly checksum?: string | undefined;
    readonly certificationState: SegmentCertificationState;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
interface TimelineGap {
    readonly sequenceBefore: number;
    readonly sequenceAfter: number;
    readonly gapStartSeconds: number;
    readonly gapEndSeconds: number;
    readonly gapDurationSeconds: number;
}
interface TimelineOverlap {
    readonly sequenceBefore: number;
    readonly sequenceAfter: number;
    readonly overlapStartSeconds: number;
    readonly overlapEndSeconds: number;
    readonly overlapDurationSeconds: number;
}
interface TimelineValidationResult {
    readonly isValid: boolean;
    readonly errors: readonly string[];
    readonly totalDurationSeconds: number;
    readonly segmentCount: number;
    readonly gaps: readonly TimelineGap[];
    readonly overlaps: readonly TimelineOverlap[];
}

/**
 * Universal Media Engine (VME) - Segment Timeline (V2.8)
 * Deterministic ordered storage and continuity verification for streaming media segments.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SegmentTimelineOptions {
    readonly maxSegments?: number | undefined;
}
declare class SegmentTimeline {
    private readonly _segments;
    private readonly _sequenceMap;
    private readonly _keyMap;
    private readonly _maxSegments;
    private _isFrozen;
    constructor(options?: SegmentTimelineOptions);
    get segmentCount(): number;
    get isFrozen(): boolean;
    /**
     * Appends a valid MediaSegment to the timeline.
     * Enforces strict validation and duplicate rejection.
     */
    append(segment: MediaSegment$1): void;
    /**
     * Returns all segments on the timeline in chronological order.
     */
    getAll(): readonly MediaSegment$1[];
    /**
     * Returns the first segment on the timeline.
     */
    getFirst(): MediaSegment$1 | undefined;
    /**
     * Returns the last segment on the timeline.
     */
    getLast(): MediaSegment$1 | undefined;
    /**
     * Looks up a segment by exact sequence number in O(1).
     */
    getBySequence(sequenceNumber: number): MediaSegment$1 | undefined;
    /**
     * Calculates total duration of the timeline.
     */
    getDuration(): number;
    /**
     * Returns the start time of the timeline (usually 0.0s).
     */
    getStartTime(): number;
    /**
     * Returns the end presentation time of the timeline.
     */
    getEndTime(): number;
    /**
     * Performs full continuity validation across all segments in the timeline.
     * Reports gaps, overlaps, and structural anomalies.
     */
    validate(toleranceSeconds?: number): TimelineValidationResult;
    /**
     * Deeply freezes the timeline and all contained segment objects.
     */
    freeze(): this;
}

/**
 * Universal Media Engine (VME) - Segment Index (V2.8)
 * High-performance indexed storage offering O(1) sequence lookup and O(log n) binary search for presentation times.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class SegmentIndex {
    private readonly _segments;
    private readonly _sequenceMap;
    private readonly _initializationSegment?;
    private readonly _totalDurationSeconds;
    constructor(timeline: SegmentTimeline, initializationSegment?: InitializationSegment | undefined);
    get segmentCount(): number;
    get totalDurationSeconds(): number;
    getInitializationSegment(): InitializationSegment | undefined;
    getAllSegments(): readonly MediaSegment$1[];
    getFirstSegment(): MediaSegment$1 | undefined;
    getLastSegment(): MediaSegment$1 | undefined;
    /**
     * O(1) direct lookup by sequence number.
     */
    getSegmentBySequence(sequenceNumber: number): MediaSegment$1 | undefined;
    /**
     * O(log n) binary search lookup for the media segment covering the given presentation time.
     * Returns undefined if timeSeconds is negative or beyond timeline boundaries.
     */
    getSegmentAtTime(timeSeconds: number): MediaSegment$1 | undefined;
    /**
     * Efficient range query returning all segments intersecting [startTimeSeconds, endTimeSeconds].
     */
    getSegmentsInRange(startTimeSeconds: number, endTimeSeconds: number): readonly MediaSegment$1[];
}

/**
 * Universal Media Engine (VME) - Storage Contracts
 * Provider-agnostic storage reference and location abstractions.
 */

interface StorageLocation {
    readonly providerType: string;
    readonly pathOrKey: string;
    readonly bucketOrContainer?: string;
    readonly region?: string;
    readonly uri?: string;
}
interface StorageReference {
    readonly id: StorageReferenceId;
    readonly location: StorageLocation;
    readonly sizeBytes?: number;
    readonly mimeType?: string;
    readonly checksum?: string;
    readonly createdAt: string;
}

/**
 * Universal Media Engine (VME) - Quality Measurement Contracts (VME-2J)
 * Structured evidence contracts for visual quality, audio fidelity,
 * frame integrity, A/V synchronization, playback telemetry, and performance.
 *
 * Strict Priority:
 * Frame Integrity > A/V Sync > Smooth Playback > Output Integrity >
 * Visual Quality > Audio Quality > Compression Efficiency > Speed.
 */
type EvidenceLevel = 'REAL_PHYSICAL_PROVEN' | 'SYNTHETIC_PROVEN' | 'NOT_TESTED';
type AvSyncOperationalBand = 'OPTIMAL' | 'COMPLIANT' | 'FAILURE';
type VisualQualityVerdict = 'QUALITY_GOOD' | 'QUALITY_ACCEPTABLE' | 'QUALITY_DEGRADED' | 'QUALITY_UNKNOWN';
type AudioFidelityVerdict = 'HIGH_FIDELITY' | 'ACCEPTABLE' | 'DEGRADED' | 'UNKNOWN';
type PlaybackTelemetryStatus = 'PLAYBACK_PASS' | 'PLAYBACK_WARNING' | 'PLAYBACK_FAIL';
type RootCauseAttribution = 'VME_CONTAINER' | 'VME_TIMESTAMP' | 'VME_CODEC' | 'VME_SAMPLE_DATA' | 'BROWSER_DECODER' | 'BROWSER_SCHEDULER' | 'GPU_COMPOSITOR' | 'CPU_SATURATION' | 'THERMAL_THROTTLING' | 'BACKGROUND_TAB' | 'CI_ENVIRONMENT' | 'NONE' | 'UNKNOWN';
interface QualityDiagnostic {
    readonly code: string;
    readonly severity: 'INFO' | 'WARNING' | 'ERROR' | 'FATAL';
    readonly message: string;
    readonly rootCause: RootCauseAttribution;
    readonly contextData?: Readonly<Record<string, unknown>> | undefined;
}
interface FrameIntegrityEvidence {
    readonly sourceDecodedFrames: number;
    readonly explicitlyDroppedFrames: number;
    readonly encodedFrames: number;
    readonly muxedSamples: number;
    readonly canaryReDecodedFrames?: number | undefined;
    readonly unexplainedFrameDelta: number;
    readonly isIntegrityPreserved: boolean;
}
interface AvSyncEvidence {
    readonly videoDurationSeconds: number;
    readonly audioDurationSeconds: number;
    readonly durationDeltaMs: number;
    readonly approvedHardLimitMs: 50.0;
    readonly optimalTargetLimitMs: 30.0;
    readonly operationalBand: AvSyncOperationalBand;
    readonly startupOffsetMs: number;
    readonly maxObservedDriftMs: number;
    readonly isDtsMonotonic: boolean;
    readonly isPtsMonotonic: boolean;
    readonly isVfrPreserved: boolean;
    readonly isCompliant: boolean;
}
interface SampledFrameMetrics {
    readonly sampleId: string;
    readonly positionType: 'FIRST_FRAME' | 'QUARTER_25' | 'MIDPOINT_50' | 'THREE_QUARTERS_75' | 'FINAL_FRAME' | 'SCENE_CHANGE' | 'HIGH_MOTION' | 'DARK_NOISE' | 'CUSTOM';
    readonly sourceTimestampUs: number;
    readonly targetTimestampUs: number;
    readonly timestampDeltaUs: number;
    readonly psnrDb?: number | undefined;
    readonly ssim?: number | undefined;
    readonly edgePreservationRatio?: number | undefined;
    readonly spatialDegradationScore?: number | undefined;
}
interface VisualQualityEvidence {
    readonly sampledFrames: readonly SampledFrameMetrics[];
    readonly averagePsnrDb?: number | undefined;
    readonly minimumPsnrDb?: number | undefined;
    readonly averageSsim?: number | undefined;
    readonly minimumSsim?: number | undefined;
    readonly averageEdgePreservation?: number | undefined;
    readonly observedBitsPerPixel: number;
    readonly relativeSourceDegradation?: number | undefined;
    readonly verdict: VisualQualityVerdict;
    readonly confidenceLevel: 'FULL_PERCEPTUAL' | 'STRATEGIC_SAMPLE' | 'INSUFFICIENT_EVIDENCE';
}
interface AudioQualityEvidence {
    readonly sourcePacketCount: number;
    readonly targetPacketCount: number;
    readonly sourceSampleCount: number;
    readonly targetSampleCount: number;
    readonly sampleRateHz: number;
    readonly channelCount: number;
    readonly isSampleRatePreserved: boolean;
    readonly isChannelCountPreserved: boolean;
    readonly isPacketContinuityPreserved: boolean;
    readonly clippingEventsCount: number;
    readonly peakLevelDbfs: number;
    readonly rmsLevelDbfs: number;
    readonly spectralEnergyRetentionRatio?: number | undefined;
    readonly silenceDiscontinuitiesCount: number;
    readonly integrityStatus: 'PASS' | 'FAIL';
    readonly fidelityVerdict: AudioFidelityVerdict;
}
interface PlaybackQualityEvidence {
    readonly status: PlaybackTelemetryStatus;
    readonly metadataLoadDurationMs: number;
    readonly startupLatencyMs: number;
    readonly firstPlayableFrameLatencyMs: number;
    readonly presentedFrames: number;
    readonly renderDroppedFrames: number;
    readonly totalVideoFrames: number;
    readonly renderDropRatio: number;
    readonly stallEventsCount: number;
    readonly totalStallDurationMs: number;
    readonly maxContinuousStallMs: number;
    readonly seekRecoveryDurationMs: number;
    readonly isPlaybackProgressedCleanly: boolean;
    readonly faultAttribution: RootCauseAttribution;
    readonly isVmeDefect: boolean;
}
interface PerformanceEvidence {
    readonly engineTranscodeDurationMs: number;
    readonly engineThroughputFps: number;
    readonly engineRealtimeFactor: number;
    readonly certificationDurationMs: number;
    readonly totalWallClockDurationMs: number;
}
interface QualityEvidence {
    readonly operationId: string;
    readonly sourceIdentity: {
        readonly name: string;
        readonly byteSize: number;
        readonly durationSeconds: number;
        readonly videoCodec?: string | undefined;
        readonly audioCodec?: string | undefined;
        readonly resolution?: {
            readonly width: number;
            readonly height: number;
        } | undefined;
        readonly fps?: number | undefined;
    };
    readonly outputIdentity: {
        readonly byteSize: number;
        readonly durationSeconds: number;
        readonly compressionRatio: number;
        readonly compressionPercentage: number;
        readonly videoCodec: string;
        readonly audioCodec: string;
        readonly resolution: {
            readonly width: number;
            readonly height: number;
        };
        readonly fps: number;
    };
    readonly evidenceLevel: EvidenceLevel;
    readonly frameIntegrity: FrameIntegrityEvidence;
    readonly avSync: AvSyncEvidence;
    readonly visualQuality: VisualQualityEvidence;
    readonly audioQuality: AudioQualityEvidence;
    readonly playbackQuality: PlaybackQualityEvidence;
    readonly performance: PerformanceEvidence;
    readonly diagnostics: readonly QualityDiagnostic[];
}

/**
 * Universal Media Engine (VME) - Quality Certificate Foundation (VME-2J)
 * Standardized auditable certificate generated from comprehensive quality evidence.
 */

interface VmeQualityCertificate {
    readonly version: '1.0.0';
    readonly certificateId: string;
    readonly operationId: string;
    readonly issuedAt: string;
    readonly evidenceLevel: EvidenceLevel;
    readonly sourceSummary: {
        readonly name: string;
        readonly byteSize: number;
        readonly durationSeconds: number;
        readonly resolution?: {
            readonly width: number;
            readonly height: number;
        } | undefined;
        readonly codec?: string | undefined;
    };
    readonly outputSummary: {
        readonly byteSize: number;
        readonly durationSeconds: number;
        readonly compressionPercentage: number;
        readonly resolution: {
            readonly width: number;
            readonly height: number;
        };
        readonly codec: string;
    };
    readonly frameIntegrityCheck: {
        readonly sourceDecoded: number;
        readonly encoded: number;
        readonly muxed: number;
        readonly reDecoded?: number | undefined;
        readonly unexplainedDelta: number;
        readonly passed: boolean;
    };
    readonly avSyncCheck: {
        readonly durationDeltaMs: number;
        readonly operationalBand: AvSyncOperationalBand;
        readonly approvedHardLimitMs: 50.0;
        readonly passed: boolean;
    };
    readonly visualQualitySummary?: {
        readonly averagePsnrDb?: number | undefined;
        readonly averageSsim?: number | undefined;
        readonly observedBitsPerPixel: number;
        readonly verdict: string;
    } | undefined;
    readonly audioQualitySummary?: {
        readonly isIntegrityPreserved: boolean;
        readonly clippingEventsCount: number;
        readonly verdict: string;
    } | undefined;
    readonly playbackSummary?: {
        readonly telemetryStatus: string;
        readonly renderDroppedFrames: number;
        readonly stallEventsCount: number;
        readonly isVmeDefect: boolean;
    } | undefined;
    readonly performanceSummary: {
        readonly engineTranscodeDurationMs: number;
        readonly engineThroughputFps: number;
        readonly certificationDurationMs: number;
    };
    readonly diagnostics: readonly QualityDiagnostic[];
    readonly overallEvidenceStatus: 'CERTIFIED_EVIDENCE_GATHERED' | 'INTEGRITY_VIOLATION' | 'EVIDENCE_INCOMPLETE';
}
declare class QualityCertificateBuilder {
    static createFromEvidence(evidence: QualityEvidence): VmeQualityCertificate;
}

type RepresentationMediaType = 'video' | 'audio' | 'image' | 'gif';
type RepresentationContainer = 'mp4' | 'webm' | 'm4a' | 'aac' | 'jpeg' | 'png' | 'webp' | 'avif' | 'gif' | 'unknown';
interface RepresentationIdentity {
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly version: number;
    readonly label?: string | undefined;
    readonly role?: string | undefined;
}
interface VideoCharacteristics {
    readonly width: number;
    readonly height: number;
    readonly frameRate: number;
    readonly codec: string;
    readonly bitrateBps: number;
    readonly aspectRatio?: string | undefined;
    readonly colorSpace?: string | undefined;
    readonly isHdr?: boolean | undefined;
}
interface AudioCharacteristics {
    readonly codec: string;
    readonly sampleRate: number;
    readonly channels: number;
    readonly bitrateBps: number;
    readonly language?: string | undefined;
}
interface ImageCharacteristics {
    readonly width: number;
    readonly height: number;
    readonly format: string;
}
type PackagingType = 'standalone' | 'fragmented_mp4' | 'segmented_hls' | 'segmented_dash' | 'cmaf';
interface PackagingDescriptor {
    readonly packagingType: PackagingType;
    readonly segmentDurationSeconds?: number | undefined;
    readonly initializationSegmentUri?: string | undefined;
    readonly manifestRelativeUri?: string | undefined;
    readonly packagingMetadata?: Readonly<Record<string, unknown>> | undefined;
}
type RepresentationLifecycleState = 'CREATED' | 'PROCESSING' | 'VALIDATING' | 'CERTIFIED' | 'REJECTED' | 'DEPRECATED';
type RepresentationCertificationState = 'UNVALIDATED' | 'VALIDATED' | 'CERTIFIED' | 'REJECTED';
interface RepresentationQualitySummary {
    readonly isIntegrityPreserved: boolean;
    readonly avSyncDeltaMs?: number | undefined;
    readonly averagePsnrDb?: number | undefined;
    readonly averageSsim?: number | undefined;
    readonly compressionPercentage?: number | undefined;
    readonly certifiedAt?: string | undefined;
}
interface MediaRepresentation {
    readonly canonicalKey: string;
    readonly identity: RepresentationIdentity;
    readonly mediaType: RepresentationMediaType;
    readonly container: RepresentationContainer;
    readonly video?: VideoCharacteristics | undefined;
    readonly audio?: AudioCharacteristics | undefined;
    readonly image?: ImageCharacteristics | undefined;
    readonly durationSeconds?: number | undefined;
    readonly sizeBytes?: number | undefined;
    readonly totalBitrateBps?: number | undefined;
    readonly artifactId?: MediaArtifactId | undefined;
    readonly storage?: StorageReference | StorageLocation | OutputPayload | {
        readonly uri: string;
    } | undefined;
    readonly lifecycleState: RepresentationLifecycleState;
    readonly certificationState: RepresentationCertificationState;
    readonly qualityCertificate?: VmeQualityCertificate | undefined;
    readonly qualitySummary?: RepresentationQualitySummary | undefined;
    readonly packaging?: PackagingDescriptor | undefined;
    readonly segmentIndex?: SegmentIndex | undefined;
    readonly initializationSegment?: InitializationSegment | undefined;
    readonly createdAt: string;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
type CompatibilityStatus$1 = 'SUPPORTED' | 'UNSUPPORTED' | 'UNKNOWN';
interface CompatibilityEvaluation {
    readonly status: CompatibilityStatus$1;
    readonly reason?: string | undefined;
}
interface RepresentationCompatibility {
    readonly representation: MediaRepresentation;
    readonly overallStatus: CompatibilityStatus$1;
    readonly isCompatible: boolean;
    readonly codecCompatibility: CompatibilityEvaluation;
    readonly containerCompatibility: CompatibilityEvaluation;
    readonly resolutionCompatibility: CompatibilityEvaluation;
    readonly bitrateCompatibility: CompatibilityEvaluation;
    readonly frameRateCompatibility: CompatibilityEvaluation;
    readonly audioCompatibility: CompatibilityEvaluation;
    readonly details: readonly string[];
}
interface RepresentationConstraints {
    readonly maxWidth?: number | undefined;
    readonly maxHeight?: number | undefined;
    readonly maxBitrateBps?: number | undefined;
    readonly maxFrameRate?: number | undefined;
    readonly supportedCodecs?: readonly string[] | undefined;
    readonly supportedContainers?: readonly RepresentationContainer[] | undefined;
    readonly requireAudio?: boolean | undefined;
    readonly requireVideo?: boolean | undefined;
}
type DuplicateRegistrationPolicy = 'reject' | 'replace';
interface RepresentationCatalogConfig {
    readonly maxCapacity?: number | undefined;
    readonly defaultDuplicatePolicy?: DuplicateRegistrationPolicy | undefined;
}
interface RepresentationFilter {
    readonly assetId?: MediaAssetId | undefined;
    readonly mediaType?: RepresentationMediaType | undefined;
    readonly lifecycleState?: RepresentationLifecycleState | undefined;
    readonly certificationState?: RepresentationCertificationState | undefined;
    readonly minWidth?: number | undefined;
    readonly maxWidth?: number | undefined;
    readonly maxBitrateBps?: number | undefined;
}

/**
 * Universal Media Engine (VME) - Representation Identity (V2.4)
 * Canonical compound key generation, identity validation, and nominal identifier helpers.
 * Pure platform-agnostic TypeScript.
 */

declare class RepresentationIdentityHelper {
    /**
     * Generates a stable canonical compound key for a representation.
     * Format: `${assetId}:${representationId}:v${version}`
     */
    static formatCanonicalKey(identity: RepresentationIdentity): string;
    /**
     * Validates representation identity fields.
     */
    static validateIdentity(identity: RepresentationIdentity): void;
    /**
     * Parses a canonical representation key into its composite identifiers.
     */
    static parseCanonicalKey(key: string): {
        assetId: MediaAssetId;
        representationId: RepresentationId;
        version: number;
    };
}

/**
 * Universal Media Engine (VME) - Representation Matcher (V2.4)
 * Evaluates MediaRepresentation compatibility against client/platform capabilities
 * and explicit constraints with deterministic, stable tie-breaking.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class RepresentationMatcher {
    /**
     * Evaluates if a representation is compatible with client capabilities and constraints.
     * Answers: "Can this runtime consume this representation?"
     * (Does NOT make dynamic ABR switching decisions).
     */
    static evaluate(representation: MediaRepresentation, capabilities?: CapabilityProfile | undefined, constraints?: RepresentationConstraints | undefined): RepresentationCompatibility;
    /**
     * Filters and deterministically sorts compatible representations.
     */
    static findCompatible(representations: readonly MediaRepresentation[], capabilities?: CapabilityProfile | undefined, constraints?: RepresentationConstraints | undefined): readonly MediaRepresentation[];
    /**
     * Deterministically sorts representations (Stable, strict total ordering).
     * Primary: Height descending (highest resolution first)
     * Secondary: Total Bitrate descending
     * Tertiary: Version descending
     * Quaternary: Canonical Key ascending
     */
    static sort(representations: readonly MediaRepresentation[]): readonly MediaRepresentation[];
    private static checkCodec;
    private static checkContainer;
    private static checkResolution;
    private static checkBitrate;
    private static checkFrameRate;
    private static checkAudio;
}

/**
 * Universal Media Engine (VME) - Representation Catalog (V2.4)
 * Bounded, deterministic in-memory catalog holding multi-representation assets,
 * enforcing duplicate protection, lifecycle validity, certified immutability,
 * and capability-filtered discovery.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class RepresentationCatalog {
    private readonly _maxCapacity;
    private readonly _defaultDuplicatePolicy;
    private readonly _store;
    private _isDisposed;
    constructor(config?: RepresentationCatalogConfig);
    get size(): number;
    get isDisposed(): boolean;
    /**
     * Registers a representation into the catalog.
     */
    register(representation: MediaRepresentation, options?: {
        onDuplicate?: DuplicateRegistrationPolicy | undefined;
    }): void;
    /**
     * Retrieves a representation by its canonical key or by assetId + representationId (+ optional version).
     */
    get(identifier: string, version?: number): MediaRepresentation | undefined;
    /**
     * Removes a representation by canonical key or by assetId + representationId + version.
     */
    remove(identifier: string, version?: number): boolean;
    /**
     * Lists all representations matching an optional filter, deterministically sorted.
     */
    list(filter?: RepresentationFilter): readonly MediaRepresentation[];
    /**
     * Returns strictly certified and valid delivery candidates for an asset or catalog.
     */
    getCertified(assetId?: MediaAssetId): readonly MediaRepresentation[];
    /**
     * Finds representations compatible with the given client capabilities and constraints.
     */
    findCompatible(capabilities?: CapabilityProfile | undefined, constraints?: RepresentationConstraints | undefined, assetId?: MediaAssetId): readonly MediaRepresentation[];
    /**
     * Clears the catalog and disposes internal storage.
     */
    dispose(): void;
    /**
     * Validates structural, numeric, and certification requirements.
     */
    static validateRepresentation(representation: MediaRepresentation): void;
    /**
     * Deeply freezes an object to ensure true runtime immutability.
     */
    private static deepFreeze;
}

/**
 * Universal Media Engine (VME) - Packaging Seam (V2.4)
 * Provider-agnostic metadata and contracts for future packaging formats
 * (Fragmented MP4, Segmented HLS, DASH, CMAF).
 * Pure platform-agnostic TypeScript.
 */

declare class PackagingDescriptorBuilder {
    /**
     * Creates a standalone (single-file progressive) packaging descriptor.
     */
    static createStandalone(): PackagingDescriptor;
    /**
     * Creates a fragmented MP4 packaging descriptor.
     */
    static createFragmentedMp4(options?: {
        segmentDurationSeconds?: number;
        initializationSegmentUri?: string;
    }): PackagingDescriptor;
    /**
     * Creates an HLS streaming packaging descriptor seam.
     */
    static createSegmentedHls(options: {
        manifestRelativeUri: string;
        segmentDurationSeconds?: number;
    }): PackagingDescriptor;
    /**
     * Creates a DASH streaming packaging descriptor seam.
     */
    static createSegmentedDash(options: {
        manifestRelativeUri: string;
        segmentDurationSeconds?: number;
        initializationSegmentUri?: string;
    }): PackagingDescriptor;
    /**
     * Validates packaging descriptor fields.
     */
    static validate(descriptor?: PackagingDescriptor): void;
}

/**
 * Universal Media Engine (VME) - PlaybackMediaSource Contract (V2.1)
 * Framework-independent descriptor representing media sources for playback.
 * Supports Local File/Blob, VME MediaArtifacts, Direct URLs, and Future Streaming Seams.
 * Clean of any DOM/Browser or Cloud/CDN dependencies.
 */

type PlaybackSourceKind = 'file' | 'blob' | 'artifact' | 'url' | 'stream' | 'representation';
type StreamingProtocol = 'progressive' | 'hls' | 'dash' | 'custom';
interface PlaybackStreamDescriptor {
    readonly protocol: StreamingProtocol;
    readonly manifestUri?: string | undefined;
    readonly mimeType?: string | undefined;
    readonly isLive?: boolean | undefined;
}
interface PlaybackMediaSource {
    readonly kind: PlaybackSourceKind;
    readonly uri?: string | undefined;
    readonly mimeType?: string | undefined;
    readonly sizeBytes?: number | undefined;
    readonly durationSeconds?: number | undefined;
    readonly payload?: MediaPayload | OutputPayload | undefined;
    readonly artifact?: MediaArtifact | undefined;
    readonly representation?: MediaRepresentation | undefined;
    readonly representationCatalog?: RepresentationCatalog | undefined;
    readonly streamDescriptor?: PlaybackStreamDescriptor | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
declare class PlaybackSourceResolver {
    /**
     * Normalizes arbitrary input media (URL, Blob, Artifact, Representation, or Source) into a standard PlaybackMediaSource.
     */
    static resolve(input: unknown): PlaybackMediaSource;
}

/**
 * Universal Media Engine (VME) - Playback State Machine (V2.1)
 * Framework-independent, deterministic state transition manager for playback lifecycles.
 */
type PlaybackState = 'IDLE' | 'LOADING' | 'READY' | 'PLAYING' | 'PAUSED' | 'BUFFERING' | 'SEEKING' | 'ENDED' | 'ERROR' | 'DISPOSED';
declare class PlaybackStateMachine {
    private _state;
    get currentState(): PlaybackState;
    get isTerminal(): boolean;
    get isPlayable(): boolean;
    /**
     * Evaluates if a transition from the current state to the target state is legal.
     */
    canTransitionTo(targetState: PlaybackState): boolean;
    /**
     * Transitions to target state or throws deterministic VmeError if illegal.
     */
    transitionTo(targetState: PlaybackState, reason?: string): PlaybackState;
    /**
     * Resets state machine to IDLE if not disposed.
     */
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Playback Stall Detector (V2.1)
 * Deterministic stall detector separating genuine MEDIA_STALL from
 * environmental conditions (BACKGROUND_TAB, CI_ENVIRONMENT, GPU_COMPOSITOR).
 */
type StallAttribution = 'MEDIA_STALL' | 'BACKGROUND_TAB' | 'CI_ENVIRONMENT' | 'GPU_COMPOSITOR';
interface StallEnvironmentContext {
    readonly isBackgroundTab?: boolean;
    readonly isHeadlessEnvironment?: boolean;
    readonly isCompositorThrottled?: boolean;
}
interface StallEventDetails {
    readonly stallCount: number;
    readonly stallDurationMs: number;
    readonly currentPosition: number;
    readonly attribution: StallAttribution;
    readonly isVmeDefect: boolean;
}
declare class StallDetector {
    private _stallCount;
    private _totalStallDurationMs;
    private _maxContinuousStallMs;
    private _stallStartTime;
    private _lastPosition;
    private _lastProgressTime;
    private readonly _stallThresholdMs;
    constructor(options?: {
        stallThresholdMs?: number;
    });
    get stallCount(): number;
    get totalStallDurationMs(): number;
    get maxContinuousStallMs(): number;
    get isCurrentlyStalled(): boolean;
    /**
     * Called on playback time update or timer checkpoint to evaluate progress.
     */
    checkProgress(currentPosition: number, isPlaying: boolean, env?: StallEnvironmentContext): StallEventDetails | null;
    resolveStall(): number;
    attributeStall(env?: StallEnvironmentContext): StallAttribution;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Playback Telemetry Engine (V2.1)
 * Captures comprehensive, auditable playback session telemetry.
 */

interface PlaybackTelemetry {
    readonly sessionId: string;
    readonly startupLatencyMs: number;
    readonly firstPlayableFrameLatencyMs: number;
    readonly currentPositionSeconds: number;
    readonly totalDurationSeconds: number;
    readonly bufferedAheadSeconds: number;
    readonly presentedFrames: number;
    readonly renderDroppedFrames: number;
    readonly totalStallEvents: number;
    readonly totalStallDurationMs: number;
    readonly maxContinuousStallMs: number;
    readonly totalSeeks: number;
    readonly averageSeekLatencyMs: number;
    readonly hasEndedNormally: boolean;
    readonly errorCount: number;
    readonly lastError?: string | undefined;
    readonly faultAttribution: StallAttribution | 'NONE';
    readonly isVmeDefect: boolean;
}
declare class PlaybackTelemetryCollector {
    private readonly _sessionId;
    private _loadStartTimestamp;
    private _metadataLoadedTimestamp;
    private _firstPlayableTimestamp;
    private _currentPositionSeconds;
    private _totalDurationSeconds;
    private _bufferedAheadSeconds;
    private _presentedFrames;
    private _renderDroppedFrames;
    private _totalStalls;
    private _totalStallDurationMs;
    private _maxContinuousStallMs;
    private _totalSeeks;
    private _totalSeekDurationMs;
    private _seekStartTimestamp;
    private _hasEndedNormally;
    private _errorCount;
    private _lastError;
    private _faultAttribution;
    private _isVmeDefect;
    constructor(sessionId?: string);
    get sessionId(): string;
    onLoadStart(): void;
    onMetadataLoaded(duration: number): void;
    onFirstPlayableFrame(): void;
    onTimeUpdate(position: number, duration?: number): void;
    onBufferingUpdate(bufferedAhead: number): void;
    onFrameRenderStats(presented: number, dropped: number): void;
    onSeekStart(): void;
    onSeekCompleted(): void;
    onStallEvent(durationMs: number, attribution: StallAttribution): void;
    onEnded(): void;
    onError(message: string): void;
    getSnapshot(): PlaybackTelemetry;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Delivery Telemetry (V2.2)
 * Auditable delivery metrics and observation history.
 */
interface DeliveryTelemetrySnapshot {
    readonly totalBytesRequested: number;
    readonly totalBytesReceived: number;
    readonly totalRequests: number;
    readonly failedRequests: number;
    readonly averageRequestDurationMs: number;
    readonly currentEstimatedBps: number;
    readonly bufferLowEvents: number;
    readonly bufferCriticalEvents: number;
    readonly startupWaitDurationMs: number;
    readonly totalRebuffers: number;
    readonly recoveryCount: number;
    readonly lastDeliveryError?: string | undefined;
}
declare class DeliveryTelemetryCollector {
    private _totalBytesRequested;
    private _totalBytesReceived;
    private _totalRequests;
    private _failedRequests;
    private _totalRequestDurationMs;
    private _bufferLowEvents;
    private _bufferCriticalEvents;
    private _startupWaitDurationMs;
    private _totalRebuffers;
    private _recoveryCount;
    private _lastDeliveryError;
    recordRequestStart(expectedBytes?: number): void;
    recordRequestSuccess(receivedBytes: number, durationMs: number): void;
    recordRequestFailure(errorMsg: string, durationMs: number): void;
    recordBufferLow(): void;
    recordBufferCritical(): void;
    recordStartupWaitDuration(durationMs: number): void;
    recordRebuffer(): void;
    recordRecovery(): void;
    getSnapshot(currentEstimatedBps?: number): DeliveryTelemetrySnapshot;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Buffering Tracker (V2.1)
 * Framework-independent tracker for buffered ranges, buffer-ahead duration, and buffer health.
 */
interface BufferedTimeRange {
    readonly start: number;
    readonly end: number;
}
interface BufferingSnapshot {
    readonly currentTime: number;
    readonly duration: number;
    readonly bufferedRanges: readonly BufferedTimeRange[];
    readonly bufferedAheadSeconds: number;
    readonly isBufferDepleted: boolean;
    readonly isFullyBuffered: boolean;
}
declare class BufferingTracker {
    private _ranges;
    private _currentTime;
    private _duration;
    update(ranges: readonly BufferedTimeRange[], currentTime: number, duration: number): BufferingSnapshot;
    getSnapshot(): BufferingSnapshot;
    calculateBufferedAhead(position: number): number;
    isRangeCovered(start: number, end: number): boolean;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Network Condition Observer (V2.2)
 * Framework-independent abstraction for observing network condition signals.
 */
type NetworkEffectiveType = 'slow-2g' | '2g' | '3g' | '4g' | '5g' | 'wifi' | 'ethernet' | 'unknown';
interface NetworkConditionSnapshot {
    readonly effectiveType: NetworkEffectiveType;
    readonly rttMs?: number | undefined;
    readonly downlinkMbps?: number | undefined;
    readonly isOnline: boolean;
    readonly estimatedThroughputBps: number;
    readonly confidence: number;
}
type NetworkChangeListener = (snapshot: NetworkConditionSnapshot) => void;
declare class NetworkConditionObserver {
    private _effectiveType;
    private _rttMs;
    private _downlinkMbps;
    private _isOnline;
    private readonly _listeners;
    private _isDisposed;
    updateCondition(condition: Partial<{
        effectiveType: NetworkEffectiveType;
        rttMs: number | undefined;
        downlinkMbps: number | undefined;
        isOnline: boolean;
    }>): void;
    getSnapshot(estimatedThroughputBps?: number, confidence?: number): NetworkConditionSnapshot;
    onNetworkChange(listener: NetworkChangeListener): {
        unsubscribe: () => void;
    };
    private notifyListeners;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - QoS Engine Types & Contracts (V2.3)
 * Strongly typed models for Quality of Service (QoS) intelligence,
 * dimension evaluation, deterministic classification, root-cause diagnostics,
 * declarative recommendations, and immutable state snapshots.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type QoSDimension = 'STARTUP' | 'BUFFERING' | 'PLAYBACK_STABILITY' | 'SEEKING' | 'DELIVERY' | 'NETWORK' | 'DECODER' | 'RESOURCE' | 'COMPLETION';
type QoSClassification = 'EXCELLENT' | 'GOOD' | 'DEGRADED' | 'POOR' | 'FAILED' | 'UNKNOWN';
type QoSRootCause = 'NETWORK_LIMITATION' | 'DELIVERY_FAILURE' | 'BUFFER_STARVATION' | 'PLAYBACK_STALL' | 'DECODER_LIMITATION' | 'ENVIRONMENT_LIMITATION' | 'RESOURCE_PRESSURE' | 'SOURCE_FAILURE' | 'UNKNOWN';
type QoSConfidence = 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN';
type QoSRecommendation = 'WAIT_FOR_BUFFER' | 'RETRY_DELIVERY' | 'CHECK_NETWORK' | 'REDUCE_CONCURRENCY' | 'USE_COMPATIBLE_DECODER' | 'CHECK_ENVIRONMENT' | 'NO_ACTION' | 'INSUFFICIENT_EVIDENCE';
type QoSDiagnosticSeverity = 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
type ResourceAvailability = 'AVAILABLE' | 'UNAVAILABLE' | 'UNKNOWN';
interface QoSDiagnostic {
    readonly id: string;
    readonly category: QoSDimension;
    readonly severity: QoSDiagnosticSeverity;
    readonly message: string;
    readonly rootCause: QoSRootCause;
    readonly confidence: QoSConfidence;
    readonly recommendation: QoSRecommendation;
    readonly evidence: Readonly<Record<string, unknown>>;
    readonly timestamp: number;
}
interface DimensionEvaluation {
    readonly dimension: QoSDimension;
    readonly classification: QoSClassification;
    readonly score: number;
    readonly confidence: QoSConfidence;
    readonly reasons: readonly string[];
    readonly metrics: Readonly<Record<string, unknown>>;
}
interface NormalizedPlaybackSignals {
    readonly startupLatencyMs: number;
    readonly firstPlayableLatencyMs: number;
    readonly currentPositionSeconds: number;
    readonly totalDurationSeconds: number;
    readonly bufferedAheadSeconds: number;
    readonly presentedFrames: number;
    readonly renderDroppedFrames: number;
    readonly droppedFrameRatio: number;
    readonly totalStallEvents: number;
    readonly totalStallDurationMs: number;
    readonly maxContinuousStallMs: number;
    readonly stallRatio: number;
    readonly rebufferFrequencyPerMinute: number;
    readonly totalSeeks: number;
    readonly averageSeekLatencyMs: number;
    readonly hasEndedNormally: boolean;
    readonly errorCount: number;
    readonly lastError?: string | undefined;
    readonly faultAttribution: StallAttribution | 'NONE';
    readonly isVmeDefect: boolean;
}
interface NormalizedDeliverySignals {
    readonly totalBytesRequested: number;
    readonly totalBytesReceived: number;
    readonly totalRequests: number;
    readonly failedRequests: number;
    readonly requestFailureRate: number;
    readonly averageRequestDurationMs: number;
    readonly estimatedThroughputBps: number;
    readonly throughputConfidence: number;
    readonly bufferLowEvents: number;
    readonly bufferCriticalEvents: number;
    readonly startupWaitDurationMs: number;
    readonly totalRebuffers: number;
    readonly recoveryCount: number;
    readonly isOnline: boolean;
    readonly networkType: NetworkType;
    readonly lastDeliveryError?: string | undefined;
}
interface NormalizedRuntimeSignals {
    readonly hasWebCodecs: ResourceAvailability;
    readonly hasWebWorkers: ResourceAvailability;
    readonly hasOffscreenCanvas: ResourceAvailability;
    readonly hasWasm: ResourceAvailability;
    readonly hardwareAcceleration: HardwareAccelerationSupport;
    readonly cpuCores: number | 'UNKNOWN';
    readonly memoryBudgetMb: number | 'UNKNOWN';
    readonly isThermalThrottled: boolean | 'UNKNOWN';
    readonly environment: 'BROWSER' | 'NODE' | 'WORKER' | 'CI_TEST' | 'UNKNOWN';
}
interface QoSSnapshot {
    readonly snapshotId: string;
    readonly sessionId: string;
    readonly timestamp: number;
    readonly overallClassification: QoSClassification;
    readonly qosScore: number;
    readonly primaryRootCause: QoSRootCause;
    readonly rootCauseConfidence: QoSConfidence;
    readonly activeRecommendations: readonly QoSRecommendation[];
    readonly dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>;
    readonly diagnostics: readonly QoSDiagnostic[];
    readonly playback: NormalizedPlaybackSignals;
    readonly delivery: NormalizedDeliverySignals;
    readonly runtime: NormalizedRuntimeSignals;
    readonly hasFatalFailure: boolean;
    readonly isEnvironmentDegraded: boolean;
}
interface DimensionThresholds {
    readonly maxStartupLatencyMs?: number | undefined;
    readonly maxAcceptableSeekLatencyMs?: number | undefined;
    readonly maxStallRatio?: number | undefined;
    readonly maxDroppedFrameRatio?: number | undefined;
    readonly minThroughputBpsForBitrateRatio?: number | undefined;
}
interface DimensionWeights {
    readonly STARTUP?: number | undefined;
    readonly BUFFERING?: number | undefined;
    readonly PLAYBACK_STABILITY?: number | undefined;
    readonly SEEKING?: number | undefined;
    readonly DELIVERY?: number | undefined;
    readonly NETWORK?: number | undefined;
    readonly DECODER?: number | undefined;
    readonly RESOURCE?: number | undefined;
    readonly COMPLETION?: number | undefined;
}
interface QoSConfig {
    readonly maxHistorySize?: number | undefined;
    readonly thresholds?: DimensionThresholds | undefined;
    readonly weights?: DimensionWeights | undefined;
    readonly customEnvironment?: ('BROWSER' | 'NODE' | 'WORKER' | 'CI_TEST' | 'UNKNOWN') | undefined;
}
interface QoSObservationInput {
    readonly sessionId?: string | undefined;
    readonly playbackTelemetry?: PlaybackTelemetry | undefined;
    readonly deliveryTelemetry?: DeliveryTelemetrySnapshot | undefined;
    readonly bufferingSnapshot?: BufferingSnapshot | undefined;
    readonly networkSnapshot?: NetworkConditionSnapshot | undefined;
    readonly capabilityProfile?: CapabilityProfile | undefined;
    readonly environmentContext?: StallEnvironmentContext | undefined;
}

/**
 * Universal Media Engine (VME) - Playback Event System (V2.1)
 * Strongly typed, framework-independent event emitter for playback lifecycle.
 */

interface PlaybackTimePayload {
    readonly currentTime: number;
    readonly duration: number;
}
interface PlaybackMetadataPayload {
    readonly duration: number;
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly videoCodec?: string | undefined;
    readonly audioCodec?: string | undefined;
}
interface PlaybackBufferingPayload {
    readonly bufferedAheadSeconds: number;
    readonly bufferedRanges: readonly {
        start: number;
        end: number;
    }[];
}
interface PlaybackSeekPayload {
    readonly targetTime: number;
    readonly previousTime: number;
}
interface PlaybackStallPayload {
    readonly stallDurationMs: number;
    readonly stallCount: number;
    readonly currentPosition: number;
    readonly attribution: 'MEDIA_STALL' | 'BACKGROUND_TAB' | 'CI_ENVIRONMENT' | 'GPU_COMPOSITOR';
}
interface PlaybackRecoveryPayload {
    readonly strategy: 'WAIT_FOR_BUFFER' | 'RETRY_PLAY' | 'RESEEK_POSITION' | 'RELOAD_SOURCE';
    readonly attemptIndex: number;
    readonly maxAttempts: number;
    readonly isSuccessful: boolean;
}

interface PlaybackEventMap {
    loadstart: {
        source: PlaybackMediaSource;
        timestamp: number;
    };
    loadedmetadata: PlaybackMetadataPayload;
    ready: {
        duration: number;
        timestamp: number;
    };
    play: {
        currentTime: number;
        timestamp: number;
    };
    pause: {
        currentTime: number;
        timestamp: number;
    };
    bufferingstart: PlaybackBufferingPayload;
    bufferingend: PlaybackBufferingPayload;
    seeking: PlaybackSeekPayload;
    seeked: PlaybackSeekPayload;
    timeupdate: PlaybackTimePayload;
    ended: {
        duration: number;
        totalPlaybackTimeMs: number;
        timestamp: number;
    };
    stall: PlaybackStallPayload;
    recovery: PlaybackRecoveryPayload;
    statechange: {
        previousState: PlaybackState;
        currentState: PlaybackState;
        timestamp: number;
    };
    error: {
        error: VmeError;
        state: PlaybackState;
        timestamp: number;
    };
    qosupdate: {
        snapshot: QoSSnapshot;
    };
    qosdegraded: {
        snapshot: QoSSnapshot;
        previousClassification: QoSClassification;
        currentClassification: QoSClassification;
    };
    qosrecovered: {
        snapshot: QoSSnapshot;
        previousClassification: QoSClassification;
        currentClassification: QoSClassification;
    };
    diagnostic: {
        diagnostic: QoSDiagnostic;
    };
    disposed: {
        timestamp: number;
    };
}
type PlaybackEventType = keyof PlaybackEventMap;
type PlaybackEventListener<T extends PlaybackEventType> = (event: PlaybackEventMap[T]) => void;
interface PlaybackEventSubscription {
    unsubscribe(): void;
}
declare class PlaybackEventEmitter {
    private readonly _listeners;
    private _isDisposed;
    on<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription;
    once<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription;
    emit<T extends PlaybackEventType>(type: T, payload: PlaybackEventMap[T]): void;
    removeAllListeners(): void;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Playback Stall Recovery (V2.1)
 * Bounded, safe stall recovery policies.
 * Never alters media timestamps, never triggers re-encoding or replanning.
 */
type RecoveryStrategy = 'WAIT_FOR_BUFFER' | 'RETRY_PLAY' | 'RESEEK_POSITION' | 'RELOAD_SOURCE';
interface RecoveryAction {
    readonly strategy: RecoveryStrategy;
    readonly attemptIndex: number;
    readonly maxAttempts: number;
    readonly shouldExecute: boolean;
    readonly isFinalAttempt: boolean;
}
declare class StallRecoveryManager {
    private _attemptIndex;
    private readonly _maxAttempts;
    private readonly _strategies;
    constructor(options?: {
        maxAttempts?: number;
        strategies?: readonly RecoveryStrategy[];
    });
    get attemptIndex(): number;
    get maxAttempts(): number;
    get hasExceededMaxAttempts(): boolean;
    /**
     * Evaluates the next recovery action to execute.
     */
    nextRecoveryAction(): RecoveryAction;
    /**
     * Resets recovery state after successful playback progress.
     */
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Playback Adapter Port (V2.1)
 * Platform-neutral SPI for playback engine backends (Browser, Node, Android, iOS, WASM).
 */

interface PlaybackAdapterEventListener {
    onLoadedMetadata?(metadata: {
        duration: number;
        width?: number;
        height?: number;
    }): void;
    onCanPlay?(): void;
    onPlaying?(): void;
    onPaused?(): void;
    onWaiting?(): void;
    onSeeking?(): void;
    onSeeked?(): void;
    onTimeUpdate?(currentTime: number, duration: number): void;
    onProgress?(bufferedRanges: readonly BufferedTimeRange[]): void;
    onEnded?(): void;
    onError?(error: Error): void;
}
interface PlaybackEngineAdapter {
    readonly id: string;
    /**
     * Binds adapter event listener callbacks.
     */
    setEventListener(listener: PlaybackAdapterEventListener): void;
    /**
     * Loads a media source into the playback engine.
     */
    load(source: PlaybackMediaSource): Promise<void>;
    /**
     * Starts or resumes playback.
     */
    play(): Promise<void>;
    /**
     * Pauses active playback.
     */
    pause(): Promise<void>;
    /**
     * Seeks to a target playback position in seconds.
     */
    seek(timeSeconds: number): Promise<void>;
    /**
     * Stops playback and resets position.
     */
    stop(): Promise<void>;
    /**
     * Returns current playback position in seconds.
     */
    getCurrentTime(): number;
    /**
     * Returns total media duration in seconds.
     */
    getDuration(): number;
    /**
     * Returns currently buffered time ranges.
     */
    getBuffered(): readonly BufferedTimeRange[];
    /**
     * Idempotently releases all underlying adapter resources.
     */
    dispose(): Promise<void> | void;
}

/**
 * Universal Media Engine (VME) - Delivery Source Port (V2.2)
 * Framework-independent port for media delivery and range-based data fetching.
 * Clean of browser DOM, vendor CDN, or streaming protocol specifics.
 */
interface DeliveryRequest {
    readonly uri: string;
    readonly startByte?: number | undefined;
    readonly endByte?: number | undefined;
    readonly timeoutMs?: number | undefined;
    readonly signal?: AbortSignal | undefined;
    readonly headers?: Readonly<Record<string, string>> | undefined;
}
interface DeliveryResponse {
    readonly bytes: Uint8Array;
    readonly totalSizeBytes?: number | undefined;
    readonly mimeType?: string | undefined;
    readonly durationMs: number;
    readonly status: number;
}
interface DeliverySourceAdapter {
    requestRange(request: DeliveryRequest): Promise<DeliveryResponse>;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Throughput Estimator (V2.2)
 * Bounded, outlier-resistant network throughput estimator.
 * Framework-independent with zero external or DOM dependencies.
 */
interface ThroughputSample {
    readonly bytes: number;
    readonly durationMs: number;
    readonly timestamp: number;
    readonly bps: number;
}
interface ThroughputEstimatorConfig {
    readonly maxSamples?: number | undefined;
    readonly minDurationMs?: number | undefined;
    readonly minBytes?: number | undefined;
}
declare class ThroughputEstimator {
    private readonly _maxSamples;
    private readonly _minDurationMs;
    private readonly _minBytes;
    private readonly _samples;
    constructor(config?: ThroughputEstimatorConfig);
    /**
     * Records a completed network transfer sample.
     * Returns true if sample was valid and accepted.
     */
    addSample(bytes: number, durationMs: number): boolean;
    /**
     * Returns current estimated throughput in bits per second (bps).
     * Applies trimmed outlier rejection and exponential weighting.
     */
    getEstimatedBps(): number;
    /**
     * Returns confidence score between 0.0 (no data) and 1.0 (statistically reliable).
     */
    getConfidence(): number;
    getSampleCount(): number;
    getSamples(): readonly ThroughputSample[];
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Buffer Policy & Targets (V2.2)
 * Framework-independent buffer evaluation policy and target configuration.
 * Purely declarative reasoning: does not perform network requests or modify media.
 */

type BufferDecision = 'START_PLAYBACK' | 'STARTUP_WAIT' | 'BUFFER_ENOUGH' | 'BUFFER_LOW' | 'BUFFER_CRITICAL' | 'RECOVERY_REQUIRED';
interface BufferTargetsConfig {
    readonly minBufferSeconds?: number | undefined;
    readonly targetBufferSeconds?: number | undefined;
    readonly maxBufferSeconds?: number | undefined;
    readonly startupMinBufferSeconds?: number | undefined;
    readonly criticalThresholdSeconds?: number | undefined;
    readonly memoryConstrainedMaxBufferSeconds?: number | undefined;
}
interface BufferEvaluationContext {
    readonly bufferedAheadSeconds: number;
    readonly playbackState: PlaybackState;
    readonly isStartup?: boolean | undefined;
    readonly stallCount?: number | undefined;
    readonly estimatedThroughputBps?: number | undefined;
    readonly isMemoryConstrained?: boolean | undefined;
    readonly isOnline?: boolean | undefined;
}
interface BufferEvaluationResult {
    readonly decision: BufferDecision;
    readonly bufferedAheadSeconds: number;
    readonly targetBufferSeconds: number;
    readonly minBufferSeconds: number;
    readonly maxBufferSeconds: number;
    readonly isBufferLow: boolean;
    readonly isBufferCritical: boolean;
    readonly reason: string;
}
declare class BufferPolicy {
    private readonly _minBufferSeconds;
    private readonly _targetBufferSeconds;
    private readonly _maxBufferSeconds;
    private readonly _startupMinBufferSeconds;
    private readonly _criticalThresholdSeconds;
    private readonly _memoryConstrainedMaxBufferSeconds;
    constructor(config?: BufferTargetsConfig);
    get minBufferSeconds(): number;
    get targetBufferSeconds(): number;
    get maxBufferSeconds(): number;
    get startupMinBufferSeconds(): number;
    get criticalThresholdSeconds(): number;
    evaluate(context: BufferEvaluationContext): BufferEvaluationResult;
}

/**
 * Universal Media Engine (VME) - Delivery Retry Policy (V2.2)
 * Bounded retry logic for network and delivery operations with backoff and cancellation.
 */
interface DeliveryRetryConfig {
    readonly maxRetries?: number | undefined;
    readonly initialBackoffMs?: number | undefined;
    readonly maxBackoffMs?: number | undefined;
    readonly backoffMultiplier?: number | undefined;
}
declare class DeliveryRetryPolicy {
    private readonly _maxRetries;
    private readonly _initialBackoffMs;
    private readonly _maxBackoffMs;
    private readonly _backoffMultiplier;
    private _isDisposed;
    constructor(config?: DeliveryRetryConfig);
    get maxRetries(): number;
    computeBackoffMs(attemptIndex: number): number;
    executeWithRetry<T>(operation: (attempt: number) => Promise<T>, signal?: AbortSignal): Promise<T>;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Delivery Events (V2.2)
 * Strongly typed events emitted by the DeliveryController.
 */

interface DeliveryEventMap {
    bufferlow: {
        bufferedAheadSeconds: number;
        minBufferSeconds: number;
        timestamp: number;
    };
    buffercritical: {
        bufferedAheadSeconds: number;
        criticalThresholdSeconds: number;
        timestamp: number;
    };
    throughputupdate: {
        estimatedBps: number;
        confidence: number;
        sampleCount: number;
        timestamp: number;
    };
    networkchange: NetworkConditionSnapshot;
    deliverysuccess: {
        uri: string;
        receivedBytes: number;
        durationMs: number;
        timestamp: number;
    };
    deliveryfailure: {
        uri: string;
        error: string;
        durationMs: number;
        isRetryable: boolean;
        timestamp: number;
    };
}
type DeliveryEventType = keyof DeliveryEventMap;
type DeliveryEventListener<T extends DeliveryEventType> = (event: DeliveryEventMap[T]) => void;
interface DeliveryEventSubscription {
    unsubscribe(): void;
}
declare class DeliveryEventEmitter {
    private readonly _listeners;
    private _isDisposed;
    on<T extends DeliveryEventType>(type: T, listener: DeliveryEventListener<T>): DeliveryEventSubscription;
    emit<T extends DeliveryEventType>(type: T, payload: DeliveryEventMap[T]): void;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - DeliveryController (V2.2)
 * Framework-independent delivery layer coordinating buffer policy, throughput estimation,
 * network observation, bounded retry, and delivery telemetry.
 */

interface DeliveryControllerOptions {
    readonly bufferConfig?: BufferTargetsConfig | undefined;
    readonly throughputConfig?: ThroughputEstimatorConfig | undefined;
    readonly retryConfig?: DeliveryRetryConfig | undefined;
    readonly sourceAdapter?: DeliverySourceAdapter | undefined;
}
declare class DeliveryController {
    private readonly _bufferPolicy;
    private readonly _throughputEstimator;
    private readonly _networkObserver;
    private readonly _telemetry;
    private readonly _retryPolicy;
    private readonly _events;
    private readonly _sourceAdapter;
    private _isDisposed;
    constructor(options?: DeliveryControllerOptions);
    static create(options?: DeliveryControllerOptions): DeliveryController;
    get bufferPolicy(): BufferPolicy;
    get throughputEstimator(): ThroughputEstimator;
    get networkObserver(): NetworkConditionObserver;
    on<T extends DeliveryEventType>(type: T, listener: DeliveryEventListener<T>): DeliveryEventSubscription;
    evaluateBuffer(context: BufferEvaluationContext): BufferEvaluationResult;
    recordTransferSample(bytes: number, durationMs: number): void;
    requestRange(request: DeliveryRequest): Promise<DeliveryResponse>;
    getTelemetry(): DeliveryTelemetrySnapshot;
    getNetworkSnapshot(): NetworkConditionSnapshot;
    private throwIfDisposed;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - QoS Metric Aggregator (V2.3)
 * Normalizes multi-source telemetry signals, calculates bounded rolling ratios,
 * guards against division by zero/NaN, and maintains deterministic bounded history.
 * Pure platform-agnostic TypeScript.
 */

declare class QoSAggregator {
    private readonly _maxHistorySize;
    private readonly _history;
    constructor(maxHistorySize?: number);
    get maxHistorySize(): number;
    get history(): readonly QoSSnapshot[];
    /**
     * Normalizes playback telemetry signals with mathematical safety.
     */
    normalizePlayback(input?: QoSObservationInput): NormalizedPlaybackSignals;
    /**
     * Normalizes delivery and network telemetry signals with mathematical safety.
     */
    normalizeDelivery(input?: QoSObservationInput): NormalizedDeliverySignals;
    /**
     * Normalizes runtime capability signals.
     */
    normalizeRuntime(input?: QoSObservationInput, defaultEnv?: 'BROWSER' | 'NODE' | 'WORKER' | 'CI_TEST' | 'UNKNOWN'): NormalizedRuntimeSignals;
    /**
     * Appends an immutable snapshot to rolling history with deterministic eviction.
     */
    pushSnapshot(snapshot: QoSSnapshot): void;
    /**
     * Clears historical snapshots.
     */
    reset(): void;
}

/**
 * Universal Media Engine (VME) - QoS Dimension Analyzer (V2.3)
 * Evaluates the 9 independent QoS dimensions deterministically:
 * STARTUP, BUFFERING, PLAYBACK_STABILITY, SEEKING, DELIVERY,
 * NETWORK, DECODER, RESOURCE, COMPLETION.
 * Pure platform-agnostic TypeScript.
 */

interface QoSAnalyzerOptions {
    readonly thresholds?: DimensionThresholds | undefined;
}
declare class QoSAnalyzer {
    private readonly _thresholds;
    constructor(options?: QoSAnalyzerOptions);
    /**
     * Evaluates all 9 dimensions and returns an immutable record.
     */
    evaluateAll(playback: NormalizedPlaybackSignals, delivery: NormalizedDeliverySignals, runtime: NormalizedRuntimeSignals): Readonly<Record<QoSDimension, DimensionEvaluation>>;
    evaluateStartup(playback: NormalizedPlaybackSignals, delivery: NormalizedDeliverySignals): DimensionEvaluation;
    evaluateBuffering(playback: NormalizedPlaybackSignals, delivery: NormalizedDeliverySignals): DimensionEvaluation;
    evaluatePlaybackStability(playback: NormalizedPlaybackSignals): DimensionEvaluation;
    evaluateSeeking(playback: NormalizedPlaybackSignals): DimensionEvaluation;
    evaluateDelivery(delivery: NormalizedDeliverySignals): DimensionEvaluation;
    evaluateNetwork(delivery: NormalizedDeliverySignals): DimensionEvaluation;
    evaluateDecoder(playback: NormalizedPlaybackSignals, runtime: NormalizedRuntimeSignals): DimensionEvaluation;
    evaluateResource(runtime: NormalizedRuntimeSignals): DimensionEvaluation;
    evaluateCompletion(playback: NormalizedPlaybackSignals): DimensionEvaluation;
}

/**
 * Universal Media Engine (VME) - QoS Deterministic Classifier & Score Engine (V2.3)
 * Calculates deterministic QoS scores and overall classifications with strict failure priority.
 * Pure platform-agnostic TypeScript.
 */

interface QoSClassifierOptions {
    readonly weights?: DimensionWeights | undefined;
}
declare class QoSClassifier {
    private readonly _weights;
    constructor(options?: QoSClassifierOptions);
    get weights(): Required<DimensionWeights>;
    /**
     * Computes the deterministic weighted QoS score (0.0 to 100.0).
     * Formula: Score = sum(weight_i * dimensionScore_i)
     */
    calculateQoSScore(dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>): number;
    /**
     * Deterministically classifies overall session quality respecting fatal failure precedence.
     */
    classify(dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>, playback: NormalizedPlaybackSignals, calculatedScore: number): {
        overallClassification: QoSClassification;
        hasFatalFailure: boolean;
    };
}

/**
 * Universal Media Engine (VME) - QoS Root-Cause Diagnostics & Recommendation Engine (V2.3)
 * Correlates multi-source evidence, separates host/environment degradation,
 * calculates diagnostic confidence, and produces declarative actionable recommendations.
 * Pure platform-agnostic TypeScript.
 */

declare class QoSDiagnosticsEngine {
    /**
     * Evaluates all signals and returns structured diagnostics, primary root cause, and recommendations.
     */
    diagnose(_dimensions: Readonly<Record<QoSDimension, DimensionEvaluation>>, playback: NormalizedPlaybackSignals, delivery: NormalizedDeliverySignals, runtime: NormalizedRuntimeSignals, isCiEnvironment?: boolean): {
        diagnostics: readonly QoSDiagnostic[];
        primaryRootCause: QoSRootCause;
        rootCauseConfidence: QoSConfidence;
        activeRecommendations: readonly QoSRecommendation[];
        isEnvironmentDegraded: boolean;
    };
}

/**
 * Universal Media Engine (VME) - QoS Event Emitter & Types (V2.3)
 * Lightweight, strongly typed event emitter for QoS observations and health transitions.
 * Pure platform-agnostic TypeScript.
 */

interface QoSEventMap {
    readonly qosupdate: {
        readonly snapshot: QoSSnapshot;
    };
    readonly qosdegraded: {
        readonly snapshot: QoSSnapshot;
        readonly previousClassification: QoSClassification;
        readonly currentClassification: QoSClassification;
    };
    readonly qosrecovered: {
        readonly snapshot: QoSSnapshot;
        readonly previousClassification: QoSClassification;
        readonly currentClassification: QoSClassification;
    };
    readonly diagnostic: {
        readonly diagnostic: QoSDiagnostic;
    };
    readonly disposed: {
        readonly timestamp: number;
    };
}
type QoSEventType = keyof QoSEventMap;
type QoSEventListener<T extends QoSEventType> = (event: QoSEventMap[T]) => void;
interface QoSEventSubscription {
    readonly unsubscribe: () => void;
}
declare class QoSEventEmitter {
    private readonly _listeners;
    on<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
    once<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
    emit<T extends QoSEventType>(type: T, event: QoSEventMap[T]): void;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - PlaybackQoSEngine Subsystem Coordinator (V2.3)
 * Framework-independent intelligence layer coordinating QoS observation,
 * metric aggregation, 9-dimension analysis, deterministic classification,
 * root-cause diagnostics, declarative recommendations, and bounded snapshot history.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PlaybackQoS {
    readonly currentSnapshot: QoSSnapshot;
    getSnapshot(): QoSSnapshot;
    getDiagnostics(): readonly QoSDiagnostic[];
    getRecommendations(): readonly QoSRecommendation[];
    getHistory(): readonly QoSSnapshot[];
    evaluate(input?: QoSObservationInput): QoSSnapshot;
    on<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
    once<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
    dispose(): void;
}
interface PlaybackQoSEngineOptions {
    readonly sessionId?: string | undefined;
    readonly config?: QoSConfig | undefined;
}
declare class PlaybackQoSEngine implements PlaybackQoS {
    private readonly _sessionId;
    private readonly _config;
    private readonly _aggregator;
    private readonly _analyzer;
    private readonly _classifier;
    private readonly _diagnosticsEngine;
    private readonly _events;
    private _currentSnapshot;
    private _isDisposed;
    private _snapshotCounter;
    constructor(options?: PlaybackQoSEngineOptions);
    static create(options?: PlaybackQoSEngineOptions): PlaybackQoSEngine;
    get currentSnapshot(): QoSSnapshot;
    get sessionId(): string;
    getSnapshot(): QoSSnapshot;
    getDiagnostics(): readonly QoSDiagnostic[];
    getRecommendations(): readonly QoSRecommendation[];
    getHistory(): readonly QoSSnapshot[];
    on<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
    once<T extends QoSEventType>(type: T, listener: QoSEventListener<T>): QoSEventSubscription;
    /**
     * Processes new telemetry observations, produces an immutable QoSSnapshot,
     * records it in bounded history, and emits state transition events when quality changes.
     */
    evaluate(input?: QoSObservationInput): QoSSnapshot;
    /**
     * Disposes all QoS engine resources, unbinds listeners, and clears historical cache.
     */
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - PlaybackController (V2.1)
 * Framework-independent controller coordinating playback lifecycle, state transitions,
 * buffering observation, stall detection, safe recovery, and telemetry.
 */

interface PlaybackControllerOptions {
    readonly adapter?: PlaybackEngineAdapter | undefined;
    readonly deliveryController?: DeliveryController | undefined;
    readonly qosEngine?: PlaybackQoSEngine | undefined;
    readonly qosConfig?: QoSConfig | undefined;
    readonly autoPlay?: boolean | undefined;
    readonly stallThresholdMs?: number | undefined;
    readonly maxRecoveryAttempts?: number | undefined;
    readonly environmentContext?: StallEnvironmentContext | undefined;
    readonly sessionId?: string | undefined;
}
declare class PlaybackController {
    private readonly _stateMachine;
    private readonly _events;
    private readonly _bufferingTracker;
    private readonly _stallDetector;
    private readonly _recoveryManager;
    private readonly _telemetry;
    private readonly _delivery;
    private readonly _qos;
    private readonly _adapter;
    private _currentSource;
    private _options;
    private _isDisposed;
    constructor(options?: PlaybackControllerOptions);
    static create(options?: PlaybackControllerOptions): PlaybackController;
    get delivery(): DeliveryController;
    get qos(): PlaybackQoSEngine;
    get state(): PlaybackState;
    get currentSource(): PlaybackMediaSource | null;
    get currentTime(): number;
    get duration(): number;
    on<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription;
    once<T extends PlaybackEventType>(type: T, listener: PlaybackEventListener<T>): PlaybackEventSubscription;
    load(input: unknown): Promise<void>;
    play(): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    seek(targetTimeSeconds: number): Promise<void>;
    stop(): Promise<void>;
    getBufferingSnapshot(): BufferingSnapshot;
    getTelemetry(): PlaybackTelemetry;
    getQoSSnapshot(): QoSSnapshot;
    evaluateQoS(): QoSSnapshot;
    /**
     * Internal hook for checking stalls and triggering bounded recovery.
     */
    evaluateStallCheck(env?: StallEnvironmentContext): void;
    private executeStallRecovery;
    private onSeekCompleted;
    private createAdapterEventListener;
    private handleError;
    private emitStateChange;
    private throwIfDisposed;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - MediaAsset Contract
 * Logical media entity contract, independent of physical storage and execution handles.
 */

interface MediaAsset {
    readonly id: MediaAssetId;
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly source: MediaSource;
    readonly representationSetId?: RepresentationSetId;
    readonly metadata?: Readonly<Record<string, unknown>>;
}

/**
 * Universal Media Engine (VME) - Operation State Machine Types
 * Strongly typed operation lifecycle states, transition records, and terminal state predicates.
 */

type OperationState = 'queued' | 'analyzing' | 'planned' | 'processing' | 'validating' | 'uploading' | 'paused' | 'cancelling' | 'completed' | 'failed' | 'cancelled';
interface StateTransitionRecord$1 {
    readonly operationId: MediaOperationId;
    readonly fromState: OperationState;
    readonly toState: OperationState;
    readonly timestamp: string;
    readonly reason?: string;
}
declare const TERMINAL_OPERATION_STATES: ReadonlySet<OperationState>;
declare function isTerminalState(state: OperationState): boolean;

/**
 * Universal Media Engine (VME) - Progress Types & Policy Contracts
 * Strongly typed lifecycle stages, normalized progress snapshots, and policy-driven stage weights.
 */

type LifecycleStage = 'analyzing' | 'planning' | 'processing' | 'validating' | 'uploading';
interface ProgressWeightPolicy {
    readonly name: string;
    readonly stageWeights: Readonly<Record<LifecycleStage, number>>;
}
type ProgressPolicy = ProgressWeightPolicy;
declare const VIDEO_TRANSCODE_PROGRESS_POLICY: ProgressWeightPolicy;
declare const DIRECT_UPLOAD_PROGRESS_POLICY: ProgressWeightPolicy;
declare const FAST_TRIM_PROGRESS_POLICY: ProgressWeightPolicy;
declare const IMAGE_PROCESSING_PROGRESS_POLICY: ProgressWeightPolicy;
declare const THUMBNAIL_GENERATION_PROGRESS_POLICY: ProgressWeightPolicy;
interface ProgressSnapshot {
    readonly operationId: MediaOperationId;
    readonly state: OperationState;
    readonly stage?: LifecycleStage | undefined;
    readonly stageProgress?: number | undefined;
    readonly overallProgress: number;
    readonly isIndeterminate: boolean;
    readonly attempt: number;
    readonly timestamp: string;
    readonly detail?: string | undefined;
}
interface ProgressUpdate {
    readonly stage: LifecycleStage;
    readonly stageProgress?: number | undefined;
    readonly isIndeterminate?: boolean | undefined;
    readonly detail?: string | undefined;
    readonly timestamp?: string | undefined;
}

/**
 * Universal Media Engine (VME) - Queue Entry Models & Effective Priority Calculation
 * Strongly typed queue entries, priority levels, base weights, and aging rates.
 */

type OperationPriority = 'HIGH' | 'NORMAL' | 'LOW' | 'BACKGROUND';
declare const PRIORITY_BASE_WEIGHTS: Readonly<Record<OperationPriority, number>>;
declare const PRIORITY_AGING_RATES: Readonly<Record<OperationPriority, number>>;
interface QueueEntry {
    readonly operationId: MediaOperationId;
    readonly assetId: MediaAssetId;
    readonly declaredPriority: OperationPriority;
    readonly queuedAt: string;
    readonly isEligible?: boolean | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
declare function calculateEffectivePriority(entry: QueueEntry, now?: number | Date, baseWeights?: Readonly<Record<OperationPriority, number>>, agingRates?: Readonly<Record<OperationPriority, number>>): number;

/**
 * Universal Media Engine (VME) - Persisted Record Contracts & Validation
 * Defines durable operation records, source recoverability states, and corrupt-record validation.
 */

type SourceRecoveryStatus = 'RECOVERABLE' | 'RECOVERY_BLOCKED';
type RecoveryClassification = 'RECOVERABLE' | 'RECOVERY_BLOCKED' | 'CORRUPT_RECORD';
interface SourceReferenceMetadata {
    readonly referenceType: 'durable_storage' | 'durable_uri' | 'ephemeral_browser_file' | 'custom';
    readonly identifier?: string | undefined;
    readonly uri?: string | undefined;
    readonly sizeBytes?: number | undefined;
    readonly mimeType?: string | undefined;
    readonly name?: string | undefined;
    readonly lastModified?: number | undefined;
}
interface PersistedOperationRecord {
    readonly operationId: MediaOperationId;
    readonly assetId: MediaAssetId;
    readonly state: OperationState;
    readonly declaredPriority: OperationPriority;
    readonly queuedAt: string;
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly currentStage?: LifecycleStage | undefined;
    readonly stageProgress?: number | undefined;
    readonly overallProgress: number;
    readonly attempt: number;
    readonly sourceReference: SourceReferenceMetadata;
    readonly sourceRecoveryStatus: SourceRecoveryStatus;
    readonly processingCheckpoint?: {
        readonly isResumable: boolean;
        readonly checkpointData?: Readonly<Record<string, unknown>> | undefined;
    } | undefined;
    readonly uploadMetadata?: {
        readonly uploadId?: string | undefined;
        readonly bytesUploaded?: number | undefined;
        readonly totalBytes?: number | undefined;
    } | undefined;
    readonly retryMetadata?: {
        readonly retryCount: number;
        readonly maxRetries: number;
        readonly lastError?: VmeErrorDetails | undefined;
    } | undefined;
    readonly lastError?: VmeErrorDetails | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
interface ClassifiedOperation {
    readonly record: PersistedOperationRecord;
    readonly classification: RecoveryClassification;
    readonly reason: string;
}
interface RecoveryScanResult {
    readonly totalScanned: number;
    readonly recoverable: readonly ClassifiedOperation[];
    readonly recoveryBlocked: readonly ClassifiedOperation[];
    readonly corrupt: readonly {
        readonly rawRecord: unknown;
        readonly reason: string;
    }[];
}
declare function validatePersistedRecord(raw: unknown): {
    isValid: true;
    record: PersistedOperationRecord;
} | {
    isValid: false;
    reason: string;
};

/**
 * Universal Media Engine (VME) - Persistence Port
 * Framework-independent storage interface for durable operation lifecycles and recovery scans.
 */

interface OperationPersistencePort {
    saveOperation(record: PersistedOperationRecord): Promise<void>;
    getOperation(operationId: MediaOperationId): Promise<PersistedOperationRecord | undefined>;
    updateOperation(record: PersistedOperationRecord): Promise<void>;
    deleteOperation(operationId: MediaOperationId): Promise<boolean>;
    listNonTerminalOperations(): Promise<readonly PersistedOperationRecord[]>;
    listAllOperations(): Promise<readonly PersistedOperationRecord[]>;
    clear(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - MediaOperation Contract
 * Logical identity and lifecycle contract for a VME media operation.
 * Connects MediaAsset -> MediaOperation -> ProcessingPlan -> ProcessingResult -> ValidationResult -> MediaArtifact(s).
 */

type MediaOperationKind = 'analyze' | 'process' | 'transcode' | 'thumbnail' | 'validate' | 'composite' | 'custom';
interface MediaOperation {
    readonly id: MediaOperationId;
    readonly assetId: MediaAssetId;
    readonly kind: MediaOperationKind;
    readonly planId?: ProcessingPlanId;
    readonly createdAt: string;
    readonly startedAt?: string;
    readonly completedAt?: string;
    readonly metadata?: Readonly<Record<string, unknown>>;
}

/**
 * Universal Media Engine (VME) - Analyzer Port
 * Dependency inversion port interface for media analysis.
 */

interface MediaAnalyzerPort {
    analyze(source: MediaSource, context: OperationContext): Promise<MediaAnalysis>;
}

/**
 * Universal Media Engine (VME) - Planner Port
 * Dependency inversion port interface for processing planning.
 */

interface PlanInput {
    readonly analysis: MediaAnalysis;
    readonly capabilities: CapabilityProfile;
    readonly qualityPolicy: QualityPolicy;
    readonly resourcePolicy: ResourcePolicy;
    readonly retryPolicy: RetryPolicy;
}
interface MediaPlannerPort {
    createPlan(input: PlanInput, context: OperationContext): Promise<ProcessingPlan>;
}

/**
 * Universal Media Engine (VME) - Processing & Thumbnail Result Contracts
 * Actual execution outputs and facts.
 */

interface ProcessingMetrics {
    readonly executionTimeMs: number;
    readonly memoryPeakMb?: number;
    readonly cpuTimeMs?: number;
}
interface ProcessingResult {
    readonly operationId: MediaOperationId;
    readonly planId: ProcessingPlanId;
    readonly producedArtifacts: readonly MediaArtifact[];
    readonly actualFormat: string;
    readonly actualResolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly actualBitrateBps?: number;
    readonly actualDurationSeconds?: number;
    readonly processingMetrics: ProcessingMetrics;
    readonly compressionRatio?: number;
    readonly warnings: readonly string[];
}
type ThumbnailKind = 'thumbnail' | 'poster' | 'animated_preview';
interface ThumbnailItem {
    readonly kind: ThumbnailKind;
    readonly format: string;
    readonly width: number;
    readonly height: number;
    readonly sizeBytes: number;
    readonly artifactId?: MediaArtifactId;
    readonly timestampOffsetSeconds?: number;
}
interface ThumbnailResult {
    readonly assetId: MediaAssetId;
    readonly thumbnails: readonly ThumbnailItem[];
}

/**
 * Universal Media Engine (VME) - Processor Port
 * Dependency inversion port interface for media processing execution.
 */

interface MediaProcessorPort {
    process(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult>;
}

/**
 * Universal Media Engine (VME) - Media Storage Port
 * Dependency inversion port interface for media storage and upload adapters.
 */

interface UploadMetadata {
    readonly filename?: string | undefined;
    readonly mimeType?: string | undefined;
    readonly sizeBytes?: number | undefined;
    readonly [key: string]: unknown;
}
interface UploadResult {
    readonly status: 'success' | 'failed' | 'cancelled';
    readonly remoteUri?: string | undefined;
    readonly bytesTransferred?: number | undefined;
    readonly totalBytes?: number | undefined;
    readonly durationMs?: number | undefined;
    readonly error?: Error | undefined;
}
interface MediaStorageAdapter {
    readonly id: string;
    upload(payload: OutputPayload, metadata: UploadMetadata, signal?: AbortSignal): Promise<UploadResult>;
}

/**
 * Universal Media Engine (VME) - Validator Port
 * Dependency inversion port interface for processing result validation.
 */

interface MediaValidationProbePort {
    probeDecode(payload: OutputPayload, expected: {
        readonly width: number;
        readonly height: number;
        readonly codec: string;
    }, context: OperationContext): Promise<{
        readonly canDecodeFirstFrame: boolean;
        readonly playbackError?: string;
    }>;
}
interface MediaValidatorPort {
    validate(result: ProcessingResult, context: OperationContext, plan?: ProcessingPlan): Promise<ValidationResult>;
}

/**
 * Universal Media Engine (VME) - OperationProgress Contract
 * Serializable progress information with explicit stage support and optional metrics.
 */

type OperationStage = 'analyzing' | 'planning' | 'processing' | 'validating';
interface OperationProgress {
    readonly stage?: OperationStage;
    readonly phase?: string;
    readonly percentage?: number;
    readonly processedFrames?: number;
    readonly estimatedRemainingTimeMs?: number;
    readonly operationId?: MediaOperationId;
    readonly completedAmount?: number;
    readonly totalAmount?: number;
    readonly throughputBps?: number;
    readonly etaSeconds?: number;
    readonly timestamp?: string;
    readonly isUnknown?: boolean;
}

type MediaInputSource = MediaSource | File | Blob | Uint8Array | ArrayBuffer | MediaPayload | ByteReadablePayload;
interface MediaSegment {
    readonly startTimeSeconds: number;
    readonly endTimeSeconds: number;
}
interface MediaEngineConfig {
    readonly analyzer: MediaAnalyzerPort;
    readonly planner: MediaPlannerPort;
    readonly processor: MediaProcessorPort;
    readonly validator: MediaValidatorPort;
    readonly eventSink?: VmeEventSink | undefined;
    readonly defaultCapabilities?: CapabilityProfile | undefined;
    readonly defaultQualityPolicy?: QualityPolicy | undefined;
    readonly defaultResourcePolicy?: ResourcePolicy | undefined;
    readonly defaultRetryPolicy?: RetryPolicy | undefined;
    readonly persistence?: OperationPersistencePort | undefined;
    readonly maxConcurrentProcessing?: number | undefined;
    readonly maxConcurrentUploads?: number | undefined;
    readonly maxMemoryBudgetBytes?: number | undefined;
    readonly progressWeightPolicy?: ProgressWeightPolicy | undefined;
    readonly clock?: (() => number) | undefined;
}
interface VmeEngineOptions {
    readonly backendPreference?: 'worker' | 'direct' | 'auto' | undefined;
    readonly enableWorker?: boolean | undefined;
    readonly workerUrl?: string | URL | undefined;
    readonly workerFactory?: (() => Worker) | undefined;
    readonly customBackends?: readonly MediaProcessingBackend[] | undefined;
    readonly maxConcurrentOperations?: number | undefined;
    readonly maxConcurrentProcessing?: number | undefined;
    readonly maxConcurrentUploads?: number | undefined;
    readonly maxMemoryBudgetBytes?: number | undefined;
    readonly clock?: (() => number) | undefined;
    readonly defaultQualityPolicy?: QualityPolicy | undefined;
    readonly defaultResourcePolicy?: ResourcePolicy | undefined;
    readonly defaultRetryPolicy?: RetryPolicy | undefined;
    readonly defaultCapabilities?: CapabilityProfile | undefined;
    readonly eventSink?: VmeEventSink | undefined;
    readonly defaultStorageAdapter?: MediaStorageAdapter | undefined;
    readonly analyzer?: MediaAnalyzerPort | undefined;
    readonly planner?: MediaPlannerPort | undefined;
    readonly processor?: MediaProcessorPort | undefined;
    readonly validator?: MediaValidatorPort | undefined;
    readonly persistence?: OperationPersistencePort | undefined;
    readonly progressWeightPolicy?: ProgressWeightPolicy | undefined;
}
interface AnalyzeOptions {
    readonly signal?: AbortSignal | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
interface PlanOptions {
    readonly signal?: AbortSignal | undefined;
    readonly qualityPolicy?: QualityPolicy | undefined;
    readonly resourcePolicy?: ResourcePolicy | undefined;
    readonly retryPolicy?: RetryPolicy | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
interface ProcessOptions {
    readonly signal?: AbortSignal | undefined;
    readonly qualityPolicy?: QualityPolicy | undefined;
    readonly resourcePolicy?: ResourcePolicy | undefined;
    readonly retryPolicy?: RetryPolicy | undefined;
    readonly selectedSegment?: MediaSegment | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
    readonly onProgress?: ((progress: OperationProgress) => void) | undefined;
    readonly preferredBackendId?: string | undefined;
}
interface BatchProcessOptions extends ProcessOptions {
    /** Callback fired whenever an individual video in the batch reports progress */
    readonly onItemProgress?: ((itemIndex: number, progress: OperationProgress) => void) | undefined;
    /** Callback fired when overall batch progress advances or items complete */
    readonly onBatchProgress?: ((completedCount: number, totalCount: number, overallRatio: number) => void) | undefined;
    /** Optional concurrency override for this specific batch */
    readonly maxConcurrency?: number | undefined;
}
interface ValidateOptions {
    readonly signal?: AbortSignal | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
interface ThumbnailOptions {
    readonly timeOffsetSeconds?: number | undefined;
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly format?: 'image/jpeg' | 'image/png' | 'image/webp' | undefined;
    readonly quality?: number | undefined;
    readonly signal?: AbortSignal | undefined;
}
interface UploadOptions {
    readonly signal?: AbortSignal | undefined;
    readonly metadata?: UploadMetadata | undefined;
    readonly storageAdapter?: MediaStorageAdapter | undefined;
}
interface EngineProcessingResult {
    readonly operationId: MediaOperationId;
    readonly assetId: MediaAssetId;
    readonly artifact: MediaArtifact;
    readonly payload: OutputPayload;
    readonly mimeType: string;
    readonly sizeBytes: number;
    readonly durationSeconds: number;
    readonly isCertified: boolean;
    readonly metrics?: ValidationMetrics | TranscodePerformanceMetrics | undefined;
    readonly toBlob: () => Promise<Blob>;
    readonly toArrayBuffer: () => Promise<ArrayBuffer>;
    readonly operation: MediaOperation;
    readonly asset: MediaAsset;
    readonly analysis?: MediaAnalysis | undefined;
    readonly plan?: ProcessingPlan | undefined;
    readonly processingResult: ProcessingResult;
    readonly validationResult: ValidationResult;
}

/**
 * Universal Media Engine (VME) - Control Command Results
 * Strongly typed results for pause, resume, and cancel control operations.
 */

interface PauseResult {
    readonly success: boolean;
    readonly state: OperationState;
    readonly reason?: string | undefined;
}
interface ResumeResult {
    readonly success: boolean;
    readonly state: OperationState;
    readonly queueEntry?: QueueEntry | undefined;
    readonly reason?: string | undefined;
}
interface CancelResult {
    readonly success: boolean;
    readonly state: OperationState;
    readonly reason?: string | undefined;
}

/**
 * Universal Media Engine (VME) - Operation Lifecycle Event Contracts
 * Strongly typed, ordered, immutable event definitions for operation execution.
 */

type OperationLifecycleEventType = 'created' | 'queued' | 'started' | 'stageStarted' | 'progress' | 'stageCompleted' | 'paused' | 'resumed' | 'retryScheduled' | 'completed' | 'failed' | 'cancelled';
interface OperationLifecycleEvent {
    readonly eventId: EventId;
    readonly operationId: MediaOperationId;
    readonly type: OperationLifecycleEventType;
    readonly timestamp: string;
    readonly sequenceNumber: number;
    readonly stage?: LifecycleStage | undefined;
    readonly stageProgress?: number | undefined;
    readonly overallProgress?: number | undefined;
    readonly isIndeterminate?: boolean | undefined;
    readonly error?: VmeErrorDetails | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

/**
 * Universal Media Engine (VME) - Operation Event Publisher
 * Framework-independent subscriber mechanism with strict listener isolation and immutability.
 */

interface EventFilter {
    readonly operationId?: MediaOperationId | undefined;
    readonly type?: OperationLifecycleEventType | undefined;
}
type OperationEventListener = (event: Readonly<OperationLifecycleEvent>) => void;
interface OperationEventPublisherOptions {
    readonly onError?: ((err: unknown, event: Readonly<OperationLifecycleEvent>) => void) | undefined;
}
declare class OperationEventPublisher {
    private readonly _subscriptions;
    private readonly _onError?;
    constructor(options?: OperationEventPublisherOptions);
    subscribe(listener: OperationEventListener, filter?: EventFilter): () => void;
    publish(event: OperationLifecycleEvent): void;
    listenerCount(): number;
    clear(): void;
}

/**
 * Universal Media Engine (VME) - OperationOrchestrator
 * Coordinates media operation execution, event emission, cancellation, error propagation, and bounded retries.
 */

interface OperationOrchestrationResult {
    readonly operation: MediaOperation;
    readonly asset: MediaAsset;
    readonly analysis: MediaAnalysis;
    readonly plan: ProcessingPlan;
    readonly processingResult: ProcessingResult;
    readonly validationResult: ValidationResult;
}
declare class OperationOrchestrator {
    private readonly config;
    private readonly pipeline;
    private sequenceCounter;
    constructor(config: MediaEngineConfig);
    private emitEvent;
    private buildContextOptions;
    analyzeSource(source: MediaSource, options?: ProcessOptions): Promise<MediaAnalysis>;
    validateResult(result: ProcessingResult, options?: ProcessOptions): Promise<ValidationResult>;
    executeOperation(source: MediaSource, options?: ProcessOptions): Promise<OperationOrchestrationResult>;
    private executeWithRetry;
    private toVmeError;
}

/**
 * Universal Media Engine (VME) - Engine & SDK Public Contracts
 * Framework-independent types for operation submission, status snapshots, and engine lifecycle.
 */

type EngineLifecycleState = 'created' | 'ready' | 'recovering' | 'running' | 'disposing' | 'disposed';
interface SubmitOperationRequest {
    readonly operationId?: MediaOperationId | undefined;
    readonly assetId: MediaAssetId;
    readonly source: MediaSource;
    readonly priority?: OperationPriority | undefined;
    readonly options?: ProcessOptions | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
    readonly sourceReference?: SourceReferenceMetadata | undefined;
}
interface OperationHandle {
    readonly operationId: MediaOperationId;
    readonly assetId: MediaAssetId;
}
interface OperationStatusSnapshot {
    readonly operationId: MediaOperationId;
    readonly assetId: MediaAssetId;
    readonly state: OperationState;
    readonly currentStage?: LifecycleStage | undefined;
    readonly overallProgress: number;
    readonly stageProgress?: number | undefined;
    readonly attempt: number;
    readonly declaredPriority: OperationPriority;
    readonly queuedAt: string;
    readonly updatedAt: string;
    readonly canPause: boolean;
    readonly canResume: boolean;
    readonly canCancel: boolean;
    readonly error?: VmeErrorDetails | undefined;
}

/**
 * Universal Media Engine (VME) - UniversalMediaEngine Facade
 * High-performance, framework-independent media processing engine.
 * Integrates auto-wiring of WebCodecs Worker/Direct backends, backend selection,
 * adaptive planning, memory governance, quality verification, and execution control.
 */

declare class UniversalMediaEngine {
    private readonly orchestrator;
    private readonly _queue;
    private readonly _scheduler;
    private readonly _eventPublisher;
    private readonly _executionController;
    private readonly _recoveryEngine?;
    private readonly _clock;
    private readonly _backendsToDispose;
    private readonly _stateMachines;
    private readonly _progressCalculators;
    private readonly _results;
    private readonly _sources;
    private readonly _options;
    private readonly _metadata;
    private _lifecycleState;
    private _isScheduling;
    private _eventSeq;
    readonly config: MediaEngineConfig;
    readonly options: VmeEngineOptions;
    constructor(optionsOrConfig?: VmeEngineOptions | MediaEngineConfig);
    static create<T extends typeof UniversalMediaEngine>(this: T, options?: VmeEngineOptions): InstanceType<T>;
    static createDefaultBrowserEngine<T extends typeof UniversalMediaEngine>(this: T, overrides?: Partial<VmeEngineOptions>): InstanceType<T>;
    getState(): EngineLifecycleState;
    private _assertActive;
    static normalizeInputSource(source: MediaInputSource): MediaSource;
    analyze(source: MediaInputSource, options?: AnalyzeOptions | ProcessOptions): Promise<MediaAnalysis>;
    plan(source: MediaInputSource | MediaAnalysis, options?: PlanOptions | ProcessOptions): Promise<ProcessingPlan>;
    process(source: MediaInputSource, options?: ProcessOptions): Promise<EngineProcessingResult & OperationOrchestrationResult>;
    /**
     * High-performance batch processing for multiple videos (e.g. 2 to 10+ WhatsApp-style parallel status uploads).
     * Automatically pipelines multiple videos concurrently across the worker pool while tracking individual and overall batch progress.
     */
    processBatch(sources: MediaInputSource[], options?: BatchProcessOptions): Promise<Array<EngineProcessingResult & OperationOrchestrationResult>>;
    validate(processingResultOrOutput: ProcessingResult | OutputPayload | MediaArtifact, options?: ValidateOptions | ProcessOptions): Promise<ValidationResult>;
    createThumbnail(source: MediaInputSource, options?: ThumbnailOptions): Promise<OutputPayload>;
    upload(artifact: MediaArtifact, storageAdapter?: MediaStorageAdapter, options?: UploadOptions): Promise<UploadResult>;
    submit(request: SubmitOperationRequest): Promise<OperationHandle>;
    getStatus(operationId: MediaOperationId): Promise<OperationStatusSnapshot | undefined>;
    getProgress(operationId: MediaOperationId): ProgressSnapshot | undefined;
    pause(operationId: MediaOperationId, reason?: string): Promise<PauseResult>;
    resume(operationId: MediaOperationId): Promise<ResumeResult>;
    cancel(operationId: MediaOperationId | string, reason?: string): Promise<CancelResult>;
    reattachSource(operationId: MediaOperationId, sourceRefOrSource: SourceReferenceMetadata | MediaSource, maybeSource?: MediaSource): Promise<boolean>;
    subscribe(listener: OperationEventListener, filter?: EventFilter): () => void;
    getResult(operationId: MediaOperationId): Promise<OperationOrchestrationResult | undefined>;
    recover(): Promise<RecoveryScanResult>;
    private _triggerScheduler;
    private _executeScheduledOperation;
    private _publishStateEvent;
    createPlaybackController(source?: unknown, options?: PlaybackControllerOptions): PlaybackController;
    dispose(): Promise<void>;
}
declare class MediaEngine extends UniversalMediaEngine {
}

/**
 * Universal Media Engine (VME) - Browser Capability Detector
 * Safe runtime detection of browser APIs, codecs, workers, memory, network, and hardware specs.
 * Safely degrades in non-browser/Node environments without throwing errors.
 */

interface CapabilityDetectorOptions {
    readonly timeoutMs?: number;
}
declare class BrowserCapabilityDetector {
    detect(): Promise<CapabilityProfile>;
}

/**
 * Universal Media Engine (VME) - Browser Source Adapter
 * Converts browser File, Blob, and URL objects into platform-independent MediaSource contracts.
 * Does not read full files into memory or mutate caller-owned resources.
 */

declare class BrowserBlobPayload implements MediaPayload {
    readonly kind: "blob";
    readonly sizeBytes: number;
    readonly mimeType?: string;
    readonly blob: Blob;
    constructor(blob: Blob);
    readRange(start: number, end: number): Promise<Uint8Array>;
}
declare class BrowserSourceAdapter {
    static fromFile(file: File): MediaSource;
    static fromBlob(blob: Blob, filename?: string): MediaSource;
    static fromUrl(url: string, mimeType?: string, sizeBytes?: number): MediaSource;
    static extractBlob(payload?: MediaPayload): Blob | undefined;
}

/**
 * Universal Media Engine (VME) - Browser Video Transcoder Adapter
 * Implements VideoTranscoderPort by bridging MediaPayload to browser VideoTranscoderPipeline.
 */

declare class BrowserVideoTranscoderAdapter implements VideoTranscoderPort {
    transcode(payload: MediaPayload, plan: ProcessingPlan, context: OperationContext, segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }): Promise<VideoTranscoderExecutionResult>;
}

/**
 * Universal Media Engine (VME) - Browser Media Validation Adapter
 * Implements MediaValidationProbePort using browser runtime capabilities (WebCodecs VideoDecoder / HTMLVideoElement).
 * Encapsulates all browser-specific decode probing behind the port boundary.
 */

declare class BrowserMediaValidationAdapter implements MediaValidationProbePort {
    probeDecode(_payload: OutputPayload, expected: {
        readonly width: number;
        readonly height: number;
        readonly codec: string;
    }, context: OperationContext): Promise<{
        readonly canDecodeFirstFrame: boolean;
        readonly playbackError?: string;
    }>;
}

/**
 * Universal Media Engine (VME) - Browser Media Analyzer
 * Implements MediaAnalyzerPort for browser environments (IMAGE, VIDEO, AUDIO metadata analysis).
 * Supports timeouts, cancellation, error handling, and honest UNKNOWN metadata detection.
 */

interface BrowserMediaAnalyzerOptions {
    readonly timeoutMs?: number;
}
declare class BrowserMediaAnalyzer implements MediaAnalyzerPort {
    private readonly defaultTimeoutMs;
    constructor(options?: BrowserMediaAnalyzerOptions);
    analyze(source: MediaSource, context: OperationContext): Promise<MediaAnalysis>;
    private determineMediaType;
    private analyzeImage;
    private analyzeVideo;
    private analyzeAudio;
}

/**
 * Universal Media Engine (VME) - Processing Planner
 * Concrete implementation of MediaPlannerPort.
 * Performs deterministic decision reasoning from MediaAnalysis, CapabilityProfile,
 * QualityPolicy, ResourcePolicy, and RetryPolicy to produce a declarative ProcessingPlan.
 * Does NOT perform encoding, decoding, or browser media processing.
 */

type DeviceClass = 'HIGH_END' | 'MID_RANGE' | 'LOW_END' | 'UNKNOWN';
type MotionClassification = 'HIGH_MOTION' | 'LOW_MOTION' | 'UNKNOWN';
type ContentClassification = 'talking_head' | 'landscape' | 'village_event' | 'dance' | 'sports' | 'screen_recording' | 'night_video' | 'high_motion' | 'low_motion' | 'generic';
declare class ProcessingPlanner implements MediaPlannerPort {
    readonly planVersion = "1.0.0";
    createPlan(input: PlanInput, context: OperationContext): Promise<ProcessingPlan>;
    private classifyDevice;
    private determineCompressionStrategy;
    private classifyContent;
    private classifyMotion;
    private selectCodec;
    private selectContainer;
    private planResolution;
    private planFps;
    private planBitrate;
    private planResourceBudget;
}

/**
 * Universal Media Engine (VME) - Video Orientation Authority
 * Single central source of truth for video orientation semantics, geometry mapping,
 * coordinate transformations, and container matrix derivation.
 * Conforms to ISO/IEC 14496-12 and standard 2D Cartesian/canvas rendering models.
 */
type VideoOrientation = 0 | 90 | 180 | 270;
interface VideoDimensions {
    readonly width: number;
    readonly height: number;
}
declare class VideoOrientationAuthority {
    /**
     * Safely normalizes arbitrary numeric angle inputs into canonical VideoOrientation (0, 90, 180, 270).
     * Handles negative degrees, angles >= 360, undefined, or floating point rounding.
     */
    static normalize(degrees?: number | null): VideoOrientation;
    /**
     * Determines whether the given orientation rotates coordinates by 90° or 270°,
     * requiring width and height to swap between coded and display coordinate systems.
     */
    static requiresGeometrySwap(orientation: VideoOrientation): boolean;
    /**
     * Converts coded dimensions (raw bitstream storage geometry) into visual display dimensions
     * by applying the source orientation.
     */
    static getDisplayDimensions(codedWidth: number, codedHeight: number, orientation: VideoOrientation): VideoDimensions;
    /**
     * Converts visual display dimensions back into coded dimensions for a given orientation.
     */
    static getCodedDimensions(displayWidth: number, displayHeight: number, orientation: VideoOrientation): VideoDimensions;
    /**
     * Applies the exact 2D canvas coordinate transformation (translate + rotate) to physically rotate
     * decoded raw landscape/portrait video pixels into the upright visual display coordinate system.
     *
     * Coordinate mapping:
     * - 0°: Identity (no transform)
     * - 90° CW: Translate right by targetWidth, rotate +90° CW.
     * - 180°: Translate right by targetWidth and down by targetHeight, rotate +180°.
     * - 270° CW (90° CCW): Translate down by targetHeight, rotate +270° CW (-90° CCW).
     *
     * @param ctx - Canvas 2D or OffscreenCanvas 2D context
     * @param targetWidth - Upright target canvas width (W_target)
     * @param targetHeight - Upright target canvas height (H_target)
     * @param orientation - Source orientation angle (0, 90, 180, 270)
     */
    static applyCanvasTransform(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, targetWidth: number, targetHeight: number, orientation: VideoOrientation): void;
    /**
     * Computes the 2D point transformation for automated testing / coordinate verification.
     * Maps a point (x, y) on a source image of size (sourceWidth, sourceHeight) to the resulting
     * coordinates on a target canvas of size (targetWidth, targetHeight).
     */
    static transformPoint(x: number, y: number, sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number, orientation: VideoOrientation): {
        x: number;
        y: number;
    };
}

/**
 * Universal Media Engine (VME) - Concrete Media Processor
 * Implements MediaProcessorPort to execute a ProcessingPlan.
 */

interface MediaProcessorOptions {
    readonly videoTranscoder?: VideoTranscoderPort;
}
declare class MediaProcessor implements MediaProcessorPort {
    private readonly executor;
    constructor(options?: MediaProcessorOptions);
    process(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult>;
}

/**
 * Universal Media Engine (VME) - Plan Executor
 * Validates capabilities, enforces direct upload bypass, checks trimmed segments,
 * and delegates processing to specific media handlers.
 */

interface PlanExecutorOptions {
    readonly videoTranscoder?: VideoTranscoderPort;
}
declare class PlanExecutor {
    private readonly videoProcessor;
    private readonly audioProcessor;
    private readonly imageProcessor;
    constructor(options?: PlanExecutorOptions);
    executePlan(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult>;
}

/**
 * Universal Media Engine (VME) - Video Processor
 * Modular video frame integrity, resolution, FPS, and A/V sync execution path.
 */

interface VideoExecutionResult {
    readonly payload?: OutputPayload;
    readonly actualFormat: string;
    readonly actualSizeBytes: number;
    readonly actualResolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly actualBitrateBps?: number;
    readonly actualDurationSeconds?: number;
    readonly warnings: readonly string[];
}
declare class VideoProcessor {
    private readonly transcoder?;
    constructor(transcoder?: VideoTranscoderPort | undefined);
    executeVideo(plan: ProcessingPlan, context: OperationContext): Promise<VideoExecutionResult>;
}

/**
 * Universal Media Engine (VME) - Audio Processor
 * Modular audio stream processing and preservation execution path.
 */

interface AudioExecutionResult {
    readonly actualFormat: string;
    readonly actualSizeBytes: number;
    readonly actualDurationSeconds?: number;
    readonly warnings: readonly string[];
}
declare class AudioProcessor {
    executeAudio(plan: ProcessingPlan, context: OperationContext): Promise<AudioExecutionResult>;
}

/**
 * Universal Media Engine (VME) - Image Processor
 * Modular image processing execution path.
 */

interface ImageExecutionResult {
    readonly actualFormat: string;
    readonly actualSizeBytes: number;
    readonly actualResolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly warnings: readonly string[];
}
declare class ImageProcessor {
    executeImage(plan: ProcessingPlan, context: OperationContext): Promise<ImageExecutionResult>;
}

/**
 * Universal Media Engine (VME) - Artifact Builder
 * Builds MediaArtifact objects and constructs ProcessingResult with full provenance metadata.
 */

interface ArtifactBuildInput {
    readonly plan: ProcessingPlan;
    readonly context: OperationContext;
    readonly actualFormat: string;
    readonly actualSizeBytes: number;
    readonly actualResolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly actualBitrateBps?: number;
    readonly actualDurationSeconds?: number;
    readonly executionTimeMs: number;
    readonly payload?: OutputPayload;
    readonly role?: ArtifactRole;
    readonly warnings?: readonly string[];
}
declare class ArtifactBuilder {
    static buildResult(input: ArtifactBuildInput): ProcessingResult;
}

/**
 * Universal Media Engine (VME) - Concrete Media Validator
 * Orchestrates physical media validation across media kinds.
 * Eliminates all metadata fallback bypasses and routes ISOBMFF video artifacts
 * to PhysicalVideoValidator for deep byte-level container, timeline, and A/V verification.
 */

declare class MediaValidator implements MediaValidatorPort {
    private readonly probe?;
    constructor(probe?: MediaValidationProbePort | undefined);
    validate(result: ProcessingResult, context: OperationContext, plan?: ProcessingPlan): Promise<ValidationResult>;
}

/**
 * Universal Media Engine (VME) - Physical Video Validator
 * Concrete physical validator for ISOBMFF MP4 / MOV containers.
 * Performs deep physical inspection of container boxes, DTS/PTS timelines,
 * sync keyframe alignment, audio track properties, and policy-driven A/V synchronization.
 */

declare class PhysicalVideoValidator {
    static validate(artifact: MediaArtifact, context: OperationContext, plan?: ProcessingPlan, probe?: MediaValidationProbePort): Promise<ValidationResult>;
}

/**
 * Universal Media Engine (VME) - ISOBMFF Sample Table Parser
 * Parses and verifies `stbl` child atoms: `stsd`, `stts`, `ctts`, `stss`, `stsz`, `stco`, `co64`.
 * Evaluates DTS monotonicity, PTS calculation, keyframe presence, and track properties.
 */
interface StscEntry {
    readonly firstChunk: number;
    readonly samplesPerChunk: number;
    readonly sampleDescriptionIndex: number;
}
interface SttsEntry {
    readonly sampleCount: number;
    readonly sampleDelta: number;
}
interface CttsEntry {
    readonly sampleCount: number;
    readonly sampleOffset: number;
}
interface ParsedSampleTables {
    readonly stsc: readonly StscEntry[];
    readonly chunkOffsets: readonly number[];
    readonly isCo64: boolean;
    readonly sampleSizeConstant: number;
    readonly sampleCount: number;
    readonly sampleSizes?: readonly number[];
    readonly stts?: readonly SttsEntry[];
    readonly ctts?: readonly CttsEntry[];
}
interface SampleTableInfo {
    readonly codec?: string;
    readonly codecString?: string;
    readonly description?: Uint8Array;
    readonly nalLengthSize?: number;
    readonly width?: number;
    readonly height?: number;
    readonly channelCount?: number;
    readonly sampleRateHz?: number;
    readonly totalSamples: number;
    readonly totalDurationTicks: number;
    readonly isDtsMonotonic: boolean;
    readonly hasNegativeDts: boolean;
    readonly hasCtts: boolean;
    readonly hasNegativePts: boolean;
    readonly isPtsMonotonic: boolean;
    readonly keyframeIndices: readonly number[];
    readonly firstSampleIsKeyframe: boolean;
    readonly sampleSizesCount: number;
    readonly chunkOffsetsCount: number;
    readonly isCo64Used: boolean;
    readonly rawTables?: ParsedSampleTables;
    readonly stts?: readonly SttsEntry[];
    readonly ctts?: readonly CttsEntry[];
}
declare class SampleTableParser {
    static parseStbl(stblBytes: Uint8Array, stblOffset: number, stblSize: number): SampleTableInfo;
}

/**
 * Universal Media Engine (VME) - ISOBMFF Sample Index Builder
 * Converts parsed stsc, stco/co64, and stsz sample tables into deterministic,
 * byte-accurate SampleIndex entries.
 */

interface SampleIndexEntry {
    readonly sampleIndex: number;
    readonly chunkIndex: number;
    readonly offset: number;
    readonly size: number;
}
interface SampleIndex {
    readonly entries: readonly SampleIndexEntry[];
    readonly totalSamples: number;
    readonly totalSizeBytes: number;
}
interface BuildSampleIndexOptions {
    readonly sourceSize?: number;
}
declare class SampleIndexBuilder {
    static build(tables?: ParsedSampleTables, options?: BuildSampleIndexOptions): SampleIndex;
}

/**
 * Universal Media Engine (VME) - ISOBMFF Parser
 * Stream-oriented, range-based parser for MP4/ISOBMFF container metadata.
 * Traverses box hierarchies (ftyp, moov, mvhd, trak, mdhd, hdlr, minf, stbl, mdat),
 * dynamically fetches moov atom if larger than default window, and supports 64-bit box sizes.
 */

interface ElstEntry {
    readonly segmentDuration: number;
    readonly mediaTime: number;
    readonly mediaRate: number;
}
interface ParsedTrackInfo {
    readonly trackId: number;
    readonly handlerType: string;
    readonly timescale: number;
    readonly durationTicks: number;
    readonly durationSeconds: number;
    readonly width?: number;
    readonly height?: number;
    readonly codecString?: string;
    readonly description?: Uint8Array;
    readonly nalLengthSize?: number;
    readonly sampleTable: SampleTableInfo;
    readonly hasEditList?: boolean;
    readonly editListInitialOffsetSeconds?: number;
    readonly editList?: readonly ElstEntry[];
    readonly matrix?: readonly number[];
    readonly rotation?: number;
}
interface IsobmffMetadata {
    readonly majorBrand?: string;
    readonly minorVersion?: number;
    readonly compatibleBrands: readonly string[];
    readonly timescale: number;
    readonly durationTicks: number;
    readonly durationSeconds: number;
    readonly isFastStartStreamable: boolean;
    readonly headerSizeBytes: number;
    readonly rootBoxes: readonly string[];
    readonly videoTrack?: ParsedTrackInfo;
    readonly audioTrack?: ParsedTrackInfo;
    readonly tracks: readonly ParsedTrackInfo[];
    readonly parseErrors: readonly {
        readonly code: string;
        readonly message: string;
    }[];
}
declare class IsobmffParser {
    private static readonly INITIAL_WINDOW_BYTES;
    static parse(payload: OutputPayload, context: OperationContext): Promise<IsobmffMetadata>;
    private static parseTrak;
}

/**
 * Universal Media Engine (VME) - Real Media Compatibility & Validation Harness (VME-1E.5)
 *
 * Validates arbitrary MP4 media payloads through the complete VME demux and timing pipeline:
 * Container -> Track Discovery -> Sample Tables -> Sample Index -> Bounded Sample Readers ->
 * Codec Config -> TrackTimingResolver -> A/V Synchronization -> WebCodecs Capability Probe.
 *
 * Implements strict classification taxonomy:
 * - PASS
 * - EXPECTED_UNSUPPORTED
 * - INVALID_MEDIA
 * - BROWSER_CAPABILITY_LIMITATION
 * - TEST_ENVIRONMENT_LIMITATION
 * - VME_BUG
 */

type CompatibilityStatus = 'PASS' | 'EXPECTED_UNSUPPORTED' | 'INVALID_MEDIA' | 'BROWSER_CAPABILITY_LIMITATION' | 'TEST_ENVIRONMENT_LIMITATION' | 'VME_BUG';
interface SampleInspectionResult {
    readonly sampleIndex: number;
    readonly offset: number;
    readonly size: number;
    readonly byteLength: number;
    readonly dtsUs: number;
    readonly ptsUs: number;
    readonly durationUs: number;
    readonly isKeyframe: boolean;
}
interface MediaCompatibilityReport {
    readonly fixtureName?: string;
    readonly fileSizeBytes: number;
    readonly container: {
        readonly isMp4: boolean;
        readonly majorBrand?: string;
        readonly isFastStartStreamable: boolean;
        readonly durationSeconds: number;
        readonly trackCount: number;
        readonly rootBoxes: readonly string[];
    };
    readonly video?: {
        readonly trackId: number;
        readonly codec: string;
        readonly width: number;
        readonly height: number;
        readonly timescale: number;
        readonly sampleCount: number;
        readonly keyframeCount: number;
        readonly isSupported: boolean;
        readonly sampleInspection: {
            readonly firstSample?: SampleInspectionResult;
            readonly middleSample?: SampleInspectionResult;
            readonly lastSample?: SampleInspectionResult;
        };
    };
    readonly audio?: {
        readonly trackId: number;
        readonly codec: string;
        readonly sampleRate: number;
        readonly channels: number;
        readonly timescale: number;
        readonly sampleCount: number;
        readonly isSupported: boolean;
        readonly sampleInspection: {
            readonly firstSample?: SampleInspectionResult;
            readonly middleSample?: SampleInspectionResult;
            readonly lastSample?: SampleInspectionResult;
        };
    };
    readonly timing: {
        readonly videoDurationUs?: number;
        readonly audioDurationUs?: number;
        readonly avSyncOffsetUs?: number;
        readonly durationDifferenceUs?: number;
    };
    readonly decoder: {
        readonly webCodecsAvailable: boolean;
        readonly videoDecoderSupported?: boolean;
        readonly audioDecoderSupported?: boolean;
    };
    readonly memory: {
        readonly timingRunsCount: number;
        readonly largestSampleReadBytes: number;
        readonly totalSamplesRead: number;
    };
    readonly status: CompatibilityStatus;
    readonly failureReason?: string;
    readonly details: readonly string[];
}
interface CompatibilityValidationOptions {
    readonly fixtureName?: string;
    readonly signal?: AbortSignal;
}
declare class MediaCompatibilityValidator {
    /**
     * Validates a media source against the VME real-media pipeline and produces a structured report.
     */
    static validate(source: Blob | ByteReadablePayload, options?: CompatibilityValidationOptions): Promise<MediaCompatibilityReport>;
    private static wrapPayload;
}

/**
 * Universal Media Engine (VME) - Real-Media Fixture Harness (VME-2B / VME-2D)
 * Provides deterministic discovery, loading, and availability gating for external real MP4 media fixtures.
 * Supports arbitrary filenames in `fixtures/real/` and `process.env.VME_REAL_FIXTURE_PATH`.
 * Cleanly separates analytical size category from benchmark fixture role.
 * Does NOT fabricate files or mock missing fixtures.
 */
type FixtureClassification = 'SYNTHETIC' | 'REAL_CAMERA_720P' | 'REAL_CAMERA_1080P_60FPS' | 'REAL_LONG_AUDIO_SYNC' | 'REAL_79MB_REFERENCE' | 'TINY' | 'SMALL' | 'MEDIUM' | 'LIGHT' | 'LARGE' | 'VERY_LARGE' | 'STRESS' | 'EXTERNAL_UNKNOWN';
type FixtureSizeCategory = 'TINY' | 'SMALL' | 'MEDIUM' | 'LIGHT' | 'LARGE' | 'VERY_LARGE' | 'STRESS' | 'UNKNOWN';
type FixtureRole = 'REFERENCE_79MB' | 'GENERIC_EXTERNAL';
interface FixtureDescriptor {
    readonly fixtureName: string;
    readonly classification: FixtureClassification;
    readonly sizeCategory?: FixtureSizeCategory | undefined;
    readonly fixtureRole?: FixtureRole | undefined;
    readonly isAvailable: boolean;
    readonly path?: string | undefined;
    readonly sizeBytes?: number | undefined;
}
declare class RealMediaFixtureHarness {
    static readonly DEFAULT_FIXTURE_DIR: "fixtures/real";
    static readonly KNOWN_79MB_NAMES: readonly ["79_79mb_real_fixture.mp4", "79.79mb_real_fixture.mp4", "real_79mb.mp4", "fixture_79_79mb.mp4", "79_79mb_reference.mp4"];
    /** Reference 79.79 MB byte size: ~83,665,800 bytes */
    static readonly REFERENCE_79MB_BYTES = 83665800;
    static getStandardFixtureDirectory(): string;
    static getEnvironmentFixturePath(): string | undefined;
    static isSupportedMediaExtension(filename: string): boolean;
    static isKnown79MbFixture(name: string, sizeBytes?: number): boolean;
    static classifySizeCategory(sizeBytes?: number): FixtureSizeCategory;
    static classifyFixtureRole(fixtureName: string, sizeBytes?: number): FixtureRole;
    static classify(fixtureName: string, sizeBytes?: number): FixtureClassification;
    static getDescriptor(fixtureName: string, availablePath?: string, sizeBytes?: number): FixtureDescriptor;
    static get79MbFixtureStatus(discoveredPath?: string, sizeBytes?: number): {
        readonly isAvailable: boolean;
        readonly status: 'AVAILABLE' | 'NOT AVAILABLE';
        readonly descriptor: FixtureDescriptor;
    };
}

type ChromiumCanaryStatus = 'PASS' | 'VME_BUG' | 'EXPECTED_UNSUPPORTED' | 'INVALID_MEDIA' | 'BROWSER_CAPABILITY_LIMITATION' | 'TEST_ENVIRONMENT_LIMITATION';
interface CanarySampleRecord {
    readonly sampleIndex: number;
    readonly decodeOrder: number;
    readonly dtsUs: number;
    readonly ptsUs: number;
    readonly durationUs: number;
    readonly isKeyframe: boolean;
    readonly sizeBytes: number;
}
interface FirstVideoFrameInfo {
    readonly codedWidth: number;
    readonly codedHeight: number;
    readonly timestampUs: number;
    readonly durationUs?: number;
    readonly isValid: boolean;
}
interface FirstAudioDataInfo {
    readonly numberOfFrames: number;
    readonly numberOfChannels: number;
    readonly sampleRate: number;
    readonly timestampUs: number;
    readonly isValid: boolean;
}
interface ChromiumCanaryReport {
    readonly fixtureName?: string;
    readonly fileSizeBytes: number;
    readonly browser: {
        readonly userAgent: string;
        readonly webCodecsAvailable: boolean;
        readonly videoDecoderAvailable: boolean;
        readonly audioDecoderAvailable: boolean;
    };
    readonly container: {
        readonly isMp4: boolean;
        readonly majorBrand?: string;
        readonly isFastStartStreamable: boolean;
        readonly durationSeconds: number;
        readonly trackCount: number;
        readonly rootBoxes: readonly string[];
    };
    readonly video?: {
        readonly trackId: number;
        readonly codec: string;
        readonly codedWidth: number;
        readonly codedHeight: number;
        readonly timescale: number;
        readonly totalSamples: number;
        readonly decodedFramesCount: number;
        readonly keyframesDecoded: number;
        readonly firstFrame?: FirstVideoFrameInfo;
        readonly decodeOrderPreserved: boolean;
        readonly sampleRecords: readonly CanarySampleRecord[];
    };
    readonly audio?: {
        readonly trackId: number;
        readonly codec: string;
        readonly sampleRate: number;
        readonly numberOfChannels: number;
        readonly timescale: number;
        readonly totalSamples: number;
        readonly decodedAudioDataCount: number;
        readonly firstAudio?: FirstAudioDataInfo;
        readonly sampleRecords: readonly CanarySampleRecord[];
    };
    readonly timing: {
        readonly firstVideoPtsUs?: number;
        readonly firstAudioPtsUs?: number;
        readonly lastVideoPtsUs?: number;
        readonly lastAudioPtsUs?: number;
        readonly videoDurationUs?: number;
        readonly audioDurationUs?: number;
        readonly avSyncOffsetUs?: number;
        readonly durationDifferenceUs?: number;
    };
    readonly decoder: {
        readonly videoConfigured: boolean;
        readonly audioConfigured: boolean;
        readonly videoDecoderSupported?: boolean;
        readonly audioDecoderSupported?: boolean;
        readonly videoErrors: readonly string[];
        readonly audioErrors: readonly string[];
    };
    readonly memory: {
        readonly largestSampleReadBytes: number;
        readonly totalSamplesRead: number;
        readonly executionTimeMs: number;
        readonly parseDurationMs: number;
    };
    readonly performance?: {
        readonly throughputFps: number;
        readonly totalFramesDecoded: number;
        readonly decodeDurationMs: number;
    } | undefined;
    readonly quality?: QualityGateVerdict | undefined;
    readonly result: ChromiumCanaryStatus;
    readonly failures: readonly string[];
    readonly details: readonly string[];
}
interface CanaryExecutionOptions {
    readonly fixtureName?: string;
    readonly maxVideoSamples?: number;
    readonly maxAudioSamples?: number;
    readonly signal?: AbortSignal;
}
declare class ChromiumWebCodecsCanary {
    /**
     * Executes the full VME demux, sample extraction, timing resolution, and WebCodecs decoding canary.
     */
    static run(source: Blob | ByteReadablePayload, options?: CanaryExecutionOptions): Promise<ChromiumCanaryReport>;
    private static wrapPayload;
}

/**
 * Universal Media Engine (VME) - Real Media Benchmark & Quality Validation (VME-2C)
 * Standardized contracts, discovery, metric capture, and reporting for external real MP4 media.
 * Does NOT fabricate fixtures or mock missing media files.
 */
type FixtureExpectedCategory = 'TINY' | 'SMALL' | 'MEDIUM' | 'LIGHT' | 'REFERENCE' | 'REFERENCE_BENCHMARK_79MB' | 'LARGE' | 'VERY_LARGE' | 'STRESS' | 'STANDARD_1080P' | 'HIGH_MOTION_1080P60' | 'SPEECH_AUDIO_SYNC' | 'BFRAME_COMPLEXITY' | 'UNKNOWN_EXTERNAL';
interface RealMediaFixtureDescriptor {
    readonly name: string;
    readonly path?: string | undefined;
    readonly sizeBytes?: number | undefined;
    readonly expectedCategory: FixtureExpectedCategory;
    readonly isSynthetic: false;
    readonly isAvailable: boolean;
    readonly description?: string | undefined;
    readonly targetTranscodeSpec?: {
        readonly targetResolution?: {
            readonly width: number;
            readonly height: number;
        };
        readonly targetBitrateBps?: number;
        readonly targetFps?: number;
    } | undefined;
}
interface BenchmarkInputMetrics {
    readonly filename: string;
    readonly sizeBytes: number;
    readonly durationSeconds: number;
    readonly resolution?: {
        readonly width: number;
        readonly height: number;
    } | undefined;
    readonly fps?: number | undefined;
    readonly codec: string;
    readonly hasAudio: boolean;
    readonly audioSampleRate?: number | undefined;
    readonly audioChannels?: number | undefined;
}
interface BenchmarkOutputMetrics {
    readonly sizeBytes: number;
    readonly durationSeconds: number;
    readonly resolution: {
        readonly width: number;
        readonly height: number;
    };
    readonly fps: number;
    readonly codec: string;
    readonly hasAudio: boolean;
}
type CompressionEvaluation = 'REDUCTION_ACHIEVED' | 'NOT_BENEFICIAL' | 'SIZE_INCREASED';
interface BenchmarkCompressionMetrics {
    readonly compressionRatio: number;
    readonly compressionPercentage: number;
    readonly bitrateReductionPercentage?: number | undefined;
    readonly compressionEvaluation: CompressionEvaluation;
}
interface BenchmarkPerformanceMetrics {
    readonly processingDurationMs: number;
    readonly throughputFps: number;
    readonly realtimeFactor: number;
}
interface BenchmarkIntegrityMetrics {
    readonly decodedFrames: number;
    readonly intentionallyDroppedFrames: number;
    readonly encodedFrames: number;
    readonly outputSamples: number;
    readonly reDecodedFrames: number;
    readonly unexplainedFrameDelta: number;
}
interface BenchmarkTimingMetrics {
    readonly firstVideoPtsUs?: number | undefined;
    readonly firstAudioPtsUs?: number | undefined;
    readonly avSyncOffsetMs: number;
    readonly durationDeltaSeconds: number;
    readonly isDtsMonotonic: boolean;
    readonly isPtsMonotonic: boolean;
}
interface BenchmarkValidationReport {
    readonly physicalValidationStatus: 'VALID' | 'VALID_WITH_WARNINGS' | 'INVALID';
    readonly canaryReDecodeStatus: 'PASS' | 'FAIL' | 'VME_BUG' | 'ENVIRONMENT_UNSUPPORTED';
    readonly playbackSmokeStatus: 'PASS' | 'FAIL' | 'NOT_TESTED';
    readonly firstVideoFrameValid: boolean;
    readonly firstAudioDataValid?: boolean | undefined;
    readonly qualityGateVerdict: 'PASS' | 'FAIL';
    readonly failureReasons: readonly string[];
}
interface BenchmarkMemoryMetrics {
    readonly estimatedWorkingSetBytes: number;
    readonly largestSampleReadBytes: number;
    readonly totalBytesBufferedInMuxer?: number | undefined;
}
interface RealMediaBenchmarkResult {
    readonly fixture: RealMediaFixtureDescriptor;
    readonly status: 'AVAILABLE' | 'NOT_AVAILABLE' | 'PASS' | 'FAILED';
    readonly executedAt?: string | undefined;
    readonly input?: BenchmarkInputMetrics | undefined;
    readonly output?: BenchmarkOutputMetrics | undefined;
    readonly compression?: BenchmarkCompressionMetrics | undefined;
    readonly performance?: BenchmarkPerformanceMetrics | undefined;
    readonly integrity?: BenchmarkIntegrityMetrics | undefined;
    readonly timing?: BenchmarkTimingMetrics | undefined;
    readonly validation?: BenchmarkValidationReport | undefined;
    readonly memory?: BenchmarkMemoryMetrics | undefined;
}
declare class RealMediaBenchmarkCalculator {
    static evaluateCompression(inputSizeBytes: number, outputSizeBytes: number): BenchmarkCompressionMetrics;
    static evaluateFrameAccounting(decodedFrames: number, intentionallyDroppedFrames: number, encodedFrames: number, outputSamples: number, reDecodedFrames: number): BenchmarkIntegrityMetrics;
    static evaluateTiming(firstVideoPtsUs?: number, firstAudioPtsUs?: number, durationDeltaSeconds?: number, isDtsMonotonic?: boolean, isPtsMonotonic?: boolean): BenchmarkTimingMetrics;
}
declare class RealMediaBenchmarkReporter {
    static formatMarkdownReport(results: readonly RealMediaBenchmarkResult[]): string;
}

/**
 * Universal Media Engine (VME) - WebCodecs Capability Probe
 * Probes browser WebCodecs API availability and validates specific encoder/decoder configurations.
 */
interface CodecSupportResult {
    readonly supported: boolean;
    readonly config?: Record<string, unknown>;
}
declare class WebCodecsProbe {
    static isWebCodecsAvailable(): boolean;
    static probeEncoderSupport(config: Record<string, unknown>): Promise<CodecSupportResult>;
    static probeDecoderSupport(config: Record<string, unknown>): Promise<CodecSupportResult>;
    static assertWebCodecsAvailable(): void;
}

/**
 * Universal Media Engine (VME) - VideoFrame Lifecycle Manager
 * Strict ownership, creation, tracking, transfer, and closing helper to prevent WebCodecs memory leaks.
 */
interface FrameLike {
    close(): void;
    clone?(): FrameLike;
}
declare class VideoFrameLifecycleManager {
    private readonly trackedFrames;
    track<T extends FrameLike>(frame: T): T;
    release(frame: FrameLike): void;
    untrack(frame: FrameLike): void;
    transfer<T extends FrameLike>(frame: T): T;
    closeAll(): void;
    get activeFrameCount(): number;
}

/**
 * Universal Media Engine (VME) - VideoDecoder Lifecycle Abstraction
 * Wraps VideoDecoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

interface DecoderOptions {
    readonly onFrame: (frame: FrameLike) => void;
    readonly onError: (error: VmeError) => void;
    readonly signal?: AbortSignal;
}
declare class VideoDecoderLifecycle {
    private readonly options;
    private decoder;
    private readonly frameManager;
    private isClosed;
    constructor(options: DecoderOptions);
    configure(config: Record<string, unknown>): void;
    decode(chunk: Record<string, unknown>): void;
    flush(): Promise<void>;
    close(): void;
    release(frame: FrameLike): void;
    untrack(frame: FrameLike): void;
    private handleCancellation;
    get activeFrameCount(): number;
    get decodeQueueSize(): number;
    get state(): string;
}

/**
 * Universal Media Engine (VME) - VideoEncoder Lifecycle Abstraction
 * Wraps VideoEncoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

interface ChunkLike {
    readonly type: string;
    readonly timestamp: number;
    readonly duration?: number;
    readonly byteLength: number;
    readonly description?: Uint8Array;
}
interface EncoderOptions {
    readonly onChunk: (chunk: ChunkLike, metadata?: {
        decoderConfig?: {
            description?: Uint8Array;
        };
    }) => void;
    readonly onError: (error: VmeError) => void;
    readonly signal?: AbortSignal;
}
declare class VideoEncoderLifecycle {
    private readonly options;
    private encoder;
    private isClosed;
    constructor(options: EncoderOptions);
    configure(config: Record<string, unknown>): void;
    encode(frame: FrameLike, options?: Record<string, unknown>): void;
    flush(): Promise<void>;
    close(): void;
    private handleCancellation;
    get encodeQueueSize(): number;
    get state(): string;
}

/**
 * Universal Media Engine (VME) - AudioDecoder Lifecycle Abstraction
 * Wraps WebCodecs AudioDecoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

interface AudioDataLike {
    readonly timestamp: number;
    readonly numberOfChannels: number;
    readonly numberOfFrames: number;
    readonly sampleRate: number;
    close(): void;
}
interface AudioDecoderOptions {
    readonly onAudioData: (data: AudioDataLike) => void;
    readonly onError: (error: VmeError) => void;
    readonly signal?: AbortSignal;
}
declare class AudioDecoderLifecycle {
    private readonly options;
    private decoder;
    private isClosed;
    constructor(options: AudioDecoderOptions);
    configure(config: Record<string, unknown>): void;
    decode(chunk: Record<string, unknown>): void;
    flush(): Promise<void>;
    close(): void;
}

/**
 * Universal Media Engine (VME) - AudioEncoder Lifecycle Abstraction
 * Wraps WebCodecs AudioEncoder with controlled configuration, error conversion, AbortSignal integration, and cleanup.
 */

interface EncodedAudioChunkLike {
    readonly type: string;
    readonly timestamp: number;
    readonly duration?: number;
    readonly byteLength: number;
    readonly description?: Uint8Array;
}
interface AudioEncoderOptions {
    readonly onChunk: (chunk: EncodedAudioChunkLike, metadata?: {
        decoderConfig?: {
            description?: Uint8Array;
        };
    }) => void;
    readonly onError: (error: VmeError) => void;
    readonly signal?: AbortSignal;
}
declare class AudioEncoderLifecycle {
    private readonly options;
    private encoder;
    private isClosed;
    constructor(options: AudioEncoderOptions);
    configure(config: Record<string, unknown>): void;
    encode(data: AudioDataLike): void;
    flush(): Promise<void>;
    close(): void;
}

/**
 * Universal Media Engine (VME) - Timestamp Tracker
 * Internal timing abstraction for presentation timestamps (PTS), duration, monotonicity tracking,
 * and VFR timing preservation without inventing artificial frame rates.
 */
interface TimestampEntry {
    readonly ptsMicroseconds: number;
    readonly durationMicroseconds?: number;
}
declare class TimestampTracker {
    private lastPtsUs;
    private firstPtsUs;
    private totalFrameCount;
    private readonly ptsHistoryUs;
    registerTimestamp(ptsMicroseconds: number, durationMicroseconds?: number): TimestampEntry;
    get frameCount(): number;
    get startPtsUs(): number;
    get lastPtsUsValue(): number;
    get durationUs(): number;
    get durationSeconds(): number;
    calculateObservedFps(): number | undefined;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Timing Signature & VFR Detection
 * Computes descriptive statistical timing signatures and classifies CFR vs VFR media.
 */
type TimingMode = 'CFR' | 'VFR';
interface TimingSignature {
    readonly mode: TimingMode;
    readonly timescale: number;
    readonly totalSamples: number;
    readonly durationSeconds: number;
    readonly minIntervalUs: number;
    readonly maxIntervalUs: number;
    readonly meanIntervalUs: number;
    readonly medianIntervalUs: number;
    readonly intervalVarianceUs2: number;
    readonly nominalFps: number;
    readonly isStrictCfr: boolean;
}
interface SampleTimingEntry {
    readonly sampleIndex: number;
    readonly ptsUs: number;
    readonly dtsUs?: number | undefined;
    readonly durationUs?: number | undefined;
    readonly compositionOffset?: number | undefined;
}
declare class TimingSignatureExtractor {
    /**
     * Computes a statistical timing signature in O(N) from an array of sample timestamps.
     */
    static extract(samples: readonly SampleTimingEntry[], timescale: number): TimingSignature;
}

/**
 * Universal Media Engine (VME) - Advanced Timestamp Forensics
 * Forensic analyzer for PTS/DTS timelines, signed CTTS composition offsets,
 * timescale conversions, timeline gaps/overlaps, and VFR preservation.
 */

type TimelineIssueSeverity = 'VALID' | 'WARNING' | 'INVALID';
type TimestampAnomalyType = 'PTS_REGRESSION' | 'DTS_REGRESSION' | 'INVALID_DURATION' | 'TIMELINE_GAP' | 'TIMELINE_OVERLAP' | 'CTTS_INCONSISTENCY' | 'DURATION_MISMATCH' | 'VFR_UNINTENDED_FLATTENING';
interface TimestampAnomaly {
    readonly type: TimestampAnomalyType;
    readonly sampleIndex: number;
    readonly timestampUs: number;
    readonly message: string;
    readonly severity: TimelineIssueSeverity;
}
interface TimestampForensicsResult {
    readonly sourceSignature?: TimingSignature | undefined;
    readonly outputSignature: TimingSignature;
    readonly isVfrPreserved: boolean;
    readonly ptsRegressionCount: number;
    readonly dtsRegressionCount: number;
    readonly invalidDurationCount: number;
    readonly timelineGapCount: number;
    readonly timelineOverlapCount: number;
    readonly cttsInconsistencyCount: number;
    readonly timingDriftUs: number;
    readonly status: TimelineIssueSeverity;
    readonly anomalies: readonly TimestampAnomaly[];
    readonly details: readonly string[];
}
declare class TimestampForensicsAnalyzer {
    /**
     * Analyzes an output timeline and compares against source timeline where applicable in O(N).
     */
    static analyze(outputSamples: readonly SampleTimingEntry[], outputTimescale: number, options?: {
        readonly sourceSamples?: readonly SampleTimingEntry[];
        readonly sourceTimescale?: number;
        readonly transformation?: TransformationCategory;
        readonly declaredCttsVersion?: number;
    }): TimestampForensicsResult;
}

/**
 * Universal Media Engine (VME) - Stream Boundary & Flush Validator
 * Evaluates first-frame playability, output start boundaries, last-frame flush integrity,
 * queue drain status, duration finalization, and empty output prevention.
 */

interface StreamBoundaryOptions {
    readonly codec?: string;
    readonly container?: string;
    readonly transformation?: TransformationCategory;
    readonly isStandalone?: boolean;
    readonly isFragmented?: boolean;
    readonly requestedTrimStartUs?: number;
    readonly requestedTrimEndUs?: number;
}
interface StreamBoundaryReport {
    readonly isStartBoundaryValid: boolean;
    readonly isEndBoundaryValid: boolean;
    readonly isQueueDrained: boolean;
    readonly isFlushComplete: boolean;
    readonly totalVideoSamples: number;
    readonly totalAudioSamples: number;
    readonly firstVideoPtsUs?: number | undefined;
    readonly lastVideoPtsUs?: number | undefined;
    readonly totalDurationUs: number;
    readonly firstSampleIsKeyframe: boolean;
    readonly anomalies: readonly string[];
    readonly status: 'VALID' | 'WARNING' | 'INVALID';
}
declare class StreamBoundaryValidator {
    /**
     * Validates stream boundary and flush integrity in O(1) / O(samples) metadata checks.
     */
    static validate(videoSamples: readonly SampleTimingEntry[], audioSamples: readonly SampleTimingEntry[], options?: StreamBoundaryOptions): StreamBoundaryReport;
    /**
     * Asserts stream boundary integrity or throws typed VmeError.
     */
    static assertValid(videoSamples: readonly SampleTimingEntry[], audioSamples: readonly SampleTimingEntry[], options?: StreamBoundaryOptions): StreamBoundaryReport;
}

/**
 * Universal Media Engine (VME) - Deep Audio/Video Synchronization & Continuous Drift Analyzer
 * Evaluates continuous A/V alignment, timeline drift rates, intermediate checkpoints,
 * local sync discontinuities, and multi-timescale normalization.
 */

interface AvSyncCheckpoint {
    readonly positionFraction: number;
    readonly mediaTimeUs: number;
    readonly videoPtsUs: number;
    readonly audioPtsUs: number;
    readonly offsetUs: number;
    readonly isWithinTolerance: boolean;
}
interface AvDriftOptions {
    readonly toleranceMs?: number;
    readonly warningToleranceMs?: number;
    readonly checkpointCount?: number;
    readonly transformation?: TransformationCategory;
    readonly sourceVideoSamples?: readonly SampleTimingEntry[];
    readonly sourceAudioSamples?: readonly SampleTimingEntry[];
}
interface AvDriftReport {
    readonly startOffsetUs: number;
    readonly endOffsetUs: number;
    readonly maxAbsoluteOffsetUs: number;
    readonly minOffsetUs: number;
    readonly accumulatedDriftUs: number;
    readonly driftRateUsPerSecond: number;
    readonly sampleCount: number;
    readonly thresholdCrossings: number;
    readonly discontinuityCount: number;
    readonly checkpoints: readonly AvSyncCheckpoint[];
    readonly synchronizationStatus: 'SYNCHRONIZED' | 'WARNING' | 'DESYNCHRONIZED';
    readonly anomalies: readonly string[];
    readonly details: readonly string[];
}
declare class AvDriftAnalyzer {
    /**
     * Analyzes continuous A/V synchronization and drift across media timelines in O(N).
     */
    static analyze(videoSamples: readonly SampleTimingEntry[], audioSamples: readonly SampleTimingEntry[], options?: AvDriftOptions): AvDriftReport;
    /**
     * Binary search for nearest presentation timestamp corresponding to a target time.
     */
    private static findInterpolatedPts;
}

/**
 * Universal Media Engine (VME) - Audio/Video Sync Engine
 * Enforces A/V synchronization, monitors timestamp drift between audio and video tracks,
 * aligns initial presentation offsets, and throws structured VmeError if tolerance is exceeded.
 */
interface AvSyncOptions {
    readonly maxDriftToleranceMs?: number;
    readonly requireAvSync?: boolean;
}
interface AvSyncStatus {
    readonly videoPtsUs: number;
    readonly audioPtsUs: number;
    readonly driftMs: number;
    readonly isSynchronized: boolean;
}
declare class AvSyncEngine {
    private readonly maxDriftToleranceMs;
    private readonly requireAvSync;
    private initialVideoPtsUs;
    private initialAudioPtsUs;
    constructor(options?: AvSyncOptions);
    registerVideoPts(ptsUs: number): void;
    registerAudioPts(ptsUs: number): void;
    evaluateSync(videoPtsUs: number, audioPtsUs: number): AvSyncStatus;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Bounded Stream Reader
 * Incremental, memory-bounded stream reader for large media files/blobs without base64 or full RAM loading.
 */
interface StreamReaderOptions {
    readonly chunkSizeByte?: number;
    readonly signal?: AbortSignal;
}
declare class BoundedStreamReader {
    private readonly chunkSize;
    constructor(options?: StreamReaderOptions);
    readChunks(source: Blob | ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<Uint8Array, void, unknown>;
}

/**
 * Universal Media Engine (VME) - Video Demuxer Contract
 * Port interface for video container parsing, track information extraction,
 * and encoded sample extraction for WebCodecs VideoDecoder.
 */
interface VideoTrackInfo {
    readonly codec: string;
    readonly codedWidth: number;
    readonly codedHeight: number;
    readonly displayWidth?: number;
    readonly displayHeight?: number;
    readonly description?: Uint8Array;
    readonly durationUs?: number;
    readonly timescale?: number;
}
interface DemuxedSample {
    readonly data: Uint8Array;
    readonly ptsUs: number;
    readonly durationUs?: number;
    readonly isKeyframe: boolean;
}
interface VideoDemuxer {
    parseHeader(source: Blob | ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<VideoTrackInfo>;
    extractSamples(source: Blob | ReadableStream<Uint8Array>, segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }, signal?: AbortSignal): AsyncGenerator<DemuxedSample, void, unknown>;
    close(): void;
}

/**
 * Universal Media Engine (VME) - Video Sample Reader
 * Performs bounded, byte-accurate retrieval of encoded video sample bytes
 * from a ByteReadablePayload using deterministic SampleIndex entries.
 */

interface VideoSampleReaderOptions {
    readonly payload: ByteReadablePayload;
    readonly sampleIndex: SampleIndex;
}
declare class VideoSampleReader {
    private readonly payload;
    private readonly sampleIndex;
    constructor(options: VideoSampleReaderOptions);
    get totalSamples(): number;
    get totalSizeBytes(): number;
    get entries(): readonly SampleIndexEntry[];
    getEntry(sampleIdx: number): SampleIndexEntry;
    readSample(sampleIdx: number): Promise<Uint8Array>;
    readSampleEntry(entry: SampleIndexEntry): Promise<Uint8Array>;
}

/**
 * Universal Media Engine (VME) - AVC Sample & Codec Adapter
 * Validates, formats, and prepares H.264/AVC encoded video samples and decoder configurations
 * for WebCodecs VideoDecoder.
 */

interface AvcDecoderConfiguration {
    readonly codec: string;
    readonly codedWidth: number;
    readonly codedHeight: number;
    readonly description?: Uint8Array;
    readonly hardwareAcceleration?: 'prefer-hardware' | 'prefer-software' | 'no-preference';
}
declare class AvcSampleAdapter {
    /**
     * Checks whether the given codec string represents an H.264/AVC format.
     */
    static isAvcCodec(codec: string): boolean;
    /**
     * Normalizes codec string to standard WebCodecs AVC format (e.g. avc1.42E01E).
     */
    static normalizeCodecString(codec: string, description?: Uint8Array): string;
    /**
     * Creates a WebCodecs-compatible VideoDecoderConfig object from parsed VideoTrackInfo.
     */
    static createDecoderConfig(trackInfo: VideoTrackInfo): AvcDecoderConfiguration;
    /**
     * Validates and prepares an encoded AVC sample for WebCodecs VideoDecoder.
     * If sample is in Annex B format (start codes), converts to AVCC (length-prefixed).
     * If sample is already in AVCC format, verifies NAL unit boundaries.
     */
    static prepareSample(sampleData: Uint8Array, nalLengthSize?: number): Uint8Array;
    private static isAvccValid;
    private static isAnnexB;
    private static validateAvccSample;
    private static convertAnnexBToAvcc;
}

/**
 * Universal Media Engine (VME) - AVC/H.264 Codec & Level Selector
 * Resolution, framerate, and bitrate-aware H.264 profile/level calculation
 * and WebCodecs capability probing.
 */
interface H264LevelDefinition {
    readonly levelNumber: string;
    readonly hexSuffix: string;
    readonly maxFS: number;
    readonly maxMBPS: number;
    readonly maxBRKbps: number;
}
/**
 * Standard ITU-T H.264 / ISO/IEC 14496-10 Table A-1 Level Limits.
 */
declare const H264_LEVELS: readonly H264LevelDefinition[];
interface AvcEncoderSelectionOptions {
    readonly width: number;
    readonly height: number;
    readonly framerate?: number;
    readonly bitrateBps?: number;
    readonly preferredProfile?: 'baseline' | 'main' | 'high';
}
interface ResolvedAvcEncoderConfig {
    readonly codec: string;
    readonly profile: 'baseline' | 'main' | 'high';
    readonly level: string;
    readonly width: number;
    readonly height: number;
    readonly bitrate: number;
    readonly framerate: number;
}
interface AvcCandidate {
    readonly codec: string;
    readonly profile: 'baseline' | 'main' | 'high';
    readonly level: string;
}
declare class AvcCodecSelector {
    /**
     * Calculates minimum required H.264 level based on dimensions, framerate, and bitrate.
     */
    static deriveMinimumLevel(width: number, height: number, framerate?: number, bitrateBps?: number): H264LevelDefinition;
    /**
     * Generates deterministic candidate codec strings in priority order:
     * 1. Constrained Baseline (avc1.42E0LL) from minimum level upwards
     * 2. Main Profile (avc1.4D00LL) from minimum level upwards
     * 3. High Profile (avc1.6400LL) from minimum level upwards
     */
    static generateCandidates(options: AvcEncoderSelectionOptions): readonly AvcCandidate[];
    /**
     * Probes browser WebCodecs support for candidate codecs and returns the first supported config.
     * If all candidates are rejected, throws ERR_CODEC_UNSUPPORTED with hasFallback = true.
     */
    static selectSupportedConfig(options: AvcEncoderSelectionOptions): Promise<ResolvedAvcEncoderConfig>;
}

/**
 * Universal Media Engine (VME) - Audio Sample Reader
 * Executes bounded, byte-accurate reads for audio samples using the authoritative SampleIndex.
 * Guarantees O(1) memory per sample read without materializing full container buffers.
 */

interface AudioSampleReaderOptions {
    readonly payload: ByteReadablePayload;
    readonly sampleIndex: SampleIndex;
}
declare class AudioSampleReader {
    private readonly payload;
    private readonly sampleIndex;
    constructor(options: AudioSampleReaderOptions);
    get totalSamples(): number;
    get totalSizeBytes(): number;
    get entries(): readonly SampleIndexEntry[];
    /**
     * Reads the exact encoded audio sample bytes for the specified 0-based sample index.
     */
    readSample(sampleIndexNumber: number): Promise<Uint8Array>;
    /**
     * Reads the exact byte slice corresponding to a SampleIndexEntry.
     */
    readSampleEntry(entry: SampleIndexEntry): Promise<Uint8Array>;
}

/**
 * Universal Media Engine (VME) - AAC Sample Adapter
 * Handles AAC codec validation, AudioDecoder configuration construction from AudioSpecificConfig,
 * and audio sample verification.
 */
interface AacDecoderConfiguration {
    readonly codec: string;
    readonly sampleRate: number;
    readonly numberOfChannels: number;
    readonly description?: Uint8Array;
}
declare class AacSampleAdapter {
    private static readonly AAC_CODEC_PREFIXES;
    /**
     * Checks whether the codec identifier corresponds to an AAC audio format.
     */
    static isAacCodec(codec: string): boolean;
    /**
     * Normalizes an AAC codec identifier into standard RFC 6381 format (e.g. mp4a.40.2).
     */
    static normalizeCodecString(rawCodec?: string, description?: Uint8Array): string;
    /**
     * Builds an AudioDecoderConfig conforming to WebCodecs specifications.
     */
    static createDecoderConfig(options: {
        readonly codec?: string;
        readonly sampleRate?: number;
        readonly numberOfChannels?: number;
        readonly description?: Uint8Array;
    }): AacDecoderConfiguration;
    /**
     * Synthesizes an AudioSpecificConfig (2 bytes) for standard AAC-LC from sample rate and channel count.
     */
    static synthesizeAudioSpecificConfig(sampleRate: number, channelCount: number): Uint8Array;
}

/**
 * Universal Media Engine (VME) - Track Timing Resolver & Media Timeline
 * Derives exact DTS, PTS, duration, and presentation timestamps in microseconds from MP4 timing tables
 * (timescale, stts, ctts, stss, elst). Guarantees O(runs) memory overhead with zero cumulative rounding drift.
 */

interface SampleTimingInfo {
    readonly sampleIndex: number;
    readonly dtsTicks: number;
    readonly ptsTicks: number;
    readonly durationTicks: number;
    readonly dtsUs: number;
    readonly ptsUs: number;
    readonly durationUs: number;
    readonly isKeyframe: boolean;
}
interface TrackTimingResolverOptions {
    readonly timescale: number;
    readonly totalSamples: number;
    readonly stts?: readonly SttsEntry[];
    readonly ctts?: readonly CttsEntry[];
    readonly elst?: readonly ElstEntry[];
    readonly movieTimescale?: number;
    readonly keyframeIndices?: readonly number[];
}
declare class TrackTimingResolver {
    readonly timescale: number;
    readonly totalSamples: number;
    readonly movieTimescale: number;
    private readonly sttsRuns;
    private readonly sttsPrefixCount;
    private readonly sttsPrefixTicks;
    private readonly cttsRuns;
    private readonly cttsPrefixCount;
    private readonly elstRuns;
    private readonly keyframeSet?;
    private readonly editListDelayTicks;
    private readonly editListMediaStartTicks;
    constructor(options: TrackTimingResolverOptions);
    /**
     * Resolves exact timing for sample index (0-based).
     */
    resolveSampleTiming(sampleIndex: number): SampleTimingInfo;
    /**
     * Converts timescale ticks to integer microseconds without cumulative drift.
     */
    static ticksToMicroseconds(ticks: number, timescale: number): number;
    /**
     * Converts microseconds to timescale ticks.
     */
    static microsecondsToTicks(microseconds: number, timescale: number): number;
    /**
     * Finds the run index corresponding to a sample index via binary search.
     */
    private findRunIndex;
}
/**
 * Common media presentation timeline for multi-track A/V alignment.
 */
declare class MediaTimeline {
    /**
     * Normalizes video and audio track presentation timing against a common presentation timeline.
     */
    static calculatePresentationAlignment(videoResolver: TrackTimingResolver, audioResolver?: TrackTimingResolver): {
        readonly videoStartUs: number;
        readonly audioStartUs: number;
        readonly trackLeadUs: number;
    };
}

/**
 * Universal Media Engine (VME) - MP4 Container Demuxer
 * Real metadata-driven ISOBMFF demuxer for MP4 (H.264/AVC) containers.
 * Extracts real VideoDecoder configuration and reads exact encoded video samples
 * via SampleIndex and VideoSampleReader.
 */

declare class Mp4Demuxer implements VideoDemuxer {
    private readonly streamReader;
    private videoTrack?;
    private sampleIndex?;
    private sampleReader?;
    private timingResolver?;
    parseHeader(source: Blob | ReadableStream<Uint8Array> | ByteReadablePayload, signal?: AbortSignal): Promise<VideoTrackInfo>;
    extractSamples(source: Blob | ReadableStream<Uint8Array> | ByteReadablePayload, segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }, signal?: AbortSignal): AsyncGenerator<DemuxedSample, void, unknown>;
    close(): void;
    private wrapPayload;
}

/**
 * Universal Media Engine (VME) - MP4 Audio Demuxer
 * Real metadata-driven ISOBMFF audio track inspector and sample extractor for AAC audio streams.
 * Uses SampleIndex and AudioSampleReader to perform bounded, exact-byte sample extraction.
 */

interface AudioTrackInfo {
    readonly codec: string;
    readonly sampleRate: number;
    readonly numberOfChannels: number;
    readonly timescale?: number;
    readonly durationUs?: number;
    readonly description?: Uint8Array;
}
interface AudioDemuxedSample {
    readonly data: Uint8Array;
    readonly ptsUs: number;
    readonly durationUs: number;
}
declare class Mp4AudioDemuxer {
    private readonly streamReader;
    private audioTrack?;
    private sampleIndex?;
    private sampleReader?;
    private timingResolver?;
    parseAudioHeader(source: Blob | ReadableStream<Uint8Array> | ByteReadablePayload, signal?: AbortSignal): Promise<AudioTrackInfo>;
    extractAudioSamples(source: Blob | ReadableStream<Uint8Array> | ByteReadablePayload, options?: {
        readonly startTimeSeconds?: number;
        readonly endTimeSeconds?: number;
        readonly signal?: AbortSignal;
    }): AsyncGenerator<AudioDemuxedSample, void, undefined>;
    close(): void;
    private wrapPayload;
}

/**
 * Universal Media Engine (VME) - Demux to Decoder Pipeline
 * Connects VideoDemuxer -> VideoDecoderLifecycle -> VideoFrameLifecycleManager
 * with explicit backpressure control and cancellation support.
 */

interface DemuxDecoderPipelineOptions {
    readonly demuxer?: VideoDemuxer;
    readonly maxPendingFrames?: number;
    readonly onFrame: (frame: FrameLike) => Promise<void> | void;
    readonly segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    };
}
declare class DemuxDecoderPipeline {
    private readonly options;
    private readonly demuxer;
    private readonly maxPendingFrames;
    private readonly timestampTracker;
    private pendingFramesCount;
    private isProcessing;
    constructor(options: DemuxDecoderPipelineOptions);
    run(source: Blob | ReadableStream<Uint8Array>, context: OperationContext): Promise<{
        totalFramesDecoded: number;
        durationSeconds: number;
    }>;
}

/**
 * Universal Media Engine (VME) - Video Frame Processor
 * Performs resolution scaling (using OffscreenCanvas/Canvas), aspect-ratio and orientation
 * preservation, even-dimension enforcement, timestamp-based FPS reduction, and VFR preservation.
 */

interface FrameProcessingOptions {
    readonly targetResolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly targetFps?: number;
    readonly fpsAction?: 'preserve' | 'reduce' | 'defer';
    readonly isVfr?: boolean;
    readonly allowUpscaling?: boolean;
    readonly orientation?: VideoOrientation | number;
}
interface ProcessedFrameResult {
    readonly frame: FrameLike;
    readonly ptsUs: number;
    readonly isKept: boolean;
}
declare class VideoFrameProcessor {
    private readonly frameManager;
    private lastKeptPtsUs;
    private cachedCanvas;
    private cachedCtx;
    processFrame(frame: FrameLike & {
        readonly timestamp?: number;
        readonly codedWidth?: number;
        readonly codedHeight?: number;
        readonly displayWidth?: number;
        readonly displayHeight?: number;
    }, options: FrameProcessingOptions): ProcessedFrameResult;
    calculateOutputDimensions(sourceWidth: number, sourceHeight: number, targetRes?: {
        width: number;
        height: number;
    }, allowUpscaling?: boolean): {
        width: number;
        height: number;
    };
    close(): void;
}

/**
 * Universal Media Engine (VME) - Frame Scheduler
 * Bounded frame queue and backpressure scheduler for VideoFrame processing.
 * Prevents memory overflow and ensures zero accidental frame drops.
 */

interface FrameSchedulerOptions {
    readonly maxQueueSize?: number;
    readonly signal?: AbortSignal;
}
declare class FrameScheduler {
    private readonly maxQueueSize;
    private readonly queue;
    private readonly frameManager;
    private isClosed;
    constructor(options?: FrameSchedulerOptions);
    enqueue(frame: FrameLike, signal?: AbortSignal): Promise<void>;
    dequeue(): FrameLike | undefined;
    get queueLength(): number;
    get activeFrameCount(): number;
    close(): void;
}

/**
 * Universal Media Engine (VME) - Video Muxer Contract
 * Replaceable adapter port interface for multiplexing EncodedVideoChunk / EncodedAudioChunk
 * samples into playable container files (MP4, WebM).
 */
interface MuxerTrackConfig {
    readonly codec: string;
    readonly width: number;
    readonly height: number;
    readonly timescale?: number;
    readonly description?: Uint8Array;
    readonly rotation?: number;
    readonly matrix?: readonly number[];
}
interface MuxerAudioTrackConfig {
    readonly codec: string;
    readonly sampleRate: number;
    readonly numberOfChannels: number;
    readonly timescale?: number;
    readonly description?: Uint8Array;
}
interface EncodedChunkLike {
    readonly type: string;
    readonly timestamp: number;
    readonly duration?: number;
    readonly byteLength: number;
    readonly data?: Uint8Array;
    copyTo?(destination: Uint8Array): void;
}
interface VideoMuxer {
    addVideoTrack(config: MuxerTrackConfig): void;
    addVideoSample(chunk: EncodedChunkLike): void;
    addAudioTrack?(config: MuxerAudioTrackConfig): void;
    addAudioSample?(chunk: EncodedChunkLike): void;
    finalize(): Promise<Blob>;
    close(): void;
}

/**
 * Universal Media Engine (VME) - MP4 Container Muxer
 * Production-grade ISOBMFF container muxer for video (H.264 / AVC) and audio (AAC / mp4a) streams.
 * Dynamic avcC/esds extradata parsing, stss keyframe indexing, dynamic stco/co64 chunk offsets,
 * audio/video track multiplexing, run-length RLE stts timing, and strict ISOBMFF structural compliance.
 */

declare class Mp4Muxer implements VideoMuxer {
    private trackConfig;
    private audioTrackConfig;
    private readonly samples;
    private readonly audioSamples;
    private isFinalized;
    addVideoTrack(config: MuxerTrackConfig): void;
    addAudioTrack(config: MuxerAudioTrackConfig): void;
    private normalizeDescription;
    addVideoSample(chunk: EncodedChunkLike): void;
    addAudioSample(chunk: EncodedChunkLike): void;
    finalize(): Promise<Blob>;
    close(): void;
    private buildInterleavedLayout;
    private normalizeSampleDurations;
    private extractChunkPayload;
    private createFtypBox;
    private createMoovBox;
    private createMvhdBox;
    private createTrakBox;
    private createTkhdBox;
    private createMdiaBox;
    private createAudioTrakBox;
    private createAudioTkhdBox;
    private createAudioMdiaBox;
    private createAudioMinfBox;
    private createSmhdBox;
    private createMdhdBox;
    private createHdlrBox;
    private createMinfBox;
    private createVmhdBox;
    private createDinfBox;
    private createStblBox;
    private createAudioStblBox;
    private createStsdBox;
    private createAudioStsdBox;
    private createDescriptor;
    private createSttsBox;
    private createStssBox;
    private createStscBox;
    private createStszBox;
    private createChunkOffsetBox;
    private createBox;
    private concatBuffers;
}

/**
 * Universal Media Engine (VME) - Video & Audio Transcoder Pipeline
 * End-to-end browser transcoding pipeline with A/V sync and audio/video MP4 container interleaving.
 * Uses the authoritative VME-1E real-media foundation:
 * MediaPayload -> IsobmffParser -> SampleIndexBuilder -> VideoSampleReader / AudioSampleReader ->
 * AvcSampleAdapter / AacSampleAdapter -> TrackTimingResolver -> VideoDecoder / AudioDecoder ->
 * FrameScheduler -> VideoFrameProcessor / AvSyncEngine -> VideoEncoder / AudioEncoder -> Mp4Muxer -> Playable Blob.
 */

interface VideoTranscoderResult {
    readonly blob: Blob;
    readonly totalFramesProcessed: number;
    readonly durationSeconds: number;
    readonly outputSizeBytes: number;
    readonly hasAudioTrack: boolean;
    readonly metrics?: TranscodePerformanceMetrics | undefined;
}
declare class VideoTranscoderPipeline {
    private readonly frameProcessor;
    private readonly frameManager;
    private readonly avSync;
    run(source: Blob | ByteReadablePayload, plan: ProcessingPlan, context: OperationContext, segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }): Promise<VideoTranscoderResult>;
    close(): void;
}

/**
 * Universal Media Engine (VME) - Pipeline Stage Runner
 * Modular stage execution wrapper isolating Analyze -> Plan -> Process -> Validate.
 */

interface PipelineDependencies {
    readonly analyzer: MediaAnalyzerPort;
    readonly planner: MediaPlannerPort;
    readonly processor: MediaProcessorPort;
    readonly validator: MediaValidatorPort;
}
declare class Pipeline {
    private readonly deps;
    constructor(deps: PipelineDependencies);
    runAnalyze(source: MediaSource, context: OperationContext): Promise<MediaAnalysis>;
    runPlan(analysis: MediaAnalysis, context: OperationContext): Promise<ProcessingPlan>;
    runProcess(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult>;
    runValidate(result: ProcessingResult, context: OperationContext): Promise<ValidationResult>;
}

/**
 * Universal Media Engine (VME) - Lifecycle State Models
 * Distinct domain states for processing, upload, and queue lifecycles.
 */
type ProcessingState = 'CREATED' | 'ANALYZING' | 'PLANNED' | 'PROCESSING' | 'VALIDATING' | 'COMPLETED' | 'PAUSED' | 'RETRYING' | 'FAILED' | 'CANCELLED';
type UploadState = 'CREATED' | 'QUEUED' | 'UPLOADING' | 'PAUSED' | 'RETRYING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
type QueueState = 'CREATED' | 'QUEUED' | 'DISPATCHED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

/**
 * Universal Media Engine (VME) - UploadJob & QueueJob Contracts
 * Dedicated contracts for upload execution and task scheduling lifecycles.
 */

interface UploadJob {
    readonly id: UploadJobId;
    readonly operationId?: MediaOperationId;
    readonly artifactId: MediaArtifactId;
    readonly targetLocation: StorageLocation;
    readonly state: UploadState;
    readonly progress?: OperationProgress;
    readonly createdAt: string;
    readonly updatedAt: string;
}
interface QueueJob {
    readonly id: QueueJobId;
    readonly operationId: MediaOperationId;
    readonly priority: number;
    readonly state: QueueState;
    readonly createdAt: string;
    readonly scheduledAt?: string;
    readonly startedAt?: string;
    readonly completedAt?: string;
}

/**
 * Universal Media Engine (VME) - Representation Model & Subsystem (V2.4)
 * Multi-representation media asset contracts, cataloging, capability matching,
 * and packaging foundation with full backward compatibility.
 */

interface Representation {
    readonly id: RepresentationId;
    readonly role: string;
    readonly format: string;
    readonly resolution?: {
        readonly width: number;
        readonly height: number;
    };
    readonly bitrateBps?: number;
    readonly frameRate?: number;
    readonly artifactId?: MediaArtifactId;
}
interface RepresentationSet {
    readonly id: RepresentationSetId;
    readonly assetId: MediaAssetId;
    readonly representations: readonly Representation[];
    readonly defaultRepresentationId?: RepresentationId;
}

/**
 * Universal Media Engine (VME) - Operation Transition Matrix
 * Defines the complete, deterministic transition table and validation guards for VME operations.
 */

declare const LEGAL_OPERATION_TRANSITIONS: Readonly<Record<OperationState, readonly OperationState[]>>;
declare function isLegalTransition(from: OperationState, to: OperationState): boolean;
declare function assertLegalTransition(from: OperationState, to: OperationState, operationId?: MediaOperationId): void;

/**
 * Universal Media Engine (VME) - Operation State Machine Instance
 * Encapsulates an isolated, deterministic state machine for a single media operation.
 */

interface OperationStateMachineOptions {
    readonly operationId: MediaOperationId;
    readonly initialState?: OperationState;
    readonly onTransition?: (record: StateTransitionRecord$1) => void;
}
declare class OperationStateMachine {
    private _state;
    private readonly _operationId;
    private readonly _history;
    private readonly _listeners;
    constructor(options: OperationStateMachineOptions);
    get state(): OperationState;
    get operationId(): MediaOperationId;
    get history(): readonly StateTransitionRecord$1[];
    get isTerminal(): boolean;
    canTransitionTo(targetState: OperationState): boolean;
    transition(targetState: OperationState, reason?: string): StateTransitionRecord$1;
    subscribe(listener: (record: StateTransitionRecord$1) => void): () => void;
}

/**
 * Universal Media Engine (VME) - In-Memory Priority Queue with Starvation Prevention
 * Deterministic scheduling queue supporting declared priorities, aging-based effective priorities,
 * FIFO tie-breaking, duplicate rejection, and clock abstraction for unit testability.
 */

interface PriorityQueueOptions {
    readonly clock?: () => number;
    readonly baseWeights?: Readonly<Record<OperationPriority, number>>;
    readonly agingRates?: Readonly<Record<OperationPriority, number>>;
}
declare class PriorityQueue {
    private readonly _entries;
    private readonly _clock;
    private readonly _baseWeights;
    private readonly _agingRates;
    constructor(options?: PriorityQueueOptions);
    enqueue(entry: QueueEntry): void;
    peek(now?: number | Date): QueueEntry | undefined;
    dequeue(now?: number | Date): QueueEntry | undefined;
    remove(operationId: MediaOperationId): boolean;
    contains(operationId: MediaOperationId): boolean;
    get(operationId: MediaOperationId): QueueEntry | undefined;
    setEligibility(operationId: MediaOperationId, isEligible: boolean): boolean;
    size(): number;
    isEmpty(): boolean;
    clear(): void;
    getEffectivePriority(entry: QueueEntry, now?: number | Date): number;
    getOrderedEntries(now?: number | Date): readonly QueueEntry[];
}

/**
 * Universal Media Engine (VME) - Queue Operation Deduplicator
 * Provides optional deduplication key tracking for concurrent operation deduplication.
 */

declare class QueueDeduplicator {
    private readonly _activeKeys;
    tryRegister(key: string, operationId: MediaOperationId): boolean;
    unregister(key: string): boolean;
    isRegistered(key: string): boolean;
    getOperationId(key: string): MediaOperationId | undefined;
    clear(): void;
}

/**
 * Universal Media Engine (VME) - Resource Types & Scheduling Contracts
 * Defines resource requirements, capacity limits, scheduler configuration, and scheduling decisions.
 */

interface ResourceRequirements {
    readonly processingSlots?: number | undefined;
    readonly uploadSlots?: number | undefined;
    readonly estimatedMemoryBytes?: number | undefined;
    readonly cpuIntensity?: 'low' | 'moderate' | 'high' | undefined;
}
interface ResourceCapacity {
    readonly maxProcessingSlots: number;
    readonly maxUploadSlots: number;
    readonly allocatedProcessingSlots: number;
    readonly allocatedUploadSlots: number;
    readonly availableProcessingSlots: number;
    readonly availableUploadSlots: number;
    readonly maxMemoryBudgetBytes?: number | undefined;
    readonly allocatedMemoryBytes: number;
    readonly availableMemoryBytes?: number | undefined;
}
interface SchedulerConfig {
    readonly maxConcurrentProcessing: number;
    readonly maxConcurrentUploads: number;
    readonly maxMemoryBudgetBytes?: number | undefined;
    readonly clock?: (() => number) | undefined;
    readonly defaultProcessingSlotsPerOperation?: number | undefined;
    readonly defaultUploadSlotsPerOperation?: number | undefined;
}
interface SchedulingDecision {
    readonly operationId: MediaOperationId;
    readonly queueEntry: QueueEntry;
    readonly allocatedResources: {
        readonly processingSlots: number;
        readonly uploadSlots: number;
        readonly memoryBytes: number;
    };
    readonly dispatchedAt: string;
}

/**
 * Universal Media Engine (VME) - Resource Governor
 * Atomic admission, dual-pool slot tracking, memory budget enforcement, and leak-proof release.
 */

interface ActiveAllocation {
    readonly operationId: MediaOperationId;
    readonly processingSlots: number;
    readonly uploadSlots: number;
    readonly memoryBytes: number;
    readonly allocatedAt: string;
}
declare class ResourceGovernor {
    private readonly _maxProcessing;
    private readonly _maxUploads;
    private readonly _maxMemoryBudgetBytes?;
    private readonly _defaultProcSlots;
    private readonly _defaultUploadSlots;
    private readonly _clock;
    private _allocatedProcessing;
    private _allocatedUploads;
    private _allocatedMemoryBytes;
    private readonly _activeAllocations;
    constructor(config: SchedulerConfig);
    canAdmit(requirements?: ResourceRequirements): boolean;
    tryAllocate(operationId: MediaOperationId, requirements?: ResourceRequirements): ActiveAllocation | undefined;
    release(operationId: MediaOperationId): boolean;
    isOperationActive(operationId: MediaOperationId): boolean;
    getAllocation(operationId: MediaOperationId): ActiveAllocation | undefined;
    getActiveCount(): number;
    getActiveOperationIds(): readonly MediaOperationId[];
    getCapacity(): ResourceCapacity;
    clear(): void;
}

/**
 * Universal Media Engine (VME) - Dual-Pool Media Scheduler
 * Governs resource admission, capacity backpressure, queue dispatching, and active operation lifecycles.
 */

interface SchedulerOptions extends SchedulerConfig {
    readonly queue: PriorityQueue;
    readonly operationResolver?: ((operationId: MediaOperationId) => OperationStateMachine | undefined) | undefined;
}
declare class Scheduler {
    private readonly _queue;
    private readonly _governor;
    private readonly _operationResolver?;
    private readonly _clock;
    private readonly _config;
    constructor(options: SchedulerOptions);
    tryDispatch(now?: number | Date): SchedulingDecision | undefined;
    schedule(now?: number | Date): readonly SchedulingDecision[];
    release(operationId: MediaOperationId): boolean;
    canAdmit(requirements?: ResourceRequirements): boolean;
    isOperationActive(operationId: MediaOperationId): boolean;
    getActiveCount(): number;
    getActiveOperationIds(): readonly MediaOperationId[];
    getCapacity(): ResourceCapacity;
    getQueue(): PriorityQueue;
    getConfig(): SchedulerConfig;
    clear(): void;
}

/**
 * Universal Media Engine (VME) - Progress Calculator
 * Monotonic, truthful, policy-weighted overall progress calculator with strict bounds checking.
 */

interface ProgressCalculatorOptions {
    readonly operationId: MediaOperationId;
    readonly policy?: ProgressWeightPolicy | undefined;
    readonly initialState?: OperationState | undefined;
    readonly clock?: (() => number) | undefined;
}
declare class ProgressCalculator {
    private readonly _operationId;
    private readonly _policy;
    private readonly _clock;
    private _state;
    private _currentStage?;
    private _currentStageProgress?;
    private _isIndeterminate;
    private _completedStages;
    private _stageMaxProgress;
    private _overallProgress;
    private _attempt;
    private _lastTimestamp;
    private _lastDetail?;
    constructor(options: ProgressCalculatorOptions);
    setState(newState: OperationState, timestamp?: string): void;
    startStage(stage: LifecycleStage, timestamp?: string): void;
    updateStageProgress(update: ProgressUpdate): void;
    completeStage(stage: LifecycleStage, timestamp?: string): void;
    complete(timestamp?: string): void;
    resetAttempt(newAttempt: number, timestamp?: string): void;
    getSnapshot(): ProgressSnapshot;
    private _recalculateOverall;
}

/**
 * Universal Media Engine (VME) - In-Memory Persistence Adapter
 * Clean, transactional in-memory implementation of OperationPersistencePort for testing and headless environments.
 */

declare class InMemoryPersistenceAdapter implements OperationPersistencePort {
    private readonly _records;
    saveOperation(record: PersistedOperationRecord): Promise<void>;
    getOperation(operationId: MediaOperationId): Promise<PersistedOperationRecord | undefined>;
    updateOperation(record: PersistedOperationRecord): Promise<void>;
    deleteOperation(operationId: MediaOperationId): Promise<boolean>;
    listNonTerminalOperations(): Promise<readonly PersistedOperationRecord[]>;
    listAllOperations(): Promise<readonly PersistedOperationRecord[]>;
    clear(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Recovery Engine
 * Scans persisted non-terminal operations, classifies recovery status, and reconstructs queue entries.
 */

interface RecoveryEngineOptions {
    readonly clock?: (() => number) | undefined;
}
declare class RecoveryEngine {
    private readonly _persistence;
    private readonly _clock;
    constructor(persistence: OperationPersistencePort, options?: RecoveryEngineOptions);
    scan(): Promise<RecoveryScanResult>;
    reattachSource(operationId: MediaOperationId, sourceRef: SourceReferenceMetadata): Promise<PersistedOperationRecord>;
    reconstructQueueEntries(scanResult: RecoveryScanResult): readonly QueueEntry[];
}

/**
 * Universal Media Engine (VME) - Browser IndexedDB Persistence Adapter
 * Durable storage implementation using browser IndexedDB with versioned schema and atomic transactions.
 */

interface IndexedDbPersistenceOptions {
    readonly dbName?: string | undefined;
    readonly version?: number | undefined;
    readonly indexedDbFactory?: IDBFactory | undefined;
}
declare class IndexedDbPersistenceAdapter implements OperationPersistencePort {
    private readonly _dbName;
    private readonly _version;
    private readonly _idbFactory;
    private _dbPromise?;
    constructor(options?: IndexedDbPersistenceOptions);
    private _getDb;
    saveOperation(record: PersistedOperationRecord): Promise<void>;
    getOperation(operationId: MediaOperationId): Promise<PersistedOperationRecord | undefined>;
    updateOperation(record: PersistedOperationRecord): Promise<void>;
    deleteOperation(operationId: MediaOperationId): Promise<boolean>;
    listNonTerminalOperations(): Promise<readonly PersistedOperationRecord[]>;
    listAllOperations(): Promise<readonly PersistedOperationRecord[]>;
    clear(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Framework-Independent Cancellation Abstraction
 * Lightweight cancellation signal and controller independent of browser AbortController.
 */
interface CancellationSignal {
    readonly isCancelled: boolean;
    readonly reason?: string | undefined;
    onCancelled(listener: (reason?: string) => void): () => void;
    throwIfCancelled(): void;
}
declare class CancellationController {
    private _isCancelled;
    private _reason?;
    private readonly _listeners;
    readonly signal: CancellationSignal;
    constructor();
    get isCancelled(): boolean;
    get reason(): string | undefined;
    addListener(listener: (reason?: string) => void): () => void;
    cancel(reason?: string): void;
}

/**
 * Universal Media Engine (VME) - Execution Handle & Capabilities
 * Abstraction for active pipeline execution handles supporting optional pause, resume, and cancel.
 */

interface ExecutionCapabilities {
    readonly canPause: boolean;
    readonly canResume: boolean;
    readonly canCancel: boolean;
}
interface ExecutionHandle {
    readonly operationId: MediaOperationId;
    readonly capabilities: ExecutionCapabilities;
    pause?(): Promise<void>;
    resume?(): Promise<void>;
    cancel?(reason?: string): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Execution Controller
 * Coordinates pause, resume, cancel, resource release, state machine transitions, and persistent state.
 */

interface ExecutionControllerOptions {
    readonly queue: PriorityQueue;
    readonly scheduler: Scheduler;
    readonly eventPublisher: OperationEventPublisher;
    readonly persistence?: OperationPersistencePort | undefined;
    readonly clock?: (() => number) | undefined;
}
declare class ExecutionController {
    private readonly _queue;
    private readonly _scheduler;
    private readonly _eventPublisher;
    private readonly _persistence?;
    private readonly _clock;
    private readonly _stateMachines;
    private readonly _progressCalculators;
    private readonly _handles;
    private readonly _opLocks;
    private _sequenceNumber;
    constructor(options: ExecutionControllerOptions);
    registerStateMachine(sm: OperationStateMachine): void;
    getStateMachine(operationId: MediaOperationId): OperationStateMachine | undefined;
    registerProgressCalculator(calc: ProgressCalculator, operationId: MediaOperationId): void;
    getProgressCalculator(operationId: MediaOperationId): ProgressCalculator | undefined;
    registerHandle(handle: ExecutionHandle): void;
    unregisterHandle(operationId: MediaOperationId): boolean;
    getHandle(operationId: MediaOperationId): ExecutionHandle | undefined;
    private _withOpLock;
    pause(operationId: MediaOperationId, reason?: string): Promise<PauseResult>;
    resume(operationId: MediaOperationId): Promise<ResumeResult>;
    cancel(operationId: MediaOperationId, reason?: string): Promise<CancelResult>;
    completeOperation(operationId: MediaOperationId): Promise<void>;
    failOperation(operationId: MediaOperationId, error: unknown): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Strategic Frame Sampler (VME-2J)
 * Deterministic frame sampling and source/output frame alignment.
 */

interface FramePixelData {
    readonly timestampUs: number;
    readonly width: number;
    readonly height: number;
    readonly rgbaData: Uint8Array | Uint8ClampedArray;
}
interface StrategicSamplingPlan {
    readonly targetTimestampsUs: readonly {
        readonly positionType: SampledFrameMetrics['positionType'];
        readonly timestampUs: number;
    }[];
}
interface AlignedFramePair {
    readonly positionType: SampledFrameMetrics['positionType'];
    readonly sourceFrame: FramePixelData;
    readonly targetFrame: FramePixelData;
    readonly timestampDeltaUs: number;
}
declare class StrategicFrameSampler {
    /**
     * Generates deterministic timestamp targets for strategic frame sampling.
     */
    static generateSamplingPlan(durationSeconds: number, sceneChangeTimestampsUs?: readonly number[], highMotionTimestampsUs?: readonly number[], darkNoiseTimestampsUs?: readonly number[]): StrategicSamplingPlan;
    /**
     * Aligns source frames with target frames by closest timestamp matching within tolerance.
     */
    static alignFramePairs(plan: StrategicSamplingPlan, sourceFrames: readonly FramePixelData[], targetFrames: readonly FramePixelData[], maxAlignmentToleranceUs?: number): readonly AlignedFramePair[];
    private static findClosestFrame;
}

/**
 * Universal Media Engine (VME) - Visual Quality Measurer (VME-2J)
 * Pure TypeScript implementations of SSIM, PSNR, Sobel edge preservation,
 * and spatial degradation evidence calculation.
 */

declare class VisualQualityMeasurer {
    /**
     * Evaluates visual quality across aligned frame pairs and observed bitrate.
     */
    static evaluate(alignedPairs: readonly AlignedFramePair[], outputBitrateBps: number, outputResolution: {
        readonly width: number;
        readonly height: number;
    }, outputFps: number): VisualQualityEvidence;
    /**
     * Calculates Mean Squared Error and PSNR (in dB) on luminance plane.
     */
    static calculatePsnr(source: FramePixelData, target: FramePixelData): number | undefined;
    /**
     * Calculates Structural Similarity Index (SSIM) between two frames on luminance.
     */
    static calculateSsim(source: FramePixelData, target: FramePixelData): number | undefined;
    /**
     * Calculates high-frequency Sobel gradient energy ratio (Edge Preservation).
     */
    static calculateEdgePreservationRatio(source: FramePixelData, target: FramePixelData): number;
    private static computeSobelMagnitude;
    static calculateBpp(bitrateBps: number, width: number, height: number, fps: number): number;
}

/**
 * Universal Media Engine (VME) - Audio Quality Measurer (VME-2J)
 * Evaluates audio packet accounting, sample continuity, clipping detection,
 * peak level (dBFS), RMS level (dBFS), and spectral retention.
 */

interface AudioTrackDescriptor {
    readonly packetCount: number;
    readonly sampleCount: number;
    readonly sampleRateHz: number;
    readonly channelCount: number;
    readonly durationSeconds: number;
}
interface AudioPcmBuffer {
    readonly float32Samples: Float32Array;
    readonly sampleRateHz: number;
    readonly channelCount: number;
}
declare class AudioQualityMeasurer {
    /**
     * Evaluates audio integrity and fidelity.
     */
    static evaluate(sourceDesc: AudioTrackDescriptor, targetDesc: AudioTrackDescriptor, sourcePcm?: AudioPcmBuffer | undefined, targetPcm?: AudioPcmBuffer | undefined): AudioQualityEvidence;
    /**
     * Analyzes Float32 PCM sample buffer for peak, RMS, clipping and high-frequency energy.
     */
    static analyzePcm(samples: Float32Array): {
        clippingCount: number;
        peakDbfs: number;
        rmsDbfs: number;
        highFreqEnergy: number;
        silenceDiscontinuities: number;
    };
}

/**
 * Universal Media Engine (VME) - Playback Telemetry Probe & Attribution Engine (VME-2J)
 * Analyzes browser video playback telemetry, seek recovery, and stall events.
 * Strictly separates VME container/codec defects from browser/compositor/CI environment limits.
 */

interface RawPlaybackTelemetry {
    readonly metadataLoadDurationMs: number;
    readonly startupLatencyMs: number;
    readonly firstPlayableFrameLatencyMs: number;
    readonly presentedFrames: number;
    readonly renderDroppedFrames: number;
    readonly totalVideoFrames: number;
    readonly stallEventsCount: number;
    readonly totalStallDurationMs: number;
    readonly maxContinuousStallMs: number;
    readonly seekRecoveryDurationMs: number;
    readonly isPlaybackProgressedCleanly: boolean;
    readonly isContainerStructurallyValid: boolean;
    readonly isCanaryReDecodePassed: boolean;
    readonly isBackgroundTab?: boolean | undefined;
    readonly isHeadlessEnvironment?: boolean | undefined;
}
declare class PlaybackTelemetryProbe {
    /**
     * Evaluates raw playback telemetry and attributes root causes.
     */
    static evaluate(telemetry: RawPlaybackTelemetry): PlaybackQualityEvidence;
}

/**
 * Universal Media Engine (VME) - Frame Integrity Measurer (VME-2J)
 * Evaluates strict frame accounting from source demux/decode through encode, mux, and canary re-decode.
 * Invariant: unexplainedFrameDelta === 0
 */

interface FrameAccountingCounts {
    readonly sourceDecodedFrames: number;
    readonly explicitlyDroppedFrames?: number | undefined;
    readonly encodedFrames: number;
    readonly muxedSamples: number;
    readonly canaryReDecodedFrames?: number | undefined;
}
declare class FrameIntegrityMeasurer {
    /**
     * Evaluates frame accounting and calculates unexplained frame delta.
     */
    static evaluate(counts: FrameAccountingCounts): FrameIntegrityEvidence;
}

/**
 * Universal Media Engine (VME) - A/V Synchronization Measurer (VME-2J)
 * Evaluates track duration alignment, timeline drift, DTS/PTS monotonicity,
 * and VFR cadence using exact rational arithmetic.
 *
 * Approved Hard Limit: 50.0 ms
 * Operational Bands: OPTIMAL (<= 30ms), COMPLIANT (30-50ms), FAILURE (> 50ms).
 */

interface TrackTimingDescriptor {
    readonly totalTicks: number | bigint;
    readonly timescale: number;
    readonly sampleDeltas?: readonly number[] | undefined;
    readonly dtsTimestamps?: readonly number[] | undefined;
    readonly ptsTimestamps?: readonly number[] | undefined;
}
declare class AvSyncMeasurer {
    static readonly APPROVED_HARD_LIMIT_MS = 50;
    static readonly OPTIMAL_TARGET_LIMIT_MS = 30;
    /**
     * Evaluates A/V synchronization and timeline monotonicity using rational arithmetic.
     */
    static evaluate(videoTrack: TrackTimingDescriptor, audioTrack: TrackTimingDescriptor, startupOffsetMs?: number): AvSyncEvidence;
    /**
     * Converts rational ticks and timescale to milliseconds using integer-safe arithmetic.
     */
    static calculateDurationMs(ticks: number | bigint, timescale: number): number;
    private static checkMonotonicity;
    private static checkVfrPreserved;
}

/**
 * Universal Media Engine (VME) - Quality Performance Profiler (VME-2J)
 * Strictly separates Engine Transcode Time from Quality Certification Time.
 * Invariant: SSIM/PSNR and playback probe overhead NEVER contaminate engine throughput FPS.
 */

declare class QualityPerformanceProfiler {
    /**
     * Calculates performance metrics isolating engine throughput from certification overhead.
     */
    static evaluate(engineTranscodeDurationMs: number, certificationDurationMs: number, processedFramesCount: number, mediaDurationSeconds: number): PerformanceEvidence;
}

/**
 * Universal Media Engine (VME) - Quality Gateway (VME-2J)
 * Orchestrates quality measurements across frame integrity, A/V synchronization,
 * visual quality, audio fidelity, playback telemetry, and performance.
 * Emits auditable VmeQualityCertificate.
 */

interface QualityMeasurementParams {
    readonly operationId: string;
    readonly evidenceLevel: EvidenceLevel;
    readonly sourceMedia: {
        readonly name: string;
        readonly byteSize: number;
        readonly durationSeconds: number;
        readonly videoCodec?: string | undefined;
        readonly audioCodec?: string | undefined;
        readonly resolution?: {
            readonly width: number;
            readonly height: number;
        } | undefined;
        readonly fps?: number | undefined;
    };
    readonly outputMedia: {
        readonly byteSize: number;
        readonly durationSeconds: number;
        readonly videoCodec: string;
        readonly audioCodec: string;
        readonly resolution: {
            readonly width: number;
            readonly height: number;
        };
        readonly fps: number;
        readonly bitrateBps: number;
    };
    readonly frameCounts: FrameAccountingCounts;
    readonly timing: {
        readonly videoTrack: TrackTimingDescriptor;
        readonly audioTrack: TrackTimingDescriptor;
        readonly startupOffsetMs?: number | undefined;
    };
    readonly visualSampling?: {
        readonly sourceFrames: readonly FramePixelData[];
        readonly targetFrames: readonly FramePixelData[];
        readonly sceneChangesUs?: readonly number[] | undefined;
        readonly highMotionUs?: readonly number[] | undefined;
        readonly darkNoiseUs?: readonly number[] | undefined;
    } | undefined;
    readonly audioAnalysis?: {
        readonly sourceDesc: AudioTrackDescriptor;
        readonly targetDesc: AudioTrackDescriptor;
        readonly sourcePcm?: AudioPcmBuffer | undefined;
        readonly targetPcm?: AudioPcmBuffer | undefined;
    } | undefined;
    readonly playbackTelemetry?: RawPlaybackTelemetry | undefined;
    readonly performance: {
        readonly engineTranscodeDurationMs: number;
        readonly certificationDurationMs: number;
    };
}
declare class QualityGateway {
    /**
     * Evaluates end-to-end media quality evidence and builds an auditable VmeQualityCertificate.
     */
    static gatherEvidence(params: QualityMeasurementParams): QualityEvidence;
    /**
     * Generates a formalized VmeQualityCertificate from measurement params.
     */
    static issueCertificate(params: QualityMeasurementParams): VmeQualityCertificate;
}

/**
 * Universal Media Engine (VME) - Quality Calibration Experiment Contracts (VME-2K)
 * Standardized data models for multi-candidate quality calibration experiments.
 *
 * Primary Objective:
 * Find the smallest safe output that satisfies the configured quality contract.
 */

type CandidateClassification = 'QUALITY_PASS' | 'QUALITY_WARNING' | 'QUALITY_FAIL' | 'INTEGRITY_FAIL' | 'PLAYBACK_FAIL' | 'NOT_TESTED';
interface CandidateEncodingSpec {
    readonly candidateId: string;
    readonly name: string;
    readonly description: string;
    readonly videoBitrateBps: number;
    readonly audioBitrateBps: number;
    readonly targetResolution?: {
        readonly width: number;
        readonly height: number;
    } | undefined;
    readonly targetFps?: number | undefined;
    readonly keyframeIntervalSeconds?: number | undefined;
    readonly audioChannels?: number | undefined;
    readonly audioSampleRate?: number | undefined;
}
interface ExperimentCandidateResult {
    readonly candidateSpec: CandidateEncodingSpec;
    readonly outputSizeBytes: number;
    readonly durationSeconds: number;
    readonly compressionRatio: number;
    readonly compressionPercentage: number;
    readonly evidence: QualityEvidence;
    readonly certificate: VmeQualityCertificate;
    readonly classification: CandidateClassification;
    readonly classificationReasons: readonly string[];
}
interface ComparativeMetricRow {
    readonly metricName: string;
    readonly unit: string;
    readonly sourceValue: string | number;
    readonly candidateValues: Readonly<Record<string, string | number>>;
    readonly evaluationNotes?: string | undefined;
}
interface QualityCalibrationExperiment {
    readonly experimentId: string;
    readonly experimentName: string;
    readonly description: string;
    readonly executedAt: string;
    readonly sourceMedia: {
        readonly name: string;
        readonly byteSize: number;
        readonly durationSeconds: number;
        readonly videoCodec?: string | undefined;
        readonly audioCodec?: string | undefined;
        readonly resolution?: {
            readonly width: number;
            readonly height: number;
        } | undefined;
        readonly fps?: number | undefined;
        readonly bitrateBps?: number | undefined;
    };
    readonly candidates: readonly ExperimentCandidateResult[];
    readonly comparativeTable: readonly ComparativeMetricRow[];
    readonly recommendedCandidateId?: string | undefined;
    readonly calibrationInsights: readonly string[];
}

/**
 * Universal Media Engine (VME) - Quality Experiment Runner (VME-2K)
 * Orchestrates multi-candidate calibration experiments and builds comparative metrics.
 */

interface SourceMediaDescriptor {
    readonly name: string;
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly videoCodec?: string | undefined;
    readonly audioCodec?: string | undefined;
    readonly resolution?: {
        readonly width: number;
        readonly height: number;
    } | undefined;
    readonly fps?: number | undefined;
    readonly bitrateBps?: number | undefined;
}
interface CandidateEvaluationInput {
    readonly candidateSpec: CandidateEncodingSpec;
    readonly outputSizeBytes: number;
    readonly outputBitrateBps: number;
    readonly measurementParams: Omit<QualityMeasurementParams, 'operationId' | 'sourceMedia' | 'outputMedia'>;
}
declare class QualityExperimentRunner {
    /**
     * Executes or processes calibration evaluation across multiple candidate encoding specifications.
     */
    static runExperiment(experimentId: string, experimentName: string, description: string, sourceMedia: SourceMediaDescriptor, candidateInputs: readonly CandidateEvaluationInput[]): QualityCalibrationExperiment;
    private static buildComparativeTable;
}

/**
 * Universal Media Engine (VME) - Quality Experiment Reporter (VME-2K)
 * Generates human-readable Markdown and machine-readable JSON calibration experiment reports.
 */

declare class QualityExperimentReporter {
    /**
     * Formats the calibration experiment as an auditable Markdown report.
     */
    static formatMarkdownReport(exp: QualityCalibrationExperiment): string;
    /**
     * Formats the calibration experiment as a serialized JSON string.
     */
    static formatJsonReport(exp: QualityCalibrationExperiment): string;
}

/**
 * Universal Media Engine (VME) - Quality Contract (VME-2L)
 * Strongly typed, immutable specification of the quality guarantees VME must preserve.
 * Decoupled from encoding parameters, hardware execution strategy, and external storage.
 */
type ResolutionPolicyMode = 'PRESERVE' | 'ALLOW_DOWNSCALE' | 'CUSTOM';
type FrameRatePolicyMode = 'PRESERVE' | 'ALLOW_DECIMATION' | 'CUSTOM';
type OptimizationObjective = 'MINIMIZE_SIZE_SUBJECT_TO_CONTRACT' | 'PREFER_FIDELITY' | 'CUSTOM';
interface ResolutionPolicy {
    readonly mode: ResolutionPolicyMode;
    readonly maxDimension?: number | undefined;
    readonly targetWidth?: number | undefined;
    readonly targetHeight?: number | undefined;
}
interface FrameRatePolicy {
    readonly mode: FrameRatePolicyMode;
    readonly maxFps?: number | undefined;
    readonly targetFps?: number | undefined;
}
interface AvSyncPolicy {
    readonly maxAllowedDurationDeltaMs: number;
    readonly optimalTargetLimitMs: number;
    readonly requireDtsPtsMonotonicity: boolean;
    readonly preserveVfr: boolean;
}
interface VisualQualityFloor {
    readonly minRelativeSsim?: number | undefined;
    readonly minPsnrDb?: number | undefined;
    readonly allowVisualDegradation: boolean;
}
interface AudioQualityFloor {
    readonly requireSampleContinuity: boolean;
    readonly maxAllowedClippingEvents: number;
    readonly preserveSampleRate: boolean;
    readonly preserveChannels: boolean;
    readonly minAudioBitrateBps?: number | undefined;
}
interface QualityContract {
    readonly contractId: string;
    readonly name: string;
    readonly frameIntegrity: 'MANDATORY';
    readonly avSyncPolicy: AvSyncPolicy;
    readonly playbackRequirement: 'REQUIRED' | 'OPTIONAL';
    readonly visualQualityFloor: VisualQualityFloor;
    readonly audioQualityFloor: AudioQualityFloor;
    readonly resolutionPolicy: ResolutionPolicy;
    readonly frameRatePolicy: FrameRatePolicy;
    readonly optimizationObjective: OptimizationObjective;
    readonly isImmutable: true;
}
declare class QualityContractBuilder {
    /**
     * Creates standard balanced quality contract.
     */
    static createDefault(customOverrides?: Partial<QualityContract>): QualityContract;
    /**
     * Creates strict archival quality contract with zero tolerance for degradation.
     */
    static createStrict(customOverrides?: Partial<QualityContract>): QualityContract;
    /**
     * Validates quality contract invariants.
     */
    static validate(contract: QualityContract): void;
}

/**
 * Universal Media Engine (VME) - Planning Reasons (VME-2L)
 * Structured reason codes explaining why a processing plan or candidate was selected.
 */
type PlanningReasonCode = 'SOURCE_RESOLUTION' | 'SOURCE_FRAME_RATE' | 'SOURCE_BITRATE' | 'MOTION_COMPLEXITY' | 'SPATIAL_COMPLEXITY' | 'CONTENT_COMPLEXITY' | 'QUALITY_CONTRACT' | 'CALIBRATION_EVIDENCE_APPLIED' | 'CALIBRATION_EVIDENCE_NOT_APPLICABLE' | 'CAPABILITY_CONSTRAINT' | 'HARDWARE_PRESERVED_QUALITY' | 'REPLAN_ATTEMPT_2' | 'REPLAN_REASON_VISUAL_BOOST' | 'REPLAN_REASON_AUDIO_ADJUST' | 'REPLAN_REASON_REJECT_TIMING_STRATEGY' | 'REPLAN_REASON_CODEC_COMPATIBILITY' | 'REPLAN_REASON_PLAYBACK_DIAGNOSTIC' | 'NO_MEDIA_QUALITY_REPLAN' | 'REPLAN_REASON_PROFILE_DOWNGRADE' | 'REPLAN_REASON_CONTAINER_ADJUST';
interface PlanningReason {
    readonly code: PlanningReasonCode;
    readonly description: string;
    readonly context?: Readonly<Record<string, unknown>> | undefined;
}

/**
 * Universal Media Engine (VME) - Planning Evidence Contracts (VME-2L)
 * Calibration evidence representation consumed by the quality planner.
 * Preserves the distinction between REAL_PHYSICAL_PROVEN, SYNTHETIC_PROVEN, and NOT_TESTED.
 */

interface CalibrationEvidenceSourceCharacteristics {
    readonly resolution: {
        readonly width: number;
        readonly height: number;
    };
    readonly fps: number;
    readonly codec: string;
    readonly durationSeconds: number;
    readonly bitrateBps?: number | undefined;
    readonly isVfr?: boolean | undefined;
}
interface CalibrationEvidenceContentCharacteristics {
    readonly motionLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
    readonly spatialComplexity?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
    readonly sceneChangesCount?: number | undefined;
}
interface CalibrationEvidenceMeasuredResults {
    readonly outputSizeBytes: number;
    readonly compressionPercentage: number;
    readonly ssim?: number | undefined;
    readonly psnrDb?: number | undefined;
    readonly unexplainedFrameDelta: number;
    readonly avSyncDeltaMs: number;
    readonly playbackStatus: string;
    readonly engineFps: number;
}
interface CalibrationEvidenceScope {
    readonly minResolution?: {
        readonly width: number;
        readonly height: number;
    } | undefined;
    readonly maxResolution?: {
        readonly width: number;
        readonly height: number;
    } | undefined;
    readonly minFps?: number | undefined;
    readonly maxFps?: number | undefined;
    readonly supportedCodecs?: readonly string[] | undefined;
}
interface CalibrationEvidenceItem {
    readonly evidenceId: string;
    readonly evidenceLevel: EvidenceLevel;
    readonly sourceCharacteristics: CalibrationEvidenceSourceCharacteristics;
    readonly contentCharacteristics?: CalibrationEvidenceContentCharacteristics | undefined;
    readonly candidateSpec: CandidateEncodingSpec;
    readonly measuredResults: CalibrationEvidenceMeasuredResults;
    readonly scope?: CalibrationEvidenceScope | undefined;
}
interface EvidenceApplicabilityReport {
    readonly isApplicable: boolean;
    readonly confidence: 'HIGH' | 'MODERATE' | 'LOW' | 'NOT_APPLICABLE';
    readonly applicabilityNotes: readonly string[];
    readonly applicableEvidenceItem?: CalibrationEvidenceItem | undefined;
}

/**
 * Universal Media Engine (VME) - Quality Processing Plan Contract (VME-2L)
 * Strongly typed declarative intent produced by the Quality Planner.
 * Immutable data representation consumed by the processing pipeline.
 */

type CandidateTier = 'CONSERVATIVE' | 'BALANCED' | 'COMPACT';
interface TargetVideoPlan {
    readonly codec: string;
    readonly bitrateRange: {
        readonly minBps: number;
        readonly targetBps: number;
        readonly maxBps: number;
    };
    readonly resolution: {
        readonly width: number;
        readonly height: number;
    };
    readonly fpsPolicy: {
        readonly mode: 'PRESERVE' | 'CUSTOM';
        readonly targetFps: number;
    };
    readonly keyframeIntervalSeconds: number;
    readonly profileLevel?: string | undefined;
    readonly experimentalBppSignal?: number | undefined;
}
interface TargetAudioPlan {
    readonly codec: string;
    readonly bitrateBps: number;
    readonly sampleRateHz: number;
    readonly channels: number;
}
interface ExecutionStrategyPlan {
    readonly preferHardwareAcceleration: boolean;
    readonly workerConcurrency: number;
    readonly memoryStrategy: 'BOUNDED_STREAM' | 'IN_MEMORY';
}
interface QualityProcessingPlan {
    readonly planId: string;
    readonly qualityContract: QualityContract;
    readonly candidateTier: CandidateTier;
    readonly targetVideo: TargetVideoPlan;
    readonly targetAudio: TargetAudioPlan;
    readonly executionStrategy: ExecutionStrategyPlan;
    readonly planningReasons: readonly PlanningReason[];
    readonly evidenceApplicability: EvidenceApplicabilityReport;
    readonly attemptIndex: 1 | 2;
    readonly createdAt: string;
    readonly isImmutable: true;
}

/**
 * Universal Media Engine (VME) - Evidence Applicability Evaluator (VME-2L)
 * Evaluates whether calibration evidence is relevant to current source media analysis.
 * Explicitly avoids converting single-fixture evidence into universal policy.
 */

declare class EvidenceApplicabilityEvaluator {
    /**
     * Evaluates if a known calibration evidence item is applicable to a given source media analysis.
     */
    static evaluate(sourceAnalysis: MediaAnalysis, evidenceItem?: CalibrationEvidenceItem | undefined): EvidenceApplicabilityReport;
}

/**
 * Universal Media Engine (VME) - Bounded Candidate Generator (VME-2L)
 * Generates a bounded set of candidate encoding configurations derived from source analysis,
 * quality contract constraints, content signals, and applicable calibration evidence.
 *
 * Invariants:
 * - Deterministic output.
 * - Bounded candidate count (maximum 3: Conservative, Balanced, Compact).
 * - NO hardcoded universal bitrate constants (e.g. NO universal 1.2 Mbps or 2.0 Mbps for 720p).
 * - BPP is evaluated as an experimental/heuristic planning signal, NOT a universal quality guarantee.
 */

interface ContentComplexitySignals {
    readonly motionLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
    readonly spatialComplexity?: 'LOW' | 'MEDIUM' | 'HIGH' | undefined;
    readonly isScreenContent?: boolean | undefined;
    readonly isDarkOrNoisy?: boolean | undefined;
}
interface CandidatePlanSpec {
    readonly tier: CandidateTier;
    readonly video: TargetVideoPlan;
    readonly audio: TargetAudioPlan;
    readonly reasons: readonly PlanningReason[];
}
declare class BoundedCandidateGenerator {
    /**
     * Generates bounded candidate specifications derived from source media properties and constraints.
     */
    static generateCandidates(sourceAnalysis: MediaAnalysis, contract: QualityContract, _capabilities: Partial<CapabilityProfile>, evidenceReport: EvidenceApplicabilityReport, contentSignals?: ContentComplexitySignals | undefined): readonly CandidatePlanSpec[];
}

/**
 * Universal Media Engine (VME) - Quality Planner (VME-2L)
 * Decision layer responsible for producing deterministic initial Processing Plans and reason-specific replanning.
 *
 * Invariants:
 * - Pure decision layer: does NOT decode, encode, upload, store, or access DOM/WebCodecs directly.
 * - Deterministic: identical inputs produce identical plans.
 * - Hardware Invariant: device capabilities alter execution strategy (workers, acceleration), NEVER output quality contracts.
 * - Bounded replanning: maximum 2 attempts.
 */

interface QualityPlanningParams {
    readonly planId?: string | undefined;
    readonly sourceAnalysis: MediaAnalysis;
    readonly qualityContract?: QualityContract | undefined;
    readonly capabilities?: Partial<CapabilityProfile> | undefined;
    readonly calibrationEvidence?: CalibrationEvidenceItem | undefined;
    readonly contentSignals?: ContentComplexitySignals | undefined;
}
interface QualityReplanningParams {
    readonly previousPlan: QualityProcessingPlan;
    readonly failureDiagnostics: readonly QualityDiagnostic[];
    readonly capabilities?: Partial<CapabilityProfile> | undefined;
}
declare class QualityPlanner {
    /**
     * Plans the initial deterministic Processing Plan (Attempt 1).
     */
    static planInitial(params: QualityPlanningParams): QualityProcessingPlan;
    /**
     * Plans the reason-specific Replan (Attempt 2).
     */
    static replan(params: QualityReplanningParams): QualityProcessingPlan;
    private static determineExecutionStrategy;
    private static validateSourceAnalysis;
}

/**
 * Universal Media Engine (VME) - Bounded Reason-Specific Replanning Policy (VME-2L)
 * Evaluates quality gate failure diagnostics and produces targeted declarative plan modifications.
 *
 * Invariants:
 * - Bounded to maximum 2 processing attempts (Initial Attempt 1 -> Replan Attempt 2 -> Stop).
 * - Infinite retry loops are mathematically impossible.
 * - Replanning is reason-specific:
 *   - A/V sync failures reject current timing strategy without arbitrary timeline offsets or timestamp guessing.
 *   - Generic playback failures do NOT automatically downgrade codec; codec compatibility strategy is requested
 *     ONLY when the root cause explicitly identifies a codec/decoder incompatibility.
 *   - Environmental signals (GPU compositor, CI, background tab) produce NO_MEDIA_QUALITY_REPLAN and never degrade media.
 *   - Visual quality failures boost bitrate (+30%).
 *   - Frame integrity failures adjust frame queue pacing.
 */

type QualityFailureCategory = 'FRAME_INTEGRITY_FAILURE' | 'AV_SYNC_FAILURE' | 'VISUAL_QUALITY_BELOW_FLOOR' | 'AUDIO_QUALITY_BELOW_FLOOR' | 'CODEC_COMPATIBILITY_FAILURE' | 'GENERIC_PLAYBACK_FAILURE' | 'OUTPUT_INTEGRITY_FAILURE' | 'ENVIRONMENT_FAILURE';
interface ReplanningDirective {
    readonly failureCategory: QualityFailureCategory;
    readonly reasonMessage: string;
    readonly videoModifications?: Partial<TargetVideoPlan> | undefined;
    readonly audioModifications?: Partial<TargetAudioPlan> | undefined;
    readonly planningReasons: readonly PlanningReason[];
}
declare class BoundedReplanPolicy {
    static readonly MAX_ATTEMPTS = 2;
    /**
     * Evaluates quality diagnostics from Attempt 1 and produces targeted replanning directives.
     * Throws ReplanLimitExceededError if current attempt >= MAX_ATTEMPTS.
     */
    static evaluateReplan(currentPlan: QualityProcessingPlan, diagnostics: readonly QualityDiagnostic[]): ReplanningDirective;
    private static classifyPrimaryFailure;
}

/**
 * Universal Media Engine (VME) - Planning Errors (VME-2L)
 * Explicit, structured error definitions for adaptive quality planning.
 */

declare class InvalidQualityContractError extends VmeError {
    constructor(message: string, context?: Record<string, unknown>);
}
declare class InsufficientAnalysisError extends VmeError {
    constructor(message: string, context?: Record<string, unknown>);
}
declare class CandidateGenerationError extends VmeError {
    constructor(message: string, context?: Record<string, unknown>);
}
declare class ReplanLimitExceededError extends VmeError {
    constructor(attemptCount: number, maxAttempts: number, context?: Record<string, unknown>);
}

/**
 * Universal Media Engine (VME) - Execution State Machine (VME-2M)
 * Explicit, deterministic execution state model preventing invalid transitions and infinite retry loops.
 */

type ExecutionState = 'CREATED' | 'PLANNING' | 'PLAN_READY' | 'EXECUTING' | 'OUTPUT_READY' | 'VALIDATING' | 'MEASURING' | 'EVALUATING' | 'DIAGNOSING' | 'REPLAN_REQUIRED' | 'CERTIFIED' | 'FAILED';
declare class InvalidStateTransitionError extends VmeError {
    constructor(fromState: ExecutionState, toState: ExecutionState);
}
declare class ExecutionStateMachine {
    private currentState;
    private readonly history;
    private static readonly ALLOWED_TRANSITIONS;
    getState(): ExecutionState;
    getHistory(): readonly ExecutionState[];
    isTerminal(): boolean;
    transition(toState: ExecutionState): void;
}

/**
 * Universal Media Engine (VME) - Quality Evaluation Result Contract (VME-2M)
 * Structured evaluation findings comparing measured evidence against the QualityContract.
 */

interface QualityGateEvaluation {
    readonly gateName: string;
    readonly passed: boolean;
    readonly message: string;
    readonly details?: Readonly<Record<string, unknown>> | undefined;
}
interface QualityEvaluationResult {
    readonly isCertified: boolean;
    readonly frameIntegrityCheck: {
        readonly passed: boolean;
        readonly unexplainedDelta: number;
        readonly message: string;
    };
    readonly avSyncCheck: {
        readonly passed: boolean;
        readonly durationDeltaMs: number;
        readonly operationalBand: AvSyncOperationalBand;
        readonly message: string;
    };
    readonly outputIntegrityCheck: {
        readonly passed: boolean;
        readonly status: ValidationStatus;
        readonly message: string;
    };
    readonly visualQualityCheck: {
        readonly passed: boolean;
        readonly ssim?: number | undefined;
        readonly psnrDb?: number | undefined;
        readonly message: string;
    };
    readonly audioQualityCheck: {
        readonly passed: boolean;
        readonly clippingEvents: number;
        readonly integrityStatus: string;
        readonly message: string;
    };
    readonly playbackCheck: {
        readonly passed: boolean;
        readonly status: PlaybackTelemetryStatus;
        readonly isVmeDefect: boolean;
        readonly message: string;
    };
    readonly gateFailures: readonly string[];
    readonly gateWarnings: readonly string[];
    readonly evaluatedAt: string;
}

/**
 * Universal Media Engine (VME) - Execution Attempt Contract (VME-2M)
 * Strongly typed representation of an individual processing attempt in the execution loop.
 */

type AttemptStatus = 'SUCCESS' | 'FAILED' | 'REPLAN_REQUESTED';
interface AttemptTimingBreakdown {
    readonly transcodeDurationMs: number;
    readonly validationDurationMs: number;
    readonly qualityMeasurementDurationMs: number;
    readonly totalAttemptDurationMs: number;
}
interface ExecutionAttempt {
    readonly executionId: string;
    readonly attemptIndex: 1 | 2;
    readonly processingPlan: QualityProcessingPlan;
    readonly outputArtifact?: MediaArtifact | undefined;
    readonly validationResult?: ValidationResult | undefined;
    readonly qualityEvidence?: QualityEvidence | undefined;
    readonly qualityEvaluation?: QualityEvaluationResult | undefined;
    readonly diagnostics: readonly QualityDiagnostic[];
    readonly status: AttemptStatus;
    readonly timing: AttemptTimingBreakdown;
    readonly createdAt: string;
    readonly completedAt: string;
}

/**
 * Universal Media Engine (VME) - Execution Result Contract (VME-2M)
 * Structured outcome of the quality-controlled execution loop.
 */

type ExecutionFinalStatus = 'CERTIFIED' | 'FAILED';
interface ExecutionResult {
    readonly executionId: string;
    readonly status: ExecutionFinalStatus;
    readonly finalPlan: QualityProcessingPlan;
    readonly finalAttemptIndex: 1 | 2;
    readonly attemptCount: number;
    readonly attempts: readonly ExecutionAttempt[];
    readonly outputArtifact?: MediaArtifact | undefined;
    readonly qualityCertificate?: VmeQualityCertificate | undefined;
    readonly qualityEvidence?: QualityEvidence | undefined;
    readonly validationResult?: ValidationResult | undefined;
    readonly qualityEvaluation?: QualityEvaluationResult | undefined;
    readonly diagnostics: readonly QualityDiagnostic[];
    readonly failureReason?: string | undefined;
    readonly totalEngineTranscodeDurationMs: number;
    readonly totalCertificationDurationMs: number;
    readonly totalExecutionDurationMs: number;
    readonly executedAt: string;
}

/**
 * Universal Media Engine (VME) - Quality Evaluator (VME-2M)
 * Compares measured quality evidence and container validation against the QualityContract.
 * Enforces the non-negotiable quality hierarchy:
 * Frame Integrity > A/V Sync > Smooth Playback > Container Integrity > Visual Quality > Audio Quality > Size > Speed
 */

declare class QualityEvaluator {
    /**
     * Evaluates quality evidence and validation results against the configured QualityContract.
     */
    static evaluate(contract: QualityContract, evidence: QualityEvidence, validation?: ValidationResult | undefined): QualityEvaluationResult;
}

/**
 * Universal Media Engine (VME) - Execution Diagnostics Classifier (VME-2M)
 * Extracts and maps quality evaluation failures into structured QualityDiagnostic models.
 */

declare class ExecutionDiagnosticsClassifier {
    /**
     * Aggregates diagnostics from quality evidence and evaluation failures.
     */
    static extractDiagnostics(evidence: QualityEvidence, evaluation: QualityEvaluationResult): readonly QualityDiagnostic[];
}

/**
 * Universal Media Engine (VME) - Execution Orchestrator (VME-2M)
 * Bridge between VME-2L Quality Planning and VME Media Processing.
 * Orchestrates the quality-controlled execution loop with strict attempt bounds and certification verification.
 *
 * Invariants:
 * - Bounded to maximum 2 processing attempts.
 * - Successful Attempt 1 immediately certifies and STOPS (no second attempt).
 * - Attempt 2 cannot create Attempt 3.
 * - QualityContract determines certification.
 * - Performance profiling strictly separates engine transcode duration from diagnostic certification duration.
 * - Hardware capabilities never lower quality contracts.
 */

interface AttemptExecutionInput {
    readonly plan: QualityProcessingPlan;
    readonly attemptIndex: 1 | 2;
}
interface AttemptExecutionOutput {
    readonly outputArtifact?: MediaArtifact | undefined;
    readonly measurementParams: QualityMeasurementParams;
    readonly validationResult?: ValidationResult | undefined;
}
type AttemptProcessorFn = (input: AttemptExecutionInput) => Promise<AttemptExecutionOutput> | AttemptExecutionOutput;
interface ExecutionOrchestratorParams {
    readonly executionId?: string | undefined;
    readonly initialPlan: QualityProcessingPlan;
    readonly processor: AttemptProcessorFn;
    readonly capabilities?: Partial<CapabilityProfile> | undefined;
}
declare class ExecutionOrchestrator {
    /**
     * Executes the quality-controlled processing loop.
     */
    static execute(params: ExecutionOrchestratorParams): Promise<ExecutionResult>;
}

/**
 * Universal Media Engine (VME) - BrowserMediaRuntime
 * Concrete browser implementation of MediaRuntime SPI with safe fallback in non-browser environments.
 */

interface BrowserMediaRuntimeOptions {
    readonly platformOverride?: RuntimePlatform;
}
declare class BrowserMediaRuntime implements MediaRuntime {
    readonly platform: RuntimePlatform;
    constructor(options?: BrowserMediaRuntimeOptions);
    getSystemMetrics(): Promise<RuntimeSystemMetrics>;
    getHighResolutionTime(): number;
    createTimer(callback: () => void, ms: number): RuntimeTimerHandle;
    supportsWorkers(): boolean;
    spawnWorker<TMessage, TResponse>(workerPathOrBlobUrl: string): RuntimeWorkerChannel<TMessage, TResponse>;
}

/**
 * Universal Media Engine (VME) - Typed Opaque Frame Handles
 * Type-safe platform handle abstractions separating media metadata from underlying native buffers.
 */
interface WebCodecsFrameHandle {
    readonly kind: 'webcodecs';
    readonly internalRef: unknown;
}
interface WasmBufferHandle {
    readonly kind: 'wasm_buffer';
    readonly memoryPtr: number;
    readonly byteLength: number;
    readonly stride: number;
}
interface AndroidSurfaceHandle {
    readonly kind: 'android_surface';
    readonly textureId: number;
    readonly transformMatrix: Float32Array;
}
interface ApplePixelBufferHandle {
    readonly kind: 'apple_pixel_buffer';
    readonly cvPixelBufferId: number;
}
interface CpuMemoryHandle {
    readonly kind: 'cpu_memory';
    readonly buffer: Uint8Array;
    readonly bytesPerRow: number;
}
type VmeFrameHandle = WebCodecsFrameHandle | WasmBufferHandle | AndroidSurfaceHandle | ApplePixelBufferHandle | CpuMemoryHandle;

/**
 * Universal Media Engine (VME) - WebCodecsDirectBackend
 * Concrete MediaProcessingBackend implementation wrapping BrowserVideoTranscoderAdapter.
 * Executes WebCodecs transcoding directly within the caller runtime context.
 */

interface WebCodecsDirectBackendOptions {
    readonly transcoderAdapter?: VideoTranscoderPort;
}
declare class WebCodecsDirectBackend implements MediaProcessingBackend, VideoTranscoderPort, VideoProcessingDelegate {
    readonly id = "webcodecs-direct";
    readonly name = "WebCodecs Direct Processing Backend";
    readonly version = "1.0.0";
    private readonly transcoder;
    private _isDisposed;
    constructor(options?: WebCodecsDirectBackendOptions);
    queryCapabilities(runtime?: MediaRuntime): Promise<BackendCapabilities>;
    supportsPlan(plan: ProcessingPlan, _source: MediaAnalysis, _runtime?: MediaRuntime): Promise<boolean>;
    getVideoProcessor(): VideoProcessingDelegate;
    transcode(payloadOrRequest: MediaPayload | BackendTranscodeRequest, planArg?: ProcessingPlan, contextArg?: OperationContext, segmentArg?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult>;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Frame & Queue Error Definitions
 * Structured errors for frame lifecycle violations, memory limits, and queue states.
 */

declare class FrameLifecycleError extends VmeError {
    constructor(message: string, code: string, operationId?: MediaOperationId);
}
declare class QueueClosedError extends VmeError {
    constructor(message?: string, operationId?: MediaOperationId);
}
declare class QueueCancelledError extends VmeError {
    constructor(message?: string, operationId?: MediaOperationId);
}
declare class MemoryBudgetExceededError extends VmeError {
    constructor(message: string, operationId?: MediaOperationId);
}

/**
 * Universal Media Engine (VME) - Platform-Neutral Frame Model
 * Encapsulates frame metadata, state machine lifecycle, reference counting, and typed opaque handles.
 */

type VmePixelFormat = 'RGBA' | 'BGRA' | 'I420' | 'I420A' | 'I422' | 'I444' | 'NV12' | 'NATIVE_SURFACE';
type VmeFrameState = 'CREATED' | 'OWNED' | 'IN_PROCESS' | 'TRANSFERRED' | 'RELEASED';
interface VmeColorSpaceMetadata {
    readonly primaries?: string | undefined;
    readonly transfer?: string | undefined;
    readonly matrix?: string | undefined;
    readonly fullRange?: boolean | undefined;
}
interface VmeFrameInit {
    readonly id: string;
    readonly timestampUs: number;
    readonly durationUs?: number | undefined;
    readonly codedWidth: number;
    readonly codedHeight: number;
    readonly displayWidth?: number | undefined;
    readonly displayHeight?: number | undefined;
    readonly format?: VmePixelFormat | undefined;
    readonly colorSpace?: VmeColorSpaceMetadata | undefined;
    readonly rotationDegrees?: (0 | 90 | 180 | 270) | undefined;
    readonly handle: VmeFrameHandle;
    readonly estimatedSizeBytes?: number | undefined;
    readonly onClose?: (() => void) | undefined;
}
declare class VmeFrame {
    readonly id: string;
    readonly timestampUs: number;
    readonly durationUs: number | undefined;
    readonly codedWidth: number;
    readonly codedHeight: number;
    readonly displayWidth: number;
    readonly displayHeight: number;
    readonly format: VmePixelFormat;
    readonly colorSpace: VmeColorSpaceMetadata | undefined;
    readonly rotationDegrees: 0 | 90 | 180 | 270;
    readonly estimatedSizeBytes: number;
    private readonly _handle;
    private readonly _onClose?;
    private _state;
    private _refCount;
    constructor(init: VmeFrameInit);
    get state(): VmeFrameState;
    get refCount(): number;
    isReleased(): boolean;
    private assertNotReleased;
    getHandle(): VmeFrameHandle;
    setState(newState: VmeFrameState): void;
    retain(): this;
    release(): void;
}

/**
 * Universal Media Engine (VME) - Frame Memory Estimator
 * Conservative, multi-format pixel buffer memory estimation with bit-depth scaling and stride alignment.
 */

interface FrameMemoryEstimationOptions {
    readonly width: number;
    readonly height: number;
    readonly format?: VmePixelFormat | string | undefined;
    readonly bitDepth?: number | undefined;
    readonly rowStrideAlignment?: number | undefined;
}
interface PlaneSizeBreakdown {
    readonly planeIndex: number;
    readonly name: string;
    readonly width: number;
    readonly height: number;
    readonly strideBytes: number;
    readonly sizeBytes: number;
}
interface MemoryEstimationResult {
    readonly totalSizeBytes: number;
    readonly bytesPerPixel: number;
    readonly planeCount: number;
    readonly planes: readonly PlaneSizeBreakdown[];
    readonly isAligned: boolean;
}
declare class FrameMemoryEstimator {
    /**
     * Returns conservative estimated frame memory size in bytes.
     */
    static estimateBytes(options: FrameMemoryEstimationOptions): number;
    /**
     * Returns detailed plane-by-plane memory breakdown.
     */
    static calculateDetailed(options: FrameMemoryEstimationOptions): MemoryEstimationResult;
}

/**
 * Universal Media Engine (VME) - Memory Budget Policy
 * Runtime-aware dynamic memory budget calculation for uncompressed frame queues and encoder/decoder pipelines.
 */

interface MemoryBudgetLimits {
    readonly maxUncompressedQueueBytes: number;
    readonly maxInFlightFrames: number;
    readonly maxDecoderQueueSize: number;
    readonly maxEncoderQueueSize: number;
    readonly estimatedFrameBytes: number;
    readonly reservedOverheadBytes: number;
    readonly highWatermarkFrames: number;
    readonly lowWatermarkFrames: number;
}
interface MemoryBudgetComputeParams {
    readonly width: number;
    readonly height: number;
    readonly format?: VmePixelFormat | string | undefined;
    readonly bitDepth?: number | undefined;
    readonly metrics?: RuntimeSystemMetrics | undefined;
    readonly maxMemoryBudgetOverrideBytes?: number | undefined;
}
declare class MemoryBudgetPolicy {
    static readonly DEFAULT_DESKTOP_BUDGET_BYTES: number;
    static readonly DEFAULT_MOBILE_BUDGET_BYTES: number;
    static readonly DEFAULT_WORKER_BUDGET_BYTES: number;
    static readonly MIN_QUEUE_FRAMES = 2;
    static readonly MAX_QUEUE_FRAMES = 32;
    /**
     * Computes dynamic memory budget limits based on runtime characteristics.
     */
    static computeLimits(params: MemoryBudgetComputeParams): MemoryBudgetLimits;
}

/**
 * Universal Media Engine (VME) - Frame Accountant
 * Internal accounting and telemetry for frame identity, lifecycle, monotonicity, and leak prevention.
 */

interface FrameAccountingViolation {
    readonly frameId: string;
    readonly type: 'DUPLICATE_ID' | 'NON_MONOTONIC_TIMESTAMP' | 'USE_AFTER_RELEASE' | 'LEAK_DETECTED';
    readonly message: string;
    readonly timestampUs: number;
}
interface FrameAccountingSummary {
    readonly totalCreated: number;
    readonly totalEnqueued: number;
    readonly totalDequeued: number;
    readonly totalProcessed: number;
    readonly totalReleased: number;
    readonly activeCount: number;
    readonly leakCount: number;
    readonly violations: readonly FrameAccountingViolation[];
}
declare class FrameAccountant {
    private readonly _knownFrameIds;
    private readonly _activeFrames;
    private readonly _violations;
    private _createdCount;
    private _enqueuedCount;
    private _dequeuedCount;
    private _processedCount;
    private _releasedCount;
    private _lastTimestampUs;
    onCreated(frame: VmeFrame): void;
    onEnqueued(_frame: VmeFrame): void;
    onDequeued(_frame: VmeFrame): void;
    onProcessed(_frame: VmeFrame): void;
    onReleased(frame: VmeFrame): void;
    private _recordViolation;
    assertNoLeaks(): void;
    getSummary(): FrameAccountingSummary;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - BoundedFrameQueue
 * High-performance, asynchronous, zero-polling bounded FIFO queue with backpressure,
 * memory budgeting, and cancellation safety.
 */

interface QueueTelemetry {
    readonly currentFrames: number;
    readonly currentMemoryBytes: number;
    readonly peakFrames: number;
    readonly peakMemoryBytes: number;
    readonly totalEnqueued: number;
    readonly totalDequeued: number;
    readonly backpressureEventCount: number;
    readonly totalWaitDurationMs: number;
    readonly isClosed: boolean;
    readonly isCancelled: boolean;
}
interface BoundedFrameQueueOptions {
    readonly maxCapacity?: number | undefined;
    readonly maxMemoryBytes?: number | undefined;
    readonly signal?: AbortSignal | undefined;
}
declare class BoundedFrameQueue {
    private readonly _maxCapacity;
    private readonly _maxMemoryBytes;
    private readonly _queue;
    private readonly _waitingProducers;
    private readonly _waitingConsumers;
    private _currentMemoryBytes;
    private _peakFrames;
    private _peakMemoryBytes;
    private _totalEnqueued;
    private _totalDequeued;
    private _backpressureEventCount;
    private _totalWaitDurationMs;
    private _isClosed;
    private _isCancelled;
    private _cancelReason?;
    constructor(options?: BoundedFrameQueueOptions);
    get capacity(): number;
    get maxMemoryBytes(): number;
    size(): number;
    currentMemoryBytes(): number;
    isClosed(): boolean;
    isCancelled(): boolean;
    enqueue(frame: VmeFrame, signal?: AbortSignal): Promise<void>;
    dequeue(signal?: AbortSignal): Promise<VmeFrame | undefined>;
    private _pushFrame;
    private _popFrame;
    private _drainWaitingProducers;
    close(): void;
    cancel(reason?: string): void;
    getTelemetry(): QueueTelemetry;
}

/**
 * Universal Media Engine (VME) - Worker Protocol
 * Strongly-typed, versioned, bidirectional message protocol for WebCodecs Worker processing.
 */

declare const WORKER_PROTOCOL_VERSION = "1.0.0";
type WorkerMessageType = 'INIT' | 'TRANSCODE_START' | 'TRANSCODE_CANCEL' | 'DISPOSE' | 'INIT_ACK' | 'TRANSCODE_PROGRESS' | 'TRANSCODE_SUCCESS' | 'TRANSCODE_ERROR' | 'CANCEL_ACK' | 'DISPOSE_ACK';
interface BaseWorkerMessage {
    readonly protocolVersion: string;
    readonly messageId: string;
    readonly operationId: string;
    readonly type: WorkerMessageType;
    readonly protocolTime: number;
}
interface SerializedVmeError {
    readonly category: VmeErrorCategory | string;
    readonly code: string;
    readonly message: string;
    readonly operationId?: string | undefined;
    readonly isRetryable: boolean;
    readonly hasFallback: boolean;
    readonly timestamp: string;
    readonly cause?: string | undefined;
    readonly context?: Readonly<Record<string, unknown>> | undefined;
}
interface InitWorkerCommand extends BaseWorkerMessage {
    readonly type: 'INIT';
    readonly maxMemoryBudgetOverrideBytes?: number | undefined;
}
interface WorkerSourceDescriptor {
    readonly kind: 'blob' | 'buffer';
    readonly mimeType?: string | undefined;
    readonly sizeBytes?: number | undefined;
    readonly blob?: Blob | undefined;
    readonly buffer?: ArrayBuffer | Uint8Array | undefined;
}
interface TranscodeStartCommand extends BaseWorkerMessage {
    readonly type: 'TRANSCODE_START';
    readonly source: WorkerSourceDescriptor;
    readonly plan: ProcessingPlan;
    readonly segment?: {
        readonly startTimeSeconds: number;
        readonly endTimeSeconds: number;
    } | undefined;
    readonly options?: {
        readonly maxMemoryBudgetOverrideBytes?: number | undefined;
    } | undefined;
}
interface TranscodeCancelCommand extends BaseWorkerMessage {
    readonly type: 'TRANSCODE_CANCEL';
    readonly reason?: string | undefined;
}
interface DisposeWorkerCommand extends BaseWorkerMessage {
    readonly type: 'DISPOSE';
}
type MainToWorkerMessage = InitWorkerCommand | TranscodeStartCommand | TranscodeCancelCommand | DisposeWorkerCommand;
interface InitAckMessage extends BaseWorkerMessage {
    readonly type: 'INIT_ACK';
    readonly capabilities: BackendCapabilities;
}
interface TranscodeProgressPayload {
    readonly stage: 'demuxing' | 'decoding' | 'processing' | 'encoding' | 'muxing' | 'finalizing';
    readonly processedFrames: number;
    readonly totalFrames: number;
    readonly progressRatio: number;
    readonly throughputFps?: number | undefined;
    readonly currentMemoryBytes?: number | undefined;
}
interface TranscodeProgressMessage extends BaseWorkerMessage {
    readonly type: 'TRANSCODE_PROGRESS';
    readonly progress: TranscodeProgressPayload;
}
interface TranscodeSuccessPayload {
    readonly outputBuffer?: ArrayBuffer | undefined;
    readonly outputBlob?: Blob | undefined;
    readonly outputSizeBytes: number;
    readonly durationSeconds: number;
    readonly totalFramesProcessed: number;
    readonly hasAudioTrack: boolean;
    readonly mimeType: string;
    readonly metrics?: TranscodePerformanceMetrics | undefined;
}
interface TranscodeSuccessMessage extends BaseWorkerMessage {
    readonly type: 'TRANSCODE_SUCCESS';
    readonly result: TranscodeSuccessPayload;
}
interface TranscodeErrorMessage extends BaseWorkerMessage {
    readonly type: 'TRANSCODE_ERROR';
    readonly error: SerializedVmeError;
}
interface CancelAckMessage extends BaseWorkerMessage {
    readonly type: 'CANCEL_ACK';
}
interface DisposeAckMessage extends BaseWorkerMessage {
    readonly type: 'DISPOSE_ACK';
}
type WorkerToMainMessage = InitAckMessage | TranscodeProgressMessage | TranscodeSuccessMessage | TranscodeErrorMessage | CancelAckMessage | DisposeAckMessage;
type WorkerMessage = MainToWorkerMessage | WorkerToMainMessage;
declare function createMessageId(prefix?: string): string;
declare function serializeVmeError(error: unknown, fallbackOperationId?: string): SerializedVmeError;
declare function deserializeVmeError(serialized: SerializedVmeError): VmeError;
declare function isWorkerMessage(value: unknown): value is WorkerMessage;
declare function validateWorkerMessage(value: unknown): WorkerMessage;

/**
 * Universal Media Engine (VME) - Worker Pipeline Executor
 * Authoritative off-main-thread WebCodecs transcode pipeline execution engine.
 * Reuses existing VME-1E & VME-2O.2 components without code duplication:
 * IsobmffParser, SampleIndexBuilder, VideoSampleReader, AudioSampleReader, TrackTimingResolver,
 * AvcSampleAdapter, AacSampleAdapter, VideoDecoderLifecycle, AudioDecoderLifecycle,
 * VideoEncoderLifecycle, AudioEncoderLifecycle, VideoFrameProcessor, Mp4Muxer,
 * BoundedFrameQueue, MemoryBudgetPolicy, FrameAccountant, VmeFrame.
 */

declare class InMemoryBytePayload implements ByteReadablePayload {
    readonly kind: "byte_readable";
    readonly sizeBytes: number;
    readonly mimeType: string;
    private readonly _buffer;
    constructor(buffer: ArrayBuffer | Uint8Array, mimeType?: string);
    readRange(start: number, end: number): Promise<Uint8Array>;
}
declare class WorkerPipelineExecutor {
    private readonly frameProcessor;
    private readonly accountant;
    private abortController;
    private isProcessing;
    private activeVideoEncoder;
    private activeVideoDecoder;
    private activeAudioEncoder;
    private activeAudioDecoder;
    private activeFrameQueue;
    execute(command: TranscodeStartCommand, onProgress?: (progress: TranscodeProgressPayload) => void): Promise<TranscodeSuccessPayload>;
    cancel(reason?: string): void;
    private cleanup;
}

/**
 * Universal Media Engine (VME) - Pipeline Worker Controller
 * Main-thread lifecycle manager and communication controller for WebCodecs Worker.
 */

type WorkerLifecycleState = 'CREATING' | 'STARTING' | 'READY' | 'PROCESSING' | 'IDLE' | 'DISPOSING' | 'DISPOSED' | 'WORKER_FAILURE' | 'TERMINATED';
interface PipelineWorkerControllerOptions {
    readonly workerUrl?: string | URL | undefined;
    readonly workerFactory?: (() => Worker) | undefined;
    readonly timeoutMs?: number | undefined;
}
declare function getDefaultWorkerUrl(): URL;
declare class PipelineWorkerController {
    private _state;
    private _worker;
    private readonly _options;
    private _capabilities;
    private _activeOperationId;
    private _activeReject;
    private _eventSeq;
    private _queue;
    private _isPreparing;
    constructor(options?: PipelineWorkerControllerOptions);
    get state(): WorkerLifecycleState;
    get capabilities(): BackendCapabilities | null;
    static isSupported(): boolean;
    start(): Promise<BackendCapabilities>;
    transcode(payload: MediaPayload | ByteReadablePayload, plan: ProcessingPlan, context: OperationContext, segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult>;
    terminate(): void;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - PipelineWorkerPool
 * Elastic multi-worker pool executing concurrent WebCodecs video transcoding
 * across dedicated Web Workers without overloading GPU/OS encoder sessions.
 */

interface PipelineWorkerPoolOptions extends PipelineWorkerControllerOptions {
    /** Maximum number of concurrent Web Workers to maintain in the pool. Defaults to 2 (optimal for mobile & desktop GPU encoders). */
    readonly maxConcurrency?: number | undefined;
}
declare class PipelineWorkerPool {
    private readonly _options;
    private readonly _maxConcurrency;
    private readonly _controllers;
    private readonly _busyControllers;
    private readonly _waitQueue;
    private _isDisposed;
    private _cachedCapabilities;
    constructor(options?: PipelineWorkerPoolOptions);
    get maxConcurrency(): number;
    get activeWorkersCount(): number;
    get busyWorkersCount(): number;
    get waitingQueueLength(): number;
    get isDisposed(): boolean;
    static isSupported(): boolean;
    /**
     * Queries capabilities from the pool. Starts a controller if none exists yet.
     */
    queryCapabilities(): Promise<BackendCapabilities>;
    /**
     * Acquires an idle worker controller or waits in queue until one becomes available.
     */
    acquire(context: OperationContext): Promise<PipelineWorkerController>;
    /**
     * Releases an acquired worker controller back to the pool or hands it to the next waiting operation.
     */
    release(controller: PipelineWorkerController): void;
    /**
     * Transcodes a video by acquiring an available worker from the pool,
     * executing the transcode operation, and releasing the worker back to the pool.
     */
    transcode(payload: MediaPayload, plan: ProcessingPlan, context: OperationContext, segment?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult>;
    /**
     * Disposes the pool and all constituent workers.
     */
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - WebCodecsWorkerBackend
 * Concrete MediaProcessingBackend implementation executing WebCodecs transcoding inside a dedicated Web Worker.
 */

interface WebCodecsWorkerBackendOptions extends PipelineWorkerPoolOptions {
    readonly controller?: PipelineWorkerController | undefined;
}
declare class WebCodecsWorkerBackend implements MediaProcessingBackend, VideoTranscoderPort, VideoProcessingDelegate {
    readonly id = "webcodecs-worker";
    readonly name = "WebCodecs Worker Processing Backend";
    readonly version = "1.0.0";
    private readonly _pool;
    private readonly _singleController;
    private _isDisposed;
    constructor(options?: WebCodecsWorkerBackendOptions);
    get maxConcurrency(): number;
    queryCapabilities(runtime?: MediaRuntime): Promise<BackendCapabilities>;
    supportsPlan(plan: ProcessingPlan, _source: MediaAnalysis, _runtime?: MediaRuntime): Promise<boolean>;
    getVideoProcessor(): VideoProcessingDelegate;
    transcode(payloadOrRequest: MediaPayload | BackendTranscodeRequest, planArg?: ProcessingPlan, contextArg?: OperationContext, segmentArg?: {
        startTimeSeconds: number;
        endTimeSeconds: number;
    }): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult>;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Browser Playback Engine Adapter (V2.1)
 * Concrete browser adapter encapsulating HTMLVideoElement, native media events,
 * and owned object URL lifecycles.
 */

interface BrowserPlaybackAdapterOptions {
    readonly videoElement?: HTMLVideoElement;
    readonly muted?: boolean;
    readonly playsInline?: boolean;
}
declare class BrowserPlaybackAdapter implements PlaybackEngineAdapter {
    readonly id = "browser_native_video";
    private _element;
    private _listener;
    private _ownedObjectUrl;
    private _isExternallyProvidedElement;
    private _isDisposed;
    private readonly _cleanupListeners;
    constructor(options?: BrowserPlaybackAdapterOptions);
    get element(): HTMLVideoElement | null;
    setEventListener(listener: PlaybackAdapterEventListener): void;
    load(source: PlaybackMediaSource): Promise<void>;
    play(): Promise<void>;
    pause(): Promise<void>;
    seek(timeSeconds: number): Promise<void>;
    stop(): Promise<void>;
    getCurrentTime(): number;
    getDuration(): number;
    getBuffered(): readonly BufferedTimeRange[];
    private attachElementListeners;
    private revokeOwnedObjectUrl;
    private throwIfDisposed;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Browser Network Observer (V2.2)
 * Concrete browser adapter bridging Navigator.connection and window events into NetworkConditionObserver.
 */

declare class BrowserNetworkObserver extends NetworkConditionObserver {
    private _boundOnlineListener;
    private _boundOfflineListener;
    private _boundConnectionListener;
    private _connectionObj;
    constructor();
    private initBrowserListeners;
    private syncFromConnectionObj;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Browser Fetch Delivery Adapter (V2.2)
 * Concrete DeliverySourceAdapter implementation using standard fetch and HTTP range requests.
 */

declare class BrowserFetchDeliveryAdapter implements DeliverySourceAdapter {
    private _isDisposed;
    requestRange(request: DeliveryRequest): Promise<DeliveryResponse>;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Representation Generation & Rendition Types (V2.4 / V2.5)
 * Strongly typed contracts for multi-rendition planning, target derivation,
 * bounded execution policies, and rendition orchestration lifecycle.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type LadderPreset = 'standard_vod' | 'low_latency' | 'high_fidelity' | 'audio_only' | 'custom';
type RenditionExecutionMode = 'SEQUENTIAL' | 'BOUNDED_PARALLEL';
interface RenditionExecutionPolicy {
    readonly mode?: RenditionExecutionMode | undefined;
    readonly maxConcurrency?: number | undefined;
    readonly stopOnFirstFailure?: boolean | undefined;
}
interface RenditionConstraints {
    readonly maxRenditions?: number | undefined;
    readonly minWidth?: number | undefined;
    readonly maxWidth?: number | undefined;
    readonly minHeight?: number | undefined;
    readonly maxHeight?: number | undefined;
    readonly minBitrateBps?: number | undefined;
    readonly maxBitrateBps?: number | undefined;
    readonly maxFrameRate?: number | undefined;
    readonly allowUpscaling?: boolean | undefined;
    readonly preferredCodec?: string | undefined;
    readonly preferredContainer?: RepresentationContainer | undefined;
    readonly audioBitrateBps?: number | undefined;
}
interface RequestedRenditionSpec {
    readonly representationId?: RepresentationId | undefined;
    readonly label?: string | undefined;
    readonly targetHeight: number;
    readonly targetWidth?: number | undefined;
    readonly frameRate?: number | undefined;
    readonly codec?: string | undefined;
    readonly container?: RepresentationContainer | undefined;
    readonly bitrateBps?: number | undefined;
    readonly audioBitrateBps?: number | undefined;
    readonly qualityTier?: 'high' | 'medium' | 'low' | undefined;
    readonly priority?: number | undefined;
}
interface RenditionTarget {
    readonly targetId: string;
    readonly representationId: RepresentationId;
    readonly label: string;
    readonly mediaType: RepresentationMediaType;
    readonly container: RepresentationContainer;
    readonly width: number;
    readonly height: number;
    readonly frameRate: number;
    readonly codec: string;
    readonly videoBitrateBps: number;
    readonly audioBitrateBps: number;
    readonly totalBitrateBps: number;
    readonly qualityTier: 'high' | 'medium' | 'low';
    readonly priority: number;
    readonly isUpscaling: boolean;
    readonly isAlreadyCertified?: boolean | undefined;
    readonly existingRepresentation?: MediaRepresentation | undefined;
}
interface RenditionPlan {
    readonly planId: string;
    readonly assetId: MediaAssetId;
    readonly sourceMedia?: MediaSource | undefined;
    readonly sourceAnalysis?: MediaAnalysis | undefined;
    readonly ladderPreset?: LadderPreset | undefined;
    readonly requestedTargets?: readonly RequestedRenditionSpec[] | undefined;
    readonly constraints?: RenditionConstraints | undefined;
    readonly executionPolicy?: RenditionExecutionPolicy | undefined;
    readonly packaging?: PackagingDescriptor | undefined;
    readonly createdAt: string;
}
type RenditionExecutionStatus = 'PENDING' | 'RUNNING' | 'VALIDATING' | 'CERTIFIED' | 'FAILED' | 'CANCELLED' | 'SKIPPED';
interface RenditionExecutionItem {
    readonly target: RenditionTarget;
    readonly status: RenditionExecutionStatus;
    readonly representation?: MediaRepresentation | undefined;
    readonly artifact?: MediaArtifact | undefined;
    readonly certificate?: VmeQualityCertificate | undefined;
    readonly durationMs?: number | undefined;
    readonly error?: string | undefined;
}
type RenditionOrchestrationStatus = 'SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED' | 'CANCELLED';
interface RenditionResult {
    readonly planId: string;
    readonly assetId: MediaAssetId;
    readonly overallStatus: RenditionOrchestrationStatus;
    readonly renditions: readonly RenditionExecutionItem[];
    readonly certifiedRepresentations: readonly MediaRepresentation[];
    readonly totalDurationMs: number;
    readonly errors: readonly string[];
}
interface RenditionProcessorContext {
    readonly planId: string;
    readonly assetId: MediaAssetId;
    readonly isCancelled: () => boolean;
}
interface RenditionProcessorOutput {
    readonly artifact: MediaArtifact;
    readonly payload?: OutputPayload | undefined;
    readonly certificate?: VmeQualityCertificate | undefined;
    readonly isCertified: boolean;
    readonly durationSeconds?: number | undefined;
    readonly metrics?: Readonly<Record<string, unknown>> | undefined;
}
interface RenditionProcessorPort {
    processRendition(target: RenditionTarget, source: MediaSource | undefined, context: RenditionProcessorContext): Promise<RenditionProcessorOutput>;
}
interface RenditionOrchestratorOptions {
    readonly catalog?: RepresentationCatalog | undefined;
    readonly processor?: RenditionProcessorPort | undefined;
    readonly defaultExecutionPolicy?: RenditionExecutionPolicy | undefined;
}

/**
 * Universal Media Engine (VME) - Source-Aware Rendition Planner (V2.5)
 * Derives deterministic, aspect-ratio preserving rendition targets without blind upscaling,
 * enforces constraints, and deduplicates against existing certified catalog representations.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class RenditionPlanner {
    private static readonly STANDARD_HEIGHTS;
    /**
     * Plans and derives deterministic RenditionTargets for a RenditionPlan.
     */
    static plan(plan: RenditionPlan, catalog?: RepresentationCatalog | undefined): readonly RenditionTarget[];
    /**
     * Sorts rendition targets with strict total ordering.
     */
    static sortTargets(targets: readonly RenditionTarget[]): readonly RenditionTarget[];
    private static getRequestedSpecs;
    private static deriveVideoBitrate;
    private static findMatchingCertified;
    private static validatePlan;
}

/**
 * Universal Media Engine (VME) - Rendition Event System (V2.5)
 * Strongly typed, synchronous event emitter for rendition orchestration lifecycle.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface RenditionEventMap {
    plancreated: {
        readonly plan: RenditionPlan;
        readonly targets: readonly RenditionTarget[];
    };
    renditionqueued: {
        readonly target: RenditionTarget;
    };
    renditionstarted: {
        readonly target: RenditionTarget;
    };
    renditionprogress: {
        readonly target: RenditionTarget;
        readonly progress: number;
        readonly stage: string;
    };
    renditionvalidated: {
        readonly target: RenditionTarget;
        readonly artifact: MediaArtifact;
        readonly passed: boolean;
    };
    renditioncertified: {
        readonly target: RenditionTarget;
        readonly representation: MediaRepresentation;
    };
    renditionfailed: {
        readonly target: RenditionTarget;
        readonly error: string;
    };
    renditionskipped: {
        readonly target: RenditionTarget;
        readonly reason: string;
    };
    completed: {
        readonly result: RenditionResult;
    };
    cancelled: {
        readonly planId: string;
        readonly assetId: string;
        readonly reason: string;
    };
}
type RenditionEventType = keyof RenditionEventMap;
type RenditionEventListener<T extends RenditionEventType> = (event: RenditionEventMap[T]) => void;
interface RenditionEventSubscription {
    unsubscribe(): void;
}
declare class RenditionEventEmitter {
    private readonly _listeners;
    on<T extends RenditionEventType>(type: T, listener: RenditionEventListener<T>): RenditionEventSubscription;
    once<T extends RenditionEventType>(type: T, listener: RenditionEventListener<T>): RenditionEventSubscription;
    emit<T extends RenditionEventType>(type: T, data: RenditionEventMap[T]): void;
    removeAllListeners(): void;
}

/**
 * Universal Media Engine (VME) - Rendition Orchestrator (V2.5)
 * Coordinates multi-representation planning, bounded-concurrency execution,
 * quality certification boundaries, catalog registration, cancellation,
 * and resilient partial-failure handling.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class RenditionOrchestrator {
    private readonly _catalog;
    private readonly _processor?;
    private readonly _events;
    private _isCancelled;
    private _isRunning;
    private _activeConcurrency;
    private _maxObservedConcurrency;
    constructor(options?: RenditionOrchestratorOptions);
    get catalog(): RepresentationCatalog;
    get isCancelled(): boolean;
    get isRunning(): boolean;
    get maxObservedConcurrency(): number;
    /**
     * Subscribes to typed rendition lifecycle events.
     */
    on<T extends RenditionEventType>(type: T, listener: RenditionEventListener<T>): RenditionEventSubscription;
    /**
     * Subscribes once to a typed rendition lifecycle event.
     */
    once<T extends RenditionEventType>(type: T, listener: RenditionEventListener<T>): RenditionEventSubscription;
    /**
     * Cooperatively requests cancellation of active and pending renditions.
     */
    cancel(reason?: string): void;
    /**
     * Orchestrates multi-rendition execution for the given RenditionPlan.
     */
    execute(plan: RenditionPlan): Promise<RenditionResult>;
    private static createDefaultOutput;
}

/**
 * Universal Media Engine (VME) - Adaptive Selection Policy (V2.6)
 * Configurable, validated decision policies for adaptive representation selection.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */
type SelectionPolicyMode = 'BALANCED' | 'CONSERVATIVE' | 'AGGRESSIVE' | 'AUDIO_ONLY';
interface SelectionPolicy {
    readonly mode: SelectionPolicyMode;
    readonly upswitchThroughputMargin: number;
    readonly downswitchThroughputMargin: number;
    readonly minBufferForUpswitchSeconds: number;
    readonly criticalBufferThresholdSeconds: number;
    readonly minThroughputConfidence: number;
    readonly hysteresisHoldEvaluations: number;
    readonly preferCurrentOnTie: boolean;
    readonly qualityWeight: number;
    readonly stabilityWeight: number;
    readonly safetyWeight: number;
}
declare class SelectionPolicyValidator {
    /**
     * Validates and normalizes selection policy parameters.
     * Throws Error on corrupt, NaN, Infinity, or negative values.
     */
    static validate(policy: SelectionPolicy): void;
    private static assertPositiveFinite;
    private static assertUnitRange;
}
declare const DEFAULT_BALANCED_POLICY: SelectionPolicy;
declare const CONSERVATIVE_SELECTION_POLICY: SelectionPolicy;
declare const AGGRESSIVE_SELECTION_POLICY: SelectionPolicy;
declare const AUDIO_ONLY_SELECTION_POLICY: SelectionPolicy;

/**
 * Universal Media Engine (VME) - Adaptive Selection Types & Contracts (V2.6)
 * Strongly typed models for deterministic, explainable representation selection.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type SelectionReasonCode = 'DECODER_COMPATIBLE' | 'DECODER_UNSUPPORTED' | 'DECODER_LIMITATION' | 'THROUGHPUT_SUSTAINABLE' | 'THROUGHPUT_INSUFFICIENT' | 'THROUGHPUT_LOW_CONFIDENCE' | 'BUFFER_HEALTHY' | 'BUFFER_LOW' | 'BUFFER_CRITICAL' | 'QOS_STABLE' | 'QOS_DEGRADED' | 'NETWORK_LIMITATION' | 'RESOURCE_PRESSURE' | 'CURRENT_REPRESENTATION_SAFE' | 'UPSWITCH_HEADROOM_INSUFFICIENT' | 'UPSWITCH_BUFFER_INSUFFICIENT' | 'HYSTERESIS_ACTIVE' | 'CERTIFIED_ONLY' | 'NO_SAFE_CANDIDATE' | 'INSUFFICIENT_EVIDENCE';
type SelectionDecisionType = 'SELECT' | 'KEEP_CURRENT' | 'NO_SAFE_REPRESENTATION' | 'INSUFFICIENT_EVIDENCE';
type RecommendedAction = 'SWITCH' | 'MAINTAIN' | 'FALLBACK_LOWEST' | 'WAIT_FOR_EVIDENCE' | 'HALT';
interface ThroughputSignal {
    readonly estimatedBps: number;
    readonly confidence: number;
    readonly sampleCount?: number | undefined;
}
interface BufferSignal {
    readonly bufferedAheadSeconds: number;
    readonly targetBufferSeconds?: number | undefined;
    readonly isBufferLow?: boolean | undefined;
    readonly isBufferCritical?: boolean | undefined;
    readonly isStartup?: boolean | undefined;
    readonly stallCount?: number | undefined;
}
interface QoSSignal {
    readonly score: number;
    readonly classification: QoSClassification;
    readonly rootCauses?: readonly QoSRootCause[] | undefined;
    readonly confidence?: QoSConfidence | undefined;
}
interface AdaptiveConstraints extends RepresentationConstraints {
    readonly minQualityTier?: 'high' | 'medium' | 'low' | undefined;
    readonly maxInitialBitrateBps?: number | undefined;
}
interface SelectionContext {
    readonly assetId: MediaAssetId;
    readonly catalog?: RepresentationCatalog | undefined;
    readonly certifiedRepresentations?: readonly MediaRepresentation[] | undefined;
    readonly runtimeCapabilities?: CapabilityProfile | undefined;
    readonly throughputEstimate?: ThroughputSignal | undefined;
    readonly bufferState?: BufferSignal | undefined;
    readonly playbackQoS?: QoSSignal | undefined;
    readonly currentRepresentation?: MediaRepresentation | undefined;
    readonly constraints?: AdaptiveConstraints | undefined;
    readonly policy?: SelectionPolicy | undefined;
    readonly evaluationTimeMs?: number | undefined;
}
interface SelectionCandidate {
    readonly representation: MediaRepresentation;
    readonly compatibility: RepresentationCompatibility;
    readonly isSustainable: boolean;
    readonly isBufferSafe: boolean;
    readonly isQoSSafe: boolean;
    readonly score: number;
    readonly reasons: readonly SelectionReasonCode[];
    readonly details: string;
}
interface SelectionEvidence {
    readonly throughputBps: number;
    readonly throughputConfidence: number;
    readonly bufferAheadSeconds: number;
    readonly qosScore?: number | undefined;
    readonly qosClassification?: QoSClassification | undefined;
    readonly totalCandidateCount: number;
    readonly certifiedCandidateCount: number;
    readonly compatibleCandidateCount: number;
    readonly sustainableCandidateCount: number;
}
interface RepresentationSelectionDecision {
    readonly decision: SelectionDecisionType;
    readonly selectedRepresentation?: MediaRepresentation | undefined;
    readonly currentRepresentation?: MediaRepresentation | undefined;
    readonly recommendedAction: RecommendedAction;
    readonly reason: string;
    readonly reasonCodes: readonly SelectionReasonCode[];
    readonly confidence: number;
    readonly candidates: readonly SelectionCandidate[];
    readonly evidence: SelectionEvidence;
    readonly evaluatedAt: string;
}

/**
 * Universal Media Engine (VME) - Adaptive Candidate Scorer (V2.6)
 * Pure deterministic multi-factor scoring for representation candidates.
 * Prioritizes: Playback Safety > Decoder Compatibility > Buffer Stability > Network Sustainability > QoS > Quality.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ScoreInput {
    readonly representation: MediaRepresentation;
    readonly compatibility: RepresentationCompatibility;
    readonly throughput?: ThroughputSignal | undefined;
    readonly buffer?: BufferSignal | undefined;
    readonly qos?: QoSSignal | undefined;
    readonly currentRepresentation?: MediaRepresentation | undefined;
    readonly policy: SelectionPolicy;
}
declare class SelectionScorer {
    /**
     * Evaluates and scores a candidate representation deterministically.
     * Returns a complete SelectionCandidate with score in [0, 100].
     */
    static evaluateCandidate(input: ScoreInput): SelectionCandidate;
}

/**
 * Universal Media Engine (VME) - Adaptive Selection History & Hysteresis Tracker (V2.6)
 * Bounded in-memory history tracking recent recommendations to prevent rapid oscillation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SelectionHistoryEntry {
    readonly timestamp: number;
    readonly selectedCanonicalKey?: string | undefined;
    readonly decisionType: string;
    readonly recommendedAction: string;
    readonly score: number;
}
declare class SelectionHistory {
    private readonly _maxEntries;
    private readonly _entries;
    private _consecutiveCandidateKey?;
    private _consecutiveCandidateCount;
    constructor(maxEntries?: number);
    get size(): number;
    get entries(): readonly SelectionHistoryEntry[];
    get consecutiveCandidateCount(): number;
    get consecutiveCandidateKey(): string | undefined;
    /**
     * Tracks consecutive proposals of a candidate key across evaluation cycles.
     * Returns current consecutive proposal count.
     */
    trackProposedCandidate(proposedKey?: string | undefined): number;
    /**
     * Records a new selection decision into bounded history.
     */
    recordDecision(decision: RepresentationSelectionDecision): void;
    /**
     * Determines if a candidate switch is experiencing rapid back-and-forth oscillation.
     */
    isOscillating(proposedKey: string, windowSize?: number): boolean;
    clear(): void;
}

/**
 * Universal Media Engine (VME) - Adaptive Selection Events (V2.6)
 * Strongly typed observational event system for adaptive representation evaluation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SelectionEventMap {
    selectionevaluated: {
        readonly decision: RepresentationSelectionDecision;
    };
    selectionchanged: {
        readonly fromKey?: string | undefined;
        readonly toKey: string;
        readonly reason: string;
    };
    selectionheld: {
        readonly currentKey: string;
        readonly proposedKey: string;
        readonly holdCount: number;
        readonly requiredHolds: number;
    };
    selectionblocked: {
        readonly candidateKey: string;
        readonly reason: string;
    };
}
type SelectionEventType = keyof SelectionEventMap;
type SelectionEventListener<T extends SelectionEventType> = (event: SelectionEventMap[T]) => void;
interface SelectionEventSubscription {
    unsubscribe(): void;
}
declare class SelectionEventEmitter {
    private readonly _listeners;
    on<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription;
    once<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription;
    emit<T extends SelectionEventType>(type: T, data: SelectionEventMap[T]): void;
    removeAllListeners(): void;
}

/**
 * Universal Media Engine (VME) - Adaptive Selection Engine (V2.6)
 * Deterministic, explainable decision engine evaluating certified representations against
 * runtime capabilities, network throughput, buffer health, QoS signals, and selection policies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SelectionEngineOptions {
    readonly defaultPolicy?: SelectionPolicy | undefined;
    readonly maxHistorySize?: number | undefined;
}
declare class SelectionEngine {
    private readonly _defaultPolicy;
    private readonly _history;
    private readonly _events;
    constructor(options?: SelectionEngineOptions);
    get history(): SelectionHistory;
    on<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription;
    once<T extends SelectionEventType>(type: T, listener: SelectionEventListener<T>): SelectionEventSubscription;
    /**
     * Evaluates certified representations in context and produces a deterministic selection decision.
     */
    evaluate(context: SelectionContext): RepresentationSelectionDecision;
    private static validateContext;
}

/**
 * Universal Media Engine (VME) - Representation Switch Policy (V2.7)
 * Configurable, validated execution policies for safe representation transitions.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SwitchPolicy {
    readonly cooldownMs: number;
    readonly minBufferForUpswitchSeconds: number;
    readonly allowImmediateDownswitchOnCritical: boolean;
    readonly minConfidenceForUpswitch: number;
    readonly preferredMode: SwitchMode;
    readonly verifyAfterSwitch: boolean;
    readonly timeoutMs: number;
    readonly positionToleranceSeconds: number;
}
declare class SwitchPolicyValidator {
    /**
     * Validates switch policy parameters. Throws Error on NaN, Infinity, or out-of-range values.
     */
    static validate(policy: SwitchPolicy): void;
    private static assertPositiveFinite;
}
declare const DEFAULT_SWITCH_POLICY: SwitchPolicy;
declare const CONSERVATIVE_SWITCH_POLICY: SwitchPolicy;
declare const AGGRESSIVE_SWITCH_POLICY: SwitchPolicy;

/**
 * Universal Media Engine (VME) - Representation Switching Types (V2.7)
 * Strongly typed models for runtime representation switching, safety gates,
 * execution modes, verification contracts, and history snapshots.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type SwitchState = 'REQUESTED' | 'APPROVED' | 'BLOCKED' | 'EXECUTING' | 'VERIFIED' | 'FAILED' | 'CANCELLED' | 'DEFERRED';
type SwitchMode = 'SEAMLESS' | 'SAFE_RESTART' | 'DEFERRED';
type SwitchTrigger = 'ADAPTIVE_SELECTION' | 'MANUAL_USER' | 'NETWORK_RECOVERY' | 'CRITICAL_BUFFER' | 'QOS_REMEDY';
type SwitchBlockReason = 'UNCERTIFIED_TARGET' | 'INCOMPATIBLE_TARGET' | 'CROSS_ASSET_TARGET' | 'SAME_REPRESENTATION' | 'INSUFFICIENT_BUFFER' | 'INSUFFICIENT_CONFIDENCE' | 'COOLDOWN_ACTIVE' | 'ADAPTER_UNSUPPORTED' | 'DISPOSED';
interface RepresentationSwitchRequest {
    readonly requestId: string;
    readonly assetId: MediaAssetId;
    readonly fromRepresentation?: MediaRepresentation | undefined;
    readonly toRepresentation: MediaRepresentation;
    readonly trigger: SwitchTrigger;
    readonly reason: string;
    readonly requestedAt: string;
    readonly mode: SwitchMode;
    readonly decisionEvidence?: SelectionEvidence | undefined;
    readonly policy?: SwitchPolicy | undefined;
}
interface SwitchDecision {
    readonly requestId: string;
    readonly state: SwitchState;
    readonly isApproved: boolean;
    readonly blockReason?: SwitchBlockReason | undefined;
    readonly reason: string;
    readonly mode: SwitchMode;
    readonly decidedAt: string;
}
interface SwitchVerificationResult {
    readonly requestId: string;
    readonly isVerified: boolean;
    readonly state: SwitchState;
    readonly targetCanonicalKey: string;
    readonly playbackPositionSeconds: number;
    readonly avSyncDeltaMs?: number | undefined;
    readonly frameIntegrityEvidence?: string | undefined;
    readonly verifiedAt: string;
    readonly error?: string | undefined;
}
interface SwitchablePlaybackPort {
    canSwitchSeamlessly?(target: MediaRepresentation): boolean;
    switchRepresentation?(request: RepresentationSwitchRequest): Promise<SwitchVerificationResult>;
    loadRepresentation?(representation: MediaRepresentation, positionSeconds?: number): Promise<void>;
    getCurrentTime?(): number;
    isPlaying?(): boolean;
    getDuration?(): number;
}
interface SwitchCoordinatorContext {
    readonly assetId: MediaAssetId;
    readonly currentRepresentation?: MediaRepresentation | undefined;
    readonly runtimeCapabilities?: CapabilityProfile | undefined;
    readonly constraints?: RepresentationConstraints | undefined;
    readonly bufferState?: BufferSignal | undefined;
    readonly throughputEstimate?: ThroughputSignal | undefined;
    readonly playbackQoS?: QoSSignal | undefined;
    readonly selectionDecision?: RepresentationSelectionDecision | undefined;
}

/**
 * Universal Media Engine (VME) - Representation Switch History (V2.7)
 * Bounded history tracking executed and attempted switches for cooldown enforcement and diagnostics.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SwitchHistoryRecord {
    readonly requestId: string;
    readonly fromCanonicalKey?: string | undefined;
    readonly toCanonicalKey: string;
    readonly state: SwitchState;
    readonly mode: SwitchMode;
    readonly timestamp: number;
    readonly isSuccess: boolean;
}
declare class SwitchHistory {
    private readonly _maxRecords;
    private readonly _records;
    private _lastCompletedSwitchTime;
    constructor(maxRecords?: number);
    get size(): number;
    get records(): readonly SwitchHistoryRecord[];
    get lastCompletedSwitchTime(): number;
    /**
     * Records a switch attempt or completion.
     */
    record(requestId: string, toCanonicalKey: string, state: SwitchState, mode: SwitchMode, fromCanonicalKey?: string | undefined): void;
    /**
     * Returns milliseconds elapsed since the last verified representation switch.
     */
    timeSinceLastSwitchMs(): number;
    /**
     * Checks if cooldown period is currently active.
     */
    isCooldownActive(cooldownMs: number): boolean;
    clear(): void;
}

/**
 * Universal Media Engine (VME) - Representation Switch Verifier (V2.7)
 * Post-switch continuity, identity, and integrity verifier.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface VerifySwitchParams {
    readonly requestId: string;
    readonly targetRepresentation: MediaRepresentation;
    readonly expectedPositionSeconds: number;
    readonly actualPositionSeconds: number;
    readonly activeRepresentationKey?: string | undefined;
    readonly policy: SwitchPolicy;
    readonly avSyncDeltaMs?: number | undefined;
    readonly frameIntegrityEvidence?: string | undefined;
}
declare class SwitchVerifier {
    /**
     * Verifies a completed representation transition conservatively.
     * Returns SwitchVerificationResult.
     */
    static verify(params: VerifySwitchParams): SwitchVerificationResult;
}

/**
 * Universal Media Engine (VME) - Representation Switch Events (V2.7)
 * Strongly typed observational event system for representation switching lifecycle.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SwitchEventMap {
    switchrequested: {
        readonly request: RepresentationSwitchRequest;
    };
    switchapproved: {
        readonly decision: SwitchDecision;
    };
    switchblocked: {
        readonly decision: SwitchDecision;
    };
    switchexecuting: {
        readonly request: RepresentationSwitchRequest;
        readonly mode: SwitchMode;
    };
    switchverified: {
        readonly result: SwitchVerificationResult;
    };
    switchfailed: {
        readonly requestId: string;
        readonly error: string;
        readonly fromKey?: string | undefined;
        readonly toKey: string;
    };
    switchcancelled: {
        readonly requestId: string;
        readonly reason: string;
    };
    switchdeferred: {
        readonly requestId: string;
        readonly reason: string;
    };
}
type SwitchEventType = keyof SwitchEventMap;
type SwitchEventListener<T extends SwitchEventType> = (event: SwitchEventMap[T]) => void;
interface SwitchEventSubscription {
    unsubscribe(): void;
}
declare class SwitchEventEmitter {
    private readonly _listeners;
    on<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription;
    once<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription;
    emit<T extends SwitchEventType>(type: T, data: SwitchEventMap[T]): void;
    removeAllListeners(): void;
}

/**
 * Universal Media Engine (VME) - Representation Switching Coordinator (V2.7)
 * Platform-neutral execution coordinator for safe representation transitions,
 * safety gate evaluation, playback continuity, and verification.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SwitchingCoordinatorOptions {
    readonly defaultPolicy?: SwitchPolicy | undefined;
    readonly maxHistorySize?: number | undefined;
}
declare class SwitchingCoordinator {
    private readonly _defaultPolicy;
    private readonly _history;
    private readonly _events;
    private _isDisposed;
    private _isCancelled;
    constructor(options?: SwitchingCoordinatorOptions);
    get history(): SwitchHistory;
    get isDisposed(): boolean;
    get isCancelled(): boolean;
    on<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription;
    once<T extends SwitchEventType>(type: T, listener: SwitchEventListener<T>): SwitchEventSubscription;
    cancel(reason?: string): void;
    /**
     * Translates a V2.6 RepresentationSelectionDecision into a switch request and coordinates execution.
     */
    requestSwitchFromDecision(decision: RepresentationSelectionDecision, context: SwitchCoordinatorContext, adapter?: SwitchablePlaybackPort | undefined, policyOverrides?: Partial<SwitchPolicy> | undefined): Promise<SwitchVerificationResult>;
    /**
     * Evaluates safety gates and executes a representation switch request.
     */
    executeSwitch(request: RepresentationSwitchRequest, context?: SwitchCoordinatorContext | undefined, adapter?: SwitchablePlaybackPort | undefined): Promise<SwitchVerificationResult>;
    private blockRequest;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Segment Identity (V2.8)
 * Deterministic canonical identity builder and parser for streaming media segments.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ParsedSegmentKey {
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly version: number;
    readonly isInitializationSegment: boolean;
    readonly sequenceNumber?: number | undefined;
}
declare class SegmentIdentityBuilder {
    /**
     * Builds deterministic canonical key for a media segment.
     * Format: `${assetId}:${representationId}:v${version}:seq_${sequenceNumber}`
     */
    static buildMediaSegmentKey(assetId: string, representationId: string, version: number, sequenceNumber: number): string;
    /**
     * Builds deterministic canonical key for an initialization segment.
     * Format: `${assetId}:${representationId}:v${version}:init`
     */
    static buildInitSegmentKey(assetId: string, representationId: string, version: number): string;
    /**
     * Parses a canonical segment key into its constituent identifiers.
     */
    static parseCanonicalKey(key: string): ParsedSegmentKey;
}

/**
 * Universal Media Engine (VME) - Segment Validator (V2.8)
 * Strict, deterministic validation for streaming media segments, byte ranges, and timeline continuity.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class SegmentValidator {
    /**
     * Validates a MediaSegment model. Throws descriptive Error on validation failure.
     */
    static validateSegment(segment: MediaSegment$1): void;
    /**
     * Validates an InitializationSegment model.
     */
    static validateInitializationSegment(segment: InitializationSegment): void;
    /**
     * Validates a ByteRange. End is inclusive: start >= 0 and end >= start.
     */
    static validateByteRange(range: ByteRange): void;
    /**
     * Validates sequential pair continuity on a timeline.
     */
    static validatePair(prev: MediaSegment$1, next: MediaSegment$1, toleranceSeconds?: number): {
        readonly gap?: TimelineGap | undefined;
        readonly overlap?: TimelineOverlap | undefined;
        readonly error?: string | undefined;
    };
}

/**
 * Universal Media Engine (VME) - Packaging Types (V2.8)
 * Neutral packaging abstractions for future progressive, fragmented, CMAF, HLS, and DASH formats.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type PackagingFormat = 'standalone' | 'fragmented_mp4' | 'cmaf' | 'segmented_hls' | 'segmented_dash';
interface PackagingCapabilities {
    readonly supportedFormats: readonly PackagingFormat[];
    readonly supportsSegmentDurationTargeting: boolean;
    readonly supportsByteRangeSplitting: boolean;
    readonly supportsMultiTrackMuxing: boolean;
}
interface PackagingRequest {
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly targetFormat: PackagingFormat;
    readonly segmentDurationSeconds?: number | undefined;
    readonly outputDirectoryUri?: string | undefined;
    readonly options?: Readonly<Record<string, unknown>> | undefined;
}
interface PackagingResult$1 {
    readonly isSuccessful: boolean;
    readonly packagingType: PackagingFormat;
    readonly segmentCount: number;
    readonly totalDurationSeconds: number;
    readonly manifestUri?: string | undefined;
    readonly initializationSegmentUri?: string | undefined;
    readonly segmentIndex?: SegmentIndex | undefined;
    readonly error?: string | undefined;
}

/**
 * Universal Media Engine (VME) - Packaging Port (V2.8)
 * Provider-agnostic SPI contract for media packaging strategies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PackagingStrategy {
    readonly id: string;
    readonly format: PackagingFormat;
    getCapabilities(): PackagingCapabilities;
    package(request: PackagingRequest): Promise<PackagingResult$1>;
}

/**
 * Universal Media Engine (VME) - Packaging Registry (V2.8)
 * Extensible registry for media packaging strategies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class PackagingRegistry {
    private readonly _strategies;
    private readonly _formatMap;
    private _isDisposed;
    get size(): number;
    get isDisposed(): boolean;
    /**
     * Registers a PackagingStrategy. Rejects duplicate strategy IDs unless explicitly removed first.
     */
    register(strategy: PackagingStrategy): void;
    /**
     * Retrieves a strategy by unique strategy id.
     */
    get(id: string): PackagingStrategy | undefined;
    /**
     * Retrieves a strategy by packaging format.
     */
    getByFormat(format: PackagingFormat): PackagingStrategy | undefined;
    /**
     * Checks if a strategy id is registered.
     */
    has(id: string): boolean;
    /**
     * Removes a strategy by id.
     */
    remove(id: string): boolean;
    /**
     * Lists all registered packaging strategies.
     */
    list(): readonly PackagingStrategy[];
    /**
     * Clears all registrations.
     */
    clear(): void;
    /**
     * Disposes the registry.
     */
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Manifest Types (V2.8)
 * Neutral manifest domain models representing multi-representation streaming assets without protocol-specific syntax.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ManifestRepresentationSummary {
    readonly representationId: RepresentationId;
    readonly canonicalKey: string;
    readonly mediaType: RepresentationMediaType;
    readonly container: RepresentationContainer;
    readonly packagingType: PackagingFormat;
    readonly segmentCount: number;
    readonly bitrateBps: number;
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly codec?: string | undefined;
    readonly segmentIndex?: SegmentIndex | undefined;
}
interface StreamingManifest {
    readonly manifestId: string;
    readonly assetId: MediaAssetId;
    readonly durationSeconds: number;
    readonly representations: readonly ManifestRepresentationSummary[];
    readonly createdAt: string;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

/**
 * Universal Media Engine (VME) - Manifest Port (V2.8)
 * Provider-agnostic SPI contract for streaming manifest serializers/generators.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ManifestGeneratorPort {
    readonly id: string;
    readonly format: string;
    generate(manifest: StreamingManifest): Promise<string | Uint8Array>;
}

/**
 * Universal Media Engine (VME) - Manifest Model (V2.8)
 * Immutable builder and validator for neutral StreamingManifest domain models.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface CreateManifestOptions {
    readonly manifestId: string;
    readonly assetId: MediaAssetId;
    readonly durationSeconds: number;
    readonly representations: readonly ManifestRepresentationSummary[];
    readonly createdAt?: string | undefined;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
declare class StreamingManifestBuilder {
    /**
     * Constructs, validates, and deeply freezes a neutral StreamingManifest instance.
     */
    static create(options: CreateManifestOptions): StreamingManifest;
}

/**
 * Universal Media Engine (VME) - Segment Request (V2.8)
 * Immutable request contract for streaming segment delivery.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SegmentRequest {
    readonly requestId: string;
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly sequenceNumber?: number | undefined;
    readonly isInitializationSegment: boolean;
    readonly locationUri: string;
    readonly byteRange?: ByteRange | undefined;
    readonly priority?: number | undefined;
    readonly timeoutMs?: number | undefined;
}

/**
 * Universal Media Engine (VME) - Segment Response (V2.8)
 * Response contract for streaming segment delivery.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */
interface SegmentResponse {
    readonly requestId: string;
    readonly isSuccessful: boolean;
    readonly statusCode: number;
    readonly payload?: ArrayBuffer | Uint8Array | undefined;
    readonly byteLength: number;
    readonly durationMs: number;
    readonly error?: string | undefined;
}

/**
 * Universal Media Engine (VME) - Segment Cache Port & In-Memory Cache (V2.8)
 * Platform-neutral cache interface and bounded in-memory segment cache.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */
interface SegmentCachePort {
    get(key: string): Promise<ArrayBuffer | Uint8Array | undefined> | ArrayBuffer | Uint8Array | undefined;
    put(key: string, data: ArrayBuffer | Uint8Array, byteLength?: number): Promise<void> | void;
    has(key: string): Promise<boolean> | boolean;
    remove(key: string): Promise<boolean> | boolean;
    clear(): Promise<void> | void;
    size(): Promise<number> | number;
    byteSize(): Promise<number> | number;
    dispose(): Promise<void> | void;
}
interface InMemorySegmentCacheOptions {
    readonly maxItems?: number | undefined;
    readonly maxBytes?: number | undefined;
}
declare class InMemorySegmentCache implements SegmentCachePort {
    private readonly _maxItems;
    private readonly _maxBytes;
    private readonly _entries;
    private _accessCounter;
    private _currentBytes;
    private _isDisposed;
    constructor(options?: InMemorySegmentCacheOptions);
    get isDisposed(): boolean;
    size(): number;
    byteSize(): number;
    has(key: string): boolean;
    get(key: string): ArrayBuffer | Uint8Array | undefined;
    put(key: string, data: ArrayBuffer | Uint8Array, byteLength?: number): void;
    remove(key: string): boolean;
    clear(): void;
    dispose(): void;
    private evictOldest;
}

/**
 * Universal Media Engine (VME) - Packaging Plan (V2.9)
 * Strongly typed immutable plan for VOD packaging and manifest generation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ManifestOptions {
    readonly generateHls?: boolean | undefined;
    readonly generateDash?: boolean | undefined;
    readonly masterPlaylistName?: string | undefined;
    readonly mpdName?: string | undefined;
}
interface PackagingValidationPolicy {
    readonly strictContinuousTimeline?: boolean | undefined;
    readonly toleranceSeconds?: number | undefined;
    readonly requireInitializationSegment?: boolean | undefined;
}
interface PackagingPlan {
    readonly packageId: string;
    readonly assetId: MediaAssetId;
    readonly representations: readonly MediaRepresentation[];
    readonly targetFormat: PackagingFormat;
    readonly targetSegmentDurationSeconds: number;
    readonly outputDirectoryUri: string;
    readonly manifestOptions: ManifestOptions;
    readonly validationPolicy: PackagingValidationPolicy;
    readonly createdAt: string;
}
interface CreatePackagingPlanOptions {
    readonly packageId: string;
    readonly assetId: MediaAssetId;
    readonly representations: readonly MediaRepresentation[];
    readonly targetFormat: PackagingFormat;
    readonly targetSegmentDurationSeconds: number;
    readonly outputDirectoryUri: string;
    readonly manifestOptions?: ManifestOptions | undefined;
    readonly validationPolicy?: PackagingValidationPolicy | undefined;
    readonly createdAt?: string | undefined;
}
declare class PackagingPlanBuilder {
    /**
     * Constructs, validates, and deeply freezes a PackagingPlan.
     * Only CERTIFIED representations are accepted.
     */
    static create(options: CreatePackagingPlanOptions): PackagingPlan;
}

/**
 * Universal Media Engine (VME) - Initialization Builder (V2.9)
 * Generates and validates initialization segment metadata for fragmented MP4, CMAF, and HLS/DASH VOD.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type InitSegmentSourceType = 'PHYSICALLY_GENERATED_INIT' | 'REFERENCE_TO_EXISTING_INIT' | 'METADATA_ONLY_INIT';
interface InitBuildResult {
    readonly segment: InitializationSegment;
    readonly sourceType: InitSegmentSourceType;
    readonly physicalBytes?: Uint8Array | ArrayBuffer | undefined;
}
interface BuildInitOptions {
    readonly representation: MediaRepresentation;
    readonly locationUri?: string | undefined;
    readonly byteRange?: ByteRange | undefined;
    readonly physicalBytes?: Uint8Array | ArrayBuffer | undefined;
}
declare class InitializationBuilder {
    /**
     * Builds an InitializationSegment from a certified MediaRepresentation.
     */
    static build(options: BuildInitOptions): InitBuildResult;
}

/**
 * Universal Media Engine (VME) - Segment Boundary Policy (V2.9)
 * Computes deterministic segment boundaries respecting keyframe/sample boundaries without timestamp rewriting.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */
interface SegmentInterval {
    readonly sequenceNumber: number;
    readonly startTimeSeconds: number;
    readonly endTimeSeconds: number;
    readonly durationSeconds: number;
    readonly isKeyframeAligned: boolean;
}
interface SegmentBoundaryPolicyOptions {
    readonly targetDurationSeconds: number;
    readonly minDurationSeconds?: number | undefined;
    readonly maxDurationSeconds?: number | undefined;
}
declare class SegmentBoundaryPolicy {
    readonly targetDurationSeconds: number;
    readonly minDurationSeconds: number;
    readonly maxDurationSeconds: number;
    constructor(options: SegmentBoundaryPolicyOptions);
    /**
     * Calculates segment intervals across a media timeline.
     * If keyframe timestamps are supplied, cuts are aligned to the nearest preceding/following keyframe.
     * Never invents or mutates media sample timestamps.
     */
    calculateBoundaries(totalDurationSeconds: number, keyframeTimestampsSeconds?: readonly number[] | undefined): readonly SegmentInterval[];
}

/**
 * Universal Media Engine (VME) - VOD Segmenter (V2.9)
 * Slices certified representations into deterministic MediaSegments aligned to media boundaries.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type SegmentSourceType = 'REAL_PHYSICAL_SEGMENTS' | 'REFERENCED_EXISTING_BYTES' | 'METADATA_ONLY';
interface SegmenterOptions {
    readonly representation: MediaRepresentation;
    readonly boundaryPolicy: SegmentBoundaryPolicy;
    readonly keyframeTimestampsSeconds?: readonly number[] | undefined;
    readonly locationTemplate?: ((sequenceNumber: number) => string) | undefined;
    readonly byteRanges?: readonly ByteRange[] | undefined;
    readonly physicalSegments?: readonly (Uint8Array | ArrayBuffer)[] | undefined;
}
interface SegmenterResult {
    readonly segments: readonly MediaSegment$1[];
    readonly sourceType: SegmentSourceType;
    readonly totalDurationSeconds: number;
}
declare class VodSegmenter {
    /**
     * Generates deterministic MediaSegments for a certified representation.
     */
    static segment(options: SegmenterOptions): SegmenterResult;
}

interface PackagedRepresentationResult {
    readonly representation: MediaRepresentation;
    readonly initializationSegment: InitializationSegment;
    readonly segments: readonly MediaSegment$1[];
    readonly timeline: SegmentTimeline;
    readonly index: SegmentIndex;
    readonly initSourceType: InitSegmentSourceType;
    readonly segmentSourceType: SegmentSourceType;
}
interface PackageRepresentationOptions {
    readonly representation: MediaRepresentation;
    readonly boundaryPolicy: SegmentBoundaryPolicy;
    readonly keyframeTimestampsSeconds?: readonly number[] | undefined;
    readonly locationTemplate?: ((sequenceNumber: number) => string) | undefined;
    readonly initLocationUri?: string | undefined;
    readonly byteRanges?: SegmenterOptions['byteRanges'];
    readonly physicalSegments?: SegmenterOptions['physicalSegments'];
    readonly initPhysicalBytes?: Uint8Array | ArrayBuffer | undefined;
    readonly initByteRange?: ByteRange | undefined;
}
declare class RepresentationPackager {
    /**
     * Packages a single certified representation into an initialized, segmented, indexed stream.
     */
    static package(options: PackageRepresentationOptions): PackagedRepresentationResult;
}

/**
 * Universal Media Engine (VME) - Manifest Serializer (V2.9)
 * Unified facade to serialize HLS and DASH VOD manifests from packaged representation results.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface GeneratedManifests {
    readonly hlsMasterPlaylist?: string | undefined;
    readonly hlsMediaPlaylists: ReadonlyMap<string, string>;
    readonly dashMpd?: string | undefined;
}
declare class ManifestSerializer {
    /**
     * Serializes HLS and/or DASH VOD manifests according to the PackagingPlan.
     */
    static serialize(plan: PackagingPlan, packagedResults: readonly PackagedRepresentationResult[]): GeneratedManifests;
}

/**
 * Universal Media Engine (VME) - Packaging Validator (V2.9)
 * Validates PackagingPlan invariants, certification states, and asset boundaries.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ValidationIssue {
    readonly severity: 'ERROR' | 'WARNING';
    readonly message: string;
}
interface PackagingValidationResult {
    readonly isValid: boolean;
    readonly errors: readonly string[];
    readonly warnings: readonly string[];
}
declare class PackagingValidator {
    /**
     * Validates a PackagingPlan for delivery readiness.
     */
    static validatePlan(plan: PackagingPlan): PackagingValidationResult;
}

/**
 * Universal Media Engine (VME) - Packaging Result (V2.9)
 * Immutable result model representing the outcome of a VOD packaging operation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type PackagingStatus = 'SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED';
interface PackagingResult {
    readonly packageId: string;
    readonly assetId: MediaAssetId;
    readonly status: PackagingStatus;
    readonly isCertified: boolean;
    readonly representations: readonly MediaRepresentation[];
    readonly packagedRepresentations: readonly PackagedRepresentationResult[];
    readonly initializationSegments: readonly InitializationSegment[];
    readonly mediaSegments: readonly MediaSegment$1[];
    readonly timelines: ReadonlyMap<string, SegmentTimeline>;
    readonly indexes: ReadonlyMap<string, SegmentIndex>;
    readonly manifests: GeneratedManifests;
    readonly outputDirectoryUri: string;
    readonly validationResult: PackagingValidationResult;
    readonly warnings: readonly string[];
    readonly errors: readonly string[];
    readonly packagingDurationMs: number;
    readonly createdAt: string;
}
type VodPackagingResult = PackagingResult;

/**
 * Universal Media Engine (VME) - VOD Packager (V2.9)
 * Orchestrates multi-representation VOD packaging, manifest serialization, and structural validation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface VodPackagerExecutionOptions {
    readonly representationOptions?: ReadonlyMap<string, Partial<PackageRepresentationOptions>> | undefined;
}
declare class VodPackager {
    /**
     * Executes a VOD packaging plan across all certified representations.
     */
    static package(plan: PackagingPlan, options?: VodPackagerExecutionOptions): Promise<PackagingResult>;
}

/**
 * Universal Media Engine (VME) - HLS VOD Manifest Generator (V2.9)
 * Provider-neutral RFC 8216 compliant HLS VOD Media Playlist and Multivariant Master Playlist generator.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface HlsMediaPlaylistOptions {
    readonly includeIndependentSegmentsTag?: boolean | undefined;
}
interface HlsMasterPlaylistOptions {
    readonly playlistUriResolver?: ((representationId: string) => string) | undefined;
}
declare class HlsVodManifestGenerator {
    /**
     * Generates a standard RFC 8216 HLS VOD Media Playlist (.m3u8).
     */
    static generateMediaPlaylist(representation: MediaRepresentation, timeline: SegmentTimeline, initSegment?: InitializationSegment | undefined, options?: HlsMediaPlaylistOptions): string;
    /**
     * Generates a standard RFC 8216 HLS Multivariant Master Playlist (.m3u8).
     */
    static generateMasterPlaylist(representations: readonly MediaRepresentation[], options?: HlsMasterPlaylistOptions): string;
}

/**
 * Universal Media Engine (VME) - DASH VOD Manifest Generator (V2.9)
 * Provider-neutral ISO/IEC 23009-1 compliant static DASH MPD generator.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface DashMpdOptions {
    readonly minBufferTimeSeconds?: number | undefined;
}
declare class DashVodManifestGenerator {
    /**
     * Generates standard ISO/IEC 23009-1 static DASH MPD XML for VOD.
     */
    static generateMpd(assetId: string, representations: readonly MediaRepresentation[], timelines: ReadonlyMap<string, SegmentTimeline>, initSegments: ReadonlyMap<string, InitializationSegment>, options?: DashMpdOptions): string;
}

/**
 * Universal Media Engine (VME) - Segment Output Validator (V2.9)
 * Validates generated MediaSegments, timelines, and indices against strict continuity and timing rules.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class SegmentOutputValidator {
    /**
     * Validates all packaged representation outputs.
     */
    static validate(results: readonly PackagedRepresentationResult[], toleranceSeconds?: number): PackagingValidationResult;
}

/**
 * Universal Media Engine (VME) - Manifest Validator (V2.9)
 * Validates structural and syntactic correctness of generated HLS (.m3u8) and DASH (.mpd) manifests.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class ManifestValidator {
    /**
     * Validates HLS and DASH manifests structurally.
     */
    static validate(manifests: GeneratedManifests): PackagingValidationResult;
}

/**
 * Universal Media Engine (VME) - Packaging Provider Registry (V2.9)
 * Provider-neutral extensible registry for custom and platform packaging strategies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class PackagingProviderRegistry {
    private readonly _providers;
    private readonly _formatMap;
    private _isDisposed;
    get size(): number;
    get isDisposed(): boolean;
    /**
     * Registers a packaging provider strategy. Rejects duplicate IDs.
     */
    register(provider: PackagingStrategy): void;
    /**
     * Retrieves a provider by strategy ID.
     */
    get(id: string): PackagingStrategy | undefined;
    /**
     * Retrieves a provider by PackagingFormat.
     */
    getByFormat(format: PackagingFormat): PackagingStrategy | undefined;
    /**
     * Checks if a provider ID exists.
     */
    has(id: string): boolean;
    /**
     * Removes a provider by ID.
     */
    remove(id: string): boolean;
    /**
     * Lists all registered packaging providers.
     */
    list(): readonly PackagingStrategy[];
    /**
     * Disposes the registry.
     */
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Physical Packaging Types (V3.0)
 * Domain models and capability contracts for physical fMP4/CMAF media packaging.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type PhysicalPackagingMode = 'REAL_BYTES' | 'REFERENCED_BYTES' | 'METADATA_ONLY';
type PackagingTrackMode = 'VIDEO_ONLY' | 'AUDIO_ONLY' | 'MUXED_AUDIO_VIDEO';
interface PhysicalPackagingCapability {
    readonly canReadEncodedSamples: boolean;
    readonly canGenerateInitialization: boolean;
    readonly canGenerateMediaFragments: boolean;
    readonly supportsFmp4: boolean;
    readonly supportsCmaf: boolean;
    readonly supportsVideo: boolean;
    readonly supportsAudio: boolean;
    readonly supportsMuxed: boolean;
    readonly requiresReencoding: false;
    readonly missingCapabilities: readonly string[];
    readonly evidence: string;
}
interface EncodedMediaSample {
    readonly data: Uint8Array;
    readonly trackId: number;
    readonly dtsTicks: number;
    readonly ptsTicks: number;
    readonly durationTicks: number;
    readonly timescale: number;
    readonly isKeyframe: boolean;
    readonly sampleFlags?: number | undefined;
    readonly compositionTimeOffsetTicks?: number | undefined;
}
interface TrackInitDescriptor {
    readonly trackId: number;
    readonly mediaType: 'video' | 'audio';
    readonly timescale: number;
    readonly codec: string;
    readonly codecDescription: Uint8Array;
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly channelCount?: number | undefined;
    readonly sampleRateHz?: number | undefined;
}
interface TrackSampleGroup {
    readonly trackId: number;
    readonly mediaType: 'video' | 'audio';
    readonly timescale: number;
    readonly samples: readonly EncodedMediaSample[];
}
interface PhysicalInitialization {
    readonly segmentId: string;
    readonly canonicalKey: string;
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly representationVersion: number;
    readonly payload?: Uint8Array | undefined;
    readonly byteLength: number;
    readonly mediaType: RepresentationMediaType;
    readonly container: RepresentationContainer;
    readonly timescale: number;
    readonly codec?: string | undefined;
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly channelCount?: number | undefined;
    readonly sampleRateHz?: number | undefined;
    readonly trackMode?: PackagingTrackMode | undefined;
    readonly tracks?: readonly TrackInitDescriptor[] | undefined;
    readonly sourceType: PhysicalPackagingMode;
    readonly locationUri: string;
    readonly checksum?: string | undefined;
}
interface PhysicalFragment {
    readonly segmentId: string;
    readonly canonicalKey: string;
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly representationVersion: number;
    readonly sequenceNumber: number;
    readonly startTimeSeconds: number;
    readonly durationSeconds: number;
    readonly endTimeSeconds: number;
    readonly baseMediaDecodeTimeTicks: number;
    readonly timescale: number;
    readonly payload?: Uint8Array | undefined;
    readonly byteRange?: ByteRange | undefined;
    readonly byteLength: number;
    readonly mediaType: RepresentationMediaType;
    readonly container: RepresentationContainer;
    readonly sampleCount: number;
    readonly containsKeyframe: boolean;
    readonly trackMode?: PackagingTrackMode | undefined;
    readonly trackSampleGroups?: readonly TrackSampleGroup[] | undefined;
    readonly sourceType: PhysicalPackagingMode;
    readonly locationUri: string;
    readonly checksum?: string | undefined;
}

/**
 * Universal Media Engine (VME) - Physical Packaging Plan (V3.0)
 * Immutable plan specification for physical fMP4 / CMAF media fragment generation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface CmafValidationPolicy {
    readonly strictBrands?: boolean | undefined;
    readonly requireIndependentKeyframeIntervals?: boolean | undefined;
    readonly maxAvSyncDeltaMs?: number | undefined;
}
interface PhysicalPackagingPlan {
    readonly planId: string;
    readonly assetId: MediaAssetId;
    readonly representations: readonly MediaRepresentation[];
    readonly targetFormat: 'fragmented_mp4' | 'cmaf';
    readonly mode: PhysicalPackagingMode;
    readonly targetFragmentDurationSeconds: number;
    readonly outputDirectoryUri: string;
    readonly cmafPolicy: CmafValidationPolicy;
    readonly manifestOptions: ManifestOptions;
    readonly createdAt: string;
}
interface CreatePhysicalPackagingPlanOptions {
    readonly planId: string;
    readonly assetId: MediaAssetId;
    readonly representations: readonly MediaRepresentation[];
    readonly targetFormat?: 'fragmented_mp4' | 'cmaf' | undefined;
    readonly mode?: PhysicalPackagingMode | undefined;
    readonly targetFragmentDurationSeconds: number;
    readonly outputDirectoryUri: string;
    readonly cmafPolicy?: CmafValidationPolicy | undefined;
    readonly manifestOptions?: ManifestOptions | undefined;
    readonly createdAt?: string | undefined;
}
declare class PhysicalPackagingPlanBuilder {
    /**
     * Builds, validates, and freezes a PhysicalPackagingPlan.
     * Rejects uncertified representations, invalid durations, or cross-asset representations.
     */
    static create(options: CreatePhysicalPackagingPlanOptions): PhysicalPackagingPlan;
}

/**
 * Universal Media Engine (VME) - Packaging Capability Probe (V3.0)
 * Probes and reports physical fMP4 / CMAF packaging readiness for a MediaRepresentation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class PackagingCapabilityProbe {
    /**
     * Evaluates the physical packaging capability of a certified MediaRepresentation.
     */
    static probe(representation: MediaRepresentation): PhysicalPackagingCapability;
}

/**
 * Universal Media Engine (VME) - Physical Initialization Segment Writer (V3.0)
 * Generates standards-compliant ISOBMFF fMP4 / CMAF initialization segments (ftyp + moov + mvex).
 * Zero fabrication: requires real source codec configuration records (avcC for AVC, esds/ASC for AAC).
 * Supports VIDEO_ONLY, AUDIO_ONLY, and MUXED_AUDIO_VIDEO packaging modes.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface InitSegmentWriterOptions {
    readonly representation: MediaRepresentation;
    readonly trackId?: number | undefined;
    readonly timescale?: number | undefined;
    readonly codecDescription?: Uint8Array | undefined;
    readonly locationUri?: string | undefined;
    readonly trackMode?: PackagingTrackMode | undefined;
    readonly tracks?: readonly TrackInitDescriptor[] | undefined;
}
interface MultiTrackInitWriterOptions {
    readonly representation: MediaRepresentation;
    readonly tracks: readonly TrackInitDescriptor[];
    readonly trackMode?: PackagingTrackMode | undefined;
    readonly locationUri?: string | undefined;
}
declare class InitSegmentWriter {
    /**
     * Generates a real physical fMP4 / CMAF initialization segment byte payload.
     * If required codec configuration is unavailable, returns METADATA_ONLY / REFERENCED_BYTES
     * and never produces fabricated REAL_BYTES.
     */
    static write(options: InitSegmentWriterOptions): PhysicalInitialization;
    /**
     * Generates a multi-track physical fMP4 / CMAF initialization segment byte payload.
     */
    static writeMultiTrack(options: MultiTrackInitWriterOptions): PhysicalInitialization;
    private static createFtypBox;
    private static createMultiTrackMoovBox;
    private static createTrakBox;
    private static createStblBox;
    private static createMultiTrackMvexBox;
    private static createBox;
    private static writeFourCC;
    private static concat;
}

/**
 * Universal Media Engine (VME) - Physical Media Fragment Writer (V3.0)
 * Generates standards-compliant ISOBMFF fMP4 / CMAF media fragments (styp + moof + mdat).
 * Supports VIDEO_ONLY, AUDIO_ONLY, and MUXED_AUDIO_VIDEO packaging modes.
 * Calculates exact trun data_offset for each track traf pointing directly to its contiguous mdat payload.
 * Preserves original sample bytes, durations, flags, and DTS/PTS without modification.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface MediaFragmentWriterOptions {
    readonly representation: MediaRepresentation;
    readonly sequenceNumber: number;
    readonly samples?: readonly EncodedMediaSample[] | undefined;
    readonly trackId?: number | undefined;
    readonly locationUri?: string | undefined;
    readonly trackMode?: PackagingTrackMode | undefined;
    readonly trackSampleGroups?: readonly TrackSampleGroup[] | undefined;
}
interface MultiTrackFragmentWriterOptions {
    readonly representation: MediaRepresentation;
    readonly sequenceNumber: number;
    readonly trackGroups: readonly TrackSampleGroup[];
    readonly trackMode?: PackagingTrackMode | undefined;
    readonly locationUri?: string | undefined;
}
declare class MediaFragmentWriter {
    /**
     * Generates a real physical fMP4 / CMAF media fragment containing styp, moof, and mdat boxes.
     */
    static write(options: MediaFragmentWriterOptions): PhysicalFragment;
    /**
     * Generates a multi-track physical fMP4 / CMAF media fragment containing styp, moof (with multiple trafs), and mdat.
     */
    static writeMultiTrack(options: MultiTrackFragmentWriterOptions): PhysicalFragment;
    private static createStypBox;
    private static createMoofAndMdatBoxes;
    private static createBox;
    private static writeFourCC;
    private static concat;
}

/**
 * Universal Media Engine (VME) - Fragment Boundary Planner (V3.0)
 * Deterministically groups encoded media samples into keyframe-aligned fragment groups.
 * Preserves original sample order, PTS, DTS, durations, and flags without modification.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SampleFragmentGroup {
    readonly sequenceNumber: number;
    readonly samples: readonly EncodedMediaSample[];
    readonly startTimeSeconds: number;
    readonly durationSeconds: number;
    readonly endTimeSeconds: number;
    readonly startDtsTicks: number;
    readonly containsKeyframe: boolean;
}
interface FragmentBoundaryPlannerOptions {
    readonly targetDurationSeconds: number;
    readonly minDurationSeconds?: number | undefined;
    readonly maxDurationSeconds?: number | undefined;
}
declare class FragmentBoundaryPlanner {
    readonly targetDurationSeconds: number;
    readonly minDurationSeconds: number;
    readonly maxDurationSeconds: number;
    constructor(options: FragmentBoundaryPlannerOptions);
    /**
     * Plans fragment boundaries across a sequence of encoded media samples.
     * Aligns fragment boundaries to keyframes where present.
     */
    plan(samples: readonly EncodedMediaSample[]): readonly SampleFragmentGroup[];
}

/**
 * Universal Media Engine (VME) - CMAF Profile Validator (V3.0)
 * Byte-level validation of ISO/IEC 23000-19 CMAF headers (cmfc) and fragments (cmfs)
 * under explicit VME validation profiles: VME_CMAF_SINGLE_TRACK_V1 and VME_CMAF_MULTI_TRACK_V1.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type CmafValidationProfile = 'VME_CMAF_SINGLE_TRACK_V1' | 'VME_CMAF_MULTI_TRACK_V1';
interface CmafValidationResult {
    readonly isCmafCompliant: boolean;
    readonly status: 'CMAF_VALID' | 'CMAF_NOT_VERIFIED';
    readonly validationProfile: CmafValidationProfile;
    readonly passedRules: readonly string[];
    readonly failedRules: readonly string[];
    readonly warnings: readonly string[];
    readonly evidence: string;
    readonly details: readonly string[];
}
declare class CmafValidator {
    /**
     * Validates CMAF structural compliance for an initialization segment and its associated fragments
     * against an explicit VME CMAF validation profile.
     */
    static validate(initSegment: PhysicalInitialization, fragments: readonly PhysicalFragment[], customProfile?: CmafValidationProfile | undefined): CmafValidationResult;
    private static bytesToString;
}

/**
 * Universal Media Engine (VME) - Deterministic A/V Synchronization Validator (V3.0)
 * Evaluates audio/video presentation timeline alignment, start/end offsets, and maximum sync delta.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface AvSyncTrackTimeline {
    readonly trackId: number;
    readonly mediaType: 'video' | 'audio';
    readonly timescale: number;
    readonly samples: readonly EncodedMediaSample[];
}
interface AvSyncValidationOptions {
    readonly maxDesyncThresholdMs?: number | undefined;
}
interface AvSyncValidationResult {
    readonly isValid: boolean;
    readonly status: 'PASS' | 'FAIL' | 'NOT_APPLICABLE';
    readonly videoTrackId?: number | undefined;
    readonly audioTrackId?: number | undefined;
    readonly videoStartSeconds?: number | undefined;
    readonly audioStartSeconds?: number | undefined;
    readonly videoEndSeconds?: number | undefined;
    readonly audioEndSeconds?: number | undefined;
    readonly startOffsetMs: number;
    readonly endOffsetMs: number;
    readonly maxObservedDeltaMs: number;
    readonly thresholdMs: number;
    readonly evidence: string;
    readonly errors: readonly string[];
}
declare class AvSyncValidator {
    /**
     * Deterministically validates presentation timeline synchronization between video and audio tracks.
     * Never repairs, shifts, or synthesizes timestamps.
     */
    static validate(videoTimeline: AvSyncTrackTimeline | undefined, audioTimeline: AvSyncTrackTimeline | undefined, options?: AvSyncValidationOptions): AvSyncValidationResult;
}

/**
 * Universal Media Engine (VME) - Physical Representation Packager (V3.0)
 * Generates real physical fMP4 / CMAF initialization and media fragments for a certified MediaRepresentation.
 * Supports VIDEO_ONLY, AUDIO_ONLY, and MUXED_AUDIO_VIDEO packaging modes.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PhysicalPackagedRepresentationResult {
    readonly representation: MediaRepresentation;
    readonly initialization: PhysicalInitialization;
    readonly fragments: readonly PhysicalFragment[];
    readonly timeline: SegmentTimeline;
    readonly index: SegmentIndex;
    readonly cmafResult: CmafValidationResult;
    readonly avSyncResult?: AvSyncValidationResult | undefined;
    readonly validationErrors: readonly string[];
}
interface PackagePhysicalRepresentationOptions {
    readonly representation: MediaRepresentation;
    readonly samples?: readonly EncodedMediaSample[] | undefined;
    readonly targetFragmentDurationSeconds: number;
    readonly codecDescription?: Uint8Array | undefined;
    readonly locationTemplate?: ((sequenceNumber: number) => string) | undefined;
    readonly initLocationUri?: string | undefined;
    readonly tracks?: readonly TrackInitDescriptor[] | undefined;
    readonly trackSampleGroups?: readonly TrackSampleGroup[] | undefined;
    readonly avSyncOptions?: AvSyncValidationOptions | undefined;
}
declare class PhysicalRepresentationPackager {
    /**
     * Packages a certified representation into real physical fMP4/CMAF byte streams.
     */
    static package(options: PackagePhysicalRepresentationOptions): PhysicalPackagedRepresentationResult;
}

/**
 * Universal Media Engine (VME) - Physical Packaging Validator (V3.0)
 * Comprehensive validator verifying physical box hierarchy, sample conservation, timelines, and manifests.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PhysicalValidationResult {
    readonly isValid: boolean;
    readonly errors: readonly string[];
    readonly warnings: readonly string[];
}
declare class PhysicalPackagingValidator {
    /**
     * Performs end-to-end byte, timeline, and manifest validation on physical packaging results.
     */
    static validate(plan: PhysicalPackagingPlan, results: readonly PhysicalPackagedRepresentationResult[], manifests: GeneratedManifests): PhysicalValidationResult;
}

/**
 * Universal Media Engine (VME) - Physical Package Result (V3.0)
 * Immutable result model representing the outcome of physical fMP4 / CMAF media packaging.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PhysicalPackageResult {
    readonly packageId: string;
    readonly assetId: MediaAssetId;
    readonly status: PackagingStatus;
    readonly mode: PhysicalPackagingMode;
    readonly isCertified: boolean;
    readonly isCmafCompliant: boolean;
    readonly representations: readonly MediaRepresentation[];
    readonly initializationSegments: readonly PhysicalInitialization[];
    readonly fragments: readonly PhysicalFragment[];
    readonly timelines: ReadonlyMap<string, SegmentTimeline>;
    readonly indexes: ReadonlyMap<string, SegmentIndex>;
    readonly manifests: GeneratedManifests;
    readonly outputDirectoryUri: string;
    readonly validationResult: PhysicalValidationResult;
    readonly totalBytesProcessed: number;
    readonly fragmentCount: number;
    readonly packagingDurationMs: number;
    readonly createdAt: string;
}

/**
 * Universal Media Engine (VME) - Physical VOD Packager (V3.0)
 * Orchestrates multi-representation physical fMP4/CMAF packaging, manifest serialization, and byte-level validation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PhysicalVodPackagerOptions {
    readonly samplesByRepresentation?: ReadonlyMap<string, readonly EncodedMediaSample[]> | undefined;
    readonly trackGroupsByRepresentation?: ReadonlyMap<string, readonly TrackSampleGroup[]> | undefined;
    readonly trackDescriptorsByRepresentation?: ReadonlyMap<string, readonly TrackInitDescriptor[]> | undefined;
    readonly codecDescriptions?: ReadonlyMap<string, Uint8Array> | undefined;
    readonly locationTemplates?: ReadonlyMap<string, (sequenceNumber: number) => string> | undefined;
    readonly initLocationUris?: ReadonlyMap<string, string> | undefined;
}
declare class PhysicalVodPackager {
    /**
     * Executes physical fMP4 / CMAF packaging across all certified representations in a plan.
     */
    static package(plan: PhysicalPackagingPlan, options: PhysicalVodPackagerOptions): Promise<PhysicalPackageResult>;
}

/**
 * Universal Media Engine (VME) - Fragment Byte Validator (V3.0)
 * Deep byte-level structural validator for multi-track ISOBMFF fMP4/CMAF media fragments (styp, moof, mdat).
 * Validates multiple trafs, exact trun data_offset alignment, non-overlapping sample ranges, and strict mdat payload bounds.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ParsedTrackFragmentInfo {
    readonly trackId: number;
    readonly baseMediaDecodeTimeTicks: bigint;
    readonly sampleCount: number;
    readonly dataOffset: number;
    readonly expectedPayloadSize: number;
    readonly sampleSizes: readonly number[];
}
interface FragmentValidationReport {
    readonly isValid: boolean;
    readonly errors: readonly string[];
    readonly parsedSequenceNumber?: number | undefined;
    readonly parsedBaseMediaDecodeTimeTicks?: bigint | undefined;
    readonly parsedSampleCount?: number | undefined;
    readonly parsedMdatPayloadSizeBytes?: number | undefined;
    readonly parsedTracks?: readonly ParsedTrackFragmentInfo[] | undefined;
}
declare class FragmentValidator {
    /**
     * Performs deep byte-level parsing and validation on a physical media fragment.
     */
    static validate(fragment: PhysicalFragment): FragmentValidationReport;
    private static parseMoofInterior;
}

/**
 * Universal Media Engine (VME) - VOD Runtime Types (V3.1)
 * Immutable strongly-typed contracts for VOD segment delivery, scheduling, caching, buffering, and seek coordination.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type SegmentDeliveryState = 'PENDING' | 'QUEUED' | 'FETCHING' | 'CACHED' | 'DELIVERED' | 'CONSUMED' | 'FAILED' | 'CANCELLED' | 'SKIPPED';
type SegmentDeliveryPriority = 'IMMEDIATE' | 'HIGH' | 'NORMAL' | 'PREFETCH';
interface VodRuntimeSession {
    readonly sessionId: string;
    readonly assetId: MediaAssetId;
    readonly representationId: RepresentationId;
    readonly representationVersion: number;
    readonly currentSequence: number;
    readonly playbackTimeSeconds: number;
    readonly bufferedAheadSeconds: number;
    readonly isDisposed: boolean;
    readonly createdAt: string;
}
interface SegmentDeliveryTask {
    readonly taskId: string;
    readonly segment: MediaSegment$1;
    readonly priority: SegmentDeliveryPriority;
    readonly state: SegmentDeliveryState;
    readonly attemptCount: number;
    readonly error?: string | undefined;
    readonly startTimeMs?: number | undefined;
    readonly completedTimeMs?: number | undefined;
}
interface SegmentDeliveryResult {
    readonly segment: MediaSegment$1;
    readonly data: ArrayBuffer | Uint8Array;
    readonly byteLength: number;
    readonly fromCache: boolean;
    readonly fetchDurationMs: number;
    readonly state: SegmentDeliveryState;
}
interface PrefetchRequest {
    readonly segment: MediaSegment$1;
    readonly priority: SegmentDeliveryPriority;
    readonly targetBufferSeconds: number;
}
interface BufferWindow {
    readonly currentPlayheadSeconds: number;
    readonly bufferedRanges: readonly {
        readonly start: number;
        readonly end: number;
    }[];
    readonly bufferedAheadSeconds: number;
    readonly bufferDecision: BufferDecision;
    readonly isBufferLow: boolean;
    readonly isBufferCritical: boolean;
}
interface SeekRequest {
    readonly seekId: string;
    readonly targetTimeSeconds: number;
    readonly currentPlayheadSeconds: number;
    readonly representationId: RepresentationId;
}
interface SeekResult {
    readonly seekId: string;
    readonly targetTimeSeconds: number;
    readonly targetSegmentSequence?: number | undefined;
    readonly targetSegment?: MediaSegment$1 | undefined;
    readonly status: 'READY' | 'FAILED' | 'CANCELLED';
    readonly latencyMs: number;
    readonly cancelledPrefetchCount: number;
    readonly error?: string | undefined;
}
interface RuntimePolicy {
    readonly maxConcurrentRequests: number;
    readonly targetBufferSeconds: number;
    readonly minBufferSeconds: number;
    readonly maxBufferSeconds: number;
    readonly startupMinBufferSeconds: number;
    readonly criticalThresholdSeconds: number;
    readonly maxPrefetchAheadSeconds: number;
    readonly maxRetries: number;
    readonly cacheMaxBytes: number;
    readonly cacheMaxItems: number;
    readonly integrityCheckLevel: 'STRICT' | 'STANDARD';
}
interface RuntimeTelemetrySnapshot {
    readonly requestedSegments: number;
    readonly successfulSegments: number;
    readonly failedSegments: number;
    readonly cacheHits: number;
    readonly cacheMisses: number;
    readonly bytesDelivered: number;
    readonly totalRequestDurationMs: number;
    readonly averageRequestDurationMs: number;
    readonly retryCount: number;
    readonly cancellationCount: number;
    readonly bufferLowCount: number;
    readonly bufferCriticalCount: number;
    readonly seekCount: number;
    readonly averageSeekLatencyMs: number;
    readonly prefetchCount: number;
    readonly integrityFailures: number;
    readonly currentRepresentationId?: string | undefined;
    readonly estimatedThroughputBps?: number | undefined;
    readonly cacheItemCount: number;
    readonly cacheBytesUsed: number;
    readonly timestamp: number;
}

/**
 * Universal Media Engine (VME) - VOD Runtime Events (V3.1)
 * Strongly-typed event emitter for VOD runtime lifecycle and delivery telemetry.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SegmentRequestedPayload {
    readonly segment: MediaSegment$1;
    readonly priority: string;
    readonly timestamp: number;
}
interface SegmentCachedPayload {
    readonly segment: MediaSegment$1;
    readonly byteLength: number;
    readonly timestamp: number;
}
interface SegmentFetchStartedPayload {
    readonly segment: MediaSegment$1;
    readonly taskId: string;
    readonly timestamp: number;
}
interface SegmentDeliveredPayload {
    readonly result: SegmentDeliveryResult;
    readonly timestamp: number;
}
interface SegmentFailedPayload {
    readonly segment: MediaSegment$1;
    readonly error: string;
    readonly attemptCount: number;
    readonly timestamp: number;
}
interface SegmentCancelledPayload {
    readonly segment: MediaSegment$1;
    readonly reason: string;
    readonly timestamp: number;
}
interface PrefetchStartedPayload {
    readonly segment: MediaSegment$1;
    readonly targetBufferSeconds: number;
    readonly timestamp: number;
}
interface PrefetchCompletedPayload {
    readonly segment: MediaSegment$1;
    readonly fromCache: boolean;
    readonly timestamp: number;
}
interface BufferLowPayload {
    readonly bufferedAheadSeconds: number;
    readonly minBufferSeconds: number;
    readonly timestamp: number;
}
interface BufferCriticalPayload {
    readonly bufferedAheadSeconds: number;
    readonly criticalThresholdSeconds: number;
    readonly timestamp: number;
}
interface SeekStartedPayload {
    readonly seekId: string;
    readonly targetTimeSeconds: number;
    readonly timestamp: number;
}
interface SeekReadyPayload {
    readonly result: SeekResult;
    readonly timestamp: number;
}
interface SeekFailedPayload {
    readonly seekId: string;
    readonly error: string;
    readonly timestamp: number;
}
interface RuntimeErrorPayload {
    readonly error: string;
    readonly category: string;
    readonly timestamp: number;
}
interface RuntimeDisposedPayload {
    readonly timestamp: number;
}
interface VodRuntimeEventMap {
    segmentrequested: SegmentRequestedPayload;
    segmentcached: SegmentCachedPayload;
    segmentfetchstarted: SegmentFetchStartedPayload;
    segmentdelivered: SegmentDeliveredPayload;
    segmentfailed: SegmentFailedPayload;
    segmentcancelled: SegmentCancelledPayload;
    prefetchstarted: PrefetchStartedPayload;
    prefetchcompleted: PrefetchCompletedPayload;
    bufferlow: BufferLowPayload;
    buffercritical: BufferCriticalPayload;
    seekstarted: SeekStartedPayload;
    seekready: SeekReadyPayload;
    seekfailed: SeekFailedPayload;
    runtimeerror: RuntimeErrorPayload;
    disposed: RuntimeDisposedPayload;
}
type VodRuntimeEventType = keyof VodRuntimeEventMap;
type VodRuntimeEventListener<T extends VodRuntimeEventType> = (payload: VodRuntimeEventMap[T]) => void;
interface VodRuntimeEventSubscription {
    unsubscribe(): void;
}
declare class VodRuntimeEventEmitter {
    private readonly _listeners;
    private _isDisposed;
    on<T extends VodRuntimeEventType>(type: T, listener: VodRuntimeEventListener<T>): VodRuntimeEventSubscription;
    emit<T extends VodRuntimeEventType>(type: T, payload: VodRuntimeEventMap[T]): void;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - VOD Runtime Telemetry (V3.1)
 * Bounded telemetry collector for segment requests, latencies, cache metrics, and error accounting.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class VodRuntimeTelemetry {
    private _requestedSegments;
    private _successfulSegments;
    private _failedSegments;
    private _cacheHits;
    private _cacheMisses;
    private _bytesDelivered;
    private _totalRequestDurationMs;
    private _retryCount;
    private _cancellationCount;
    private _bufferLowCount;
    private _bufferCriticalCount;
    private _seekCount;
    private _totalSeekLatencyMs;
    private _prefetchCount;
    private _integrityFailures;
    private _currentRepresentationId?;
    private _estimatedThroughputBps?;
    private _cacheItemCount;
    private _cacheBytesUsed;
    recordSegmentRequest(): void;
    recordSegmentSuccess(byteLength: number, durationMs: number, fromCache: boolean): void;
    recordSegmentFailure(): void;
    recordRetry(): void;
    recordCancellation(): void;
    recordBufferLow(): void;
    recordBufferCritical(): void;
    recordSeek(latencyMs: number): void;
    recordPrefetch(): void;
    recordIntegrityFailure(): void;
    setCurrentRepresentationId(representationId: string): void;
    setEstimatedThroughputBps(bps: number | undefined): void;
    updateCacheState(itemCount: number, bytesUsed: number): void;
    getSnapshot(): RuntimeTelemetrySnapshot;
    reset(): void;
}

/**
 * Universal Media Engine (VME) - Playback Buffer Coordinator (V3.1)
 * Coordinates playback buffer evaluation using V2.2 BufferPolicy without DOM dependencies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface EvaluateBufferOptions {
    readonly currentPlayheadSeconds: number;
    readonly bufferedRanges?: readonly {
        readonly start: number;
        readonly end: number;
    }[] | undefined;
    readonly bufferedAheadSeconds?: number | undefined;
    readonly playbackState?: PlaybackState | undefined;
    readonly isStartup?: boolean | undefined;
    readonly stallCount?: number | undefined;
    readonly isOnline?: boolean | undefined;
    readonly estimatedThroughputBps?: number | undefined;
}
declare class PlaybackBufferCoordinator {
    private readonly _bufferPolicy;
    private readonly _events?;
    private readonly _telemetry?;
    constructor(policy: RuntimePolicy, events?: VodRuntimeEventEmitter | undefined, telemetry?: VodRuntimeTelemetry | undefined);
    get bufferPolicy(): BufferPolicy;
    evaluate(options: EvaluateBufferOptions): BufferWindow;
    private calculateBufferedAhead;
}

/**
 * Universal Media Engine (VME) - Segment Delivery Runtime (V3.1)
 * Central VOD runtime coordinating delivery, caching, scheduling, buffer policy, seeking, and telemetry.
 * Composes existing V2.2 DeliveryController and V2.8 SegmentIndex without duplicating algorithms.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface CreateSegmentDeliveryRuntimeOptions {
    readonly representation: MediaRepresentation;
    readonly segmentIndex: SegmentIndex;
    readonly sourceAdapter?: DeliverySourceAdapter | undefined;
    readonly cachePort?: SegmentCachePort | undefined;
    readonly policy?: Partial<RuntimePolicy> | undefined;
    readonly deliveryControllerOptions?: DeliveryControllerOptions | undefined;
}
declare class SegmentDeliveryRuntime {
    private readonly _sessionId;
    private readonly _representation;
    private readonly _segmentIndex;
    private readonly _policy;
    private readonly _events;
    private readonly _telemetry;
    private readonly _deliveryController;
    private readonly _cacheManager;
    private readonly _scheduler;
    private readonly _bufferCoordinator;
    private readonly _seekCoordinator;
    private readonly _prefetcher;
    private _currentPlayheadSeconds;
    private _lastDeliveredSequence;
    private _isDisposed;
    private readonly _createdAt;
    private readonly _sourceAdapter?;
    constructor(options: CreateSegmentDeliveryRuntimeOptions);
    static create(options: CreateSegmentDeliveryRuntimeOptions): SegmentDeliveryRuntime;
    get sessionId(): string;
    get representation(): MediaRepresentation;
    get segmentIndex(): SegmentIndex;
    get sourceAdapter(): DeliverySourceAdapter | undefined;
    get policy(): RuntimePolicy;
    get isDisposed(): boolean;
    on<T extends VodRuntimeEventType>(type: T, listener: VodRuntimeEventListener<T>): VodRuntimeEventSubscription;
    getSession(): VodRuntimeSession;
    getInitializationSegment(): InitializationSegment | undefined;
    /**
     * Delivers a specific MediaSegment via caching, scheduling, range fetching, and integrity validation.
     */
    requestSegment(segment: MediaSegment$1, priority?: SegmentDeliveryPriority): Promise<SegmentDeliveryResult>;
    requestSegmentBySequence(sequenceNumber: number, priority?: SegmentDeliveryPriority): Promise<SegmentDeliveryResult>;
    requestSegmentAtTime(timeSeconds: number, priority?: SegmentDeliveryPriority): Promise<SegmentDeliveryResult>;
    /**
     * Executes a safe seek to targetTimeSeconds, invalidating obsolete prefetch tasks and prioritizing target.
     */
    seek(targetTimeSeconds: number): Promise<SeekResult>;
    /**
     * Evaluates current buffer state using V2.2 BufferPolicy.
     */
    evaluateBuffer(options: EvaluateBufferOptions): BufferWindow;
    /**
     * Triggers forward prefetch based on current buffer window.
     */
    triggerPrefetch(bufferWindow: BufferWindow): Promise<readonly MediaSegment$1[]>;
    getTelemetry(): RuntimeTelemetrySnapshot;
    private throwIfDisposed;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - VOD Runtime Policy (V3.1)
 * Validates and encapsulates runtime configuration parameters.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface CreateRuntimePolicyOptions {
    readonly maxConcurrentRequests?: number | undefined;
    readonly targetBufferSeconds?: number | undefined;
    readonly minBufferSeconds?: number | undefined;
    readonly maxBufferSeconds?: number | undefined;
    readonly startupMinBufferSeconds?: number | undefined;
    readonly criticalThresholdSeconds?: number | undefined;
    readonly maxPrefetchAheadSeconds?: number | undefined;
    readonly maxRetries?: number | undefined;
    readonly cacheMaxBytes?: number | undefined;
    readonly cacheMaxItems?: number | undefined;
    readonly integrityCheckLevel?: 'STRICT' | 'STANDARD' | undefined;
}
declare class VodRuntimePolicy {
    static create(options?: CreateRuntimePolicyOptions): RuntimePolicy;
}

/**
 * Universal Media Engine (VME) - Segment Scheduler (V3.1)
 * Deterministic priority queue scheduler with bounded concurrency and duplicate suppression.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ScheduleSegmentOptions {
    readonly segment: MediaSegment$1;
    readonly priority: SegmentDeliveryPriority;
    readonly fetchFn: (signal?: AbortSignal) => Promise<SegmentDeliveryResult>;
}
declare class SegmentScheduler {
    private readonly _policy;
    private readonly _events?;
    private readonly _telemetry?;
    private readonly _queue;
    private readonly _inFlight;
    private readonly _pendingPromises;
    private _activeConcurrency;
    private _taskCounter;
    private _isDisposed;
    constructor(policy: RuntimePolicy, events?: VodRuntimeEventEmitter | undefined, telemetry?: VodRuntimeTelemetry | undefined);
    get activeConcurrency(): number;
    get queueLength(): number;
    get inFlightCount(): number;
    /**
     * Schedules a segment fetch with deterministic priority and concurrency bounds.
     * If a fetch for this exact canonical segment is already in-flight or queued,
     * returns the existing promise to suppress duplicate network requests.
     */
    schedule(options: ScheduleSegmentOptions): Promise<SegmentDeliveryResult>;
    /**
     * Cancels all queued and active prefetch tasks (e.g. after a seek).
     * Returns the count of cancelled tasks.
     */
    cancelPrefetchTasks(): number;
    private enqueueTask;
    private drainQueue;
    private executeTask;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Segment Cache Manager (V3.1)
 * High-level cache manager wrapping V2.8 SegmentCachePort with telemetry and event integration.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface SegmentCacheManagerOptions {
    readonly cachePort?: SegmentCachePort | undefined;
    readonly policy?: RuntimePolicy | undefined;
    readonly events?: VodRuntimeEventEmitter | undefined;
    readonly telemetry?: VodRuntimeTelemetry | undefined;
}
declare class SegmentCacheManager {
    private readonly _cachePort;
    private readonly _events?;
    private readonly _telemetry?;
    private _isDisposed;
    constructor(options?: SegmentCacheManagerOptions);
    get isDisposed(): boolean;
    has(segment: MediaSegment$1): Promise<boolean>;
    get(segment: MediaSegment$1): Promise<ArrayBuffer | Uint8Array | undefined>;
    put(segment: MediaSegment$1, data: ArrayBuffer | Uint8Array, byteLength?: number): Promise<void>;
    remove(segment: MediaSegment$1): Promise<boolean>;
    clear(): Promise<void>;
    size(): Promise<number>;
    byteSize(): Promise<number>;
    private updateTelemetryStats;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Segment Integrity Checker (V3.1)
 * Coordinates request and delivery integrity checks before caching or delivering segments.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface CheckSegmentRequestOptions {
    readonly segment: MediaSegment$1;
    readonly activeRepresentation: MediaRepresentation;
    readonly expectedAssetId?: string | undefined;
    readonly expectedVersion?: number | undefined;
}
interface CheckDeliveredDataOptions {
    readonly segment: MediaSegment$1;
    readonly data: ArrayBuffer | Uint8Array;
    readonly byteLength?: number | undefined;
    readonly strictChecksum?: boolean | undefined;
}
declare class SegmentIntegrityChecker {
    static checkRequest(options: CheckSegmentRequestOptions): void;
    static checkDeliveredData(options: CheckDeliveredDataOptions): void;
}

/**
 * Universal Media Engine (VME) - Seek Coordinator (V3.1)
 * Coordinates safe VOD seek operations, prefetch invalidation, and target segment prioritization.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ExecuteSeekOptions {
    readonly request: SeekRequest;
    readonly segmentIndex: SegmentIndex;
    readonly scheduler: SegmentScheduler;
    readonly deliverSegmentFn: (segment: MediaSegment$1, priority: 'IMMEDIATE') => Promise<SegmentDeliveryResult>;
}
declare class SeekCoordinator {
    private readonly _events?;
    private readonly _telemetry?;
    private _activeSeekId?;
    constructor(events?: VodRuntimeEventEmitter | undefined, telemetry?: VodRuntimeTelemetry | undefined);
    get activeSeekId(): string | undefined;
    /**
     * Executes a deterministic VOD seek operation.
     */
    executeSeek(options: ExecuteSeekOptions): Promise<SeekResult>;
}

/**
 * Universal Media Engine (VME) - Segment Prefetcher (V3.1)
 * Bounded forward prefetch planner coordinating with SegmentIndex, BufferPolicy, and Scheduler.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PlanPrefetchOptions {
    readonly segmentIndex: SegmentIndex;
    readonly bufferWindow: BufferWindow;
    readonly isCachedFn: (segment: MediaSegment$1) => Promise<boolean> | boolean;
}
declare class SegmentPrefetcher {
    private readonly _policy;
    private readonly _events?;
    private readonly _telemetry?;
    constructor(policy: RuntimePolicy, events?: VodRuntimeEventEmitter | undefined, telemetry?: VodRuntimeTelemetry | undefined);
    /**
     * Plans forward segments to prefetch starting from current buffer forward horizon.
     * Returns empty array if buffer is already at or above targetBufferSeconds.
     */
    planPrefetch(options: PlanPrefetchOptions): Promise<readonly MediaSegment$1[]>;
}

/**
 * Universal Media Engine (VME) - Segment Request Validator (V3.1)
 * Validates that segment requests belong to the active certified representation and adhere to timeline bounds.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ValidateSegmentRequestOptions {
    readonly segment: MediaSegment$1;
    readonly activeRepresentation: MediaRepresentation;
    readonly expectedAssetId?: string | undefined;
    readonly expectedVersion?: number | undefined;
}
declare class SegmentRequestValidator {
    static validate(options: ValidateSegmentRequestOptions): void;
}

/**
 * Universal Media Engine (VME) - Delivery Integrity Validator (V3.1)
 * Validates delivered physical segment payload against metadata, expected byte ranges, and bounds.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface ValidateDeliveryIntegrityOptions {
    readonly segment: MediaSegment$1;
    readonly data: ArrayBuffer | Uint8Array;
    readonly byteLength?: number | undefined;
    readonly strictChecksum?: boolean | undefined;
}
declare class DeliveryIntegrityValidator {
    static validate(options: ValidateDeliveryIntegrityOptions): void;
    private static computeFnv1a32;
}

/**
 * Universal Media Engine (VME) - Adaptive VOD Policy (V3.2)
 * Orchestration-only configuration for adaptive VOD session management.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 *
 * CRITICAL ARCHITECTURAL BOUNDARY:
 * This policy governs orchestration parameters ONLY (buffer thresholds, timers, concurrency).
 * It contains strictly ZERO ABR heuristics, candidate scoring, bitrate margins, switch cooldowns,
 * or hysteresis formulas (which remain the sole authority of V2.6 and V2.7).
 */
interface AdaptiveVodPolicy {
    readonly startupMinBufferSeconds: number;
    readonly targetBufferSeconds: number;
    readonly minBufferSeconds: number;
    readonly maxBufferSeconds: number;
    readonly criticalBufferSeconds: number;
    readonly evaluationIntervalMs: number;
    readonly minEvaluationIntervalMs: number;
    readonly maxConcurrentRequests: number;
    readonly maxRetries: number;
}
declare const DEFAULT_ADAPTIVE_VOD_POLICY: AdaptiveVodPolicy;
declare class AdaptiveVodPolicyValidator {
    /**
     * Validates orchestration policy bounds.
     * Throws Error on invalid parameters with descriptive message.
     */
    static validate(policy: AdaptiveVodPolicy): void;
    /**
     * Merges user overrides with default policy, validates all bounds, and returns a frozen policy.
     */
    static create(overrides?: Partial<AdaptiveVodPolicy> | undefined): AdaptiveVodPolicy;
}

/**
 * Universal Media Engine (VME) - Adaptive VOD Types & Domain Contracts (V3.2)
 * Pure platform-agnostic TypeScript contracts with zero DOM/Browser dependencies.
 * Defines the 15-state integration model, generation safety tokens, session input,
 * operation contexts, and playback port.
 */

type AdaptiveVodState = 'IDLE' | 'INITIALIZING' | 'SELECTING_INITIAL' | 'LOADING_INIT' | 'BUFFERING_STARTUP' | 'READY' | 'PLAYING' | 'PAUSED' | 'EVALUATING_SELECTION' | 'SWITCHING' | 'SEEKING' | 'REBUFFERING' | 'COMPLETED' | 'FAILED' | 'DISPOSED';
declare const ADAPTIVE_VOD_STATES: readonly AdaptiveVodState[];
interface AdaptiveVodStateTransition {
    readonly from: AdaptiveVodState;
    readonly to: AdaptiveVodState;
    readonly trigger: string;
    readonly timestamp: number;
    readonly generation: number;
}
type GenerationOperationType = 'STARTUP' | 'SELECTION' | 'SWITCH' | 'SEEK' | 'REBUFFER';
declare const GENERATION_OPERATION_TYPES: readonly GenerationOperationType[];
/**
 * Monotonically increasing generation token protecting asynchronous workflows.
 *
 * CRITICAL ARCHITECTURAL INVARIANT:
 * `capturedGeneration === currentGeneration`
 * An asynchronous operation callback is ONLY allowed to mutate session state if its
 * captured generation token matches the active session generation at resolution time.
 * If the generation has changed (e.g. due to user seek, cancellation, or disposal),
 * the callback result MUST be discarded immediately with zero state mutation.
 */
interface GenerationToken {
    readonly epoch: number;
    readonly operationType: GenerationOperationType;
    readonly initiatedAt: number;
    readonly description?: string | undefined;
}
/**
 * Framework-independent playback port bridging the platform-neutral V3.2 core
 * to concrete player implementations (HTMLMediaElement / MSE / Test Stubs).
 * Contains strictly zero DOM / browser dependencies.
 */
interface AdaptivePlaybackPort {
    loadSource(initPayload: Uint8Array, mimeType: string): Promise<void>;
    appendSegment(mediaPayload: Uint8Array, sequenceNumber: number): Promise<void>;
    play(): Promise<void>;
    pause(): Promise<void>;
    seek(timeSeconds: number): Promise<void>;
    getSnapshot?(): unknown;
    getCapabilities?(): unknown;
    getCurrentTime(): number;
    getBufferedAhead(): number;
    isPaused(): boolean;
    isEnded(): boolean;
    supportsSeamlessSwitching(): boolean;
    setEventListener(listener: (event: string, data?: unknown) => void): void;
    dispose(): Promise<void>;
}
/**
 * Pre-validated domain input for initializing an Adaptive VOD playback session.
 * Consumes existing certified domain objects without raw HLS/DASH manifest parsing.
 */
interface AdaptiveVodSessionInput {
    readonly assetId: MediaAssetId;
    readonly catalog: RepresentationCatalog;
    readonly segmentIndices: ReadonlyMap<RepresentationId, SegmentIndex>;
    readonly sourceAdapter?: DeliverySourceAdapter | undefined;
    readonly playbackAdapter?: AdaptivePlaybackPort | undefined;
    readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
}
interface StartupContext {
    readonly sessionId: string;
    readonly generation: GenerationToken;
    readonly assetId: MediaAssetId;
    readonly catalog: RepresentationCatalog;
    readonly initialEvidence?: ThroughputSignal | undefined;
}
type SelectionTriggerType = 'PERIODIC_TIMER' | 'BUFFER_THRESHOLD' | 'NETWORK_CHANGE' | 'REBUFFER_RECOVERY';
interface RepresentationSelectionContext {
    readonly sessionId: string;
    readonly generation: GenerationToken;
    readonly currentRepresentation: MediaRepresentation;
    readonly playheadSeconds: number;
    readonly bufferState: BufferSignal;
    readonly networkEvidence: ThroughputSignal;
    readonly qosEvidence?: QoSSignal | undefined;
    readonly trigger: SelectionTriggerType;
}
interface SwitchOperationContext {
    readonly sessionId: string;
    readonly generation: GenerationToken;
    readonly currentRepresentation: MediaRepresentation;
    readonly targetRepresentation: MediaRepresentation;
    readonly decision: RepresentationSelectionDecision;
    readonly switchRequest: RepresentationSwitchRequest;
    readonly switchMode: SwitchMode;
}
interface SeekOperationContext {
    readonly sessionId: string;
    readonly generation: GenerationToken;
    readonly targetTimeSeconds: number;
    readonly currentRepresentation: MediaRepresentation;
    readonly previousState: AdaptiveVodState;
}
interface RebufferOperationContext {
    readonly sessionId: string;
    readonly generation: GenerationToken;
    readonly playheadSeconds: number;
    readonly bufferState: BufferSignal;
    readonly currentRepresentation: MediaRepresentation;
    readonly recoveryReason: string;
}
interface AdaptiveVodSessionDescriptor {
    readonly sessionId: string;
    readonly assetId: MediaAssetId;
    readonly createdAt: string;
    readonly state: AdaptiveVodState;
    readonly generation: number;
    readonly currentRepresentation: MediaRepresentation | null;
    readonly policy: AdaptiveVodPolicy;
}
interface AdaptiveVodTelemetrySnapshot {
    readonly sessionId: string;
    readonly assetId: MediaAssetId;
    readonly createdAt: string;
    readonly state: AdaptiveVodState;
    readonly generation: number;
    readonly currentPlayheadSeconds: number;
    readonly initialRepresentationId?: RepresentationId | undefined;
    readonly currentRepresentationId?: RepresentationId | undefined;
    readonly startupDurationMs?: number | undefined;
    readonly switchCount: number;
    readonly successfulSwitches: number;
    readonly failedSwitches: number;
    readonly rejectedSwitches: number;
    readonly totalSegmentsDelivered: number;
    readonly totalBytesDelivered: number;
    readonly totalCacheHits: number;
    readonly totalCacheMisses: number;
    readonly averageSegmentLatencyMs: number;
    readonly integrityFailures: number;
    readonly totalPlayDurationSeconds: number;
    readonly totalRebufferDurationSeconds: number;
    readonly rebufferCount: number;
    readonly stallCount: number;
    readonly evaluationCount: number;
    readonly upswitchCount: number;
    readonly downswitchCount: number;
    readonly lastDecisionReason?: string | undefined;
    readonly latestThroughputBps: number;
    readonly latestQoSScore?: number | undefined;
    readonly latestQoSClassification?: string | undefined;
    readonly totalErrors: number;
    readonly initializationErrors?: number | undefined;
    readonly deliveryErrors?: number | undefined;
    readonly switchErrors?: number | undefined;
    readonly seekErrors?: number | undefined;
    readonly rebufferErrors?: number | undefined;
}

/**
 * Universal Media Engine (VME) - Adaptive VOD Errors (V3.2)
 * Strongly typed error model for adaptive VOD session and orchestration failures.
 * Pure platform-agnostic TypeScript extending VmeError with zero DOM/Browser dependencies.
 */

type AdaptiveVodErrorCode = 'INITIALIZATION_FAILED' | 'NO_CERTIFIED_REPRESENTATIONS' | 'WAITING_FOR_EVIDENCE' | 'NO_SAFE_REPRESENTATION' | 'INIT_SEGMENT_DELIVERY_FAILED' | 'STARTUP_BUFFER_FAILED' | 'SWITCH_EXECUTION_FAILED' | 'SEEK_EXECUTION_FAILED' | 'UNRECOVERABLE_REBUFFER' | 'RUNTIME_DISPOSED' | 'INVALID_STATE_TRANSITION';
declare const ADAPTIVE_VOD_ERROR_CODES: readonly AdaptiveVodErrorCode[];
interface AdaptiveVodErrorOptions {
    readonly code: AdaptiveVodErrorCode;
    readonly message: string;
    readonly sessionId?: string | undefined;
    readonly generation?: number | undefined;
    readonly category?: VmeErrorCategory | undefined;
    readonly isRetryable?: boolean | undefined;
    readonly hasFallback?: boolean | undefined;
    readonly cause?: string | undefined;
    readonly context?: Readonly<Record<string, unknown>> | undefined;
}
declare class AdaptiveVodError extends VmeError {
    readonly code: AdaptiveVodErrorCode;
    readonly sessionId?: string | undefined;
    readonly generation?: number | undefined;
    constructor(options: AdaptiveVodErrorOptions);
}

/**
 * Universal Media Engine (VME) - Adaptive VOD Events (V3.2)
 * Strongly typed event contracts for the adaptive VOD playback integration runtime.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type AdaptiveVodEventType = 'sessioninitialized' | 'initialrepresentationselected' | 'initsegmentloaded' | 'startupbuffering' | 'ready' | 'playing' | 'paused' | 'bufferlow' | 'buffercritical' | 'rebufferstarted' | 'rebufferended' | 'selectionevaluated' | 'switchrequested' | 'switchcompleted' | 'switchfailed' | 'seekstarted' | 'seekcompleted' | 'qosupdated' | 'completed' | 'failed' | 'cancelled' | 'disposed';
declare const ADAPTIVE_VOD_EVENT_TYPES: readonly AdaptiveVodEventType[];
interface SessionInitializedEvent {
    readonly sessionId: string;
    readonly assetId: MediaAssetId;
    readonly generation: number;
    readonly timestamp: number;
}
interface InitialRepresentationSelectedEvent {
    readonly sessionId: string;
    readonly representation: MediaRepresentation;
    readonly decision: RepresentationSelectionDecision;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface InitSegmentLoadedEvent {
    readonly sessionId: string;
    readonly representationId: RepresentationId;
    readonly byteLength: number;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface StartupBufferingEvent {
    readonly sessionId: string;
    readonly bufferedAheadSeconds: number;
    readonly targetBufferSeconds: number;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface ReadyEvent {
    readonly sessionId: string;
    readonly activeRepresentation: MediaRepresentation;
    readonly bufferedAheadSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface PlayingEvent {
    readonly sessionId: string;
    readonly playheadSeconds: number;
    readonly activeRepresentationId: RepresentationId;
    readonly generation: number;
    readonly timestamp: number;
}
interface PausedEvent {
    readonly sessionId: string;
    readonly playheadSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface BufferLowEvent {
    readonly sessionId: string;
    readonly bufferedAheadSeconds: number;
    readonly minBufferSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface BufferCriticalEvent {
    readonly sessionId: string;
    readonly bufferedAheadSeconds: number;
    readonly criticalThresholdSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface RebufferStartedEvent {
    readonly sessionId: string;
    readonly playheadSeconds: number;
    readonly bufferedAheadSeconds: number;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface RebufferEndedEvent {
    readonly sessionId: string;
    readonly playheadSeconds: number;
    readonly rebufferDurationMs: number;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface SelectionEvaluatedEvent {
    readonly sessionId: string;
    readonly decision: RepresentationSelectionDecision;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface SwitchRequestedEvent {
    readonly sessionId: string;
    readonly request: RepresentationSwitchRequest;
    readonly targetRepresentation: MediaRepresentation;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface SwitchCompletedEvent {
    readonly sessionId: string;
    readonly result: SwitchVerificationResult;
    readonly newRepresentation: MediaRepresentation;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface SwitchFailedEvent {
    readonly sessionId: string;
    readonly request: RepresentationSwitchRequest;
    readonly reason: string;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface SeekStartedEvent {
    readonly sessionId: string;
    readonly targetTimeSeconds: number;
    readonly previousTimeSeconds: number;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface SeekCompletedEvent {
    readonly sessionId: string;
    readonly targetTimeSeconds: number;
    readonly durationMs: number;
    readonly generation: GenerationToken;
    readonly timestamp: number;
}
interface QoSUpdatedEvent {
    readonly sessionId: string;
    readonly snapshot: QoSSnapshot;
    readonly timestamp: number;
}
interface CompletedEvent {
    readonly sessionId: string;
    readonly totalPlayDurationSeconds: number;
    readonly timestamp: number;
}
interface FailedEvent {
    readonly sessionId: string;
    readonly error: AdaptiveVodError;
    readonly stateBeforeFailure: AdaptiveVodState;
    readonly generation: number;
    readonly timestamp: number;
}
interface CancelledEvent {
    readonly sessionId: string;
    readonly reason: string;
    readonly generation: number;
    readonly timestamp: number;
}
interface DisposedEvent {
    readonly sessionId: string;
    readonly timestamp: number;
}
interface AdaptiveVodEventMap {
    sessioninitialized: SessionInitializedEvent;
    initialrepresentationselected: InitialRepresentationSelectedEvent;
    initsegmentloaded: InitSegmentLoadedEvent;
    startupbuffering: StartupBufferingEvent;
    ready: ReadyEvent;
    playing: PlayingEvent;
    paused: PausedEvent;
    bufferlow: BufferLowEvent;
    buffercritical: BufferCriticalEvent;
    rebufferstarted: RebufferStartedEvent;
    rebufferended: RebufferEndedEvent;
    selectionevaluated: SelectionEvaluatedEvent;
    switchrequested: SwitchRequestedEvent;
    switchcompleted: SwitchCompletedEvent;
    switchfailed: SwitchFailedEvent;
    seekstarted: SeekStartedEvent;
    seekcompleted: SeekCompletedEvent;
    qosupdated: QoSUpdatedEvent;
    completed: CompletedEvent;
    failed: FailedEvent;
    cancelled: CancelledEvent;
    disposed: DisposedEvent;
}
type AdaptiveVodEventListener<T extends AdaptiveVodEventType> = (payload: AdaptiveVodEventMap[T]) => void | Promise<void>;
interface AdaptiveVodEventSubscription {
    unsubscribe(): void;
}
declare class AdaptiveVodEventEmitter {
    private readonly _listeners;
    on<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): AdaptiveVodEventSubscription;
    once<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): AdaptiveVodEventSubscription;
    off<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): void;
    emit<T extends AdaptiveVodEventType>(type: T, payload: AdaptiveVodEventMap[T]): void;
    removeAllListeners(): void;
}

/**
 * Universal Media Engine (VME) - Adaptive VOD State Machine & Generation Safety (V3.2 Stage 2)
 * Deterministic 15-state lifecycle state machine and monotonically increasing generation safety.
 * Pure platform-agnostic TypeScript with zero DOM/Browser/Media dependencies.
 */

interface AdaptiveVodTransitionRecord {
    readonly from: AdaptiveVodState;
    readonly to: AdaptiveVodState;
    readonly reason: string;
    readonly generation: number;
    readonly timestamp: number;
}
type StateTransitionRecord = AdaptiveVodTransitionRecord;
interface AdaptiveVodTransitionResult {
    readonly previousState: AdaptiveVodState;
    readonly currentState: AdaptiveVodState;
    readonly changed: boolean;
    readonly reason: string;
    readonly generation: number;
    readonly transitionedAt: number;
}
type StateTransitionResult = AdaptiveVodTransitionResult;
interface AdaptiveVodStateMachineOptions {
    readonly initialGeneration?: number | undefined;
    readonly maxHistorySize?: number | undefined;
    readonly sessionId?: string | undefined;
}
declare class AdaptiveVodStateMachine {
    private _currentState;
    private _generation;
    private readonly _sessionId;
    private readonly _maxHistorySize;
    private readonly _history;
    constructor(options?: AdaptiveVodStateMachineOptions);
    get state(): AdaptiveVodState;
    get generation(): number;
    get sessionId(): string;
    get isDisposed(): boolean;
    /**
     * Checks whether a transition to `nextState` is allowed from current state.
     */
    canTransition(nextState: AdaptiveVodState): boolean;
    /**
     * Transitions the state machine to `nextState` if permitted.
     * Throws AdaptiveVodError with INVALID_STATE_TRANSITION on illegal transition.
     */
    transition(nextState: AdaptiveVodState, reason: string): StateTransitionResult;
    /**
     * Begins a new asynchronous operation by incrementing the monotonic generation counter
     * and issuing an immutable GenerationToken.
     * Throws AdaptiveVodError with RUNTIME_DISPOSED if state machine is DISPOSED.
     */
    beginOperation(operationType: GenerationOperationType, description?: string): GenerationToken;
    /**
     * Checks whether the provided token matches the active session generation epoch.
     * Stale tokens (epoch !== current generation) or checks on disposed machines return false.
     */
    isCurrentGeneration(token: GenerationToken | null | undefined): boolean;
    /**
     * Explicitly increments generation to invalidate all previously captured operation tokens.
     * Returns an invalidation token.
     */
    invalidateGeneration(description?: string): GenerationToken;
    /**
     * Returns a bounded immutable history of state transitions.
     */
    getTransitionHistory(): readonly StateTransitionRecord[];
}

/**
 * Universal Media Engine (VME) - Adaptive Playback Port & Capabilities (V3.2 Stage 3)
 * Framework-independent boundary between platform-neutral V3.2 orchestration
 * and concrete playback platforms (HTMLMediaElement, MSE, WebCodecs, Mobile, Test Stubs).
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface PlaybackCapabilities {
    readonly canPlay: boolean;
    readonly canSeek: boolean;
    readonly canPause: boolean;
    readonly canResume: boolean;
    readonly canSwitchRepresentation: boolean;
    readonly supportsMse: boolean;
    readonly supportsWebCodecs: boolean;
    readonly supportsSeamlessSwitch: boolean;
}
declare const DEFAULT_PLAYBACK_CAPABILITIES: PlaybackCapabilities;
interface PlaybackBufferedRange {
    readonly startSeconds: number;
    readonly endSeconds: number;
}
declare function validatePlaybackBufferedRange(range: PlaybackBufferedRange): void;
interface PlaybackStateSnapshot {
    readonly currentTimeSeconds: number;
    readonly durationSeconds: number;
    readonly paused: boolean;
    readonly ended: boolean;
    readonly bufferedRanges: readonly PlaybackBufferedRange[];
    readonly playbackRate: number;
    readonly currentRepresentationId?: RepresentationId | undefined;
    readonly timestamp: number;
}

/**
 * Universal Media Engine (VME) - Adaptive VOD Session Telemetry (V3.2 Stage 3)
 * Bounded, immutable telemetry collector recording orchestration and session metrics.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type TelemetryErrorCategory = 'INITIALIZATION' | 'DELIVERY' | 'SWITCH' | 'SEEK' | 'REBUFFER' | 'RUNTIME';
interface SessionStartedTelemetryEvent {
    readonly type: 'SESSION_STARTED';
    readonly sessionId: string;
    readonly assetId: MediaAssetId;
    readonly timestamp: number;
}
interface StateChangedTelemetryEvent {
    readonly type: 'STATE_CHANGED';
    readonly from: AdaptiveVodState;
    readonly to: AdaptiveVodState;
    readonly generation: number;
    readonly reason: string;
    readonly timestamp: number;
}
interface StartupStartedTelemetryEvent {
    readonly type: 'STARTUP_STARTED';
    readonly generation: number;
    readonly timestamp: number;
}
interface StartupCompletedTelemetryEvent {
    readonly type: 'STARTUP_COMPLETED';
    readonly durationMs: number;
    readonly representationId: RepresentationId;
    readonly generation: number;
    readonly timestamp: number;
}
interface StartupFailedTelemetryEvent {
    readonly type: 'STARTUP_FAILED';
    readonly error: string;
    readonly generation: number;
    readonly timestamp: number;
}
interface SelectionEvaluatedTelemetryEvent {
    readonly type: 'SELECTION_EVALUATED';
    readonly decisionReason: string;
    readonly targetRepresentationId?: RepresentationId | undefined;
    readonly generation: number;
    readonly timestamp: number;
}
interface SwitchRequestedTelemetryEvent {
    readonly type: 'SWITCH_REQUESTED';
    readonly fromRepresentationId: RepresentationId;
    readonly toRepresentationId: RepresentationId;
    readonly generation: number;
    readonly timestamp: number;
}
interface SwitchCompletedTelemetryEvent {
    readonly type: 'SWITCH_COMPLETED';
    readonly newRepresentationId: RepresentationId;
    readonly isUpswitch: boolean;
    readonly generation: number;
    readonly timestamp: number;
}
interface SwitchFailedTelemetryEvent {
    readonly type: 'SWITCH_FAILED';
    readonly reason: string;
    readonly generation: number;
    readonly timestamp: number;
}
interface SwitchDeferredTelemetryEvent {
    readonly type: 'SWITCH_DEFERRED';
    readonly reason: string;
    readonly generation: number;
    readonly timestamp: number;
}
interface SeekStartedTelemetryEvent {
    readonly type: 'SEEK_STARTED';
    readonly targetTimeSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface SeekCompletedTelemetryEvent {
    readonly type: 'SEEK_COMPLETED';
    readonly durationMs: number;
    readonly targetTimeSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface SeekFailedTelemetryEvent {
    readonly type: 'SEEK_FAILED';
    readonly reason: string;
    readonly generation: number;
    readonly timestamp: number;
}
interface RebufferStartedTelemetryEvent {
    readonly type: 'REBUFFER_STARTED';
    readonly playheadSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface RebufferEndedTelemetryEvent {
    readonly type: 'REBUFFER_ENDED';
    readonly durationMs: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface PlayStartedTelemetryEvent {
    readonly type: 'PLAY_STARTED';
    readonly playheadSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface PausedTelemetryEvent {
    readonly type: 'PAUSED';
    readonly playheadSeconds: number;
    readonly generation: number;
    readonly timestamp: number;
}
interface CompletedTelemetryEvent {
    readonly type: 'COMPLETED';
    readonly totalPlayDurationSeconds: number;
    readonly timestamp: number;
}
interface ErrorTelemetryEvent {
    readonly type: 'ERROR';
    readonly category: TelemetryErrorCategory;
    readonly message: string;
    readonly generation?: number | undefined;
    readonly timestamp: number;
}
interface DeliveryMetricsTelemetryEvent {
    readonly type: 'DELIVERY_METRICS_UPDATED';
    readonly segmentsDeliveredDelta?: number | undefined;
    readonly bytesDeliveredDelta?: number | undefined;
    readonly cacheHitsDelta?: number | undefined;
    readonly cacheMissesDelta?: number | undefined;
    readonly latestLatencyMs?: number | undefined;
    readonly integrityFailure?: boolean | undefined;
    readonly latestThroughputBps?: number | undefined;
    readonly latestQoSScore?: number | undefined;
    readonly latestQoSClassification?: string | undefined;
    readonly timestamp: number;
}
type AdaptiveVodTelemetryEvent = SessionStartedTelemetryEvent | StateChangedTelemetryEvent | StartupStartedTelemetryEvent | StartupCompletedTelemetryEvent | StartupFailedTelemetryEvent | SelectionEvaluatedTelemetryEvent | SwitchRequestedTelemetryEvent | SwitchCompletedTelemetryEvent | SwitchFailedTelemetryEvent | SwitchDeferredTelemetryEvent | SeekStartedTelemetryEvent | SeekCompletedTelemetryEvent | SeekFailedTelemetryEvent | RebufferStartedTelemetryEvent | RebufferEndedTelemetryEvent | PlayStartedTelemetryEvent | PausedTelemetryEvent | CompletedTelemetryEvent | ErrorTelemetryEvent | DeliveryMetricsTelemetryEvent;
interface AdaptiveVodTelemetryOptions {
    readonly sessionId?: string | undefined;
    readonly assetId?: MediaAssetId | undefined;
    readonly maxEventHistory?: number | undefined;
}
declare class AdaptiveVodTelemetryCollector {
    private readonly _sessionId;
    private readonly _assetId;
    private readonly _createdAt;
    private readonly _maxEventHistory;
    private readonly _events;
    private _isDisposed;
    private _state;
    private _generation;
    private _currentPlayheadSeconds;
    private _initialRepresentationId;
    private _currentRepresentationId;
    private _startupAttempts;
    private _startupSuccesses;
    private _startupFailures;
    private _startupDurationMs;
    private _evaluationCount;
    private _upswitchCount;
    private _downswitchCount;
    private _lastDecisionReason;
    private _switchCount;
    private _successfulSwitches;
    private _failedSwitches;
    private _rejectedSwitches;
    private _seekRequests;
    private _seekSuccesses;
    private _seekFailures;
    private _rebufferCount;
    private _totalRebufferDurationSeconds;
    private _stallCount;
    private _playCount;
    private _pauseCount;
    private _totalPlayDurationSeconds;
    private _totalSegmentsDelivered;
    private _totalBytesDelivered;
    private _totalCacheHits;
    private _totalCacheMisses;
    private _segmentLatencySumMs;
    private _segmentLatencyCount;
    private _integrityFailures;
    private _latestThroughputBps;
    private _latestQoSScore;
    private _latestQoSClassification;
    private _totalErrors;
    private _initializationErrors;
    private _deliveryErrors;
    private _switchErrors;
    private _seekErrors;
    private _rebufferErrors;
    constructor(options?: AdaptiveVodTelemetryOptions);
    get isDisposed(): boolean;
    record(event: AdaptiveVodTelemetryEvent): void;
    snapshot(): AdaptiveVodTelemetrySnapshot;
    getRecentEvents(): readonly AdaptiveVodTelemetryEvent[];
    reset(): void;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - Adaptive VOD Startup Coordinator (V3.2 Stage 4A)
 * Orchestrates deterministic startup lifecycle:
 * IDLE -> INITIALIZING -> SELECTING_INITIAL -> LOADING_INIT -> BUFFERING_STARTUP -> READY -> PLAYING.
 * Strictly delegates representation selection to V2.6 SelectionEngine, segment delivery to V3.1 SegmentDeliveryRuntime,
 * and playback commands to AdaptivePlaybackPort.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

interface AdaptiveStartupCoordinatorOptions {
    readonly stateMachine: AdaptiveVodStateMachine;
    readonly playbackPort: AdaptivePlaybackPort;
    readonly selectionEngine?: SelectionEngine | undefined;
    readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
    readonly events?: AdaptiveVodEventEmitter | undefined;
    readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
    readonly autoPlay?: boolean | undefined;
    readonly deliveryRuntimeFactory?: (representation: MediaRepresentation, segmentIndex: SegmentIndex, sourceAdapter?: DeliverySourceAdapter) => SegmentDeliveryRuntime;
}
interface StartupExecutionInput {
    readonly assetId: MediaAssetId;
    readonly catalog: RepresentationCatalog;
    readonly segmentIndices: ReadonlyMap<RepresentationId, SegmentIndex>;
    readonly sourceAdapter?: DeliverySourceAdapter | undefined;
    readonly existingDeliveryRuntime?: SegmentDeliveryRuntime | undefined;
}
interface StartupExecutionResult {
    readonly selectedRepresentation: MediaRepresentation;
    readonly deliveryRuntime: SegmentDeliveryRuntime;
    readonly startupDurationMs: number;
    readonly isPlaying: boolean;
}
declare class AdaptiveStartupCoordinator {
    private readonly _stateMachine;
    private readonly _playbackPort;
    private readonly _selectionEngine;
    private readonly _telemetry?;
    private readonly _events?;
    private readonly _policy;
    private readonly _autoPlay;
    private readonly _deliveryRuntimeFactory;
    private _isStarting;
    private _isDisposed;
    constructor(options: AdaptiveStartupCoordinatorOptions);
    get isStarting(): boolean;
    get isDisposed(): boolean;
    /**
     * Executes the full deterministic VOD startup sequence.
     */
    start(input: StartupExecutionInput): Promise<StartupExecutionResult>;
    cancel(reason?: string): void;
    dispose(): void;
    private assertNotDisposed;
    private abortStale;
}

/**
 * Universal Media Engine (VME) - Adaptive Feedback Coordinator (V3.2 Stage 4B)
 * Orchestrates periodic and event-triggered representation selection evaluations.
 * Strictly delegates representation selection decision logic to V2.6 SelectionEngine.
 * Hands off approved switch decisions to the future Stage 4C Switch Orchestrator.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type FeedbackEvaluationOutcome = 'KEEP_CURRENT' | 'SWITCH_REQUESTED' | 'WAITING_FOR_EVIDENCE' | 'NO_SAFE_REPRESENTATION' | 'FAILED' | 'STALE';
interface FeedbackEvaluationResult {
    readonly outcome: FeedbackEvaluationOutcome;
    readonly decision?: RepresentationSelectionDecision | undefined;
    readonly currentRepresentation: MediaRepresentation;
    readonly targetRepresentation?: MediaRepresentation | undefined;
    readonly triggerReason: string;
    readonly isUpswitch?: boolean | undefined;
    readonly isDownswitch?: boolean | undefined;
    readonly generation: GenerationToken;
    readonly evaluatedAt: number;
}
interface AdaptiveFeedbackCoordinatorOptions {
    readonly stateMachine: AdaptiveVodStateMachine;
    readonly playbackPort: AdaptivePlaybackPort;
    readonly selectionEngine?: SelectionEngine | undefined;
    readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
    readonly events?: AdaptiveVodEventEmitter | undefined;
    readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
    readonly catalog: RepresentationCatalog;
    readonly initialRepresentation: MediaRepresentation;
    readonly getThroughputEstimate?: (() => ThroughputSignal | undefined) | undefined;
    readonly getQoSSignal?: (() => QoSSignal | undefined) | undefined;
    readonly onSwitchRequested?: ((result: FeedbackEvaluationResult) => void | Promise<void>) | undefined;
}
declare class AdaptiveFeedbackCoordinator {
    private readonly _stateMachine;
    private readonly _playbackPort;
    private readonly _selectionEngine;
    private readonly _telemetry?;
    private readonly _events?;
    private readonly _policy;
    private readonly _catalog;
    private readonly _getThroughputEstimate?;
    private readonly _getQoSSignal?;
    private readonly _onSwitchRequested?;
    private _activeRepresentation;
    private _isRunning;
    private _isEvaluating;
    private _isDisposed;
    private _lastEvaluationTime;
    private _timerId;
    constructor(options: AdaptiveFeedbackCoordinatorOptions);
    get activeRepresentation(): MediaRepresentation;
    setActiveRepresentation(rep: MediaRepresentation): void;
    get isRunning(): boolean;
    get isEvaluating(): boolean;
    get isDisposed(): boolean;
    /**
     * Starts periodic feedback evaluation cadence.
     */
    start(): void;
    /**
     * Stops periodic evaluation cadence.
     */
    stop(): void;
    /**
     * Triggers an immediate selection evaluation.
     */
    evaluateNow(triggerReason?: string): Promise<FeedbackEvaluationResult>;
    dispose(): void;
    private canTriggerEvaluation;
    private assertNotDisposed;
    private abortStale;
}

/**
 * Universal Media Engine (VME) - Adaptive Switch Orchestrator (V3.2 Stage 4C)
 * Platform-neutral representation switch orchestrator delegating switch safety
 * and execution exclusively to V2.7 SwitchingCoordinator.
 * Preserves current runtime until target readiness and verification succeed.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type SwitchOrchestrationOutcome = 'COMPLETED' | 'FAILED' | 'DEFERRED' | 'REJECTED' | 'STALE' | 'NO_OP';
interface SwitchOrchestrationInput {
    readonly targetRepresentation: MediaRepresentation;
    readonly targetSegmentIndex?: SegmentIndex | undefined;
    readonly triggerReason?: string | undefined;
    readonly sourceAdapter?: DeliverySourceAdapter | undefined;
    readonly decisionEvidence?: SelectionEvidence | undefined;
    readonly policyOverrides?: Partial<SwitchPolicy> | undefined;
}
interface SwitchOrchestrationResult {
    readonly outcome: SwitchOrchestrationOutcome;
    readonly previousRepresentation: MediaRepresentation;
    readonly activeRepresentation: MediaRepresentation;
    readonly targetRepresentation: MediaRepresentation;
    readonly verificationResult?: SwitchVerificationResult | undefined;
    readonly executionMode: SwitchMode;
    readonly isUpswitch: boolean;
    readonly isDownswitch: boolean;
    readonly switchDurationMs: number;
    readonly generation: GenerationToken;
    readonly error?: string | undefined;
}
interface AdaptiveSwitchOrchestratorOptions {
    readonly stateMachine: AdaptiveVodStateMachine;
    readonly playbackPort: AdaptivePlaybackPort;
    readonly switchingCoordinator?: SwitchingCoordinator | undefined;
    readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
    readonly events?: AdaptiveVodEventEmitter | undefined;
    readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
    readonly catalog: RepresentationCatalog;
    readonly initialRepresentation: MediaRepresentation;
    readonly deliveryRuntimeFactory?: (rep: MediaRepresentation, segmentIndex: SegmentIndex, sourceAdapter?: DeliverySourceAdapter) => SegmentDeliveryRuntime;
}
declare class AdaptiveSwitchOrchestrator {
    private readonly _stateMachine;
    private readonly _playbackPort;
    private readonly _switchingCoordinator;
    private readonly _telemetry?;
    private readonly _events?;
    private readonly _policy;
    private readonly _catalog;
    private readonly _deliveryRuntimeFactory;
    private _activeRepresentation;
    private _isSwitching;
    private _isDisposed;
    constructor(options: AdaptiveSwitchOrchestratorOptions);
    get activeRepresentation(): MediaRepresentation;
    get catalog(): RepresentationCatalog;
    get isSwitching(): boolean;
    get isDisposed(): boolean;
    /**
     * Orchestrates a representation switch with strict V2.7 delegation and safe target preparation.
     */
    requestSwitch(input: SwitchOrchestrationInput): Promise<SwitchOrchestrationResult>;
    cancel(reason?: string): void;
    dispose(): void;
    private restoreStateAfterSwitch;
    private abortStale;
    private assertNotDisposed;
}

/**
 * Universal Media Engine (VME) - Adaptive Seek Coordinator (V3.2 Stage 4D)
 * Platform-neutral VOD seek orchestrator delegating timeline resolution strictly to V2.8 SegmentIndex
 * and segment delivery/prefetch invalidation strictly to V3.1 SegmentDeliveryRuntime.
 * Enforces monotonic generation safety, latest-seek-wins, and clean playing/paused restoration.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type SeekOrchestrationOutcome = 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'STALE' | 'REJECTED' | 'NO_OP';
interface SeekOrchestrationInput {
    readonly targetTimeSeconds: number;
    readonly reason?: string | undefined;
    readonly segmentIndex?: SegmentIndex | undefined;
}
interface SeekOrchestrationResult {
    readonly outcome: SeekOrchestrationOutcome;
    readonly targetTimeSeconds: number;
    readonly actualTimeSeconds: number;
    readonly targetSegmentSequence?: number | undefined;
    readonly seekDurationMs: number;
    readonly previousState: AdaptiveVodState;
    readonly restoredState: AdaptiveVodState;
    readonly generation: GenerationToken;
    readonly cancelledPrefetchCount?: number | undefined;
    readonly error?: string | undefined;
}
interface AdaptiveSeekCoordinatorOptions {
    readonly stateMachine: AdaptiveVodStateMachine;
    readonly playbackPort: AdaptivePlaybackPort;
    readonly deliveryRuntime: SegmentDeliveryRuntime;
    readonly segmentIndex: SegmentIndex;
    readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
    readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
    readonly events?: AdaptiveVodEventEmitter | undefined;
}
declare class AdaptiveSeekCoordinator {
    private readonly _stateMachine;
    private readonly _playbackPort;
    private readonly _deliveryRuntime;
    private readonly _segmentIndex;
    private readonly _policy;
    private readonly _telemetry?;
    private readonly _events?;
    private _isSeeking;
    private _isDisposed;
    constructor(options: AdaptiveSeekCoordinatorOptions);
    get policy(): AdaptiveVodPolicy;
    get isSeeking(): boolean;
    get isDisposed(): boolean;
    get segmentIndex(): SegmentIndex;
    get deliveryRuntime(): SegmentDeliveryRuntime;
    /**
     * Orchestrates a seek operation to the requested target time.
     */
    seek(input: SeekOrchestrationInput | number): Promise<SeekOrchestrationResult>;
    cancel(_reason?: string): void;
    dispose(): void;
    private restoreStateAfterSeek;
    private abortStale;
    private assertNotDisposed;
}

/**
 * Universal Media Engine (VME) - Adaptive Rebuffer Coordinator (V3.2 Stage 4E)
 * Platform-neutral rebuffer recovery orchestrator managing stall recovery,
 * generation invalidation, emergency downswitch delegation via V2.6/V2.7/Stage 4C,
 * and playback resume with monotonic generation safety.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

type RebufferRecoveryOutcome = 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'STALE' | 'REJECTED' | 'NO_OP';
interface RebufferRecoveryInput {
    readonly triggerReason?: string | undefined;
    readonly evidence?: Partial<SelectionEvidence> | undefined;
    readonly maxRecoveryAttempts?: number | undefined;
}
interface RebufferRecoveryResult {
    readonly outcome: RebufferRecoveryOutcome;
    readonly playheadSeconds: number;
    readonly rebufferDurationMs: number;
    readonly activeRepresentation: MediaRepresentation;
    readonly didSwitchRepresentation: boolean;
    readonly generation: GenerationToken;
    readonly attemptCount: number;
    readonly error?: string | undefined;
}
interface AdaptiveRebufferCoordinatorOptions {
    readonly stateMachine: AdaptiveVodStateMachine;
    readonly playbackPort: AdaptivePlaybackPort;
    readonly deliveryRuntime: SegmentDeliveryRuntime;
    readonly initialRepresentation: MediaRepresentation;
    readonly selectionEngine?: SelectionEngine | undefined;
    readonly switchOrchestrator?: AdaptiveSwitchOrchestrator | undefined;
    readonly policy?: Partial<AdaptiveVodPolicy> | undefined;
    readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
    readonly events?: AdaptiveVodEventEmitter | undefined;
    readonly catalog?: RepresentationCatalog | undefined;
    readonly segmentIndexMap?: Map<RepresentationId, SegmentIndex> | undefined;
}
declare class AdaptiveRebufferCoordinator {
    private readonly _stateMachine;
    private readonly _playbackPort;
    private readonly _deliveryRuntime;
    private _currentDeliveryRuntime;
    private readonly _selectionEngine?;
    private readonly _switchOrchestrator?;
    private readonly _policy;
    private readonly _telemetry?;
    private readonly _events?;
    private readonly _catalog?;
    private readonly _segmentIndexMap?;
    private _activeRepresentation;
    private _isRebuffering;
    private _isDisposed;
    private _activeRecoveryPromise?;
    constructor(options: AdaptiveRebufferCoordinatorOptions);
    get isRebuffering(): boolean;
    get isDisposed(): boolean;
    get activeRepresentation(): MediaRepresentation;
    get policy(): AdaptiveVodPolicy;
    /**
     * Orchestrates the rebuffer entry, stall recovery, emergency downswitch (if needed), and playback resume.
     */
    handleRebuffer(input?: RebufferRecoveryInput | string): Promise<RebufferRecoveryResult>;
    cancel(_reason?: string): void;
    dispose(): void;
    private abortStale;
    private assertNotDisposed;
}

/**
 * Immutable snapshot of the public state of an active Adaptive VOD session.
 */
interface AdaptiveVodSessionSnapshot {
    readonly sessionId: string;
    readonly assetId: MediaAssetId;
    readonly createdAt: string;
    readonly state: AdaptiveVodState;
    readonly generationEpoch: number;
    readonly activeRepresentation: MediaRepresentation | null;
    readonly currentPlayheadSeconds: number;
    readonly durationSeconds: number;
    readonly bufferedAheadSeconds: number;
    readonly isPaused: boolean;
    readonly isEnded: boolean;
    readonly isRebuffering: boolean;
    readonly isDisposed: boolean;
    readonly policy: AdaptiveVodPolicy;
}
/**
 * Configuration options for creating an Adaptive VOD Session.
 */
interface AdaptiveVodSessionOptions extends AdaptiveVodSessionInput {
    /** Optional custom session identifier. If omitted, a unique one is generated. */
    readonly sessionId?: string | undefined;
    /** Whether playback should start automatically upon startup completion. Defaults to true. */
    readonly autoPlay?: boolean | undefined;
    /** Optional domain SelectionEngine (defaults to standard V2.6 engine). */
    readonly selectionEngine?: SelectionEngine | undefined;
    /** Optional domain SwitchingCoordinator (defaults to standard V2.7 coordinator). */
    readonly switchingCoordinator?: SwitchingCoordinator | undefined;
    /** Optional shared telemetry collector. */
    readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
    /** Optional shared event emitter. */
    readonly events?: AdaptiveVodEventEmitter | undefined;
    /** Optional dynamic throughput provider function for continuous feedback. */
    readonly getThroughputEstimate?: (() => ThroughputSignal | undefined) | undefined;
    /** Optional dynamic QoS signal provider function for continuous feedback. */
    readonly getQoSSignal?: (() => QoSSignal | undefined) | undefined;
}
/**
 * General command outcome classification.
 */
type SessionCommandOutcome = 'COMPLETED' | 'NO_OP' | 'REJECTED' | 'STALE' | 'CANCELLED' | 'FAILED';
/**
 * Options for initiating the session startup pipeline.
 */
interface SessionStartupOptions {
    /** Optional custom source adapter override for segment fetching. */
    readonly sourceAdapter?: DeliverySourceAdapter | undefined;
}
/**
 * Result of the session startup operation.
 */
interface SessionStartupResult {
    readonly outcome: SessionCommandOutcome;
    readonly activeRepresentation: MediaRepresentation | null;
    readonly startupDurationMs: number;
    readonly isPlaying: boolean;
    readonly generation: GenerationToken;
    readonly error?: string | undefined;
}
/**
 * Options for requesting a timeline seek.
 */
interface SessionSeekOptions {
    /** Optional reason for the seek operation. */
    readonly reason?: string | undefined;
    /** Optional explicit playback intent after seek completes (defaults to pre-seek intent). */
    readonly resumePlayback?: boolean | undefined;
}
/**
 * Result of a session seek operation.
 */
interface SessionSeekResult {
    readonly outcome: SeekOrchestrationOutcome;
    readonly requestedPositionSeconds: number;
    readonly actualPositionSeconds: number;
    readonly seekDurationMs: number;
    readonly generation: GenerationToken;
    readonly isPlaying: boolean;
    readonly error?: string | undefined;
}
/**
 * Options for requesting a manual representation switch.
 */
interface SessionSwitchOptions {
    /** Reason for the representation switch request. */
    readonly reason?: string | undefined;
    /** Force switch bypassing upswitch buffer threshold if supported. */
    readonly force?: boolean | undefined;
}
/**
 * Result of a representation switch request.
 */
interface SessionSwitchResult {
    readonly outcome: SwitchOrchestrationOutcome;
    readonly targetRepresentationId: RepresentationId;
    readonly activeRepresentation: MediaRepresentation;
    readonly isSeamless: boolean;
    readonly generation: GenerationToken;
    readonly error?: string | undefined;
}
/**
 * Authoritative public interface for the Adaptive VOD Playback Session facade.
 * Provides framework-independent lifecycle control, playback commands,
 * immutable inspection snapshots, strongly typed events, and teardown.
 */
interface IAdaptiveVodSession {
    /** Unique session identifier. */
    readonly sessionId: string;
    /** Media asset identifier bound to this session. */
    readonly assetId: MediaAssetId;
    /** ISO 8601 creation timestamp. */
    readonly createdAt: string;
    /** Active runtime policy. */
    readonly policy: AdaptiveVodPolicy;
    /** Current state of the 15-state deterministic state machine. */
    readonly state: AdaptiveVodState;
    /** Current monotonic generation token. */
    readonly generation: GenerationToken;
    /** Currently active media representation, or null before startup completion. */
    readonly activeRepresentation: MediaRepresentation | null;
    /** Whether the session has been disposed. */
    readonly isDisposed: boolean;
    /**
     * Retrieves an immutable snapshot of current session state and playback properties.
     */
    getSnapshot(): AdaptiveVodSessionSnapshot;
    /**
     * Retrieves an immutable snapshot of aggregated telemetry metrics.
     */
    getTelemetrySnapshot(): AdaptiveVodTelemetrySnapshot;
    /**
     * Retrieves an immutable snapshot from the underlying playback port.
     */
    getPlaybackSnapshot(): PlaybackStateSnapshot;
    /**
     * Initiates the certified startup pipeline (initial representation selection,
     * init segment loading, startup buffering, and initial playback).
     */
    start(options?: SessionStartupOptions): Promise<SessionStartupResult>;
    /**
     * Requests media playback resumption.
     */
    play(): Promise<void>;
    /**
     * Requests media playback pause.
     */
    pause(): Promise<void>;
    /**
     * Requests a timeline seek to the specified position in seconds.
     */
    seek(targetTimeSeconds: number, options?: SessionSeekOptions): Promise<SessionSeekResult>;
    /**
     * Requests a manual representation switch to the specified representation ID.
     */
    requestSwitch(targetRepresentationId: RepresentationId, options?: SessionSwitchOptions): Promise<SessionSwitchResult>;
    /**
     * Subscribes a listener to a strongly typed session domain event.
     */
    on<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): AdaptiveVodEventSubscription;
    /**
     * Unsubscribes a listener from a session domain event.
     */
    off<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): void;
    /**
     * Subscribes a one-time listener to a session domain event.
     */
    once<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): void;
    /**
     * Disposes the session, canceling all background tasks, timers, and port allocations.
     */
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - Adaptive VOD Session Facade (V3.2 Stage 5C)
 * Thin composition root and public SDK boundary for adaptive VOD playback.
 * Hardened lifecycle ownership, playback command routing, playback event bridging,
 * rebuffer stall delegation, feedback timer lifecycle, snapshot consistency,
 * deterministic event ordering, and safe disposal.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

declare class AdaptiveVodSession implements IAdaptiveVodSession {
    private readonly _sessionId;
    private readonly _assetId;
    private readonly _createdAt;
    private readonly _policy;
    private readonly _options;
    private readonly _stateMachine;
    private readonly _telemetry;
    private readonly _events;
    private readonly _playbackPort;
    private readonly _startupCoordinator;
    private _feedbackCoordinator?;
    private _switchOrchestrator?;
    private _seekCoordinator?;
    private _rebufferCoordinator?;
    private _deliveryRuntime?;
    private _activeRepresentation;
    private _isDisposed;
    private readonly _ownsPlaybackPort;
    private readonly _ownsEvents;
    constructor(options: AdaptiveVodSessionOptions);
    /**
     * Factory method to create an Adaptive VOD Session instance.
     */
    static create(options: AdaptiveVodSessionOptions): AdaptiveVodSession;
    get sessionId(): string;
    get assetId(): MediaAssetId;
    get createdAt(): string;
    get policy(): AdaptiveVodPolicy;
    get state(): AdaptiveVodState;
    get generation(): GenerationToken;
    get activeRepresentation(): MediaRepresentation | null;
    get isDisposed(): boolean;
    getSnapshot(): AdaptiveVodSessionSnapshot;
    getTelemetrySnapshot(): AdaptiveVodTelemetrySnapshot;
    getPlaybackSnapshot(): PlaybackStateSnapshot;
    start(options?: SessionStartupOptions): Promise<SessionStartupResult>;
    play(): Promise<void>;
    pause(): Promise<void>;
    seek(targetTimeSeconds: number, options?: SessionSeekOptions): Promise<SessionSeekResult>;
    requestSwitch(targetRepresentationId: RepresentationId, options?: SessionSwitchOptions): Promise<SessionSwitchResult>;
    on<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): AdaptiveVodEventSubscription;
    off<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): void;
    once<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): void;
    dispose(): Promise<void>;
    private initializeCoordinators;
    private handlePortEvent;
    private throwIfDisposed;
}

/**
 * Universal Media Engine (VME) - Browser Capability Detection Types (V3.2 Stage 6A)
 * Strongly typed capability contracts for browser media subsystems, MSE, WebCodecs,
 * and presentation timing APIs.
 * Pure platform-agnostic TypeScript definitions.
 */
type MediaSupportLevel = 'PROBABLY' | 'MAYBE' | 'UNSUPPORTED';
type PlaybackDeliveryMode = 'MSE' | 'NATIVE_ELEMENT' | 'NONE';
interface MediaSupportQuery {
    readonly mimeType: string;
    readonly codecs?: string | undefined;
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly bitrateBps?: number | undefined;
    readonly frameRate?: number | undefined;
}
interface MediaSupportResult {
    readonly supported: boolean;
    readonly level: MediaSupportLevel;
    readonly mimeType: string;
    readonly codecs?: string | undefined;
    readonly playbackMode: PlaybackDeliveryMode;
    readonly queryDurationMs: number;
}
interface BrowserCapabilitySnapshot {
    readonly isBrowserEnvironment: boolean;
    readonly supportsMediaElement: boolean;
    readonly supportsMediaSource: boolean;
    readonly supportsManagedMediaSource: boolean;
    readonly supportsWebCodecs: boolean;
    readonly supportsVideoDecoder: boolean;
    readonly supportsAudioDecoder: boolean;
    readonly supportsRequestVideoFrameCallback: boolean;
    readonly supportsFullscreen: boolean;
    readonly supportsPictureInPicture: boolean;
    readonly supportsSeamlessSwitching: boolean;
    readonly probedAt: number;
}
interface BrowserPlatformContext {
    readonly window?: unknown | undefined;
    readonly document?: unknown | undefined;
    readonly navigator?: unknown | undefined;
    readonly MediaSource?: unknown | undefined;
    readonly ManagedMediaSource?: unknown | undefined;
    readonly HTMLVideoElement?: unknown | undefined;
    readonly VideoDecoder?: unknown | undefined;
    readonly AudioDecoder?: unknown | undefined;
}
interface IBrowserCapabilityProbe {
    getSnapshot(): BrowserCapabilitySnapshot;
    checkMediaSupport(query: MediaSupportQuery): MediaSupportResult;
    isMimeTypeSupported(mimeType: string, codecs?: string): boolean;
    supportsMse(): boolean;
    supportsWebCodecs(): boolean;
    supportsFrameCallback(): boolean;
}

/**
 * Universal Media Engine (VME) - Browser Capability Detection Probe (V3.2 Stage 6A)
 * Platform capability probe detecting MediaSource, WebCodecs, HTMLMediaElement,
 * requestVideoFrameCallback, and codec/container MIME capabilities.
 * Safe, dependency-injected, non-throwing, and immutable.
 */

declare class BrowserCapabilityProbe implements IBrowserCapabilityProbe {
    private readonly _context;
    private _cachedSnapshot;
    constructor(context?: BrowserPlatformContext);
    /**
     * Factory method to create a capability probe with optional platform context.
     */
    static create(context?: BrowserPlatformContext): BrowserCapabilityProbe;
    getSnapshot(): BrowserCapabilitySnapshot;
    checkMediaSupport(query: MediaSupportQuery): MediaSupportResult;
    isMimeTypeSupported(mimeType: string, codecs?: string): boolean;
    supportsMse(): boolean;
    supportsWebCodecs(): boolean;
    supportsFrameCallback(): boolean;
    supportsMediaElement(): boolean;
    private resolveGlobalContext;
    private detectBrowserEnvironment;
    private detectMediaElementSupport;
    private detectMediaSourceSupport;
    private detectManagedMediaSourceSupport;
    private detectVideoDecoderSupport;
    private detectAudioDecoderSupport;
    private detectFrameCallbackSupport;
    private detectFullscreenSupport;
    private detectPictureInPictureSupport;
    private buildFullMimeType;
}

/**
 * Universal Media Engine (VME) - MSE / SourceBuffer Append Types (V3.2 Stage 6B)
 * Strongly typed contracts for MediaSource lifecycle, SourceBuffer sequential
 * append queuing, error classification, and mechanical range removal.
 * Pure platform-agnostic TypeScript definitions.
 */
type SourceBufferAppendOutcome = 'APPENDED' | 'QUEUED' | 'CANCELLED' | 'DISPOSED' | 'SOURCE_NOT_OPEN' | 'SOURCE_BUFFER_UPDATING' | 'QUOTA_EXCEEDED' | 'APPEND_FAILED' | 'INVALID_MIME' | 'SOURCE_BUFFER_UNAVAILABLE';
interface SourceBufferAppendResult {
    readonly outcome: SourceBufferAppendOutcome;
    readonly sequenceNumber?: number | undefined;
    readonly byteLength: number;
    readonly durationMs: number;
    readonly error?: string | undefined;
}
interface SourceBufferRemoveResult {
    readonly success: boolean;
    readonly startSeconds: number;
    readonly endSeconds: number;
    readonly error?: string | undefined;
}
type MediaSourceLifecycleState = 'CLOSED' | 'OPEN' | 'ENDED' | 'DISPOSED';
interface MediaSourceSnapshot {
    readonly state: MediaSourceLifecycleState;
    readonly objectUrl: string | null;
    readonly hasSourceBuffer: boolean;
    readonly isUpdating: boolean;
    readonly isDisposed: boolean;
    readonly timestamp: number;
}
interface SourceBufferLike {
    updating: boolean;
    buffered: {
        readonly length: number;
        start(index: number): number;
        end(index: number): number;
    };
    mode?: string;
    appendBuffer(data: BufferSource): void;
    remove?(start: number, end: number): void;
    abort?(): void;
    addEventListener(type: string, listener: (evt?: unknown) => void, options?: boolean | {
        once?: boolean;
    }): void;
    removeEventListener(type: string, listener: (evt?: unknown) => void): void;
}
interface MediaSourceLike {
    readyState: 'closed' | 'open' | 'ended';
    sourceBuffers: {
        readonly length: number;
        [index: number]: SourceBufferLike;
    };
    activeSourceBuffers: {
        readonly length: number;
        [index: number]: SourceBufferLike;
    };
    duration?: number;
    addSourceBuffer(mimeType: string): SourceBufferLike;
    removeSourceBuffer?(sourceBuffer: SourceBufferLike): void;
    endOfStream?(error?: 'network' | 'decode'): void;
    addEventListener(type: string, listener: (evt?: unknown) => void, options?: boolean | {
        once?: boolean;
    }): void;
    removeEventListener(type: string, listener: (evt?: unknown) => void): void;
}
interface MsePlatformContext {
    MediaSource?: {
        new (): MediaSourceLike;
        isTypeSupported?: (type: string) => boolean;
    } | undefined;
    URL?: {
        createObjectURL: (source: unknown) => string;
        revokeObjectURL: (url: string) => void;
    } | undefined;
}
interface ISourceBufferAppender {
    readonly isUpdating: boolean;
    readonly isDisposed: boolean;
    readonly queueLength: number;
    append(data: Uint8Array, sequenceNumber?: number): Promise<SourceBufferAppendResult>;
    remove(startSeconds: number, endSeconds: number): Promise<SourceBufferRemoveResult>;
    cancelQueuedAppends(reason?: string): number;
    dispose(): Promise<void>;
}
interface IMediaSourceManager {
    readonly state: MediaSourceLifecycleState;
    readonly objectUrl: string | null;
    readonly isDisposed: boolean;
    initSource(): Promise<string>;
    createSourceBuffer(mimeType: string): Promise<SourceBufferLike>;
    endOfStream(error?: 'network' | 'decode'): void;
    getSnapshot(): MediaSourceSnapshot;
    dispose(): Promise<void>;
}

/**
 * Universal Media Engine (VME) - SourceBuffer Append Queue Manager (V3.2 Stage 6B)
 * Strictly sequential FIFO append queue driving SourceBuffer updates via asynchronous
 * `updateend` coordination with zero parallel appends, quota error handling, and
 * safe cancellation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser global leaks.
 */

declare class SourceBufferAppender implements ISourceBufferAppender {
    private readonly _sourceBuffer;
    private readonly _queue;
    private readonly _removeQueue;
    private _isProcessing;
    private _isDisposed;
    private _currentUpdateendHandler?;
    private _currentErrorHandler?;
    constructor(sourceBuffer: SourceBufferLike);
    /**
     * Factory method to instantiate a SourceBufferAppender.
     */
    static create(sourceBuffer: SourceBufferLike): SourceBufferAppender;
    get isUpdating(): boolean;
    get isDisposed(): boolean;
    get queueLength(): number;
    append(data: Uint8Array, sequenceNumber?: number): Promise<SourceBufferAppendResult>;
    remove(startSeconds: number, endSeconds: number): Promise<SourceBufferRemoveResult>;
    cancelQueuedAppends(reason?: string): number;
    dispose(): Promise<void>;
    private processQueue;
    private executeAppend;
    private executeRemove;
    private cleanupActiveListeners;
}

/**
 * Universal Media Engine (VME) - MediaSource Lifecycle Manager (V3.2 Stage 6B)
 * Encapsulates MediaSource state transitions (CLOSED, OPEN, ENDED, DISPOSED),
 * object URL lifecycle, and safe SourceBuffer creation only after `sourceopen`.
 * Pure platform-agnostic TypeScript with injectable browser primitives.
 */

declare class MediaSourceManager implements IMediaSourceManager {
    private readonly _context;
    private _mediaSource;
    private _objectUrl;
    private _state;
    private _isDisposed;
    private _sourceBuffer;
    private _sourceOpenPromise;
    private _resolveSourceOpen?;
    private _cleanupListeners;
    constructor(context?: MsePlatformContext);
    /**
     * Factory method to instantiate MediaSourceManager with optional platform context.
     */
    static create(context?: MsePlatformContext): MediaSourceManager;
    get state(): MediaSourceLifecycleState;
    get objectUrl(): string | null;
    get isDisposed(): boolean;
    get mediaSource(): MediaSourceLike | null;
    get sourceBuffer(): SourceBufferLike | null;
    initSource(): Promise<string>;
    createSourceBuffer(mimeType: string): Promise<SourceBufferLike>;
    endOfStream(error?: 'network' | 'decode'): void;
    getSnapshot(): MediaSourceSnapshot;
    dispose(): Promise<void>;
    private attachMediaSourceListeners;
    private resolveGlobalContext;
}

/**
 * Universal Media Engine (VME) - HTMLMediaElement Bridge & Frame Observation Types (V3.2 Stage 6C)
 * Strongly typed contracts for HTMLMediaElement playback control, event bridging,
 * error normalization, and requestVideoFrameCallback presentation observation.
 * Pure platform-agnostic TypeScript definitions.
 */

type MediaBridgeEventType = 'play' | 'playing' | 'pause' | 'waiting' | 'stalled' | 'seeking' | 'seeked' | 'ended' | 'error' | 'timeupdate' | 'durationchange' | 'progress';
interface NormalizedMediaError {
    readonly code: number;
    readonly name: string;
    readonly message: string;
    readonly rawError?: unknown | undefined;
}
interface MediaBridgeEvent {
    readonly type: MediaBridgeEventType;
    readonly currentTimeSeconds: number;
    readonly durationSeconds: number;
    readonly paused: boolean;
    readonly ended: boolean;
    readonly bufferedRanges: readonly PlaybackBufferedRange[];
    readonly error?: NormalizedMediaError | undefined;
    readonly timestamp: number;
}
interface TimeRangesLike {
    readonly length: number;
    start(index: number): number;
    end(index: number): number;
}
interface VideoFrameCallbackMetadataLike {
    readonly presentationTime?: number | undefined;
    readonly expectedDisplayTime?: number | undefined;
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly mediaTime?: number | undefined;
    readonly presentedFrames?: number | undefined;
    readonly processingDuration?: number | undefined;
    readonly captureTime?: number | undefined;
    readonly receiveTime?: number | undefined;
    readonly rtpTimestamp?: number | undefined;
}
interface HTMLMediaElementLike {
    currentTime: number;
    duration: number;
    paused: boolean;
    ended: boolean;
    playbackRate: number;
    muted?: boolean | undefined;
    playsInline?: boolean | undefined;
    src?: string | undefined;
    error?: {
        code: number;
        message?: string | undefined;
    } | null | undefined;
    buffered: TimeRangesLike;
    play(): Promise<void>;
    pause(): void;
    load?(): void;
    addEventListener(type: string, listener: (evt?: unknown) => void, options?: boolean | {
        once?: boolean;
    }): void;
    removeEventListener(type: string, listener: (evt?: unknown) => void): void;
    requestVideoFrameCallback?(callback: (now: number, metadata: VideoFrameCallbackMetadataLike) => void): number;
    cancelVideoFrameCallback?(handle: number): void;
    webkitDroppedFrameCount?: number | undefined;
    webkitDecodedFrameCount?: number | undefined;
}
interface FramePresentationSnapshot {
    readonly isSupported: boolean;
    readonly presentedFrames: number;
    readonly droppedFrames: number | null;
    readonly lastMediaTimeSeconds: number;
    readonly lastExpectedDisplayTimeMs: number;
    readonly lastProcessingDurationMs: number | null;
    readonly isObserving: boolean;
    readonly timestamp: number;
}
interface IMediaElementBridge {
    readonly element: HTMLMediaElementLike;
    readonly isDisposed: boolean;
    play(): Promise<void>;
    pause(): void;
    seek(timeSeconds: number): Promise<void>;
    setSourceUrl(url: string | null): void;
    getSnapshot(): PlaybackStateSnapshot;
    getBufferedRanges(): readonly PlaybackBufferedRange[];
    getBufferedAhead(): number;
    setEventListener(listener: (event: MediaBridgeEvent) => void): void;
    dispose(): Promise<void>;
}
interface IFramePresentationObserver {
    readonly isSupported: boolean;
    readonly isObserving: boolean;
    start(): boolean;
    stop(): void;
    getSnapshot(): FramePresentationSnapshot;
    dispose(): void;
}

/**
 * Universal Media Engine (VME) - HTMLMediaElement Playback Bridge (V3.2 Stage 6C)
 * Encapsulates HTMLMediaElement playback controls (play, pause, seek), buffered range
 * extraction, playback state snapshot, browser event translation, and error normalization.
 * Pure platform-agnostic TypeScript with zero DOM type leaks into VME core.
 */

declare class MediaElementBridge implements IMediaElementBridge {
    private readonly _element;
    private _listener;
    private _isDisposed;
    private readonly _cleanupListeners;
    constructor(element: HTMLMediaElementLike);
    /**
     * Factory method to instantiate MediaElementBridge.
     */
    static create(element: HTMLMediaElementLike): MediaElementBridge;
    get element(): HTMLMediaElementLike;
    get isDisposed(): boolean;
    play(): Promise<void>;
    pause(): void;
    seek(timeSeconds: number): Promise<void>;
    setSourceUrl(url: string | null): void;
    getBufferedRanges(): readonly PlaybackBufferedRange[];
    getBufferedAhead(): number;
    getSnapshot(): PlaybackStateSnapshot;
    setEventListener(listener: (event: MediaBridgeEvent) => void): void;
    dispose(): Promise<void>;
    private attachDomEventListeners;
    private handleDomEvent;
    private normalizeError;
    private getMediaErrorName;
    private getMediaErrorMessage;
    private throwIfDisposed;
}

/**
 * Universal Media Engine (VME) - Frame Presentation Observer (V3.2 Stage 6C)
 * Read-only presentation timing observer using `HTMLVideoElement.requestVideoFrameCallback`
 * when supported. Captures presented frames, media time jitter, and dropped frame counts
 * with zero polling and clean recursive scheduling.
 * Pure platform-agnostic TypeScript.
 */

declare class FramePresentationObserver implements IFramePresentationObserver {
    private readonly _element;
    private readonly _isSupported;
    private _isObserving;
    private _isDisposed;
    private _activeHandle;
    private _presentedFrames;
    private _droppedFrames;
    private _lastMediaTimeSeconds;
    private _lastExpectedDisplayTimeMs;
    private _lastProcessingDurationMs;
    constructor(element: HTMLMediaElementLike);
    /**
     * Factory method to instantiate FramePresentationObserver.
     */
    static create(element: HTMLMediaElementLike): FramePresentationObserver;
    get isSupported(): boolean;
    get isObserving(): boolean;
    get isDisposed(): boolean;
    start(): boolean;
    stop(): void;
    getSnapshot(): FramePresentationSnapshot;
    dispose(): void;
    private scheduleNextFrame;
    private handleFrameCallback;
    private cancelScheduledCallback;
}

/**
 * Universal Media Engine (VME) - Browser Adaptive Playback Adapter (V3.2 Stage 6D)
 * Concrete browser implementation of AdaptivePlaybackPort.
 * Composes BrowserCapabilityProbe, MediaSourceManager, SourceBufferAppender,
 * MediaElementBridge, and FramePresentationObserver with zero DOM type leaks into VME core.
 * Pure platform-agnostic TypeScript with dependency injection support for 100% headless testability.
 */

interface BrowserAdaptivePlaybackAdapterOptions {
    readonly element?: HTMLMediaElementLike | undefined;
    readonly context?: (BrowserPlatformContext & MsePlatformContext) | undefined;
    readonly probe?: IBrowserCapabilityProbe | undefined;
    readonly autoCreateElement?: boolean | undefined;
}
declare class BrowserAdaptivePlaybackAdapter implements AdaptivePlaybackPort {
    private readonly _probe;
    private readonly _mediaSourceManager;
    private readonly _mediaElementBridge;
    private readonly _frameObserver;
    private _sourceBufferAppender;
    private _eventListener;
    private _isDisposed;
    constructor(options?: BrowserAdaptivePlaybackAdapterOptions);
    /**
     * Factory method to instantiate BrowserAdaptivePlaybackAdapter.
     */
    static create(options?: BrowserAdaptivePlaybackAdapterOptions): BrowserAdaptivePlaybackAdapter;
    get isDisposed(): boolean;
    get element(): HTMLMediaElementLike;
    get probe(): IBrowserCapabilityProbe;
    get mediaSourceManager(): MediaSourceManager;
    get sourceBufferAppender(): SourceBufferAppender | null;
    get frameObserver(): FramePresentationObserver;
    loadSource(initPayload: Uint8Array, mimeType: string): Promise<void>;
    appendSegment(mediaPayload: Uint8Array, sequenceNumber: number): Promise<void>;
    play(): Promise<void>;
    pause(): Promise<void>;
    seek(timeSeconds: number): Promise<void>;
    getCurrentTime(): number;
    getBufferedAhead(): number;
    isPaused(): boolean;
    isEnded(): boolean;
    getSnapshot(): PlaybackStateSnapshot;
    getCapabilities(): PlaybackCapabilities;
    supportsSeamlessSwitching(): boolean;
    setEventListener(listener: (event: string, data?: unknown) => void): void;
    dispose(): Promise<void>;
    private handleBridgeEvent;
    private throwIfDisposed;
}

/**
 * Universal Media Engine (VME)
 * Standalone, reusable, production-grade media processing platform.
 * Core API, orchestration engine, adapters, ports, and domain contract exports.
 */
declare const VME_VERSION = "1.0.0";
interface VmeEngineInfo {
    readonly name: string;
    readonly version: string;
}
declare function getEngineInfo(): VmeEngineInfo;

export { ADAPTIVE_VOD_ERROR_CODES, ADAPTIVE_VOD_EVENT_TYPES, ADAPTIVE_VOD_STATES, AGGRESSIVE_SELECTION_POLICY, AGGRESSIVE_SWITCH_POLICY, AUDIO_ONLY_SELECTION_POLICY, type AacDecoderConfiguration, AacSampleAdapter, type AdaptiveConstraints, AdaptiveFeedbackCoordinator, type AdaptiveFeedbackCoordinatorOptions, type AdaptivePlaybackPort, AdaptiveRebufferCoordinator, type AdaptiveRebufferCoordinatorOptions, AdaptiveSeekCoordinator, type AdaptiveSeekCoordinatorOptions, AdaptiveStartupCoordinator, type AdaptiveStartupCoordinatorOptions, AdaptiveSwitchOrchestrator, type AdaptiveSwitchOrchestratorOptions, AdaptiveVodError, type AdaptiveVodErrorCode, type AdaptiveVodErrorOptions, AdaptiveVodEventEmitter, type AdaptiveVodEventListener, type AdaptiveVodEventMap, type AdaptiveVodEventSubscription, type AdaptiveVodEventType, type AdaptiveVodPolicy, AdaptiveVodPolicyValidator, AdaptiveVodSession, type AdaptiveVodSessionDescriptor, type AdaptiveVodSessionInput, type AdaptiveVodSessionOptions, type AdaptiveVodSessionSnapshot, type AdaptiveVodState, AdaptiveVodStateMachine, type AdaptiveVodStateMachineOptions, type AdaptiveVodStateTransition, AdaptiveVodTelemetryCollector, type AdaptiveVodTelemetryEvent, type AdaptiveVodTelemetryOptions, type AdaptiveVodTelemetrySnapshot, type AdaptiveVodTransitionRecord, type AdaptiveVodTransitionResult, type AlignedFramePair, type AnalyzeOptions, type AndroidSurfaceHandle, type ApplePixelBufferHandle, ArtifactBuilder, type ArtifactProvenance, type ArtifactRole, type AttemptExecutionInput, type AttemptExecutionOutput, type AttemptProcessorFn, type AttemptStatus, type AttemptTimingBreakdown, type AudioCharacteristics, type AudioDataLike, AudioDecoderLifecycle, type AudioDecoderOptions, type AudioDemuxedSample, AudioEncoderLifecycle, type AudioEncoderOptions, type AudioFidelityVerdict, type AudioPcmBuffer, type AudioProcessingDelegate, AudioProcessor, type AudioQualityEvidence, type AudioQualityFloor, AudioQualityMeasurer, AudioSampleReader, type AudioSampleReaderOptions, type AudioStageAccounting, type AudioStreamProperties, type AudioTrackDescriptor, type AudioTrackInfo, AvDriftAnalyzer, type AvDriftOptions, type AvDriftReport, type AvSyncCheckpoint, AvSyncEngine, type AvSyncEvidence, AvSyncMeasurer, type AvSyncOperationalBand, type AvSyncOptions, type AvSyncPolicy, type AvSyncStatus, type AvSyncTrackTimeline, type AvSyncValidationOptions, type AvSyncValidationResult, AvSyncValidator, type AvcCandidate, AvcCodecSelector, type AvcDecoderConfiguration, type AvcEncoderSelectionOptions, AvcSampleAdapter, type BackendCapabilities, type BackendEvaluationRecord, BackendRegistry, type BackendSelectionDecision, type BackendSelector, type BackendTranscodeRequest, type BackendTranscodeResult, type BaseWorkerMessage, type BatchProcessOptions, type BatteryPreference, type BenchmarkCompressionMetrics, type BenchmarkInputMetrics, type BenchmarkIntegrityMetrics, type BenchmarkMemoryMetrics, type BenchmarkOutputMetrics, type BenchmarkPerformanceMetrics, type BenchmarkTimingMetrics, type BenchmarkValidationReport, BoundedCandidateGenerator, BoundedFrameQueue, type BoundedFrameQueueOptions, BoundedReplanPolicy, BoundedStreamReader, type Branded, BrowserAdaptivePlaybackAdapter, type BrowserAdaptivePlaybackAdapterOptions, BrowserBlobPayload, BrowserCapabilityDetector, BrowserCapabilityProbe, type BrowserCapabilitySnapshot, BrowserFetchDeliveryAdapter, BrowserMediaAnalyzer, type BrowserMediaAnalyzerOptions, BrowserMediaRuntime, type BrowserMediaRuntimeOptions, BrowserMediaValidationAdapter, BrowserNetworkObserver, type BrowserPlatformContext, BrowserPlaybackAdapter, type BrowserPlaybackAdapterOptions, BrowserSourceAdapter, BrowserVideoTranscoderAdapter, type BufferCriticalEvent, type BufferDecision, type BufferEvaluationContext, type BufferEvaluationResult, type BufferLowEvent, BufferPolicy, type BufferSignal, type BufferTargetsConfig, type BufferWindow, type BufferedTimeRange, type BufferingSnapshot, BufferingTracker, type BuildInitOptions, type BuildSampleIndexOptions, type ByteRange, type ByteReadablePayload, CONSERVATIVE_SELECTION_POLICY, CONSERVATIVE_SWITCH_POLICY, type CalibrationEvidenceContentCharacteristics, type CalibrationEvidenceItem, type CalibrationEvidenceMeasuredResults, type CalibrationEvidenceScope, type CalibrationEvidenceSourceCharacteristics, type CanaryExecutionOptions, type CanarySampleRecord, type CancelAckMessage, type CancelResult, CancellationController, type CancellationSignal, type CancelledEvent, type CandidateClassification, type CandidateEncodingSpec, type CandidateEvaluationInput, CandidateGenerationError, type CandidatePlanSpec, type CandidateTier, type CapabilityDetectorOptions, type CapabilityProfile, type CheckDeliveredDataOptions, type CheckSegmentRequestOptions, type ChromiumCanaryReport, type ChromiumCanaryStatus, ChromiumWebCodecsCanary, type ChunkLike, type ClassifiedOperation, type CmafValidationPolicy, type CmafValidationProfile, type CmafValidationResult, CmafValidator, type CodecSupportResult, type ComparativeMetricRow, type CompatibilityStatus, type CompatibilityValidationOptions, type CompletedEvent, type CompressionEvaluation, type ContentClassification, type ContentComplexitySignals, type CpuMemoryHandle, type CpuPreference, type CreateManifestOptions, type CreatePackagingPlanOptions, type CreatePhysicalPackagingPlanOptions, type CreateRuntimePolicyOptions, type CreateSegmentDeliveryRuntimeOptions, type CttsEntry, DEFAULT_ADAPTIVE_VOD_POLICY, DEFAULT_BALANCED_POLICY, DEFAULT_PLAYBACK_CAPABILITIES, DEFAULT_SWITCH_POLICY, DIRECT_UPLOAD_PROGRESS_POLICY, type DashMpdOptions, DashVodManifestGenerator, type DecoderOptions, DefaultBackendSelector, type DefaultBackendSelectorOptions, DeliveryController, type DeliveryControllerOptions, DeliveryEventEmitter, type DeliveryEventListener, type DeliveryEventMap, type DeliveryEventSubscription, type DeliveryEventType, DeliveryIntegrityValidator, type DeliveryRequest, type DeliveryResponse, type DeliveryRetryConfig, DeliveryRetryPolicy, type DeliverySourceAdapter, DeliveryTelemetryCollector, type DeliveryTelemetrySnapshot, DemuxDecoderPipeline, type DemuxDecoderPipelineOptions, type DemuxedSample, type DeviceClass, type DimensionEvaluation, type DimensionThresholds, type DimensionWeights, type DisposeAckMessage, type DisposeWorkerCommand, type DisposedEvent, type DuplicateRegistrationPolicy, type ElstEntry, type EncodedAudioChunkLike, type EncodedChunkLike, type EncodedMediaSample, type EncoderOptions, type EngineLifecycleState, type EngineProcessingResult, type EvaluateBufferOptions, type EventFilter, type EventId, EvidenceApplicabilityEvaluator, type EvidenceApplicabilityReport, type EvidenceLevel, type ExecuteSeekOptions, type ExecutionAttempt, type ExecutionCapabilities, ExecutionController, type ExecutionControllerOptions, ExecutionDiagnosticsClassifier, type ExecutionFinalStatus, type ExecutionHandle, ExecutionOrchestrator, type ExecutionOrchestratorParams, type ExecutionResult, type ExecutionState, ExecutionStateMachine, type ExecutionStrategyPlan, type ExperimentCandidateResult, FAST_TRIM_PROGRESS_POLICY, type FailedEvent, type FeedbackEvaluationOutcome, type FeedbackEvaluationResult, type FirstAudioDataInfo, type FirstVideoFrameInfo, type FixtureClassification, type FixtureDescriptor, type FixtureExpectedCategory, type FixtureRole, type FixtureSizeCategory, type ForensicAccountingReport, ForensicFrameTracker, FragmentBoundaryPlanner, type FragmentBoundaryPlannerOptions, type FragmentValidationReport, FragmentValidator, FrameAccountant, type FrameAccountingCounts, type FrameAccountingSummary, type FrameAccountingViolation, type FrameIntegrityEvidence, FrameIntegrityMeasurer, FrameLifecycleError, type FrameLike, type FrameMemoryEstimationOptions, FrameMemoryEstimator, type FramePacingMode, type FramePixelData, FramePresentationObserver, type FramePresentationSnapshot, type FrameProcessingOptions, type FrameRatePolicy, type FrameRatePolicyMode, FrameScheduler, type FrameSchedulerOptions, GENERATION_OPERATION_TYPES, type GeneratedManifests, type GenerationOperationType, type GenerationToken, type H264LevelDefinition, H264_LEVELS, type HTMLMediaElementLike, type HardwareAccelerationSupport, type HdrInfo, type HlsMasterPlaylistOptions, type HlsMediaPlaylistOptions, HlsVodManifestGenerator, type IAdaptiveVodSession, type IBrowserCapabilityProbe, type IFramePresentationObserver, IMAGE_PROCESSING_PROGRESS_POLICY, type IMediaElementBridge, type IMediaSourceManager, type ISourceBufferAppender, type ImageCharacteristics, type ImageProcessingDelegate, ImageProcessor, InMemoryBytePayload, InMemoryPersistenceAdapter, InMemorySegmentCache, type InMemorySegmentCacheOptions, IndexedDbPersistenceAdapter, type IndexedDbPersistenceOptions, type InitAckMessage, type InitBuildResult, type InitSegmentLoadedEvent, type InitSegmentSourceType, InitSegmentWriter, type InitSegmentWriterOptions, type InitWorkerCommand, type InitialRepresentationSelectedEvent, InitializationBuilder, type InitializationSegment, InsufficientAnalysisError, InvalidQualityContractError, InvalidStateTransitionError, type IsobmffMetadata, IsobmffParser, LEGAL_OPERATION_TRANSITIONS, type LadderPreset, type LifecycleStage, type MainToWorkerMessage, type ManifestGeneratorPort, type ManifestOptions, type ManifestRepresentationSummary, ManifestSerializer, ManifestValidator, type MediaAnalysis, type MediaAnalyzerPort, type MediaArtifact, type MediaArtifactId, type MediaAsset, type MediaAssetId, type MediaBridgeEvent, type MediaBridgeEventType, type MediaCompatibilityReport, MediaCompatibilityValidator, MediaElementBridge, MediaEngine, type MediaEngineConfig, MediaFragmentWriter, type MediaFragmentWriterOptions, type MediaInputSource, type MediaOperation, type MediaOperationId, type MediaOperationKind, type MediaPayload, type MediaPayloadKind, type MediaPlannerPort, type MediaProcessingBackend, MediaProcessor, type MediaProcessorOptions, type MediaProcessorPort, type MediaRepresentation, type MediaRuntime, type MediaSegment, type MediaSource, type MediaSourceLifecycleState, type MediaSourceLike, MediaSourceManager, type MediaSourceSnapshot, type MediaSourceType, type MediaStorageAdapter, type MediaSupportLevel, type MediaSupportQuery, type MediaSupportResult, MediaTimeline, type MediaType, type MediaValidationProbePort, MediaValidator, type MediaValidatorPort, type MemoryBudgetComputeParams, MemoryBudgetExceededError, type MemoryBudgetLimits, MemoryBudgetPolicy, type MemoryEstimationResult, type MotionClassification, Mp4AudioDemuxer, Mp4Demuxer, Mp4Muxer, type MsePlatformContext, type MuxerAudioTrackConfig, type MuxerTrackConfig, type NetworkChangeListener, NetworkConditionObserver, type NetworkConditionSnapshot, type NetworkEffectiveType, type NetworkPreference, type NetworkType, type NormalizedDeliverySignals, type NormalizedMediaError, type NormalizedPlaybackSignals, type NormalizedRuntimeSignals, type OperationContext, type OperationContextOptions, type OperationEventListener, OperationEventPublisher, type OperationEventPublisherOptions, type OperationHandle, type OperationLifecycleEvent, type OperationLifecycleEventType, type OperationOrchestrationResult, OperationOrchestrator, type OperationPersistencePort, type OperationPriority, type OperationProgress, type OperationState, OperationStateMachine, type OperationStateMachineOptions, type OperationStatusSnapshot, type OptimizationObjective, type OutputPayload, type OutputPayloadKind, PRIORITY_AGING_RATES, PRIORITY_BASE_WEIGHTS, type PackagePhysicalRepresentationOptions, type PackageRepresentationOptions, type PackagedRepresentationResult, type PackagingCapabilities, PackagingCapabilityProbe, type PackagingDescriptor, PackagingDescriptorBuilder, type PackagingFormat, type PackagingPlan, PackagingPlanBuilder, PackagingProviderRegistry, PackagingRegistry, type PackagingRequest, type PackagingResult$1 as PackagingResult, type PackagingStatus, type PackagingStrategy, type PackagingTrackMode, type PackagingType, type ValidationIssue as PackagingValidationIssue, type PackagingValidationPolicy, type PackagingValidationResult, PackagingValidator, type ParsedSampleTables, type ParsedSegmentKey, type ParsedTrackInfo, type PauseResult, type PausedEvent, type PerformanceEvidence, type PersistedOperationRecord, type PhysicalFragment, type PhysicalInitialization, type PhysicalPackageResult, type PhysicalPackagedRepresentationResult, type PhysicalPackagingCapability, type PhysicalPackagingMode, type PhysicalPackagingPlan, PhysicalPackagingPlanBuilder, type PhysicalValidationResult as PhysicalPackagingValidationResult, PhysicalPackagingValidator, PhysicalRepresentationPackager, PhysicalVideoValidator, PhysicalVodPackager, Pipeline, type PipelineDependencies, PipelineWorkerController, type PipelineWorkerControllerOptions, PipelineWorkerPool, type PipelineWorkerPoolOptions, PlanExecutor, type PlanExecutorOptions, type PlanInput, type PlanOptions, type PlanPrefetchOptions, type PlaneSizeBreakdown, type PlanningReason, type PlanningReasonCode, type PlaybackAdapterEventListener, PlaybackBufferCoordinator, type PlaybackBufferedRange, type PlaybackBufferingPayload, type PlaybackCapabilities, PlaybackController, type PlaybackControllerOptions, type PlaybackDeliveryMode, type PlaybackEngineAdapter, PlaybackEventEmitter, type PlaybackEventListener, type PlaybackEventMap, type PlaybackEventSubscription, type PlaybackEventType, type PlaybackMediaSource, type PlaybackMetadataPayload, type PlaybackQoS, PlaybackQoSEngine, type PlaybackQualityEvidence, type PlaybackRecoveryPayload, type PlaybackSeekPayload, type PlaybackSourceKind, PlaybackSourceResolver, type PlaybackStallPayload, type PlaybackState, PlaybackStateMachine, type PlaybackStateSnapshot, type PlaybackStreamDescriptor, type PlaybackTelemetry, PlaybackTelemetryCollector, PlaybackTelemetryProbe, type PlaybackTelemetryStatus, type PlaybackTimePayload, type PlayingEvent, type PrefetchRequest, PriorityQueue, type PriorityQueueOptions, type ProcessOptions, type ProcessedFrameResult, type ProcessingBackend, type ProcessingMetrics, type ProcessingPlan, type ProcessingPlanId, ProcessingPlanner, type ProcessingResult, type ProcessingState, type ProcessingTimePreference, ProgressCalculator, type ProgressCalculatorOptions, type ProgressPolicy, type ProgressSnapshot, type ProgressUpdate, type ProgressWeightPolicy, QoSAggregator, QoSAnalyzer, type QoSClassification, QoSClassifier, type QoSConfidence, type QoSConfig, type QoSDiagnostic, type QoSDiagnosticSeverity, QoSDiagnosticsEngine, type QoSDimension, QoSEventEmitter, type QoSEventListener, type QoSEventMap, type QoSEventSubscription, type QoSEventType, type QoSObservationInput, type QoSRecommendation, type QoSRootCause, type QoSSignal, type QoSSnapshot, type QoSUpdatedEvent, type QualityCalibrationExperiment, QualityCertificateBuilder, type QualityContract, QualityContractBuilder, type QualityDiagnostic, type QualityEvaluationResult, QualityEvaluator, type QualityEvidence, QualityExperimentReporter, QualityExperimentRunner, type QualityFailureCategory, type QualityGateEvaluation, type QualityGateVerdict, QualityGateway, type QualityMeasurementParams, QualityPerformanceProfiler, QualityPlanner, type QualityPlanningParams, type QualityPolicy, type QualityProcessingPlan, type QualityReplanningParams, type QualityTargetPreset, QueueCancelledError, QueueClosedError, QueueDeduplicator, type QueueEntry, type QueueJob, type QueueJobId, type QueueState, type QueueTelemetry, type RawPlaybackTelemetry, type ReadyEvent, RealMediaBenchmarkCalculator, RealMediaBenchmarkReporter, type RealMediaBenchmarkResult, type RealMediaFixtureDescriptor, RealMediaFixtureHarness, type RebufferEndedEvent, type RebufferOperationContext, type RebufferRecoveryInput, type RebufferRecoveryOutcome, type RebufferRecoveryResult, type RebufferStartedEvent, type RecommendedAction, type RecoveryAction, type RecoveryClassification, RecoveryEngine, type RecoveryEngineOptions, type RecoveryScanResult, type RecoveryStrategy, type RenditionConstraints, RenditionEventEmitter, type RenditionEventListener, type RenditionEventMap, type RenditionEventSubscription, type RenditionEventType, type RenditionExecutionItem, type RenditionExecutionMode, type RenditionExecutionPolicy, type RenditionExecutionStatus, type RenditionOrchestrationStatus, RenditionOrchestrator, type RenditionOrchestratorOptions, type RenditionPlan, RenditionPlanner, type RenditionProcessorContext, type RenditionProcessorOutput, type RenditionProcessorPort, type RenditionResult, type RenditionTarget, ReplanLimitExceededError, type ReplanningDirective, type Representation, RepresentationCatalog, type RepresentationCatalogConfig, type RepresentationCertificationState, type RepresentationCompatibility, type RepresentationConstraints, type RepresentationContainer, type RepresentationFilter, type RepresentationId, type RepresentationIdentity, RepresentationIdentityHelper, type RepresentationLifecycleState, RepresentationMatcher, type RepresentationMediaType, RepresentationPackager, type RepresentationQualitySummary, type RepresentationSelectionContext, type RepresentationSelectionDecision, type RepresentationSet, type RepresentationSetId, type SwitchPolicy as RepresentationSwitchPolicy, type RepresentationSwitchRequest, type RequestedRenditionSpec, type ResolutionPolicy, type ResolutionPolicyMode, type ResolvedAvcEncoderConfig, type ResourceCapacity, ResourceGovernor, type ResourcePolicy, type ResourceRequirements, type ResumeResult, type RetryPolicy, type RootCauseAttribution, type RuntimePlatform, type RuntimePolicy, type RuntimeSystemMetrics, type RuntimeTelemetrySnapshot, type RuntimeTimerHandle, type RuntimeWorkerChannel, type SampleFragmentGroup, type SampleIndex, SampleIndexBuilder, type SampleIndexEntry, type SampleInspectionResult, type SampleTableInfo, SampleTableParser, type SampleTimingEntry, type SampleTimingInfo, type SampledFrameMetrics, type ScheduleSegmentOptions, Scheduler, type SchedulerConfig, type SchedulerOptions, type SchedulingDecision, type SeekCompletedEvent, SeekCoordinator, type SeekOperationContext, type SeekOrchestrationInput, type SeekOrchestrationOutcome, type SeekOrchestrationResult, type SeekRequest, type SeekResult, type SeekStartedEvent, SegmentBoundaryPolicy, type SegmentBoundaryPolicyOptions, SegmentCacheManager, type SegmentCacheManagerOptions, type SegmentCachePort, type SegmentCertificationState, type SegmentDeliveryPriority, type SegmentDeliveryResult, SegmentDeliveryRuntime, type SegmentDeliveryState, type SegmentDeliveryTask, SegmentIdentityBuilder, SegmentIndex, SegmentIntegrityChecker, type SegmentInterval, SegmentOutputValidator, SegmentPrefetcher, type SegmentRequest, SegmentRequestValidator, type SegmentResponse, SegmentScheduler, type SegmentSourceType, SegmentTimeline, type SegmentTimelineOptions, SegmentValidator, type SegmenterOptions, type SegmenterResult, type SelectionCandidate, type SelectionContext, type SelectionDecisionType, SelectionEngine, type SelectionEngineOptions, type SelectionEvaluatedEvent, SelectionEventEmitter, type SelectionEventListener, type SelectionEventMap, type SelectionEventSubscription, type SelectionEventType, type SelectionEvidence, SelectionHistory, type SelectionHistoryEntry, type SelectionPolicy, type SelectionPolicyMode, SelectionPolicyValidator, type SelectionReasonCode, SelectionScorer, type SelectionTriggerType, type SerializedVmeError, type SessionCommandOutcome, type SessionInitializedEvent, type SessionSeekOptions, type SessionSeekResult, type SessionStartupOptions, type SessionStartupResult, type SessionSwitchOptions, type SessionSwitchResult, type SourceBufferAppendOutcome, type SourceBufferAppendResult, SourceBufferAppender, type SourceBufferLike, type SourceBufferRemoveResult, type SourceMediaDescriptor, type SourceRecoveryStatus, type SourceReferenceMetadata, type StallAttribution, StallDetector, type StallEnvironmentContext, type StallEventDetails, StallRecoveryManager, type StartupBufferingEvent, type StartupContext, type StartupExecutionInput, type StartupExecutionResult, type StateTransitionRecord$1 as StateTransitionRecord, type StorageLocation, type StorageReference, type StorageReferenceId, StrategicFrameSampler, type StrategicSamplingPlan, type StreamBoundaryOptions, type StreamBoundaryReport, StreamBoundaryValidator, type StreamReaderOptions, type StreamingManifest, StreamingManifestBuilder, type MediaSegment$1 as StreamingMediaSegment, type StreamingProtocol, type StscEntry, type SttsEntry, type SubmitOperationRequest, type SupportedMediaKind, type SwitchBlockReason, type SwitchCompletedEvent, type SwitchCoordinatorContext, type SwitchDecision, SwitchEventEmitter, type SwitchEventListener, type SwitchEventMap, type SwitchEventSubscription, type SwitchEventType, type SwitchFailedEvent, SwitchHistory, type SwitchHistoryRecord, type SwitchMode, type SwitchOperationContext, type SwitchOrchestrationInput, type SwitchOrchestrationOutcome, type SwitchOrchestrationResult, SwitchPolicyValidator, type SwitchRequestedEvent, type SwitchState, type SwitchTrigger, type SwitchVerificationResult, SwitchVerifier, type SwitchablePlaybackPort, SwitchingCoordinator, type SwitchingCoordinatorOptions, TERMINAL_OPERATION_STATES, THUMBNAIL_GENERATION_PROGRESS_POLICY, type TargetAudioPlan, type TargetOutputSpec, type TargetVideoPlan, type TelemetryErrorCategory, type ThermalPreference, ThroughputEstimator, type ThroughputEstimatorConfig, type ThroughputSample, type ThroughputSignal, type ThumbnailItem, type ThumbnailKind, type ThumbnailOptions, type ThumbnailResult, type TimeRangesLike, type TimelineGap, type TimelineIssueSeverity, type TimelineOverlap, type TimelineValidationResult, type TimestampAnomaly, type TimestampAnomalyType, type TimestampEntry, TimestampForensicsAnalyzer, type TimestampForensicsResult, TimestampTracker, type TimingMode, type TimingSignature, TimingSignatureExtractor, type TrackInitDescriptor, type TrackSampleGroup, type TrackTimingDescriptor, TrackTimingResolver, type TrackTimingResolverOptions, type TranscodeCancelCommand, type TranscodeErrorMessage, type TranscodePerformanceMetrics, type TranscodeProgressMessage, type TranscodeProgressPayload, type TranscodeStartCommand, type TranscodeSuccessMessage, type TranscodeSuccessPayload, type TransformationCategory, TransformationInvariant, type TransformationInvariantDescriptor, UniversalMediaEngine, type UploadJob, type UploadJobId, type UploadMetadata, type UploadOptions, type UploadResult, type UploadState, VIDEO_TRANSCODE_PROGRESS_POLICY, VME_VERSION, type ValidateDeliveryIntegrityOptions, type ValidateOptions, type ValidateSegmentRequestOptions, type ValidationCategory, type ValidationCheck, type ValidationIssue$1 as ValidationIssue, type ValidationIssueCategory, type ValidationMetrics, type ValidationResult, type ValidationSeverity, type ValidationStatus, type VerificationLevel, type VideoCharacteristics, VideoDecoderLifecycle, type VideoDemuxer, type VideoDimensions, VideoEncoderLifecycle, type VideoFrameCallbackMetadataLike, VideoFrameLifecycleManager, VideoFrameProcessor, type VideoMuxer, type VideoOrientation, VideoOrientationAuthority, type VideoProcessingDelegate, VideoProcessor, VideoSampleReader, type VideoSampleReaderOptions, type VideoStageAccounting, type VideoTrackInfo, type VideoTranscoderExecutionResult, VideoTranscoderPipeline, type VideoTranscoderPort, type VideoTranscoderResult, type VisualQualityEvidence, type VisualQualityFloor, VisualQualityMeasurer, type VisualQualityVerdict, type VmeColorSpaceMetadata, type VmeEngineInfo, type VmeEngineOptions, VmeError, type VmeErrorCategory, type VmeErrorDetails, type VmeEvent, type VmeEventSink, type VmeEventType, VmeFrame, type VmeFrameHandle, type VmeFrameInit, type VmeFrameState, type VmePixelFormat, type VmeQualityCertificate, VodPackager, type VodPackagerExecutionOptions, type VodPackagingResult, VodRuntimeEventEmitter, type VodRuntimeEventListener, type VodRuntimeEventMap, type VodRuntimeEventSubscription, type VodRuntimeEventType, VodRuntimePolicy, type VodRuntimeSession, VodRuntimeTelemetry, VodSegmenter, WORKER_PROTOCOL_VERSION, type WasmBufferHandle, WebCodecsDirectBackend, type WebCodecsDirectBackendOptions, type WebCodecsFrameHandle, WebCodecsProbe, WebCodecsWorkerBackend, type WebCodecsWorkerBackendOptions, type WorkerLifecycleState, type WorkerMessage, type WorkerMessageType, WorkerPipelineExecutor, type WorkerSourceDescriptor, type WorkerToMainMessage, assertLegalTransition, calculateEffectivePriority, createEventId, createMediaArtifactId, createMediaAssetId, createMediaOperationId, createMessageId, createOperationContext, createProcessingPlanId, createQueueJobId, createRepresentationId, createRepresentationSetId, createStorageReferenceId, createUploadJobId, deserializeVmeError, getDefaultWorkerUrl, getEngineInfo, isLegalTransition, isTerminalState, isWorkerMessage, serializeVmeError, validatePersistedRecord, validatePlaybackBufferedRange, validateWorkerMessage };
