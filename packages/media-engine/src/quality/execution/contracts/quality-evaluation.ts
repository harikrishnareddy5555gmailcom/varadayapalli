/**
 * Universal Media Engine (VME) - Quality Evaluation Result Contract (VME-2M)
 * Structured evaluation findings comparing measured evidence against the QualityContract.
 */

import type { ValidationStatus } from '../../../validation.js';
import type {
  AvSyncOperationalBand,
  PlaybackTelemetryStatus,
} from '../../contracts/quality-evidence.js';

export interface QualityGateEvaluation {
  readonly gateName: string;
  readonly passed: boolean;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>> | undefined;
}

export interface QualityEvaluationResult {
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
