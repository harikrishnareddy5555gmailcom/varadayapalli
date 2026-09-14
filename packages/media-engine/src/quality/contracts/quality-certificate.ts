/**
 * Universal Media Engine (VME) - Quality Certificate Foundation (VME-2J)
 * Standardized auditable certificate generated from comprehensive quality evidence.
 */

import type {
  AvSyncOperationalBand,
  EvidenceLevel,
  QualityDiagnostic,
  QualityEvidence,
} from './quality-evidence.js';

export interface VmeQualityCertificate {
  readonly version: '1.0.0';
  readonly certificateId: string;
  readonly operationId: string;
  readonly issuedAt: string;
  readonly evidenceLevel: EvidenceLevel;

  readonly sourceSummary: {
    readonly name: string;
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly resolution?: { readonly width: number; readonly height: number } | undefined;
    readonly codec?: string | undefined;
  };

  readonly outputSummary: {
    readonly byteSize: number;
    readonly durationSeconds: number;
    readonly compressionPercentage: number;
    readonly resolution: { readonly width: number; readonly height: number };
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

export class QualityCertificateBuilder {
  static createFromEvidence(evidence: QualityEvidence): VmeQualityCertificate {
    const passedIntegrity = evidence.frameIntegrity.isIntegrityPreserved;
    const passedSync = evidence.avSync.isCompliant;

    let overallEvidenceStatus: VmeQualityCertificate['overallEvidenceStatus'] = 'CERTIFIED_EVIDENCE_GATHERED';
    if (!passedIntegrity || !passedSync) {
      overallEvidenceStatus = 'INTEGRITY_VIOLATION';
    }

    return {
      version: '1.0.0',
      certificateId: `cert_${evidence.operationId}_${Date.now().toString(36)}`,
      operationId: evidence.operationId,
      issuedAt: new Date().toISOString(),
      evidenceLevel: evidence.evidenceLevel,

      sourceSummary: {
        name: evidence.sourceIdentity.name,
        byteSize: evidence.sourceIdentity.byteSize,
        durationSeconds: evidence.sourceIdentity.durationSeconds,
        resolution: evidence.sourceIdentity.resolution,
        codec: evidence.sourceIdentity.videoCodec,
      },

      outputSummary: {
        byteSize: evidence.outputIdentity.byteSize,
        durationSeconds: evidence.outputIdentity.durationSeconds,
        compressionPercentage: evidence.outputIdentity.compressionPercentage,
        resolution: evidence.outputIdentity.resolution,
        codec: evidence.outputIdentity.videoCodec,
      },

      frameIntegrityCheck: {
        sourceDecoded: evidence.frameIntegrity.sourceDecodedFrames,
        encoded: evidence.frameIntegrity.encodedFrames,
        muxed: evidence.frameIntegrity.muxedSamples,
        reDecoded: evidence.frameIntegrity.canaryReDecodedFrames,
        unexplainedDelta: evidence.frameIntegrity.unexplainedFrameDelta,
        passed: passedIntegrity,
      },

      avSyncCheck: {
        durationDeltaMs: evidence.avSync.durationDeltaMs,
        operationalBand: evidence.avSync.operationalBand,
        approvedHardLimitMs: 50.0,
        passed: passedSync,
      },

      visualQualitySummary: {
        averagePsnrDb: evidence.visualQuality.averagePsnrDb,
        averageSsim: evidence.visualQuality.averageSsim,
        observedBitsPerPixel: evidence.visualQuality.observedBitsPerPixel,
        verdict: evidence.visualQuality.verdict,
      },

      audioQualitySummary: {
        isIntegrityPreserved: evidence.audioQuality.integrityStatus === 'PASS',
        clippingEventsCount: evidence.audioQuality.clippingEventsCount,
        verdict: evidence.audioQuality.fidelityVerdict,
      },

      playbackSummary: {
        telemetryStatus: evidence.playbackQuality.status,
        renderDroppedFrames: evidence.playbackQuality.renderDroppedFrames,
        stallEventsCount: evidence.playbackQuality.stallEventsCount,
        isVmeDefect: evidence.playbackQuality.isVmeDefect,
      },

      performanceSummary: {
        engineTranscodeDurationMs: evidence.performance.engineTranscodeDurationMs,
        engineThroughputFps: evidence.performance.engineThroughputFps,
        certificationDurationMs: evidence.performance.certificationDurationMs,
      },

      diagnostics: evidence.diagnostics,
      overallEvidenceStatus,
    };
  }
}
