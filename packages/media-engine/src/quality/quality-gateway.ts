/**
 * Universal Media Engine (VME) - Quality Gateway (VME-2J)
 * Orchestrates quality measurements across frame integrity, A/V synchronization,
 * visual quality, audio fidelity, playback telemetry, and performance.
 * Emits auditable VmeQualityCertificate.
 */

import {
  QualityCertificateBuilder,
  type VmeQualityCertificate,
} from './contracts/quality-certificate.js';
import type {
  AudioQualityEvidence,
  AvSyncEvidence,
  EvidenceLevel,
  FrameIntegrityEvidence,
  PerformanceEvidence,
  PlaybackQualityEvidence,
  QualityDiagnostic,
  QualityEvidence,
  VisualQualityEvidence,
} from './contracts/quality-evidence.js';
import {
  AudioQualityMeasurer,
  type AudioPcmBuffer,
  type AudioTrackDescriptor,
} from './measurement/audio-quality-measurer.js';
import {
  AvSyncMeasurer,
  type TrackTimingDescriptor,
} from './measurement/av-sync-measurer.js';
import {
  FrameIntegrityMeasurer,
  type FrameAccountingCounts,
} from './measurement/frame-integrity-measurer.js';
import {
  StrategicFrameSampler,
  type FramePixelData,
} from './measurement/frame-sampler.js';
import { QualityPerformanceProfiler } from './measurement/performance-profiler.js';
import {
  PlaybackTelemetryProbe,
  type RawPlaybackTelemetry,
} from './measurement/playback-telemetry-probe.js';
import { VisualQualityMeasurer } from './measurement/visual-quality-measurer.js';

export interface QualityMeasurementParams {
  readonly operationId: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly sourceMedia: {
    readonly name: string;
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly videoCodec?: string | undefined;
    readonly audioCodec?: string | undefined;
    readonly resolution?: { readonly width: number; readonly height: number } | undefined;
    readonly fps?: number | undefined;
  };
  readonly outputMedia: {
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly videoCodec: string;
    readonly audioCodec: string;
    readonly resolution: { readonly width: number; readonly height: number };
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

export class QualityGateway {
  /**
   * Evaluates end-to-end media quality evidence and builds an auditable VmeQualityCertificate.
   */
  static gatherEvidence(params: QualityMeasurementParams): QualityEvidence {
    const diagnostics: QualityDiagnostic[] = [];

    // 1. Frame Integrity Measurement
    const frameIntegrity: FrameIntegrityEvidence = FrameIntegrityMeasurer.evaluate(params.frameCounts);
    if (!frameIntegrity.isIntegrityPreserved) {
      diagnostics.push({
        code: 'FRAME_INTEGRITY_VIOLATED',
        severity: 'FATAL',
        message: `Frame integrity violated: unexplained delta is ${frameIntegrity.unexplainedFrameDelta}`,
        rootCause: 'VME_SAMPLE_DATA',
        contextData: { unexplainedDelta: frameIntegrity.unexplainedFrameDelta },
      });
    }

    // 2. A/V Synchronization Measurement
    const avSync: AvSyncEvidence = AvSyncMeasurer.evaluate(
      params.timing.videoTrack,
      params.timing.audioTrack,
      params.timing.startupOffsetMs ?? 0,
    );
    if (!avSync.isCompliant) {
      diagnostics.push({
        code: 'AV_SYNC_FAILURE',
        severity: 'ERROR',
        message: `A/V sync delta (${avSync.durationDeltaMs}ms) exceeds approved hard limit (50.0ms)`,
        rootCause: 'VME_TIMESTAMP',
        contextData: { durationDeltaMs: avSync.durationDeltaMs },
      });
    } else if (avSync.operationalBand === 'COMPLIANT') {
      diagnostics.push({
        code: 'AV_SYNC_NOTICE',
        severity: 'INFO',
        message: `A/V sync delta (${avSync.durationDeltaMs}ms) is in compliant band (30-50ms)`,
        rootCause: 'NONE',
        contextData: { durationDeltaMs: avSync.durationDeltaMs },
      });
    }

    // 3. Visual Quality Measurement
    let visualQuality: VisualQualityEvidence;
    if (params.visualSampling && params.visualSampling.sourceFrames.length > 0) {
      const plan = StrategicFrameSampler.generateSamplingPlan(
        params.sourceMedia.durationSeconds,
        params.visualSampling.sceneChangesUs,
        params.visualSampling.highMotionUs,
        params.visualSampling.darkNoiseUs,
      );
      const alignedPairs = StrategicFrameSampler.alignFramePairs(
        plan,
        params.visualSampling.sourceFrames,
        params.visualSampling.targetFrames,
      );
      visualQuality = VisualQualityMeasurer.evaluate(
        alignedPairs,
        params.outputMedia.bitrateBps,
        params.outputMedia.resolution,
        params.outputMedia.fps,
      );
    } else {
      const bpp = VisualQualityMeasurer.calculateBpp(
        params.outputMedia.bitrateBps,
        params.outputMedia.resolution.width,
        params.outputMedia.resolution.height,
        params.outputMedia.fps,
      );
      visualQuality = {
        sampledFrames: [],
        observedBitsPerPixel: bpp,
        verdict: 'QUALITY_UNKNOWN',
        confidenceLevel: 'INSUFFICIENT_EVIDENCE',
      };
    }

    // 4. Audio Quality Measurement
    let audioQuality: AudioQualityEvidence;
    if (params.audioAnalysis) {
      audioQuality = AudioQualityMeasurer.evaluate(
        params.audioAnalysis.sourceDesc,
        params.audioAnalysis.targetDesc,
        params.audioAnalysis.sourcePcm,
        params.audioAnalysis.targetPcm,
      );
      if (audioQuality.clippingEventsCount > 0) {
        diagnostics.push({
          code: 'AUDIO_CLIPPING_DETECTED',
          severity: 'WARNING',
          message: `Detected ${audioQuality.clippingEventsCount} clipping events in output audio`,
          rootCause: 'VME_CODEC',
        });
      }
    } else {
      audioQuality = {
        sourcePacketCount: 0,
        targetPacketCount: 0,
        sourceSampleCount: 0,
        targetSampleCount: 0,
        sampleRateHz: 48000,
        channelCount: 2,
        isSampleRatePreserved: true,
        isChannelCountPreserved: true,
        isPacketContinuityPreserved: true,
        clippingEventsCount: 0,
        peakLevelDbfs: -100.0,
        rmsLevelDbfs: -100.0,
        silenceDiscontinuitiesCount: 0,
        integrityStatus: 'PASS',
        fidelityVerdict: 'UNKNOWN',
      };
    }

    // 5. Playback Telemetry Measurement
    let playbackQuality: PlaybackQualityEvidence;
    if (params.playbackTelemetry) {
      playbackQuality = PlaybackTelemetryProbe.evaluate(params.playbackTelemetry);
      if (playbackQuality.isVmeDefect) {
        diagnostics.push({
          code: 'PLAYBACK_DEFECT_DETECTED',
          severity: 'ERROR',
          message: `Playback defect detected: ${playbackQuality.faultAttribution}`,
          rootCause: playbackQuality.faultAttribution,
        });
      } else if (playbackQuality.status === 'PLAYBACK_WARNING') {
        diagnostics.push({
          code: 'PLAYBACK_ENVIRONMENT_SIGNAL',
          severity: 'INFO',
          message: `Playback warning: ${playbackQuality.faultAttribution}`,
          rootCause: playbackQuality.faultAttribution,
        });
      }
    } else {
      playbackQuality = {
        status: 'PLAYBACK_PASS',
        metadataLoadDurationMs: 0,
        startupLatencyMs: 0,
        firstPlayableFrameLatencyMs: 0,
        presentedFrames: params.frameCounts.encodedFrames,
        renderDroppedFrames: 0,
        totalVideoFrames: params.frameCounts.encodedFrames,
        renderDropRatio: 0,
        stallEventsCount: 0,
        totalStallDurationMs: 0,
        maxContinuousStallMs: 0,
        seekRecoveryDurationMs: 0,
        isPlaybackProgressedCleanly: true,
        faultAttribution: 'NONE',
        isVmeDefect: false,
      };
    }

    // 6. Performance Separation
    const performance: PerformanceEvidence = QualityPerformanceProfiler.evaluate(
      params.performance.engineTranscodeDurationMs,
      params.performance.certificationDurationMs,
      params.frameCounts.encodedFrames,
      params.outputMedia.durationSeconds,
    );

    const compressionRatio =
      params.sourceMedia.byteSize > 0
        ? Number((params.outputMedia.byteSize / params.sourceMedia.byteSize).toFixed(4))
        : 1;
    const compressionPercentage = Number(((1 - compressionRatio) * 100).toFixed(2));

    return {
      operationId: params.operationId,
      sourceIdentity: params.sourceMedia,
      outputIdentity: {
        byteSize: params.outputMedia.byteSize,
        durationSeconds: params.outputMedia.durationSeconds,
        compressionRatio,
        compressionPercentage,
        videoCodec: params.outputMedia.videoCodec,
        audioCodec: params.outputMedia.audioCodec,
        resolution: params.outputMedia.resolution,
        fps: params.outputMedia.fps,
      },
      evidenceLevel: params.evidenceLevel,
      frameIntegrity,
      avSync,
      visualQuality,
      audioQuality,
      playbackQuality,
      performance,
      diagnostics,
    };
  }

  /**
   * Generates a formalized VmeQualityCertificate from measurement params.
   */
  static issueCertificate(params: QualityMeasurementParams): VmeQualityCertificate {
    const evidence = this.gatherEvidence(params);
    return QualityCertificateBuilder.createFromEvidence(evidence);
  }
}
