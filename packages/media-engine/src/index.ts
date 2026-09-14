/**
 * Universal Media Engine (VME)
 * Standalone, reusable, production-grade media processing platform.
 * Core API, orchestration engine, adapters, ports, and domain contract exports.
 */

// Foundation Metadata
export const VME_VERSION = '1.0.0';

export interface VmeEngineInfo {
  readonly name: string;
  readonly version: string;
}

export function getEngineInfo(): VmeEngineInfo {
  return {
    name: 'Universal Media Engine',
    version: VME_VERSION,
  };
}

// Media Engine Runtime Facade & Config
export { UniversalMediaEngine, MediaEngine } from './engine.js';
export type {
  VmeEngineOptions,
  MediaEngineConfig,
  MediaInputSource,
  EngineProcessingResult,
  MediaSegment,
  AnalyzeOptions,
  PlanOptions,
  ProcessOptions,
  BatchProcessOptions,
  ValidateOptions,
  ThumbnailOptions,
  UploadOptions,
  UploadMetadata,
  UploadResult,
} from './config.js';

// Dependency Inversion Ports
export type { MediaAnalyzerPort } from './ports/analyzer.port.js';
export type { MediaPlannerPort, PlanInput } from './ports/planner.port.js';
export type { MediaProcessorPort } from './ports/processor.port.js';
export type {
  VideoTranscoderExecutionResult,
  VideoTranscoderPort,
} from './ports/video-transcoder.port.js';
export type { MediaValidatorPort, MediaValidationProbePort } from './ports/validator.port.js';
export type { MediaStorageAdapter } from './ports/storage.port.js';
export type { VmeEventSink } from './ports/event-sink.port.js';

// Concrete Adapters, Planners & Processors
export { BrowserCapabilityDetector } from './adapters/browser-capability.detector.js';
export type { CapabilityDetectorOptions } from './adapters/browser-capability.detector.js';
export { BrowserBlobPayload, BrowserSourceAdapter } from './adapters/browser-source.adapter.js';
export { BrowserVideoTranscoderAdapter } from './adapters/browser/browser-video-transcoder.adapter.js';
export { BrowserMediaValidationAdapter } from './adapters/browser/browser-validation.adapter.js';
export { BrowserMediaAnalyzer } from './adapters/browser-media.analyzer.js';
export type { BrowserMediaAnalyzerOptions } from './adapters/browser-media.analyzer.js';
export { ProcessingPlanner } from './planning/planner.js';
export type {
  ContentClassification,
  DeviceClass,
  MotionClassification,
} from './planning/planner.js';
export { VideoOrientationAuthority } from './orientation/video-orientation.js';
export type {
  VideoOrientation,
  VideoDimensions,
} from './orientation/video-orientation.js';
export { MediaProcessor } from './processor/processor.js';
export type { MediaProcessorOptions } from './processor/processor.js';
export { PlanExecutor } from './processor/execution/executor.js';
export type { PlanExecutorOptions } from './processor/execution/executor.js';
export { VideoProcessor } from './processor/video/video-processor.js';
export { AudioProcessor } from './processor/audio/audio-processor.js';
export { ImageProcessor } from './processor/image/image-processor.js';
export { ArtifactBuilder } from './processor/output/artifact-builder.js';
export { MediaValidator } from './validation/validator.js';
export { PhysicalVideoValidator } from './validation/video-validator.js';
export { SampleTableParser } from './validation/isobmff/sample-table-parser.js';
export type {
  ParsedSampleTables,
  SampleTableInfo,
  StscEntry,
} from './validation/isobmff/sample-table-parser.js';
export { SampleIndexBuilder } from './validation/isobmff/sample-index-builder.js';
export type {
  BuildSampleIndexOptions,
  SampleIndex,
  SampleIndexEntry,
} from './validation/isobmff/sample-index-builder.js';
export { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
export type {
  IsobmffMetadata,
  ParsedTrackInfo,
} from './validation/isobmff/isobmff-parser.js';
export { MediaCompatibilityValidator } from './validation/compatibility/media-compatibility-validator.js';
export type {
  CompatibilityStatus,
  CompatibilityValidationOptions,
  MediaCompatibilityReport,
  SampleInspectionResult,
} from './validation/compatibility/media-compatibility-validator.js';
export { RealMediaFixtureHarness } from './validation/compatibility/fixture-harness.js';
export type {
  FixtureClassification,
  FixtureDescriptor,
  FixtureSizeCategory,
  FixtureRole,
} from './validation/compatibility/fixture-harness.js';
export { ChromiumWebCodecsCanary } from './validation/canary/chromium-webcodecs-canary.js';
export type {
  CanaryExecutionOptions,
  CanarySampleRecord,
  ChromiumCanaryReport,
  ChromiumCanaryStatus,
  FirstAudioDataInfo,
  FirstVideoFrameInfo,
} from './validation/canary/chromium-webcodecs-canary.js';

// Real Media Benchmark Infrastructure (VME-2C)
export {
  RealMediaBenchmarkCalculator,
  RealMediaBenchmarkReporter,
} from './benchmarks/real-media-benchmark.js';
export type {
  FixtureExpectedCategory,
  RealMediaFixtureDescriptor,
  BenchmarkInputMetrics,
  BenchmarkOutputMetrics,
  BenchmarkCompressionMetrics,
  BenchmarkPerformanceMetrics,
  BenchmarkIntegrityMetrics,
  BenchmarkTimingMetrics,
  BenchmarkValidationReport,
  BenchmarkMemoryMetrics,
  RealMediaBenchmarkResult,
  CompressionEvaluation,
} from './benchmarks/real-media-benchmark.js';


// Real Browser Media Runtime Foundation (Milestones 6.1 - 6.5)
export { WebCodecsProbe } from './adapters/browser/webcodecs/webcodecs-probe.js';
export type { CodecSupportResult } from './adapters/browser/webcodecs/webcodecs-probe.js';
export { VideoFrameLifecycleManager } from './adapters/browser/webcodecs/frame-lifecycle.js';
export type { FrameLike } from './adapters/browser/webcodecs/frame-lifecycle.js';
export { VideoDecoderLifecycle } from './adapters/browser/webcodecs/decoder-lifecycle.js';
export type { DecoderOptions } from './adapters/browser/webcodecs/decoder-lifecycle.js';
export { VideoEncoderLifecycle } from './adapters/browser/webcodecs/encoder-lifecycle.js';
export type { ChunkLike, EncoderOptions } from './adapters/browser/webcodecs/encoder-lifecycle.js';
export { AudioDecoderLifecycle } from './adapters/browser/webcodecs/audio-decoder-lifecycle.js';
export type {
  AudioDataLike,
  AudioDecoderOptions,
} from './adapters/browser/webcodecs/audio-decoder-lifecycle.js';
export { AudioEncoderLifecycle } from './adapters/browser/webcodecs/audio-encoder-lifecycle.js';
export type {
  EncodedAudioChunkLike,
  AudioEncoderOptions,
} from './adapters/browser/webcodecs/audio-encoder-lifecycle.js';
export { TimestampTracker } from './adapters/browser/timing/timestamp-tracker.js';
export type { TimestampEntry } from './adapters/browser/timing/timestamp-tracker.js';
export {
  TimingSignatureExtractor,
} from './validation/timing/timing-signature.js';
export type {
  TimingMode,
  TimingSignature,
  SampleTimingEntry,
} from './validation/timing/timing-signature.js';
export {
  TimestampForensicsAnalyzer,
} from './validation/timing/timestamp-forensics.js';
export type {
  TimelineIssueSeverity,
  TimestampAnomalyType,
  TimestampAnomaly,
  TimestampForensicsResult,
} from './validation/timing/timestamp-forensics.js';
export {
  StreamBoundaryValidator,
} from './validation/boundary/stream-boundary-validator.js';
export type {
  StreamBoundaryOptions,
  StreamBoundaryReport,
} from './validation/boundary/stream-boundary-validator.js';
export {
  AvDriftAnalyzer,
} from './validation/sync/av-drift-analyzer.js';
export type {
  AvSyncCheckpoint,
  AvDriftOptions,
  AvDriftReport,
} from './validation/sync/av-drift-analyzer.js';
export { AvSyncEngine } from './adapters/browser/timing/av-sync-engine.js';
export type { AvSyncOptions, AvSyncStatus } from './adapters/browser/timing/av-sync-engine.js';
export { BoundedStreamReader } from './adapters/browser/streams/stream-reader.js';
export type { StreamReaderOptions } from './adapters/browser/streams/stream-reader.js';
export type {
  DemuxedSample,
  VideoDemuxer,
  VideoTrackInfo,
} from './adapters/browser/demux/video-demuxer.js';
export { VideoSampleReader } from './adapters/browser/demux/video-sample-reader.js';
export type { VideoSampleReaderOptions } from './adapters/browser/demux/video-sample-reader.js';
export { AvcSampleAdapter } from './adapters/browser/demux/avc-sample-adapter.js';
export type { AvcDecoderConfiguration } from './adapters/browser/demux/avc-sample-adapter.js';
export {
  AvcCodecSelector,
  H264_LEVELS,
} from './adapters/browser/codecs/avc-codec-selector.js';
export type {
  H264LevelDefinition,
  AvcEncoderSelectionOptions,
  ResolvedAvcEncoderConfig,
  AvcCandidate,
} from './adapters/browser/codecs/avc-codec-selector.js';
export { AudioSampleReader } from './adapters/browser/demux/audio-sample-reader.js';
export type { AudioSampleReaderOptions } from './adapters/browser/demux/audio-sample-reader.js';
export { AacSampleAdapter } from './adapters/browser/demux/aac-sample-adapter.js';
export type { AacDecoderConfiguration } from './adapters/browser/demux/aac-sample-adapter.js';
export { TrackTimingResolver, MediaTimeline } from './adapters/browser/demux/track-timing-resolver.js';
export type {
  SampleTimingInfo,
  TrackTimingResolverOptions,
} from './adapters/browser/demux/track-timing-resolver.js';
export type {
  CttsEntry,
  SttsEntry,
} from './validation/isobmff/sample-table-parser.js';
export type { ElstEntry } from './validation/isobmff/isobmff-parser.js';
export { Mp4Demuxer } from './adapters/browser/demux/mp4-demuxer.js';
export { Mp4AudioDemuxer } from './adapters/browser/demux/mp4-audio-demuxer.js';
export type {
  AudioDemuxedSample,
  AudioTrackInfo,
} from './adapters/browser/demux/mp4-audio-demuxer.js';
export { DemuxDecoderPipeline } from './adapters/browser/pipeline/demux-decoder-pipeline.js';
export type { DemuxDecoderPipelineOptions } from './adapters/browser/pipeline/demux-decoder-pipeline.js';
export { VideoFrameProcessor } from './adapters/browser/frame/video-frame-processor.js';
export type {
  FrameProcessingOptions,
  ProcessedFrameResult,
} from './adapters/browser/frame/video-frame-processor.js';
export { FrameScheduler } from './adapters/browser/frame/frame-scheduler.js';
export type { FrameSchedulerOptions } from './adapters/browser/frame/frame-scheduler.js';
export type {
  EncodedChunkLike,
  MuxerAudioTrackConfig,
  MuxerTrackConfig,
  VideoMuxer,
} from './adapters/browser/mux/video-muxer.js';
export { Mp4Muxer } from './adapters/browser/mux/mp4-muxer.js';
export { VideoTranscoderPipeline } from './adapters/browser/pipeline/video-transcoder-pipeline.js';
export type { VideoTranscoderResult } from './adapters/browser/pipeline/video-transcoder-pipeline.js';

// Orchestration Layer
export type { OperationContext, OperationContextOptions } from './orchestration/context.js';
export { createOperationContext } from './orchestration/context.js';
export { Pipeline } from './orchestration/pipeline.js';
export type { PipelineDependencies } from './orchestration/pipeline.js';
export { OperationOrchestrator } from './orchestration/orchestrator.js';
export type { OperationOrchestrationResult } from './orchestration/orchestrator.js';

// Strongly Typed Branded IDs
export type {
  Branded,
  EventId,
  MediaArtifactId,
  MediaAssetId,
  MediaOperationId,
  ProcessingPlanId,
  QueueJobId,
  RepresentationId,
  RepresentationSetId,
  StorageReferenceId,
  UploadJobId,
} from './id.js';

export {
  createEventId,
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  createProcessingPlanId,
  createQueueJobId,
  createRepresentationId,
  createRepresentationSetId,
  createStorageReferenceId,
  createUploadJobId,
} from './id.js';

// Domain Contracts
export type {
  ByteReadablePayload,
  MediaPayload,
  MediaPayloadKind,
  MediaSource,
  MediaSourceType,
  OutputPayload,
  OutputPayloadKind,
} from './source.js';
export type { MediaAsset } from './asset.js';
export type { MediaOperation, MediaOperationKind } from './operation.js';
export type { ArtifactProvenance, ArtifactRole, MediaArtifact } from './artifact.js';
export type {
  AudioStreamProperties,
  FramePacingMode,
  HdrInfo,
  MediaAnalysis,
  MediaType,
} from './analysis.js';
export type {
  CapabilityProfile,
  HardwareAccelerationSupport,
  NetworkType,
} from './capabilities.js';
export type { ProcessingPlan, TargetOutputSpec } from './plan.js';
export type {
  ProcessingMetrics,
  ProcessingResult,
  ThumbnailItem,
  ThumbnailKind,
  ThumbnailResult,
} from './result.js';
export type {
  ValidationCheck,
  ValidationCategory,
  ValidationIssue,
  ValidationIssueCategory,
  ValidationMetrics,
  ValidationResult,
  ValidationSeverity,
  ValidationStatus,
  VerificationLevel,
  TranscodePerformanceMetrics,
  QualityGateVerdict,
} from './validation.js';
export type { ProcessingState, QueueState, UploadState } from './state.js';
export type { OperationProgress } from './progress.js';
export type { StorageLocation, StorageReference } from './storage.js';
export type { QueueJob, UploadJob } from './jobs.js';
export type { VmeEvent, VmeEventType } from './events.js';
export type { Representation, RepresentationSet } from './representation.js';

// Execution & State Machine (VME-1D.1)
export type { OperationState, StateTransitionRecord } from './execution/state-machine/operation-state.js';
export { TERMINAL_OPERATION_STATES, isTerminalState } from './execution/state-machine/operation-state.js';
export { LEGAL_OPERATION_TRANSITIONS, isLegalTransition, assertLegalTransition } from './execution/state-machine/transition-matrix.js';
export { OperationStateMachine } from './execution/state-machine/operation-instance.js';
export type { OperationStateMachineOptions } from './execution/state-machine/operation-instance.js';

// Execution & Priority Queue (VME-1D.2)
export type { OperationPriority, QueueEntry } from './execution/queue/queue-entry.js';
export {
  PRIORITY_BASE_WEIGHTS,
  PRIORITY_AGING_RATES,
  calculateEffectivePriority,
} from './execution/queue/queue-entry.js';
export { PriorityQueue } from './execution/queue/priority-queue.js';
export type { PriorityQueueOptions } from './execution/queue/priority-queue.js';
export { QueueDeduplicator } from './execution/queue/deduplicator.js';

// Execution & Scheduler (VME-1D.3)
export type {
  ResourceCapacity,
  ResourceRequirements,
  SchedulerConfig,
  SchedulingDecision,
} from './execution/scheduler/resource-types.js';
export { ResourceGovernor } from './execution/scheduler/resource-governor.js';
export { Scheduler } from './execution/scheduler/scheduler.js';
export type { SchedulerOptions } from './execution/scheduler/scheduler.js';

// Execution & Progress / Events (VME-1D.4)
export type {
  LifecycleStage,
  ProgressPolicy,
  ProgressSnapshot,
  ProgressUpdate,
  ProgressWeightPolicy,
} from './execution/progress/progress-types.js';
export {
  DIRECT_UPLOAD_PROGRESS_POLICY,
  FAST_TRIM_PROGRESS_POLICY,
  IMAGE_PROCESSING_PROGRESS_POLICY,
  THUMBNAIL_GENERATION_PROGRESS_POLICY,
  VIDEO_TRANSCODE_PROGRESS_POLICY,
} from './execution/progress/progress-types.js';
export { ProgressCalculator } from './execution/progress/progress-calculator.js';
export type { ProgressCalculatorOptions } from './execution/progress/progress-calculator.js';
export type {
  OperationLifecycleEvent,
  OperationLifecycleEventType,
} from './execution/events/lifecycle-events.js';
export { OperationEventPublisher } from './execution/events/event-publisher.js';
export type {
  EventFilter,
  OperationEventListener,
  OperationEventPublisherOptions,
} from './execution/events/event-publisher.js';

// Execution & Persistence / Recovery (VME-1D.5)
export type {
  ClassifiedOperation,
  PersistedOperationRecord,
  RecoveryClassification,
  RecoveryScanResult,
  SourceRecoveryStatus,
  SourceReferenceMetadata,
} from './execution/persistence/persisted-record.js';
export { validatePersistedRecord } from './execution/persistence/persisted-record.js';
export type { OperationPersistencePort } from './execution/persistence/persistence-port.js';
export { InMemoryPersistenceAdapter } from './execution/persistence/in-memory-persistence.adapter.js';
export { RecoveryEngine } from './execution/persistence/recovery-engine.js';
export type { RecoveryEngineOptions } from './execution/persistence/recovery-engine.js';
export { IndexedDbPersistenceAdapter } from './adapters/browser/storage/indexeddb-persistence.adapter.js';
export type { IndexedDbPersistenceOptions } from './adapters/browser/storage/indexeddb-persistence.adapter.js';

// Execution & Control (VME-1D.6)
export type { CancellationSignal } from './execution/control/cancellation.js';
export { CancellationController } from './execution/control/cancellation.js';
export type { ExecutionCapabilities, ExecutionHandle } from './execution/control/execution-handle.js';
export type { CancelResult, PauseResult, ResumeResult } from './execution/control/control-result.js';
export { ExecutionController } from './execution/control/execution-control.js';
export type { ExecutionControllerOptions } from './execution/control/execution-control.js';

// Engine & SDK (VME-1D.7)
export type {
  EngineLifecycleState,
  OperationHandle,
  OperationStatusSnapshot,
  SubmitOperationRequest,
} from './sdk/engine-types.js';

// Errors & Policies
export type { VmeErrorCategory, VmeErrorDetails } from './errors.js';
export { VmeError } from './errors.js';
export type {
  BatteryPreference,
  CpuPreference,
  NetworkPreference,
  ProcessingTimePreference,
  QualityPolicy,
  QualityTargetPreset,
  ResourcePolicy,
  RetryPolicy,
  ThermalPreference,
} from './policies.js';

// Quality Measurement & Evidence Foundation (VME-2J)
export type {
  AudioFidelityVerdict,
  AudioQualityEvidence,
  AvSyncEvidence,
  AvSyncOperationalBand,
  EvidenceLevel,
  FrameIntegrityEvidence,
  PerformanceEvidence,
  PlaybackQualityEvidence,
  PlaybackTelemetryStatus,
  QualityDiagnostic,
  QualityEvidence,
  RootCauseAttribution,
  SampledFrameMetrics,
  VisualQualityEvidence,
  VisualQualityVerdict,
} from './quality/contracts/quality-evidence.js';
export type { VmeQualityCertificate } from './quality/contracts/quality-certificate.js';
export { QualityCertificateBuilder } from './quality/contracts/quality-certificate.js';
export { StrategicFrameSampler } from './quality/measurement/frame-sampler.js';
export type {
  AlignedFramePair,
  FramePixelData,
  StrategicSamplingPlan,
} from './quality/measurement/frame-sampler.js';
export { VisualQualityMeasurer } from './quality/measurement/visual-quality-measurer.js';
export { AudioQualityMeasurer } from './quality/measurement/audio-quality-measurer.js';
export type {
  AudioPcmBuffer,
  AudioTrackDescriptor,
} from './quality/measurement/audio-quality-measurer.js';
export { PlaybackTelemetryProbe } from './quality/measurement/playback-telemetry-probe.js';
export type { RawPlaybackTelemetry } from './quality/measurement/playback-telemetry-probe.js';
export { FrameIntegrityMeasurer } from './quality/measurement/frame-integrity-measurer.js';
export type { FrameAccountingCounts } from './quality/measurement/frame-integrity-measurer.js';
export { AvSyncMeasurer } from './quality/measurement/av-sync-measurer.js';
export type { TrackTimingDescriptor } from './quality/measurement/av-sync-measurer.js';
export { QualityPerformanceProfiler } from './quality/measurement/performance-profiler.js';
export { QualityGateway } from './quality/quality-gateway.js';
export type { QualityMeasurementParams } from './quality/quality-gateway.js';

// Quality Calibration & Experiments (VME-2K)
export type {
  CandidateClassification,
  CandidateEncodingSpec,
  ComparativeMetricRow,
  ExperimentCandidateResult,
  QualityCalibrationExperiment,
} from './quality/experiments/contracts/quality-experiment.js';
export { QualityExperimentRunner } from './quality/experiments/experiment-runner.js';
export type {
  CandidateEvaluationInput,
  SourceMediaDescriptor,
} from './quality/experiments/experiment-runner.js';
export { QualityExperimentReporter } from './quality/experiments/experiment-reporter.js';

// Adaptive Quality Planning (VME-2L)
export type {
  AudioQualityFloor,
  AvSyncPolicy,
  FrameRatePolicy,
  FrameRatePolicyMode,
  OptimizationObjective,
  QualityContract,
  ResolutionPolicy,
  ResolutionPolicyMode,
  VisualQualityFloor,
} from './quality/planning/contracts/quality-contract.js';
export { QualityContractBuilder } from './quality/planning/contracts/quality-contract.js';
export type {
  CandidateTier,
  ExecutionStrategyPlan,
  QualityProcessingPlan,
  TargetAudioPlan,
  TargetVideoPlan,
} from './quality/planning/contracts/processing-plan.js';
export type {
  CalibrationEvidenceContentCharacteristics,
  CalibrationEvidenceItem,
  CalibrationEvidenceMeasuredResults,
  CalibrationEvidenceScope,
  CalibrationEvidenceSourceCharacteristics,
  EvidenceApplicabilityReport,
} from './quality/planning/contracts/planning-evidence.js';
export { EvidenceApplicabilityEvaluator } from './quality/planning/evidence-applicability.js';
export { BoundedCandidateGenerator } from './quality/planning/candidate-generator.js';
export type {
  CandidatePlanSpec,
  ContentComplexitySignals,
} from './quality/planning/candidate-generator.js';
export { QualityPlanner } from './quality/planning/quality-planner.js';
export type {
  QualityPlanningParams,
  QualityReplanningParams,
} from './quality/planning/quality-planner.js';
export { BoundedReplanPolicy } from './quality/planning/replan-policy.js';
export type {
  QualityFailureCategory,
  ReplanningDirective,
} from './quality/planning/replan-policy.js';
export type {
  PlanningReason,
  PlanningReasonCode,
} from './quality/planning/planning-reasons.js';
export {
  CandidateGenerationError,
  InsufficientAnalysisError,
  InvalidQualityContractError,
  ReplanLimitExceededError,
} from './quality/planning/planning-errors.js';

// Quality-Controlled Execution Loop (VME-2M)
export type {
  ExecutionState,
} from './quality/execution/execution-state.js';
export {
  ExecutionStateMachine,
  InvalidStateTransitionError,
} from './quality/execution/execution-state.js';
export type {
  QualityEvaluationResult,
  QualityGateEvaluation,
} from './quality/execution/contracts/quality-evaluation.js';
export type {
  AttemptStatus,
  AttemptTimingBreakdown,
  ExecutionAttempt,
} from './quality/execution/contracts/execution-attempt.js';
export type {
  ExecutionFinalStatus,
  ExecutionResult,
} from './quality/execution/contracts/execution-result.js';
export { QualityEvaluator } from './quality/execution/quality-evaluator.js';
export { ExecutionDiagnosticsClassifier } from './quality/execution/execution-diagnostics.js';
export { ExecutionOrchestrator } from './quality/execution/execution-orchestrator.js';
export type {
  AttemptExecutionInput,
  AttemptExecutionOutput,
  AttemptProcessorFn,
  ExecutionOrchestratorParams,
} from './quality/execution/execution-orchestrator.js';

// Cross-Platform Runtime SPI & Processing Backends (VME-2O.1)
export type {
  MediaRuntime,
  RuntimePlatform,
  RuntimeSystemMetrics,
  RuntimeTimerHandle,
  RuntimeWorkerChannel,
} from './runtime/media-runtime.js';
export { BrowserMediaRuntime } from './runtime/browser/browser-runtime.js';
export type { BrowserMediaRuntimeOptions } from './runtime/browser/browser-runtime.js';
export type {
  AndroidSurfaceHandle,
  ApplePixelBufferHandle,
  CpuMemoryHandle,
  VmeFrameHandle,
  WasmBufferHandle,
  WebCodecsFrameHandle,
} from './backends/frame/frame-handles.js';
export type {
  AudioProcessingDelegate,
  BackendCapabilities,
  BackendTranscodeRequest,
  BackendTranscodeResult,
  ImageProcessingDelegate,
  MediaProcessingBackend,
  ProcessingBackend,
  SupportedMediaKind,
  VideoProcessingDelegate,
} from './backends/processing-backend.js';
export { WebCodecsDirectBackend } from './backends/webcodecs/webcodecs-direct-backend.js';
export type { WebCodecsDirectBackendOptions } from './backends/webcodecs/webcodecs-direct-backend.js';
export { BackendRegistry } from './backends/backend-registry.js';
export { DefaultBackendSelector } from './backends/backend-selector.js';
export type {
  BackendEvaluationRecord,
  BackendSelectionDecision,
  BackendSelector,
  DefaultBackendSelectorOptions,
} from './backends/backend-selector.js';

// Frame Lifecycle, Memory Budget & Bounded Queue (VME-2O.2 & V1.5.1)
export {
  FrameLifecycleError,
  QueueClosedError,
  QueueCancelledError,
  MemoryBudgetExceededError,
} from './backends/frame/frame-errors.js';
export { VmeFrame } from './backends/frame/vme-frame.js';
export type {
  VmeColorSpaceMetadata,
  VmeFrameInit,
  VmeFrameState,
  VmePixelFormat,
} from './backends/frame/vme-frame.js';
export { FrameMemoryEstimator } from './backends/frame/memory-estimator.js';
export type {
  FrameMemoryEstimationOptions,
  MemoryEstimationResult,
  PlaneSizeBreakdown,
} from './backends/frame/memory-estimator.js';
export { MemoryBudgetPolicy } from './backends/frame/memory-budget-policy.js';
export type {
  MemoryBudgetComputeParams,
  MemoryBudgetLimits,
} from './backends/frame/memory-budget-policy.js';
export { FrameAccountant } from './backends/frame/frame-accountant.js';
export type {
  FrameAccountingSummary,
  FrameAccountingViolation,
} from './backends/frame/frame-accountant.js';
export { BoundedFrameQueue } from './backends/frame/bounded-frame-queue.js';
export type {
  BoundedFrameQueueOptions,
  QueueTelemetry,
} from './backends/frame/bounded-frame-queue.js';
export {
  TransformationInvariant,
  ForensicFrameTracker,
} from './backends/frame/forensic-accounting.js';
export type {
  TransformationCategory,
  VideoStageAccounting,
  AudioStageAccounting,
  TransformationInvariantDescriptor,
  ForensicAccountingReport,
} from './backends/frame/forensic-accounting.js';

// WebCodecs Worker Processing (VME-2O.3)
export {
  WORKER_PROTOCOL_VERSION,
  createMessageId,
  serializeVmeError,
  deserializeVmeError,
  isWorkerMessage,
  validateWorkerMessage,
} from './backends/webcodecs/worker-protocol.js';
export type {
  WorkerMessageType,
  BaseWorkerMessage,
  SerializedVmeError,
  InitWorkerCommand,
  WorkerSourceDescriptor,
  TranscodeStartCommand,
  TranscodeCancelCommand,
  DisposeWorkerCommand,
  MainToWorkerMessage,
  InitAckMessage,
  TranscodeProgressPayload,
  TranscodeProgressMessage,
  TranscodeSuccessPayload,
  TranscodeSuccessMessage,
  TranscodeErrorMessage,
  CancelAckMessage,
  DisposeAckMessage,
  WorkerToMainMessage,
  WorkerMessage,
} from './backends/webcodecs/worker-protocol.js';
export {
  WorkerPipelineExecutor,
  InMemoryBytePayload,
} from './backends/webcodecs/worker-pipeline-executor.js';
export {
  PipelineWorkerController,
  getDefaultWorkerUrl,
} from './backends/webcodecs/pipeline-worker-controller.js';
export type {
  WorkerLifecycleState,
  PipelineWorkerControllerOptions,
} from './backends/webcodecs/pipeline-worker-controller.js';
export {
  PipelineWorkerPool,
} from './backends/webcodecs/pipeline-worker-pool.js';
export type {
  PipelineWorkerPoolOptions,
} from './backends/webcodecs/pipeline-worker-pool.js';
export {
  WebCodecsWorkerBackend,
} from './backends/webcodecs/webcodecs-worker-backend.js';
export type {
  WebCodecsWorkerBackendOptions,
} from './backends/webcodecs/webcodecs-worker-backend.js';

// V2.1 Playback & Media Delivery Foundation Exports
export {
  PlaybackController,
  PlaybackSourceResolver,
  PlaybackStateMachine,
  PlaybackEventEmitter,
  BufferingTracker,
  StallDetector,
  StallRecoveryManager,
  PlaybackTelemetryCollector,
} from './playback/index.js';
export type {
  PlaybackSourceKind,
  StreamingProtocol,
  PlaybackStreamDescriptor,
  PlaybackMediaSource,
  PlaybackState,
  PlaybackTimePayload,
  PlaybackMetadataPayload,
  PlaybackBufferingPayload,
  PlaybackSeekPayload,
  PlaybackStallPayload,
  PlaybackRecoveryPayload,
  PlaybackEventMap,
  PlaybackEventType,
  PlaybackEventListener,
  PlaybackEventSubscription,
  BufferedTimeRange,
  BufferingSnapshot,
  StallAttribution,
  StallEnvironmentContext,
  StallEventDetails,
  RecoveryStrategy,
  RecoveryAction,
  PlaybackTelemetry,
  PlaybackAdapterEventListener,
  PlaybackEngineAdapter,
  PlaybackControllerOptions,
} from './playback/index.js';
export { BrowserPlaybackAdapter } from './adapters/browser/playback/browser-playback.adapter.js';
export type { BrowserPlaybackAdapterOptions } from './adapters/browser/playback/browser-playback.adapter.js';

// V2.2 Adaptive Buffering & Delivery Engine Exports
export {
  DeliveryController,
  BufferPolicy,
  ThroughputEstimator,
  NetworkConditionObserver,
  DeliveryRetryPolicy,
  DeliveryTelemetryCollector,
  DeliveryEventEmitter,
} from './delivery/index.js';
export type {
  DeliveryRequest,
  DeliveryResponse,
  DeliverySourceAdapter,
  ThroughputSample,
  ThroughputEstimatorConfig,
  NetworkEffectiveType,
  NetworkConditionSnapshot,
  NetworkChangeListener,
  BufferDecision,
  BufferTargetsConfig,
  BufferEvaluationContext,
  BufferEvaluationResult,
  DeliveryRetryConfig,
  DeliveryTelemetrySnapshot,
  DeliveryEventMap,
  DeliveryEventType,
  DeliveryEventListener,
  DeliveryEventSubscription,
  DeliveryControllerOptions,
} from './delivery/index.js';
export { BrowserNetworkObserver } from './adapters/browser/delivery/browser-network.observer.js';
export { BrowserFetchDeliveryAdapter } from './adapters/browser/delivery/browser-fetch-delivery.adapter.js';

// V2.3 Advanced Playback Telemetry & QoS Engine Exports
export {
  PlaybackQoSEngine,
  QoSAggregator,
  QoSAnalyzer,
  QoSClassifier,
  QoSDiagnosticsEngine,
  QoSEventEmitter,
} from './playback/qos/index.js';
export type {
  PlaybackQoS,
  QoSSnapshot,
  QoSDimension,
  QoSClassification,
  QoSRootCause,
  QoSConfidence,
  QoSRecommendation,
  QoSDiagnosticSeverity,
  QoSDiagnostic,
  DimensionEvaluation,
  NormalizedPlaybackSignals,
  NormalizedDeliverySignals,
  NormalizedRuntimeSignals,
  DimensionThresholds,
  DimensionWeights,
  QoSConfig,
  QoSObservationInput,
  QoSEventMap,
  QoSEventType,
  QoSEventListener,
  QoSEventSubscription,
} from './playback/qos/index.js';

// V2.4 Media Representation & Packaging Foundation Exports
export {
  RepresentationCatalog,
  RepresentationMatcher,
  RepresentationIdentityHelper,
  PackagingDescriptorBuilder,
} from './representation/index.js';
export type {
  MediaRepresentation,
  RepresentationIdentity,
  RepresentationMediaType,
  RepresentationContainer,
  VideoCharacteristics,
  AudioCharacteristics,
  ImageCharacteristics,
  PackagingType,
  PackagingDescriptor,
  RepresentationLifecycleState,
  RepresentationCertificationState,
  RepresentationQualitySummary,
  RepresentationCompatibility,
  RepresentationConstraints,
  DuplicateRegistrationPolicy,
  RepresentationCatalogConfig,
  RepresentationFilter,
} from './representation/index.js';

// V2.5 Representation Generation & Rendition Orchestration Exports
export {
  RenditionPlanner,
  RenditionOrchestrator,
  RenditionEventEmitter,
} from './rendition/index.js';
export type {
  RenditionPlan,
  RenditionTarget,
  RenditionConstraints,
  RequestedRenditionSpec,
  RenditionExecutionPolicy,
  RenditionExecutionMode,
  LadderPreset,
  RenditionExecutionStatus,
  RenditionExecutionItem,
  RenditionOrchestrationStatus,
  RenditionResult,
  RenditionProcessorPort,
  RenditionProcessorContext,
  RenditionProcessorOutput,
  RenditionOrchestratorOptions,
  RenditionEventMap,
  RenditionEventType,
  RenditionEventListener,
  RenditionEventSubscription,
} from './rendition/index.js';

// V2.6 Adaptive Representation Selection Foundation Exports
export {
  SelectionEngine,
  SelectionScorer,
  SelectionHistory,
  SelectionEventEmitter,
  SelectionPolicyValidator,
  DEFAULT_BALANCED_POLICY,
  CONSERVATIVE_SELECTION_POLICY,
  AGGRESSIVE_SELECTION_POLICY,
  AUDIO_ONLY_SELECTION_POLICY,
} from './adaptive/index.js';
export type {
  SelectionContext,
  SelectionPolicy,
  SelectionPolicyMode,
  RepresentationSelectionDecision,
  SelectionCandidate,
  SelectionDecisionType,
  RecommendedAction,
  SelectionReasonCode,
  SelectionEvidence,
  ThroughputSignal,
  BufferSignal,
  QoSSignal,
  AdaptiveConstraints,
  SelectionEngineOptions,
  SelectionHistoryEntry,
  SelectionEventMap,
  SelectionEventType,
  SelectionEventListener,
  SelectionEventSubscription,
} from './adaptive/index.js';

// V2.7 Adaptive Representation Switching Runtime Foundation Exports
export {
  SwitchingCoordinator,
  SwitchVerifier,
  SwitchHistory,
  SwitchEventEmitter,
  SwitchPolicyValidator,
  DEFAULT_SWITCH_POLICY,
  CONSERVATIVE_SWITCH_POLICY,
  AGGRESSIVE_SWITCH_POLICY,
} from './switching/index.js';
export type {
  SwitchState,
  SwitchMode,
  SwitchTrigger,
  SwitchBlockReason,
  RepresentationSwitchRequest,
  SwitchDecision,
  SwitchVerificationResult,
  SwitchablePlaybackPort,
  SwitchCoordinatorContext,
  SwitchPolicy as RepresentationSwitchPolicy,
  SwitchingCoordinatorOptions,
  SwitchHistoryRecord,
  SwitchEventMap,
  SwitchEventType,
  SwitchEventListener,
  SwitchEventSubscription,
} from './switching/index.js';

// V2.8 Streaming Segment & Packaging Foundation Exports
export {
  SegmentIdentityBuilder,
  SegmentValidator,
  SegmentTimeline,
  SegmentIndex,
  PackagingRegistry,
  StreamingManifestBuilder,
  InMemorySegmentCache,
} from './streaming/index.js';
export type {
  ByteRange,
  SegmentCertificationState,
  MediaSegment as StreamingMediaSegment,
  InitializationSegment,
  TimelineGap,
  TimelineOverlap,
  TimelineValidationResult,
  SegmentTimelineOptions,
  ParsedSegmentKey,
  PackagingFormat,
  PackagingCapabilities,
  PackagingRequest,
  PackagingResult,
  PackagingStrategy,
  ManifestRepresentationSummary,
  StreamingManifest,
  CreateManifestOptions,
  ManifestGeneratorPort,
  SegmentRequest,
  SegmentResponse,
  SegmentCachePort,
  InMemorySegmentCacheOptions,
} from './streaming/index.js';

// V2.9 VOD Packaging & Manifest Generation Exports
export {
  PackagingPlanBuilder,
  SegmentBoundaryPolicy,
  InitializationBuilder,
  VodSegmenter,
  RepresentationPackager,
  VodPackager,
  HlsVodManifestGenerator,
  DashVodManifestGenerator,
  ManifestSerializer,
  PackagingValidator,
  SegmentOutputValidator,
  ManifestValidator,
  PackagingProviderRegistry,
} from './packaging/index.js';
export type {
  PackagingPlan,
  CreatePackagingPlanOptions,
  ManifestOptions,
  PackagingValidationPolicy,
  PackagingStatus,
  VodPackagingResult,
  SegmentInterval,
  SegmentBoundaryPolicyOptions,
  InitSegmentSourceType,
  InitBuildResult,
  BuildInitOptions,
  SegmentSourceType,
  SegmenterOptions,
  SegmenterResult,
  PackagedRepresentationResult,
  PackageRepresentationOptions,
  VodPackagerExecutionOptions,
  HlsMediaPlaylistOptions,
  HlsMasterPlaylistOptions,
  DashMpdOptions,
  GeneratedManifests,
  ValidationIssue as PackagingValidationIssue,
  PackagingValidationResult,
} from './packaging/index.js';

// V3.0 Physical fMP4 / CMAF Packaging
export {
  PackagingCapabilityProbe,
  InitSegmentWriter,
  MediaFragmentWriter,
  FragmentBoundaryPlanner,
  PhysicalRepresentationPackager,
  PhysicalVodPackager,
  FragmentValidator,
  CmafValidator,
  AvSyncValidator,
  PhysicalPackagingValidator,
  PhysicalPackagingPlanBuilder,
} from './physical-packaging/index.js';
export type {
  PackagingTrackMode,
  PhysicalPackagingMode,
  PhysicalPackagingCapability,
  EncodedMediaSample,
  PhysicalInitialization,
  PhysicalFragment,
  TrackInitDescriptor,
  TrackSampleGroup,
  PhysicalPackagingPlan,
  CreatePhysicalPackagingPlanOptions,
  CmafValidationPolicy,
  CmafValidationProfile,
  InitSegmentWriterOptions,
  MediaFragmentWriterOptions,
  SampleFragmentGroup,
  FragmentBoundaryPlannerOptions,
  PhysicalPackagedRepresentationResult,
  PackagePhysicalRepresentationOptions,
  PhysicalPackageResult,
  FragmentValidationReport,
  CmafValidationResult,
  AvSyncTrackTimeline,
  AvSyncValidationOptions,
  AvSyncValidationResult,
  PhysicalValidationResult as PhysicalPackagingValidationResult,
} from './physical-packaging/index.js';

// V3.1 VOD Segment Delivery & Playback Runtime Foundation
export {
  SegmentDeliveryRuntime,
  VodRuntimePolicy,
  SegmentScheduler,
  SegmentCacheManager,
  SegmentIntegrityChecker,
  PlaybackBufferCoordinator,
  SeekCoordinator,
  SegmentPrefetcher,
  VodRuntimeEventEmitter,
  VodRuntimeTelemetry,
  SegmentRequestValidator,
  DeliveryIntegrityValidator,
} from './vod-runtime/index.js';
export type {
  CreateSegmentDeliveryRuntimeOptions,
  CreateRuntimePolicyOptions,
  ScheduleSegmentOptions,
  SegmentCacheManagerOptions,
  CheckSegmentRequestOptions,
  CheckDeliveredDataOptions,
  EvaluateBufferOptions,
  ExecuteSeekOptions,
  PlanPrefetchOptions,
  VodRuntimeEventType,
  VodRuntimeEventListener,
  VodRuntimeEventSubscription,
  VodRuntimeEventMap,
  ValidateSegmentRequestOptions,
  ValidateDeliveryIntegrityOptions,
  SegmentDeliveryState,
  SegmentDeliveryPriority,
  VodRuntimeSession,
  SegmentDeliveryTask,
  SegmentDeliveryResult,
  PrefetchRequest,
  BufferWindow,
  SeekRequest,
  SeekResult,
  RuntimePolicy,
  RuntimeTelemetrySnapshot,
} from './vod-runtime/index.js';

// V3.2 Adaptive VOD Playback Integration Runtime Exports (Stages 1-3)
export {
  ADAPTIVE_VOD_STATES,
  GENERATION_OPERATION_TYPES,
  DEFAULT_ADAPTIVE_VOD_POLICY,
  AdaptiveVodPolicyValidator,
  ADAPTIVE_VOD_ERROR_CODES,
  AdaptiveVodError,
  ADAPTIVE_VOD_EVENT_TYPES,
  AdaptiveVodEventEmitter,
  AdaptiveVodStateMachine,
  DEFAULT_PLAYBACK_CAPABILITIES,
  validatePlaybackBufferedRange,
  AdaptiveVodTelemetryCollector,
  AdaptiveStartupCoordinator,
  AdaptiveFeedbackCoordinator,
  AdaptiveSwitchOrchestrator,
  AdaptiveSeekCoordinator,
  AdaptiveRebufferCoordinator,
  AdaptiveVodSession,
} from './adaptive-vod/index.js';

export type {
  AdaptiveVodState,
  AdaptiveVodStateTransition,
  AdaptiveVodTransitionRecord,
  AdaptiveVodTransitionResult,
  AdaptiveVodStateMachineOptions,
  AdaptiveStartupCoordinatorOptions,
  StartupExecutionInput,
  StartupExecutionResult,
  AdaptiveFeedbackCoordinatorOptions,
  FeedbackEvaluationOutcome,
  FeedbackEvaluationResult,
  AdaptiveSwitchOrchestratorOptions,
  SwitchOrchestrationInput,
  SwitchOrchestrationResult,
  SwitchOrchestrationOutcome,
  AdaptiveSeekCoordinatorOptions,
  SeekOrchestrationInput,
  SeekOrchestrationResult,
  SeekOrchestrationOutcome,
  AdaptiveRebufferCoordinatorOptions,
  RebufferRecoveryInput,
  RebufferRecoveryResult,
  RebufferRecoveryOutcome,
  GenerationOperationType,
  GenerationToken,
  PlaybackCapabilities,
  PlaybackBufferedRange,
  PlaybackStateSnapshot,
  AdaptivePlaybackPort,
  AdaptiveVodSessionInput,
  StartupContext,
  SelectionTriggerType,
  RepresentationSelectionContext,
  SwitchOperationContext,
  SeekOperationContext,
  RebufferOperationContext,
  AdaptiveVodSessionDescriptor,
  AdaptiveVodSessionSnapshot,
  AdaptiveVodSessionOptions,
  SessionCommandOutcome,
  SessionStartupOptions,
  SessionStartupResult,
  SessionSeekOptions,
  SessionSeekResult,
  SessionSwitchOptions,
  SessionSwitchResult,
  IAdaptiveVodSession,

  AdaptiveVodTelemetrySnapshot,

  AdaptiveVodTelemetryOptions,
  AdaptiveVodTelemetryEvent,
  TelemetryErrorCategory,
  AdaptiveVodPolicy,
  AdaptiveVodErrorCode,
  AdaptiveVodErrorOptions,
  AdaptiveVodEventType,
  AdaptiveVodEventMap,
  AdaptiveVodEventListener,
  AdaptiveVodEventSubscription,
  SessionInitializedEvent,
  InitialRepresentationSelectedEvent,
  InitSegmentLoadedEvent,
  StartupBufferingEvent,
  ReadyEvent,
  PlayingEvent,
  PausedEvent,
  BufferLowEvent,
  BufferCriticalEvent,
  RebufferStartedEvent,
  RebufferEndedEvent,
  SelectionEvaluatedEvent,
  SwitchRequestedEvent,
  SwitchCompletedEvent,
  SwitchFailedEvent,
  SeekStartedEvent,
  SeekCompletedEvent,
  QoSUpdatedEvent,
  CompletedEvent,
  FailedEvent,
  CancelledEvent,
  DisposedEvent,
} from './adaptive-vod/index.js';

// V3.2 Stage 6A Browser Capability Detection Exports
export {
  BrowserCapabilityProbe,
} from './adapters/browser/adaptive/index.js';

export type {
  MediaSupportLevel,
  PlaybackDeliveryMode,
  MediaSupportQuery,
  MediaSupportResult,
  BrowserCapabilitySnapshot,
  BrowserPlatformContext,
  IBrowserCapabilityProbe,
} from './adapters/browser/adaptive/index.js';

// V3.2 Stage 6B MSE & SourceBuffer Append Infrastructure Exports
export {
  SourceBufferAppender,
  MediaSourceManager,
} from './adapters/browser/adaptive/index.js';

export type {
  SourceBufferAppendOutcome,
  SourceBufferAppendResult,
  SourceBufferRemoveResult,
  MediaSourceLifecycleState,
  MediaSourceSnapshot,
  SourceBufferLike,
  MediaSourceLike,
  MsePlatformContext,
  ISourceBufferAppender,
  IMediaSourceManager,
} from './adapters/browser/adaptive/index.js';

// V3.2 Stage 6C HTMLMediaElement Playback Bridge & Frame Observation Exports
export {
  MediaElementBridge,
  FramePresentationObserver,
} from './adapters/browser/adaptive/index.js';

export type {
  MediaBridgeEventType,
  NormalizedMediaError,
  MediaBridgeEvent,
  TimeRangesLike,
  VideoFrameCallbackMetadataLike,
  HTMLMediaElementLike,
  FramePresentationSnapshot,
  IMediaElementBridge,
  IFramePresentationObserver,
} from './adapters/browser/adaptive/index.js';

// V3.2 Stage 6D Concrete Browser Adaptive Playback Adapter Exports
export {
  BrowserAdaptivePlaybackAdapter,
} from './adapters/browser/adaptive/index.js';

export type {
  BrowserAdaptivePlaybackAdapterOptions,
} from './adapters/browser/adaptive/index.js';
