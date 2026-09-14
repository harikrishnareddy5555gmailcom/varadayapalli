/**
 * Universal Media Engine (VME) - CapabilityProfile Contract
 * Execution environment capability inspection facts.
 */

export type HardwareAccelerationSupport = 'full' | 'partial' | 'none' | 'unknown';
export type NetworkType = 'wifi' | 'cellular' | 'ethernet' | 'unknown';

export interface CapabilityProfile {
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
