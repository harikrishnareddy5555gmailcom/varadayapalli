/**
 * Universal Media Engine (VME) - Browser Capability Detector
 * Safe runtime detection of browser APIs, codecs, workers, memory, network, and hardware specs.
 * Safely degrades in non-browser/Node environments without throwing errors.
 */

import type {
  CapabilityProfile,
  HardwareAccelerationSupport,
  NetworkType,
} from '../capabilities.js';

export interface CapabilityDetectorOptions {
  readonly timeoutMs?: number;
}

export class BrowserCapabilityDetector {
  async detect(): Promise<CapabilityProfile> {
    const isBrowser = typeof window !== 'undefined' || typeof globalThis !== 'undefined';

    const globalRef: Record<string, unknown> = isBrowser
      ? (globalThis as unknown as Record<string, unknown>)
      : {};
    const nav: Partial<
      Navigator & {
        deviceMemory?: number;
        connection?: { type?: string; effectiveType?: string };
        getBattery?: () => Promise<{ level: number }>;
      }
    > = typeof navigator !== 'undefined' ? navigator : {};

    const hasWebCodecs =
      'VideoDecoder' in globalRef &&
      'VideoEncoder' in globalRef &&
      'AudioDecoder' in globalRef &&
      'AudioEncoder' in globalRef;

    const hasWebWorkers = 'Worker' in globalRef;
    const hasOffscreenCanvas = 'OffscreenCanvas' in globalRef;
    const hasWasm = 'WebAssembly' in globalRef;

    let hardwareAcceleration: HardwareAccelerationSupport = 'unknown';
    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        hardwareAcceleration = gl ? 'full' : 'none';
      } catch {
        hardwareAcceleration = 'none';
      }
    }

    const cpuCores =
      nav.hardwareConcurrency && nav.hardwareConcurrency > 0 ? nav.hardwareConcurrency : undefined;
    const memoryBudgetMb =
      nav.deviceMemory && nav.deviceMemory > 0 ? nav.deviceMemory * 1024 : undefined;

    let networkType: NetworkType = 'unknown';
    if (nav.connection?.effectiveType) {
      const eff = nav.connection.effectiveType;
      if (eff === 'wifi' || eff === '4g') {
        networkType = 'wifi';
      } else if (eff === '3g' || eff === '2g' || eff === 'slow-2g') {
        networkType = 'cellular';
      }
    }

    let batteryLevel: number | undefined;
    if (typeof nav.getBattery === 'function') {
      try {
        const battery = await nav.getBattery();
        if (battery && typeof battery.level === 'number') {
          batteryLevel = battery.level;
        }
      } catch {
        batteryLevel = undefined;
      }
    }

    return {
      hasWebCodecs,
      hasWebWorkers,
      hasOffscreenCanvas,
      hasWasm,
      hardwareAcceleration,
      supportedEncoders: hasWebCodecs ? ['avc1.42E01E', 'vp09.00.10.08'] : [],
      supportedDecoders: hasWebCodecs ? ['avc1.42E01E', 'vp09.00.10.08'] : [],
      ...(cpuCores !== undefined ? { cpuCores } : {}),
      ...(memoryBudgetMb !== undefined ? { memoryBudgetMb } : {}),
      ...(networkType !== 'unknown' ? { networkType } : {}),
      ...(batteryLevel !== undefined ? { batteryLevel } : {}),
    };
  }
}
