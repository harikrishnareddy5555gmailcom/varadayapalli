/**
 * vme-smoke-test.ts
 *
 * Safe VME integration smoke test for Village Connect Hub.
 *
 * PURPOSE:
 *   Verify that:
 *     1. The @universal-media-engine/media-engine package can be imported.
 *     2. MediaEngine can be constructed via createDefaultBrowserEngine().
 *     3. BrowserCapabilityDetector can initialize and detect browser capabilities.
 *     4. The application can communicate with the engine without throwing.
 *     5. All errors are returned as structured values — the app NEVER crashes.
 *
 * THIS IS A DEVELOPMENT TEST ONLY.
 * It does NOT process any user video, does NOT produce compression results,
 * does NOT affect the existing Village video upload/compression pipeline.
 *
 * DO NOT call this function automatically on app startup or in the upload flow.
 */

import {
  BrowserCapabilityDetector,
  VmeError,
  getEngineInfo,
  type VmeEngineInfo,
  type CapabilityProfile,
} from '@universal-media-engine/media-engine';
import { createVmeEngine } from './vme-engine';

// ─── Result Types ────────────────────────────────────────────────────────────

/**
 * WebCodecs browser API presence flags.
 * Each flag is true only if the global constructor exists at runtime.
 * This is a capability detection only — no actual codec operations are performed.
 */
export interface WebCodecsCapabilityFlags {
  readonly videoDecoder: boolean;
  readonly videoEncoder: boolean;
  readonly audioDecoder: boolean;
  readonly audioEncoder: boolean;
  readonly videoFrame: boolean;
  readonly audioData: boolean;
}

/**
 * Structured result returned by runVmeSmokeTest().
 * Never throws — all errors are captured in this object.
 */
export interface VmeSmokeTestResult {
  /** Whether the entire smoke test completed without a critical error. */
  readonly success: boolean;
  /** Whether the npm package was importable and getEngineInfo() returned a value. */
  readonly packageImportable: boolean;
  /** Whether MediaEngine.createDefaultBrowserEngine() succeeded. */
  readonly engineCreated: boolean;
  /** Whether BrowserCapabilityDetector.detect() completed. */
  readonly capabilityDetectionRan: boolean;
  /** Human-readable summary message. */
  readonly message: string;
  /** VME engine info (name + version) if the package was importable. */
  readonly engineInfo?: VmeEngineInfo;
  /** Full capability profile from BrowserCapabilityDetector if available. */
  readonly capabilityProfile?: CapabilityProfile;
  /** Quick-reference WebCodecs API presence flags (from manual window inspection). */
  readonly webCodecsFlags: WebCodecsCapabilityFlags;
  /** Structured error details if the test encountered a failure. */
  readonly error?: {
    readonly message: string;
    readonly category?: string;
    readonly code?: string;
    readonly isVmeError: boolean;
    readonly raw: unknown;
  };
}

// ─── WebCodecs Capability Probe ───────────────────────────────────────────────

/**
 * Safely detects which WebCodecs globals exist in the current browser window.
 * Does NOT instantiate decoders or encoders.
 * Returns false for any API that is missing or throws on access.
 */
function probeWebCodecsFlags(): WebCodecsCapabilityFlags {
  const check = (name: string): boolean => {
    try {
      return typeof (globalThis as Record<string, unknown>)[name] === 'function';
    } catch {
      return false;
    }
  };

  return {
    videoDecoder: check('VideoDecoder'),
    videoEncoder: check('VideoEncoder'),
    audioDecoder: check('AudioDecoder'),
    audioEncoder: check('AudioEncoder'),
    videoFrame: check('VideoFrame'),
    audioData: check('AudioData'),
  };
}

// ─── Main Smoke Test ──────────────────────────────────────────────────────────

/**
 * runVmeSmokeTest()
 *
 * Executes a safe, non-destructive integration smoke test of the VME package.
 *
 * Sequence:
 *   1. Probe WebCodecs API flags (synchronous, safe).
 *   2. Call getEngineInfo() to confirm the package is importable.
 *   3. Call createVmeEngine() → MediaEngine.createDefaultBrowserEngine().
 *   4. Run BrowserCapabilityDetector.detect() for full capability profile.
 *   5. Return a structured VmeSmokeTestResult — never throws.
 *
 * @returns Promise<VmeSmokeTestResult> — always resolves, never rejects.
 */
export async function runVmeSmokeTest(): Promise<VmeSmokeTestResult> {
  // Step 1: Probe WebCodecs flags synchronously (zero risk).
  const webCodecsFlags = probeWebCodecsFlags();

  // Step 2: Confirm the package is importable by reading engine info.
  let engineInfo: VmeEngineInfo | undefined;
  try {
    engineInfo = getEngineInfo();
  } catch (err) {
    return {
      success: false,
      packageImportable: false,
      engineCreated: false,
      capabilityDetectionRan: false,
      message: 'VME package import failed: getEngineInfo() threw an error.',
      webCodecsFlags,
      error: buildErrorSummary(err),
    };
  }

  // Step 3: Construct the MediaEngine.
  let engineCreated = false;
  try {
    createVmeEngine();
    engineCreated = true;
  } catch (err) {
    return {
      success: false,
      packageImportable: true,
      engineCreated: false,
      capabilityDetectionRan: false,
      message: 'MediaEngine construction failed: createDefaultBrowserEngine() threw an error.',
      engineInfo,
      webCodecsFlags,
      error: buildErrorSummary(err),
    };
  }

  // Step 4: Run BrowserCapabilityDetector.
  let capabilityProfile: CapabilityProfile | undefined;
  let capabilityDetectionRan = false;
  try {
    const detector = new BrowserCapabilityDetector();
    capabilityProfile = await detector.detect();
    capabilityDetectionRan = true;
  } catch (err) {
    // Capability detection failing is non-fatal — engine still initialized.
    return {
      success: false,
      packageImportable: true,
      engineCreated,
      capabilityDetectionRan: false,
      message: 'VME engine initialized but BrowserCapabilityDetector.detect() failed.',
      engineInfo,
      webCodecsFlags,
      error: buildErrorSummary(err),
    };
  }

  // All steps passed.
  return {
    success: true,
    packageImportable: true,
    engineCreated: true,
    capabilityDetectionRan,
    message: `VME Engine initialized successfully. Version: ${engineInfo.version}. WebCodecs: ${capabilityProfile.hasWebCodecs ? 'available' : 'not available'}.`,
    engineInfo,
    capabilityProfile,
    webCodecsFlags,
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildErrorSummary(err: unknown): VmeSmokeTestResult['error'] {
  if (err instanceof VmeError) {
    return {
      message: err.message,
      category: err.category,
      code: err.code,
      isVmeError: true,
      raw: err,
    };
  }
  if (err instanceof Error) {
    return {
      message: err.message,
      isVmeError: false,
      raw: err,
    };
  }
  return {
    message: String(err),
    isVmeError: false,
    raw: err,
  };
}
