/**
 * Universal Media Engine (VME) - Playback Telemetry Probe & Attribution Engine (VME-2J)
 * Analyzes browser video playback telemetry, seek recovery, and stall events.
 * Strictly separates VME container/codec defects from browser/compositor/CI environment limits.
 */

import type {
  PlaybackQualityEvidence,
  PlaybackTelemetryStatus,
  RootCauseAttribution,
} from '../contracts/quality-evidence.js';

export interface RawPlaybackTelemetry {
  readonly metadataLoadDurationMs: number;
  readonly startupLatencyMs: number;
  readonly firstPlayableFrameLatencyMs: number;
  readonly presentedFrames: number;
  readonly renderDroppedFrames: number;
  readonly totalVideoFrames: number;
  readonly stallEventsCount: number;
  readonly totalStallDurationMs: number;
  readonly maxContinuousStallMs: number;
  readonly seekRecoveryDurationMs: number;
  readonly isPlaybackProgressedCleanly: boolean;
  readonly isContainerStructurallyValid: boolean;
  readonly isCanaryReDecodePassed: boolean;
  readonly isBackgroundTab?: boolean | undefined;
  readonly isHeadlessEnvironment?: boolean | undefined;
}

export class PlaybackTelemetryProbe {
  /**
   * Evaluates raw playback telemetry and attributes root causes.
   */
  static evaluate(telemetry: RawPlaybackTelemetry): PlaybackQualityEvidence {
    const totalFrames = Math.max(1, telemetry.totalVideoFrames);
    const renderDropRatio = Number((telemetry.renderDroppedFrames / totalFrames).toFixed(4));

    let faultAttribution: RootCauseAttribution = 'NONE';
    let isVmeDefect = false;
    let status: PlaybackTelemetryStatus = 'PLAYBACK_PASS';

    // 1. Check for genuine VME defects
    if (!telemetry.isContainerStructurallyValid) {
      faultAttribution = 'VME_CONTAINER';
      isVmeDefect = true;
      status = 'PLAYBACK_FAIL';
    } else if (!telemetry.isCanaryReDecodePassed) {
      faultAttribution = 'VME_CODEC';
      isVmeDefect = true;
      status = 'PLAYBACK_FAIL';
    } else if (telemetry.maxContinuousStallMs > 250 && !telemetry.isHeadlessEnvironment) {
      // Long continuous stall in real browser with valid container -> timestamp discontinuity
      faultAttribution = 'VME_TIMESTAMP';
      isVmeDefect = true;
      status = 'PLAYBACK_FAIL';
    } else if (telemetry.renderDroppedFrames > 0 || telemetry.stallEventsCount > 0) {
      // 2. Check for Environmental signals
      if (telemetry.isBackgroundTab) {
        faultAttribution = 'BACKGROUND_TAB';
        isVmeDefect = false;
        status = 'PLAYBACK_WARNING';
      } else if (telemetry.isHeadlessEnvironment) {
        faultAttribution = 'CI_ENVIRONMENT';
        isVmeDefect = false;
        status = 'PLAYBACK_WARNING';
      } else if (renderDropRatio > 0.05) {
        // High render drop ratio on display compositor
        faultAttribution = 'GPU_COMPOSITOR';
        isVmeDefect = false;
        status = 'PLAYBACK_WARNING';
      } else {
        faultAttribution = 'BROWSER_SCHEDULER';
        isVmeDefect = false;
        status = 'PLAYBACK_WARNING';
      }
    }

    return {
      status,
      metadataLoadDurationMs: telemetry.metadataLoadDurationMs,
      startupLatencyMs: telemetry.startupLatencyMs,
      firstPlayableFrameLatencyMs: telemetry.firstPlayableFrameLatencyMs,
      presentedFrames: telemetry.presentedFrames,
      renderDroppedFrames: telemetry.renderDroppedFrames,
      totalVideoFrames: telemetry.totalVideoFrames,
      renderDropRatio,
      stallEventsCount: telemetry.stallEventsCount,
      totalStallDurationMs: telemetry.totalStallDurationMs,
      maxContinuousStallMs: telemetry.maxContinuousStallMs,
      seekRecoveryDurationMs: telemetry.seekRecoveryDurationMs,
      isPlaybackProgressedCleanly: telemetry.isPlaybackProgressedCleanly && status !== 'PLAYBACK_FAIL',
      faultAttribution,
      isVmeDefect,
    };
  }
}
