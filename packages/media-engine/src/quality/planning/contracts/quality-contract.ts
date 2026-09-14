/**
 * Universal Media Engine (VME) - Quality Contract (VME-2L)
 * Strongly typed, immutable specification of the quality guarantees VME must preserve.
 * Decoupled from encoding parameters, hardware execution strategy, and external storage.
 */

import { InvalidQualityContractError } from '../planning-errors.js';

export type ResolutionPolicyMode = 'PRESERVE' | 'ALLOW_DOWNSCALE' | 'CUSTOM';
export type FrameRatePolicyMode = 'PRESERVE' | 'ALLOW_DECIMATION' | 'CUSTOM';
export type OptimizationObjective = 'MINIMIZE_SIZE_SUBJECT_TO_CONTRACT' | 'PREFER_FIDELITY' | 'CUSTOM';

export interface ResolutionPolicy {
  readonly mode: ResolutionPolicyMode;
  readonly maxDimension?: number | undefined;
  readonly targetWidth?: number | undefined;
  readonly targetHeight?: number | undefined;
}

export interface FrameRatePolicy {
  readonly mode: FrameRatePolicyMode;
  readonly maxFps?: number | undefined;
  readonly targetFps?: number | undefined;
}

export interface AvSyncPolicy {
  readonly maxAllowedDurationDeltaMs: number; // Approved limit: 50.0 ms
  readonly optimalTargetLimitMs: number;     // Optimal target: 30.0 ms
  readonly requireDtsPtsMonotonicity: boolean;
  readonly preserveVfr: boolean;
}

export interface VisualQualityFloor {
  readonly minRelativeSsim?: number | undefined;
  readonly minPsnrDb?: number | undefined;
  readonly allowVisualDegradation: boolean;
}

export interface AudioQualityFloor {
  readonly requireSampleContinuity: boolean;
  readonly maxAllowedClippingEvents: number;
  readonly preserveSampleRate: boolean;
  readonly preserveChannels: boolean;
  readonly minAudioBitrateBps?: number | undefined;
}

export interface QualityContract {
  readonly contractId: string;
  readonly name: string;
  readonly frameIntegrity: 'MANDATORY'; // Strictly non-negotiable: 0 unexplained delta
  readonly avSyncPolicy: AvSyncPolicy;
  readonly playbackRequirement: 'REQUIRED' | 'OPTIONAL';
  readonly visualQualityFloor: VisualQualityFloor;
  readonly audioQualityFloor: AudioQualityFloor;
  readonly resolutionPolicy: ResolutionPolicy;
  readonly frameRatePolicy: FrameRatePolicy;
  readonly optimizationObjective: OptimizationObjective;
  readonly isImmutable: true;
}

export class QualityContractBuilder {
  /**
   * Creates standard balanced quality contract.
   */
  static createDefault(customOverrides?: Partial<QualityContract>): QualityContract {
    const contract: QualityContract = {
      contractId: customOverrides?.contractId ?? `qc_default_${Date.now().toString(36)}`,
      name: customOverrides?.name ?? 'Standard Production Quality Contract',
      frameIntegrity: 'MANDATORY',
      avSyncPolicy: customOverrides?.avSyncPolicy ?? {
        maxAllowedDurationDeltaMs: 50.0,
        optimalTargetLimitMs: 30.0,
        requireDtsPtsMonotonicity: true,
        preserveVfr: true,
      },
      playbackRequirement: customOverrides?.playbackRequirement ?? 'REQUIRED',
      visualQualityFloor: customOverrides?.visualQualityFloor ?? {
        minRelativeSsim: 0.88,
        minPsnrDb: 32.0,
        allowVisualDegradation: false,
      },
      audioQualityFloor: customOverrides?.audioQualityFloor ?? {
        requireSampleContinuity: true,
        maxAllowedClippingEvents: 0,
        preserveSampleRate: true,
        preserveChannels: true,
        minAudioBitrateBps: 96_000,
      },
      resolutionPolicy: customOverrides?.resolutionPolicy ?? {
        mode: 'PRESERVE',
      },
      frameRatePolicy: customOverrides?.frameRatePolicy ?? {
        mode: 'PRESERVE',
      },
      optimizationObjective: customOverrides?.optimizationObjective ?? 'MINIMIZE_SIZE_SUBJECT_TO_CONTRACT',
      isImmutable: true,
    };

    this.validate(contract);
    return contract;
  }

  /**
   * Creates strict archival quality contract with zero tolerance for degradation.
   */
  static createStrict(customOverrides?: Partial<QualityContract>): QualityContract {
    return this.createDefault({
      contractId: customOverrides?.contractId ?? `qc_strict_${Date.now().toString(36)}`,
      name: customOverrides?.name ?? 'Strict Archival Quality Contract',
      visualQualityFloor: {
        minRelativeSsim: 0.95,
        minPsnrDb: 38.0,
        allowVisualDegradation: false,
      },
      audioQualityFloor: {
        requireSampleContinuity: true,
        maxAllowedClippingEvents: 0,
        preserveSampleRate: true,
        preserveChannels: true,
        minAudioBitrateBps: 128_000,
      },
      ...customOverrides,
    });
  }

  /**
   * Validates quality contract invariants.
   */
  static validate(contract: QualityContract): void {
    if (contract.frameIntegrity !== 'MANDATORY') {
      throw new InvalidQualityContractError('Frame integrity must be MANDATORY.');
    }
    if (contract.avSyncPolicy.maxAllowedDurationDeltaMs <= 0 || contract.avSyncPolicy.maxAllowedDurationDeltaMs > 50.0) {
      throw new InvalidQualityContractError(
        `A/V sync maximum duration delta (${contract.avSyncPolicy.maxAllowedDurationDeltaMs}ms) must be > 0 and <= 50.0 ms.`,
      );
    }
    if (contract.visualQualityFloor.minRelativeSsim !== undefined) {
      if (contract.visualQualityFloor.minRelativeSsim <= 0 || contract.visualQualityFloor.minRelativeSsim > 1.0) {
        throw new InvalidQualityContractError('Visual quality minRelativeSsim must be between 0.0 and 1.0.');
      }
    }
  }
}
