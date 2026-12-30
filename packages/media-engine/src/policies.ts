/**
 * Universal Media Engine (VME) - Policies (QualityPolicy, ResourcePolicy, RetryPolicy)
 * Application-independent execution rules and limits.
 */

import type { VmeErrorCategory } from './errors.js';

export type QualityTargetPreset = 'maximum' | 'balanced' | 'fast' | 'custom';

export interface QualityPolicy {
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
  readonly avSyncToleranceSeconds?: number;
  readonly avStartOffsetToleranceSeconds?: number;
  readonly allowedFormats?: readonly string[];
}

export type CpuPreference = 'performance' | 'efficiency' | 'balanced';
export type ProcessingTimePreference = 'speed' | 'quality' | 'balanced';
export type BatteryPreference = 'preserve' | 'ignore';
export type ThermalPreference = 'cool' | 'ignore';
export type NetworkPreference = 'wifi_only' | 'unmetered_only' | 'any';

export interface ResourcePolicy {
  readonly maxWorkers: number;
  readonly maxConcurrency: number;
  readonly memoryBudgetMb?: number;
  readonly cpuPreference: CpuPreference;
  readonly processingTimePreference: ProcessingTimePreference;
  readonly batteryPreference: BatteryPreference;
  readonly thermalPreference: ThermalPreference;
  readonly networkPreference: NetworkPreference;
}

export interface RetryPolicy {
  readonly maxAttempts: number;
  readonly backoffMs: number;
  readonly backoffFactor: number;
  readonly maxBackoffMs: number;
  readonly retryableErrorCategories: readonly VmeErrorCategory[];
  readonly enableResume: boolean;
  readonly enableFallback: boolean;
  readonly enableReplanning: boolean;
}
