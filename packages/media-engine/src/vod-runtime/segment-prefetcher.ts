/**
 * Universal Media Engine (VME) - Segment Prefetcher (V3.1)
 * Bounded forward prefetch planner coordinating with SegmentIndex, BufferPolicy, and Scheduler.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { SegmentIndex } from '../streaming/segment-index.js';
import type { MediaSegment } from '../streaming/segment-types.js';
import type { BufferWindow, RuntimePolicy } from './vod-runtime-types.js';
import type { VodRuntimeEventEmitter } from './vod-runtime-events.js';
import type { VodRuntimeTelemetry } from './vod-runtime-telemetry.js';

export interface PlanPrefetchOptions {
  readonly segmentIndex: SegmentIndex;
  readonly bufferWindow: BufferWindow;
  readonly isCachedFn: (segment: MediaSegment) => Promise<boolean> | boolean;
}

export class SegmentPrefetcher {
  private readonly _policy: RuntimePolicy;
  private readonly _events?: VodRuntimeEventEmitter | undefined;
  private readonly _telemetry?: VodRuntimeTelemetry | undefined;

  constructor(
    policy: RuntimePolicy,
    events?: VodRuntimeEventEmitter | undefined,
    telemetry?: VodRuntimeTelemetry | undefined,
  ) {
    this._policy = policy;
    this._events = events;
    this._telemetry = telemetry;
  }

  /**
   * Plans forward segments to prefetch starting from current buffer forward horizon.
   * Returns empty array if buffer is already at or above targetBufferSeconds.
   */
  async planPrefetch(options: PlanPrefetchOptions): Promise<readonly MediaSegment[]> {
    const { segmentIndex, bufferWindow, isCachedFn } = options;

    // If buffer is already satisfied (>= targetBufferSeconds), stop prefetching
    if (bufferWindow.bufferedAheadSeconds >= this._policy.targetBufferSeconds) {
      return [];
    }

    const currentPlayhead = bufferWindow.currentPlayheadSeconds;
    const startFetchTime = currentPlayhead + bufferWindow.bufferedAheadSeconds;
    const maxHorizonTime = Math.min(
      currentPlayhead + this._policy.maxPrefetchAheadSeconds,
      currentPlayhead + this._policy.maxBufferSeconds,
    );

    if (startFetchTime >= maxHorizonTime) {
      return [];
    }

    const candidates = segmentIndex.getSegmentsInRange(startFetchTime, maxHorizonTime);
    const toPrefetch: MediaSegment[] = [];

    for (const seg of candidates) {
      // Don't prefetch past the target horizon
      if (seg.startTimeSeconds >= maxHorizonTime) {
        break;
      }

      const cached = isCachedFn(seg);
      const isCached = cached instanceof Promise ? await cached : cached;

      if (!isCached) {
        toPrefetch.push(seg);
        this._events?.emit('prefetchstarted', {
          segment: seg,
          targetBufferSeconds: this._policy.targetBufferSeconds,
          timestamp: Date.now(),
        });
        this._telemetry?.recordPrefetch();
      }
    }

    return Object.freeze(toPrefetch);
  }
}
