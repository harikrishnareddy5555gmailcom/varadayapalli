/**
 * Universal Media Engine (VME) - Quality Measurement Contracts (VME-2J)
 * Structured evidence contracts for visual quality, audio fidelity,
 * frame integrity, A/V synchronization, playback telemetry, and performance.
 *
 * Strict Priority:
 * Frame Integrity > A/V Sync > Smooth Playback > Output Integrity >
 * Visual Quality > Audio Quality > Compression Efficiency > Speed.
 */

export type EvidenceLevel = 'REAL_PHYSICAL_PROVEN' | 'SYNTHETIC_PROVEN' | 'NOT_TESTED';

export type AvSyncOperationalBand = 'OPTIMAL' | 'COMPLIANT' | 'FAILURE';

export type VisualQualityVerdict =
  | 'QUALITY_GOOD'
  | 'QUALITY_ACCEPTABLE'
  | 'QUALITY_DEGRADED'
  | 'QUALITY_UNKNOWN';

export type AudioFidelityVerdict =
  | 'HIGH_FIDELITY'
  | 'ACCEPTABLE'
  | 'DEGRADED'
  | 'UNKNOWN';

export type PlaybackTelemetryStatus =
  | 'PLAYBACK_PASS'
  | 'PLAYBACK_WARNING'
  | 'PLAYBACK_FAIL';

export type RootCauseAttribution =
  | 'VME_CONTAINER'
  | 'VME_TIMESTAMP'
  | 'VME_CODEC'
  | 'VME_SAMPLE_DATA'
  | 'BROWSER_DECODER'
  | 'BROWSER_SCHEDULER'
  | 'GPU_COMPOSITOR'
  | 'CPU_SATURATION'
  | 'THERMAL_THROTTLING'
  | 'BACKGROUND_TAB'
  | 'CI_ENVIRONMENT'
  | 'NONE'
  | 'UNKNOWN';

export interface QualityDiagnostic {
  readonly code: string;
  readonly severity: 'INFO' | 'WARNING' | 'ERROR' | 'FATAL';
  readonly message: string;
  readonly rootCause: RootCauseAttribution;
  readonly contextData?: Readonly<Record<string, unknown>> | undefined;
}

export interface FrameIntegrityEvidence {
  readonly sourceDecodedFrames: number;
  readonly explicitlyDroppedFrames: number;
  readonly encodedFrames: number;
  readonly muxedSamples: number;
  readonly canaryReDecodedFrames?: number | undefined;
  readonly unexplainedFrameDelta: number;
  readonly isIntegrityPreserved: boolean;
}

export interface AvSyncEvidence {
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

export interface SampledFrameMetrics {
  readonly sampleId: string;
  readonly positionType:
    | 'FIRST_FRAME'
    | 'QUARTER_25'
    | 'MIDPOINT_50'
    | 'THREE_QUARTERS_75'
    | 'FINAL_FRAME'
    | 'SCENE_CHANGE'
    | 'HIGH_MOTION'
    | 'DARK_NOISE'
    | 'CUSTOM';
  readonly sourceTimestampUs: number;
  readonly targetTimestampUs: number;
  readonly timestampDeltaUs: number;
  readonly psnrDb?: number | undefined;
  readonly ssim?: number | undefined;
  readonly edgePreservationRatio?: number | undefined;
  readonly spatialDegradationScore?: number | undefined;
}

export interface VisualQualityEvidence {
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

export interface AudioQualityEvidence {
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

export interface PlaybackQualityEvidence {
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

export interface PerformanceEvidence {
  readonly engineTranscodeDurationMs: number;
  readonly engineThroughputFps: number;
  readonly engineRealtimeFactor: number;
  readonly certificationDurationMs: number;
  readonly totalWallClockDurationMs: number;
}

export interface QualityEvidence {
  readonly operationId: string;
  readonly sourceIdentity: {
    readonly name: string;
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly videoCodec?: string | undefined;
    readonly audioCodec?: string | undefined;
    readonly resolution?: { readonly width: number; readonly height: number } | undefined;
    readonly fps?: number | undefined;
  };
  readonly outputIdentity: {
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly compressionRatio: number;
    readonly compressionPercentage: number;
    readonly videoCodec: string;
    readonly audioCodec: string;
    readonly resolution: { readonly width: number; readonly height: number };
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
