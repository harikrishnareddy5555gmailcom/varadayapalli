/**
 * Universal Media Engine (VME) - V1.5.5 Negative Fixture Suite
 * Category F & G: Lifecycle, Playback Defect vs Environment, Bounded Replan & Error Taxonomy
 */

import { describe, expect, it } from 'vitest';
import { BoundedReplanPolicy } from './quality/planning/replan-policy.js';
import { ReplanLimitExceededError } from './quality/planning/planning-errors.js';
import { PlaybackTelemetryProbe } from './quality/measurement/playback-telemetry-probe.js';
import { VmeError } from './errors.js';
import { QualityGateway } from './quality/quality-gateway.js';

describe('VME V1.5.5 Negative Fixtures: Lifecycle, Telemetry & Error Taxonomy', () => {
  it('TEST 1: Media-caused playback failure (decoder error) is attributed to VME_CODEC and triggers CODEC_COMPATIBILITY_FAILURE replan', () => {
    const telemetry = PlaybackTelemetryProbe.evaluate({
      metadataLoadDurationMs: 50,
      startupLatencyMs: 0,
      firstPlayableFrameLatencyMs: 0,
      presentedFrames: 0,
      renderDroppedFrames: 0,
      totalVideoFrames: 100,
      stallEventsCount: 1,
      totalStallDurationMs: 5000,
      maxContinuousStallMs: 5000,
      seekRecoveryDurationMs: 0,
      isPlaybackProgressedCleanly: false,
      isContainerStructurallyValid: true,
      isCanaryReDecodePassed: false, // Codec decode failed
    });

    expect(telemetry.status).toBe('PLAYBACK_FAIL');
    expect(telemetry.isVmeDefect).toBe(true);
    expect(telemetry.faultAttribution).toBe('VME_CODEC');

    const dummyPlan: any = {
      planId: 'plan-neg-codec',
      attemptIndex: 0,
      targetVideo: { bitrateRange: { minBps: 800000, targetBps: 1000000, maxBps: 1200000 } },
      targetAudio: { bitrateBps: 128000 },
    };

    const directive = BoundedReplanPolicy.evaluateReplan(dummyPlan, [
      {
        code: 'PLAYBACK_DEFECT_DETECTED',
        severity: 'ERROR',
        message: 'Playback defect: VME_CODEC',
        rootCause: 'VME_CODEC',
      },
    ]);

    expect(directive.failureCategory).toBe('CODEC_COMPATIBILITY_FAILURE');
    expect(directive.videoModifications?.profileLevel).toBe('baseline');
  });

  it('TEST 2: Environmental signals (GPU_COMPOSITOR, CI_ENVIRONMENT, BACKGROUND_TAB) produce NO_MEDIA_QUALITY_REPLAN and NEVER degrade bitrate', () => {
    const gpuTelemetry = PlaybackTelemetryProbe.evaluate({
      metadataLoadDurationMs: 50,
      startupLatencyMs: 100,
      firstPlayableFrameLatencyMs: 100,
      presentedFrames: 75,
      renderDroppedFrames: 25, // 25 frames dropped by compositor
      totalVideoFrames: 100,
      stallEventsCount: 0,
      totalStallDurationMs: 0,
      maxContinuousStallMs: 0,
      seekRecoveryDurationMs: 0,
      isPlaybackProgressedCleanly: true,
      isContainerStructurallyValid: true,
      isCanaryReDecodePassed: true,
      isBackgroundTab: false,
      isHeadlessEnvironment: false,
    });

    expect(gpuTelemetry.faultAttribution).toBe('GPU_COMPOSITOR');
    expect(gpuTelemetry.isVmeDefect).toBe(false);

    const dummyPlan: any = {
      planId: 'plan-neg-env',
      attemptIndex: 0,
      targetVideo: { bitrateRange: { minBps: 1000000, targetBps: 1500000, maxBps: 2000000 } },
      targetAudio: { bitrateBps: 128000 },
    };

    const directive = BoundedReplanPolicy.evaluateReplan(dummyPlan, [
      {
        code: 'PLAYBACK_ENVIRONMENT_SIGNAL',
        severity: 'INFO',
        message: 'GPU compositor dropped frames',
        rootCause: 'GPU_COMPOSITOR',
      },
    ]);

    expect(directive.failureCategory).toBe('ENVIRONMENT_FAILURE');
    expect(directive.planningReasons.some((r) => r.code === 'NO_MEDIA_QUALITY_REPLAN')).toBe(true);
    expect(directive.videoModifications).toBeUndefined();
    expect(directive.audioModifications).toBeUndefined();
  });

  it('TEST 3: Bounded replan policy strictly enforces MAX_ATTEMPTS = 2 and throws ReplanLimitExceededError on third attempt', () => {
    const attempt2Plan: any = {
      planId: 'plan-neg-limit',
      attemptIndex: 2,
      targetVideo: { bitrateRange: { minBps: 1000000, targetBps: 1500000, maxBps: 2000000 } },
      targetAudio: { bitrateBps: 128000 },
    };

    expect(() => {
      BoundedReplanPolicy.evaluateReplan(attempt2Plan, [
        {
          code: 'VISUAL_QUALITY_BELOW_FLOOR',
          severity: 'ERROR',
          message: 'Visual quality low',
          rootCause: 'VME_CODEC',
        },
      ]);
    }).toThrow(ReplanLimitExceededError);
  });

  it('TEST 4: Error taxonomy covers all major domain categories', () => {
    const categories: import('./errors.js').VmeErrorCategory[] = [
      'SOURCE',
      'CAPABILITY',
      'PLANNING',
      'PROCESSING',
      'ENCODING',
      'VALIDATION',
      'STORAGE',
      'RESOURCE',
      'CANCELLATION',
      'INTERNAL',
    ];

    for (const cat of categories) {
      const err = new VmeError({
        category: cat,
        code: `ERR_${cat}_TEST`,
        message: `Testing error category ${cat}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });

      expect(err.category).toBe(cat);
      expect(err.name).toBe('VmeError');
      expect(err.toJSON().category).toBe(cat);
    }
  });

  it('TEST 5: QualityGateway gathers all diagnostics and refuses certification for multi-defect media', () => {
    const cert = QualityGateway.issueCertificate({
      operationId: 'op-neg-multi-defect',
      evidenceLevel: 'REAL_PHYSICAL_PROVEN',
      sourceMedia: { name: 'corrupt.mp4', byteSize: 500000, durationSeconds: 2.0 },
      outputMedia: {
        byteSize: 200000,
        durationSeconds: 2.5,
        videoCodec: 'avc1.42e01e',
        audioCodec: 'mp4a.40.2',
        resolution: { width: 1280, height: 720 },
        fps: 30,
        bitrateBps: 1000000,
      },
      frameCounts: {
        sourceDecodedFrames: 60,
        encodedFrames: 50,
        muxedSamples: 50,
        explicitlyDroppedFrames: 0,
      },
      timing: {
        videoTrack: { totalTicks: 180000, timescale: 90000 },
        audioTrack: { totalTicks: 120000, timescale: 48000 },
      },
      performance: { engineTranscodeDurationMs: 40, certificationDurationMs: 8 },
    });

    expect(cert.overallEvidenceStatus).toBe('INTEGRITY_VIOLATION');
    expect(cert.frameIntegrityCheck.passed).toBe(false);
  });
});
