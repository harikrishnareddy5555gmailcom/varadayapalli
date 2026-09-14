/**
 * Universal Media Engine (VME) - Playback Buffer Coordinator (V3.1)
 * Coordinates playback buffer evaluation using V2.2 BufferPolicy without DOM dependencies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { BufferPolicy, type BufferTargetsConfig, type BufferEvaluationResult } from '../delivery/buffer-policy.js';
import type { PlaybackState } from '../playback/playback-state.js';
import type { BufferWindow, RuntimePolicy } from './vod-runtime-types.js';
import type { VodRuntimeEventEmitter } from './vod-runtime-events.js';
import type { VodRuntimeTelemetry } from './vod-runtime-telemetry.js';

export interface EvaluateBufferOptions {
  readonly currentPlayheadSeconds: number;
  readonly bufferedRanges?: readonly { readonly start: number; readonly end: number }[] | undefined;
  readonly bufferedAheadSeconds?: number | undefined;
  readonly playbackState?: PlaybackState | undefined;
  readonly isStartup?: boolean | undefined;
  readonly stallCount?: number | undefined;
  readonly isOnline?: boolean | undefined;
  readonly estimatedThroughputBps?: number | undefined;
}

export class PlaybackBufferCoordinator {
  private readonly _bufferPolicy: BufferPolicy;
  private readonly _events?: VodRuntimeEventEmitter | undefined;
  private readonly _telemetry?: VodRuntimeTelemetry | undefined;

  constructor(
    policy: RuntimePolicy,
    events?: VodRuntimeEventEmitter | undefined,
    telemetry?: VodRuntimeTelemetry | undefined,
  ) {
    this._events = events;
    this._telemetry = telemetry;

    const bufferConfig: BufferTargetsConfig = {
      minBufferSeconds: policy.minBufferSeconds,
      targetBufferSeconds: policy.targetBufferSeconds,
      maxBufferSeconds: policy.maxBufferSeconds,
      startupMinBufferSeconds: policy.startupMinBufferSeconds,
      criticalThresholdSeconds: policy.criticalThresholdSeconds,
    };
    this._bufferPolicy = new BufferPolicy(bufferConfig);
  }

  get bufferPolicy(): BufferPolicy {
    return this._bufferPolicy;
  }

  evaluate(options: EvaluateBufferOptions): BufferWindow {
    const {
      currentPlayheadSeconds,
      bufferedRanges = [],
      bufferedAheadSeconds: explicitBufferedAhead,
      playbackState = 'PLAYING',
      isStartup = false,
      stallCount = 0,
      isOnline = true,
      estimatedThroughputBps,
    } = options;

    let computedBufferedAhead = explicitBufferedAhead;
    if (computedBufferedAhead === undefined) {
      computedBufferedAhead = this.calculateBufferedAhead(
        currentPlayheadSeconds,
        bufferedRanges,
      );
    }

    const evalResult: BufferEvaluationResult = this._bufferPolicy.evaluate({
      bufferedAheadSeconds: computedBufferedAhead,
      playbackState,
      isStartup,
      stallCount,
      isOnline,
      estimatedThroughputBps,
    });

    if (evalResult.isBufferCritical) {
      this._events?.emit('buffercritical', {
        bufferedAheadSeconds: evalResult.bufferedAheadSeconds,
        criticalThresholdSeconds: this._bufferPolicy.criticalThresholdSeconds,
        timestamp: Date.now(),
      });
      this._telemetry?.recordBufferCritical();
    } else if (evalResult.isBufferLow) {
      this._events?.emit('bufferlow', {
        bufferedAheadSeconds: evalResult.bufferedAheadSeconds,
        minBufferSeconds: this._bufferPolicy.minBufferSeconds,
        timestamp: Date.now(),
      });
      this._telemetry?.recordBufferLow();
    }

    return Object.freeze({
      currentPlayheadSeconds,
      bufferedRanges: Object.freeze([...bufferedRanges]),
      bufferedAheadSeconds: evalResult.bufferedAheadSeconds,
      bufferDecision: evalResult.decision,
      isBufferLow: evalResult.isBufferLow,
      isBufferCritical: evalResult.isBufferCritical,
    });
  }

  private calculateBufferedAhead(
    playhead: number,
    ranges: readonly { readonly start: number; readonly end: number }[],
  ): number {
    if (ranges.length === 0 || !Number.isFinite(playhead) || playhead < 0) {
      return 0;
    }

    for (const r of ranges) {
      if (playhead >= r.start - 0.05 && playhead <= r.end + 0.05) {
        return Math.max(0, r.end - playhead);
      }
    }

    return 0;
  }
}
