/**
 * Universal Media Engine (VME) - ValidationResult Contract
 * Independent validation findings, checks, categories, and statuses.
 */

export type ValidationStatus = 'VALID' | 'INVALID' | 'VALID_WITH_WARNINGS' | 'NOT_VERIFIABLE';

export type VerificationLevel =
  | 'STRUCTURALLY_VALID'
  | 'RUNTIME_DECODE_VERIFIED'
  | 'METADATA_ONLY_UNVERIFIED';

export type ValidationSeverity = 'FATAL' | 'WARNING' | 'INFO';

export type ValidationIssueCategory =
  | 'OUTPUT_PRESENCE'
  | 'CONTAINER_INTEGRITY'
  | 'TIMELINE_DTS_PTS'
  | 'KEYFRAME_INTEGRITY'
  | 'VIDEO_STREAM'
  | 'AUDIO_STREAM'
  | 'ORIENTATION'
  | 'AV_SYNC'
  | 'SEGMENT_TRIM'
  | 'STREAMABILITY'
  | 'CODEC_CONFORMANCE';

export interface ValidationIssue {
  readonly code: string;
  readonly category: ValidationIssueCategory;
  readonly severity: ValidationSeverity;
  readonly message: string;
  readonly expected?: unknown;
  readonly actual?: unknown;
  readonly context?: Readonly<Record<string, unknown>>;
}

export interface ValidationMetrics {
  readonly byteSize: number;
  readonly containerFormat: string;
  readonly headerSizeBytes?: number | undefined;
  readonly isFastStartStreamable?: boolean | undefined;
  readonly videoDurationSeconds?: number | undefined;
  readonly videoStartTimeSeconds?: number | undefined;
  readonly videoResolution?: { readonly width: number; readonly height: number } | undefined;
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

export type ValidationCategory =
  | 'readability'
  | 'duration'
  | 'frame_integrity'
  | 'timestamp_integrity'
  | 'frame_pacing'
  | 'av_sync'
  | 'resolution'
  | 'codec_container'
  | 'output_completeness'
  | 'bitrate'
  | 'quality_thresholds';

export type CheckStatus = 'VALID' | 'INVALID' | 'NOT_VERIFIABLE';
export type CheckSeverity = 'error' | 'warning' | 'info';

export interface ValidationCheck {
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

export interface TranscodePerformanceMetrics {
  readonly inputSizeBytes: number;
  readonly outputSizeBytes: number;
  readonly compressionRatio: number;
  readonly compressionPercentage: number;
  readonly bitrateReductionPercentage?: number | undefined;
  readonly inputDurationSeconds: number;
  readonly outputDurationSeconds: number;
  readonly durationDeltaSeconds: number;
  readonly inputResolution?: { readonly width: number; readonly height: number } | undefined;
  readonly outputResolution: { readonly width: number; readonly height: number };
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
  readonly forensics?: import('./backends/frame/forensic-accounting.js').ForensicAccountingReport | undefined;
}

export interface QualityGateVerdict {
  readonly isPassed: boolean;
  readonly structuralIntegrity: 'PASS' | 'FAIL';
  readonly avSyncIntegrity: 'PASS' | 'FAIL';
  readonly frameAccountingIntegrity: 'PASS' | 'FAIL';
  readonly compressionIntegrity: 'PASS' | 'FAIL' | 'NOT_APPLICABLE';
  readonly gateFailures: readonly string[];
  readonly gateWarnings: readonly string[];
}

export interface ValidationResult {
  readonly status: ValidationStatus;
  readonly verificationLevel?: VerificationLevel | undefined;
  readonly issues?: readonly ValidationIssue[] | undefined;
  readonly metrics?: ValidationMetrics | undefined;
  readonly performanceMetrics?: TranscodePerformanceMetrics | undefined;
  readonly qualityVerdict?: QualityGateVerdict | undefined;
  readonly forensics?: import('./backends/frame/forensic-accounting.js').ForensicAccountingReport | undefined;
  readonly checks: readonly ValidationCheck[];
  readonly validatedAt: string;
}
