/**
 * vme-smoke-test.ts
 *
 * Safe VME V3.2 integration smoke test for Village Connect Hub.
 *
 * PURPOSE:
 *   Verify that:
 *     1. The @universal-media-engine/media-engine package can be imported.
 *     2. MediaEngine can be constructed via createDefaultBrowserEngine().
 *     3. BrowserCapabilityDetector can initialize and detect browser capabilities.
 *     4. BrowserCapabilityProbe (V3.2 Stage 6A) can detect playback and MSE support.
 *     5. All errors are captured as structured values — the app NEVER crashes.
 *
 * THIS IS A DEVELOPMENT TEST ONLY.
 * It does NOT process user video, does NOT modify upload pipelines.
 */

import {
  BrowserCapabilityDetector,
  BrowserCapabilityProbe,
  VmeError,
  getEngineInfo,
  type VmeEngineInfo,
  type CapabilityProfile,
  type BrowserCapabilitySnapshot,
} from '@universal-media-engine/media-engine';
import { getVmeEngine } from './vme-engine';

export interface WebCodecsCapabilityFlags {
  readonly videoDecoder: boolean;
  readonly videoEncoder: boolean;
  readonly audioDecoder: boolean;
  readonly audioEncoder: boolean;
  readonly videoFrame: boolean;
  readonly audioData: boolean;
}

export interface VmeSmokeTestResult {
  readonly success: boolean;
  readonly packageImportable: boolean;
  readonly engineCreated: boolean;
  readonly capabilityDetectionRan: boolean;
  readonly playbackProbeRan: boolean;
  readonly message: string;
  readonly engineInfo?: VmeEngineInfo;
  readonly capabilityProfile?: CapabilityProfile;
  readonly playbackSnapshot?: BrowserCapabilitySnapshot;
  readonly webCodecsFlags: WebCodecsCapabilityFlags;
  readonly error?: {
    readonly message: string;
    readonly category?: string;
    readonly code?: string;
    readonly isVmeError: boolean;
    readonly raw: unknown;
  };
}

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

export async function runVmeSmokeTest(): Promise<VmeSmokeTestResult> {
  const webCodecsFlags = probeWebCodecsFlags();

  // 1. Package info
  let engineInfo: VmeEngineInfo | undefined;
  try {
    engineInfo = getEngineInfo();
  } catch (err) {
    return {
      success: false,
      packageImportable: false,
      engineCreated: false,
      capabilityDetectionRan: false,
      playbackProbeRan: false,
      message: 'VME package import failed: getEngineInfo() threw an error.',
      webCodecsFlags,
      error: buildErrorSummary(err),
    };
  }

  // 2. Engine Creation
  let engineCreated = false;
  try {
    getVmeEngine();
    engineCreated = true;
  } catch (err) {
    return {
      success: false,
      packageImportable: true,
      engineCreated: false,
      capabilityDetectionRan: false,
      playbackProbeRan: false,
      message: 'MediaEngine construction failed: getVmeEngine() threw an error.',
      engineInfo,
      webCodecsFlags,
      error: buildErrorSummary(err),
    };
  }

  // 3. Browser Capability Detection (Transcoding / Codecs)
  let capabilityProfile: CapabilityProfile | undefined;
  let capabilityDetectionRan = false;
  try {
    const detector = new BrowserCapabilityDetector();
    capabilityProfile = await detector.detect();
    capabilityDetectionRan = true;
  } catch (err) {
    return {
      success: false,
      packageImportable: true,
      engineCreated,
      capabilityDetectionRan: false,
      playbackProbeRan: false,
      message: 'VME engine initialized but BrowserCapabilityDetector.detect() failed.',
      engineInfo,
      webCodecsFlags,
      error: buildErrorSummary(err),
    };
  }

  // 4. Playback Platform Boundary Probe (V3.2 Stage 6A)
  let playbackSnapshot: BrowserCapabilitySnapshot | undefined;
  let playbackProbeRan = false;
  try {
    const probe = new BrowserCapabilityProbe();
    playbackSnapshot = probe.getSnapshot();
    playbackProbeRan = true;
  } catch (err) {
    console.warn('[VME][SMOKE_TEST] Playback probe warning:', err);
  }

  return {
    success: true,
    packageImportable: true,
    engineCreated: true,
    capabilityDetectionRan,
    playbackProbeRan,
    message: `VME V3.2 Engine initialized successfully. Version: ${engineInfo.version}. WebCodecs: ${capabilityProfile.hasWebCodecs ? 'available' : 'not available'}. MSE Playback: ${playbackSnapshot?.supportsMediaSource ? 'supported' : 'fallback'}.`,
    engineInfo,
    capabilityProfile,
    playbackSnapshot,
    webCodecsFlags,
  };
}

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
