/**
 * Universal Media Engine (VME) - V2.1 PlaybackController & Media Delivery Tests
 */

import { describe, expect, it } from 'vitest';
import { PlaybackController } from './controller/playback-controller.js';
import { BufferingTracker } from './buffering/buffering-tracker.js';
import { StallDetector } from './stall/stall-detector.js';
import { StallRecoveryManager } from './stall/stall-recovery.js';
import { PlaybackTelemetryCollector } from './telemetry/playback-telemetry.js';
import { PlaybackSourceResolver } from './playback-source.js';
import { UniversalMediaEngine } from '../engine.js';
import {
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  type MediaArtifact,
  type OutputPayload,
} from '../index.js';
import type { PlaybackAdapterEventListener, PlaybackEngineAdapter } from './ports/playback-adapter.port.js';
import type { BufferedTimeRange } from './buffering/buffering-tracker.js';

class MockPlaybackAdapter implements PlaybackEngineAdapter {
  readonly id = 'mock_playback_adapter';
  private _listener: PlaybackAdapterEventListener | null = null;
  private _currentTime = 0;
  private _duration = 10.0;
  private _buffered: BufferedTimeRange[] = [{ start: 0, end: 5.0 }];
  private _isDisposed = false;

  setEventListener(listener: PlaybackAdapterEventListener): void {
    this._listener = listener;
  }

  async load(_source: any): Promise<void> {
    setTimeout(() => {
      this._listener?.onLoadedMetadata?.({ duration: this._duration, width: 1280, height: 720 });
      this._listener?.onCanPlay?.();
      this._listener?.onProgress?.(this._buffered);
    }, 5);
  }

  async play(): Promise<void> {
    this._listener?.onPlaying?.();
  }

  async pause(): Promise<void> {
    this._listener?.onPaused?.();
  }

  async seek(timeSeconds: number): Promise<void> {
    this._currentTime = timeSeconds;
    this._listener?.onSeeking?.();
    this._listener?.onSeeked?.();
  }

  async stop(): Promise<void> {
    this._currentTime = 0;
    this._listener?.onPaused?.();
  }

  getCurrentTime(): number {
    return this._currentTime;
  }

  getDuration(): number {
    return this._duration;
  }

  getBuffered(): readonly BufferedTimeRange[] {
    return this._buffered;
  }

  setBuffered(ranges: BufferedTimeRange[]): void {
    this._buffered = ranges;
    this._listener?.onProgress?.(this._buffered);
  }

  simulateTimeUpdate(time: number): void {
    this._currentTime = time;
    this._listener?.onTimeUpdate?.(time, this._duration);
  }

  simulateEnded(): void {
    this._currentTime = this._duration;
    this._listener?.onEnded?.();
  }

  simulateError(err: Error): void {
    this._listener?.onError?.(err);
  }

  dispose(): void {
    this._isDisposed = true;
    this._listener = null;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }
}

describe('VME V2.1: PlaybackController & Media Delivery Architecture', () => {
  it('TEST 1: PlaybackSourceResolver normalizes URL, Blob, File, and MediaArtifact correctly', () => {
    // 1. URL
    const urlSource = PlaybackSourceResolver.resolve('https://cdn.example.com/video.mp4');
    expect(urlSource.kind).toBe('url');
    expect(urlSource.uri).toBe('https://cdn.example.com/video.mp4');

    // 2. Blob / File
    const mockFile = {
      name: 'input.mp4',
      size: 1048576,
      type: 'video/mp4',
      slice: () => ({ arrayBuffer: async () => new ArrayBuffer(10) }),
    };
    const fileSource = PlaybackSourceResolver.resolve(mockFile);
    expect(fileSource.kind).toBe('file');
    expect(fileSource.sizeBytes).toBe(1048576);
    expect(fileSource.mimeType).toBe('video/mp4');

    // 3. MediaArtifact
    const artifact: MediaArtifact = {
      id: createMediaArtifactId('art-1'),
      role: 'processed',
      mimeType: 'video/mp4',
      sizeBytes: 500000,
      provenance: {
        assetId: createMediaAssetId('asset-1'),
        producingOperationId: createMediaOperationId('op-1'),
        createdAt: new Date().toISOString(),
        version: 1,
      },
      payload: {
        kind: 'blob',
        sizeBytes: 500000,
        mimeType: 'video/mp4',
        readRange: async () => new Uint8Array(10),
      } as OutputPayload,
    };
    const artifactSource = PlaybackSourceResolver.resolve(artifact);
    expect(artifactSource.kind).toBe('artifact');
    expect(artifactSource.artifact?.id).toBe(artifact.id);
  });

  it('TEST 2: PlaybackController executes load, play, pause, resume, seek, and stop lifecycle', async () => {
    const adapter = new MockPlaybackAdapter();
    const controller = new PlaybackController({ adapter });

    const eventsFired: string[] = [];
    controller.on('loadstart', () => eventsFired.push('loadstart'));
    controller.on('loadedmetadata', () => eventsFired.push('loadedmetadata'));
    controller.on('ready', () => eventsFired.push('ready'));
    controller.on('play', () => eventsFired.push('play'));
    controller.on('pause', () => eventsFired.push('pause'));
    controller.on('seeking', () => eventsFired.push('seeking'));
    controller.on('seeked', () => eventsFired.push('seeked'));

    await controller.load('https://example.com/media.mp4');
    expect(controller.state).toBe('LOADING');

    // Wait for mock metadata load
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(controller.state).toBe('READY');
    expect(controller.duration).toBe(10.0);

    // Play
    await controller.play();
    expect(controller.state).toBe('PLAYING');

    // Pause
    await controller.pause();
    expect(controller.state).toBe('PAUSED');

    // Resume
    await controller.resume();
    expect(controller.state).toBe('PLAYING');

    // Seek
    await controller.seek(4.5);
    expect(controller.currentTime).toBe(4.5);

    // Stop
    await controller.stop();
    expect(controller.state).toBe('READY');

    expect(eventsFired).toContain('loadstart');
    expect(eventsFired).toContain('loadedmetadata');
    expect(eventsFired).toContain('ready');
    expect(eventsFired).toContain('play');
    expect(eventsFired).toContain('pause');
    expect(eventsFired).toContain('seeking');
    expect(eventsFired).toContain('seeked');

    await controller.dispose();
    expect(controller.state).toBe('DISPOSED');
    expect(adapter.isDisposed).toBe(true);
  });

  it('TEST 3: BufferingTracker handles empty buffer, contiguous range, multiple ranges, and buffer-ahead calculation', () => {
    const tracker = new BufferingTracker();

    // Empty ranges
    let snap = tracker.update([], 0, 100);
    expect(snap.bufferedAheadSeconds).toBe(0);
    expect(snap.isBufferDepleted).toBe(true);
    expect(snap.isFullyBuffered).toBe(false);

    // Single contiguous range ahead
    snap = tracker.update([{ start: 0, end: 35.0 }], 10.0, 100);
    expect(snap.bufferedAheadSeconds).toBe(25.0);
    expect(snap.isBufferDepleted).toBe(false);

    // Multiple discontinuous ranges with gap
    snap = tracker.update(
      [
        { start: 0, end: 20.0 },
        { start: 30.0, end: 50.0 },
      ],
      25.0, // Current position in gap
      100,
    );
    expect(snap.bufferedAheadSeconds).toBe(0); // In buffer gap

    // Fully buffered
    snap = tracker.update([{ start: 0, end: 100.0 }], 50.0, 100.0);
    expect(snap.isFullyBuffered).toBe(true);
  });

  it('TEST 4: StallDetector separates genuine MEDIA_STALL from environmental signals (GPU_COMPOSITOR, BACKGROUND_TAB, CI_ENVIRONMENT)', () => {
    const detector = new StallDetector({ stallThresholdMs: 100 });

    // Initial play start at t=0
    expect(detector.checkProgress(0, true)).toBeNull();

    // Simulate 150ms passed without position change (MEDIA_STALL)
    const originalNow = Date.now;
    let mockTime = Date.now();
    Date.now = () => mockTime;

    try {
      mockTime += 150;
      const mediaStall = detector.checkProgress(0, true);
      expect(mediaStall).not.toBeNull();
      expect(mediaStall?.attribution).toBe('MEDIA_STALL');
      expect(mediaStall?.isVmeDefect).toBe(true);

      // Environmental signals
      const bgStall = detector.checkProgress(0, true, { isBackgroundTab: true });
      expect(bgStall?.attribution).toBe('BACKGROUND_TAB');
      expect(bgStall?.isVmeDefect).toBe(false);

      const ciStall = detector.checkProgress(0, true, { isHeadlessEnvironment: true });
      expect(ciStall?.attribution).toBe('CI_ENVIRONMENT');
      expect(ciStall?.isVmeDefect).toBe(false);

      const gpuStall = detector.checkProgress(0, true, { isCompositorThrottled: true });
      expect(gpuStall?.attribution).toBe('GPU_COMPOSITOR');
      expect(gpuStall?.isVmeDefect).toBe(false);

      // Clean resolution when position moves
      mockTime += 50;
      const resolved = detector.checkProgress(0.5, true);
      expect(resolved).toBeNull();
      expect(detector.isCurrentlyStalled).toBe(false);
    } finally {
      Date.now = originalNow;
    }
  });

  it('TEST 5: StallRecoveryManager strictly enforces max recovery attempts and does not loop infinitely', () => {
    const recovery = new StallRecoveryManager({ maxAttempts: 3 });

    const a1 = recovery.nextRecoveryAction();
    expect(a1.strategy).toBe('WAIT_FOR_BUFFER');
    expect(a1.attemptIndex).toBe(1);
    expect(a1.shouldExecute).toBe(true);

    const a2 = recovery.nextRecoveryAction();
    expect(a2.strategy).toBe('RETRY_PLAY');
    expect(a2.attemptIndex).toBe(2);

    const a3 = recovery.nextRecoveryAction();
    expect(a3.strategy).toBe('RESEEK_POSITION');
    expect(a3.attemptIndex).toBe(3);
    expect(a3.isFinalAttempt).toBe(true);

    // 4th attempt exceeds maxAttempts
    const a4 = recovery.nextRecoveryAction();
    expect(a4.shouldExecute).toBe(false);
    expect(recovery.hasExceededMaxAttempts).toBe(true);
  });

  it('TEST 6: PlaybackTelemetryCollector gathers startup, seek, stall, and normal end completion evidence', () => {
    const telemetry = new PlaybackTelemetryCollector('session-test-1');

    telemetry.onLoadStart();
    telemetry.onMetadataLoaded(120.0);
    telemetry.onFirstPlayableFrame();
    telemetry.onTimeUpdate(10.0, 120.0);
    telemetry.onBufferingUpdate(25.0);
    telemetry.onFrameRenderStats(300, 2);

    telemetry.onSeekStart();
    telemetry.onSeekCompleted();

    telemetry.onStallEvent(120, 'MEDIA_STALL');
    telemetry.onEnded();

    const snap = telemetry.getSnapshot();
    expect(snap.sessionId).toBe('session-test-1');
    expect(snap.totalDurationSeconds).toBe(120.0);
    expect(snap.currentPositionSeconds).toBe(10.0);
    expect(snap.bufferedAheadSeconds).toBe(25.0);
    expect(snap.presentedFrames).toBe(300);
    expect(snap.renderDroppedFrames).toBe(2);
    expect(snap.totalSeeks).toBe(1);
    expect(snap.totalStallEvents).toBe(1);
    expect(snap.hasEndedNormally).toBe(true);
    expect(snap.faultAttribution).toBe('MEDIA_STALL');
    expect(snap.isVmeDefect).toBe(true);
  });

  it('TEST 7: UniversalMediaEngine.createPlaybackController creates connected controller', () => {
    const engine = UniversalMediaEngine.create();
    const adapter = new MockPlaybackAdapter();

    const controller = engine.createPlaybackController('https://example.com/test.mp4', { adapter });
    expect(controller).toBeInstanceOf(PlaybackController);
    expect(controller.state).toBe('LOADING');

    controller.dispose();
    engine.dispose();
  });

  it('TEST 8: PlaybackController provides live QoSSnapshot and qos subsystem', async () => {
    const adapter = new MockPlaybackAdapter();
    const controller = new PlaybackController({ adapter });

    await controller.load('https://example.com/stream.mp4');
    expect(controller.qos).toBeDefined();

    const qosSnapshot = controller.getQoSSnapshot();
    expect(qosSnapshot).toBeDefined();
    expect(qosSnapshot.dimensions).toBeDefined();
    expect(qosSnapshot.overallClassification).toBeDefined();
    expect(qosSnapshot.activeRecommendations).toContain('NO_ACTION');

    await controller.dispose();
  });
});
