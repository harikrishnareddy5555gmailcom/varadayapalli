/**
 * Universal Media Engine (VME) - Engine Configuration & Public Options
 * Configuration contracts, options, and input/result types for UniversalMediaEngine facade.
 */

import type { MediaAnalysis } from './analysis.js';
import type { MediaArtifact } from './artifact.js';
import type { MediaAsset } from './asset.js';
import type { CapabilityProfile } from './capabilities.js';
import type { OperationPersistencePort } from './execution/persistence/persistence-port.js';
import type { ProgressWeightPolicy } from './execution/progress/progress-types.js';
import type { MediaAssetId, MediaOperationId } from './id.js';
import type { MediaOperation } from './operation.js';
import type { ProcessingPlan } from './plan.js';
import type { QualityPolicy, ResourcePolicy, RetryPolicy } from './policies.js';
import type { MediaAnalyzerPort } from './ports/analyzer.port.js';
import type { VmeEventSink } from './ports/event-sink.port.js';
import type { MediaPlannerPort } from './ports/planner.port.js';
import type { MediaProcessorPort } from './ports/processor.port.js';
import type { MediaStorageAdapter, UploadMetadata, UploadResult } from './ports/storage.port.js';
import type { MediaValidatorPort } from './ports/validator.port.js';
import type { OperationProgress } from './progress.js';
import type { ProcessingResult } from './result.js';
import type { ByteReadablePayload, MediaPayload, MediaSource, OutputPayload } from './source.js';
import type { TranscodePerformanceMetrics, ValidationMetrics, ValidationResult } from './validation.js';

export type MediaInputSource =
  | MediaSource
  | File
  | Blob
  | Uint8Array
  | ArrayBuffer
  | MediaPayload
  | ByteReadablePayload;

export interface MediaSegment {
  readonly startTimeSeconds: number;
  readonly endTimeSeconds: number;
}

export interface MediaEngineConfig {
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

export interface VmeEngineOptions {
  // Backend & Execution Strategy
  readonly backendPreference?: 'worker' | 'direct' | 'auto' | undefined;
  readonly enableWorker?: boolean | undefined;
  readonly workerUrl?: string | URL | undefined;
  readonly workerFactory?: (() => Worker) | undefined;
  readonly customBackends?: readonly import('./backends/processing-backend.js').MediaProcessingBackend[] | undefined;

  // Runtime Capacity & Memory
  readonly maxConcurrentOperations?: number | undefined;
  readonly maxConcurrentProcessing?: number | undefined;
  readonly maxConcurrentUploads?: number | undefined;
  readonly maxMemoryBudgetBytes?: number | undefined;
  readonly clock?: (() => number) | undefined;

  // Default Operational Policies
  readonly defaultQualityPolicy?: QualityPolicy | undefined;
  readonly defaultResourcePolicy?: ResourcePolicy | undefined;
  readonly defaultRetryPolicy?: RetryPolicy | undefined;
  readonly defaultCapabilities?: CapabilityProfile | undefined;

  // Observability & Storage
  readonly eventSink?: VmeEventSink | undefined;
  readonly defaultStorageAdapter?: MediaStorageAdapter | undefined;

  // Explicit Port Overrides (Optional — Auto-wired by default)
  readonly analyzer?: MediaAnalyzerPort | undefined;
  readonly planner?: MediaPlannerPort | undefined;
  readonly processor?: MediaProcessorPort | undefined;
  readonly validator?: MediaValidatorPort | undefined;
  readonly persistence?: OperationPersistencePort | undefined;
  readonly progressWeightPolicy?: ProgressWeightPolicy | undefined;
}

export interface AnalyzeOptions {
  readonly signal?: AbortSignal | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface PlanOptions {
  readonly signal?: AbortSignal | undefined;
  readonly qualityPolicy?: QualityPolicy | undefined;
  readonly resourcePolicy?: ResourcePolicy | undefined;
  readonly retryPolicy?: RetryPolicy | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface ProcessOptions {
  readonly signal?: AbortSignal | undefined;
  readonly qualityPolicy?: QualityPolicy | undefined;
  readonly resourcePolicy?: ResourcePolicy | undefined;
  readonly retryPolicy?: RetryPolicy | undefined;
  readonly selectedSegment?: MediaSegment | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly onProgress?: ((progress: OperationProgress) => void) | undefined;
  readonly preferredBackendId?: string | undefined;
}

export interface BatchProcessOptions extends ProcessOptions {
  /** Callback fired whenever an individual video in the batch reports progress */
  readonly onItemProgress?: ((itemIndex: number, progress: OperationProgress) => void) | undefined;
  /** Callback fired when overall batch progress advances or items complete */
  readonly onBatchProgress?: ((completedCount: number, totalCount: number, overallRatio: number) => void) | undefined;
  /** Optional concurrency override for this specific batch */
  readonly maxConcurrency?: number | undefined;
}

export interface ValidateOptions {
  readonly signal?: AbortSignal | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface ThumbnailOptions {
  readonly timeOffsetSeconds?: number | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly format?: 'image/jpeg' | 'image/png' | 'image/webp' | undefined;
  readonly quality?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface UploadOptions {
  readonly signal?: AbortSignal | undefined;
  readonly metadata?: UploadMetadata | undefined;
  readonly storageAdapter?: MediaStorageAdapter | undefined;
}

export interface EngineProcessingResult {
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

  // Backward-compatibility properties
  readonly operation: MediaOperation;
  readonly asset: MediaAsset;
  readonly analysis?: MediaAnalysis | undefined;
  readonly plan?: ProcessingPlan | undefined;
  readonly processingResult: ProcessingResult;
  readonly validationResult: ValidationResult;
}

export type { UploadMetadata, UploadResult };
