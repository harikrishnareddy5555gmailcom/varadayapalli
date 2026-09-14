/**
 * Universal Media Engine (VME) - Seek Coordinator (V3.1)
 * Coordinates safe VOD seek operations, prefetch invalidation, and target segment prioritization.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { SegmentIndex } from '../streaming/segment-index.js';
import type { MediaSegment } from '../streaming/segment-types.js';
import type { SegmentScheduler } from './segment-scheduler.js';
import type { SeekRequest, SeekResult, SegmentDeliveryResult } from './vod-runtime-types.js';
import type { VodRuntimeEventEmitter } from './vod-runtime-events.js';
import type { VodRuntimeTelemetry } from './vod-runtime-telemetry.js';

export interface ExecuteSeekOptions {
  readonly request: SeekRequest;
  readonly segmentIndex: SegmentIndex;
  readonly scheduler: SegmentScheduler;
  readonly deliverSegmentFn: (
    segment: MediaSegment,
    priority: 'IMMEDIATE',
  ) => Promise<SegmentDeliveryResult>;
}

export class SeekCoordinator {
  private readonly _events?: VodRuntimeEventEmitter | undefined;
  private readonly _telemetry?: VodRuntimeTelemetry | undefined;
  private _activeSeekId?: string | undefined;

  constructor(
    events?: VodRuntimeEventEmitter | undefined,
    telemetry?: VodRuntimeTelemetry | undefined,
  ) {
    this._events = events;
    this._telemetry = telemetry;
  }

  get activeSeekId(): string | undefined {
    return this._activeSeekId;
  }

  /**
   * Executes a deterministic VOD seek operation.
   */
  async executeSeek(options: ExecuteSeekOptions): Promise<SeekResult> {
    const { request, segmentIndex, scheduler, deliverSegmentFn } = options;
    const startTimeMs = Date.now();
    this._activeSeekId = request.seekId;

    this._events?.emit('seekstarted', {
      seekId: request.seekId,
      targetTimeSeconds: request.targetTimeSeconds,
      timestamp: startTimeMs,
    });

    try {
      // 1. Invalidate obsolete prefetch tasks immediately
      const cancelledPrefetchCount = scheduler.cancelPrefetchTasks();

      // 2. Resolve target segment via SegmentIndex
      const targetSegment = segmentIndex.getSegmentAtTime(request.targetTimeSeconds);
      if (!targetSegment) {
        const errorMsg = `Seek target time ${request.targetTimeSeconds}s is out of range or cannot be resolved by SegmentIndex (total duration: ${segmentIndex.totalDurationSeconds}s)`;
        this._events?.emit('seekfailed', {
          seekId: request.seekId,
          error: errorMsg,
          timestamp: Date.now(),
        });
        const latencyMs = Math.max(1, Date.now() - startTimeMs);
        this._telemetry?.recordSeek(latencyMs);

        return Object.freeze({
          seekId: request.seekId,
          targetTimeSeconds: request.targetTimeSeconds,
          status: 'FAILED',
          latencyMs,
          cancelledPrefetchCount,
          error: errorMsg,
        });
      }

      // 3. Deliver target segment with IMMEDIATE priority
      await deliverSegmentFn(targetSegment, 'IMMEDIATE');

      const latencyMs = Math.max(1, Date.now() - startTimeMs);
      this._telemetry?.recordSeek(latencyMs);

      const result: SeekResult = Object.freeze({
        seekId: request.seekId,
        targetTimeSeconds: request.targetTimeSeconds,
        targetSegmentSequence: targetSegment.sequenceNumber,
        targetSegment,
        status: 'READY',
        latencyMs,
        cancelledPrefetchCount,
      });

      this._events?.emit('seekready', {
        result,
        timestamp: Date.now(),
      });

      return result;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      const latencyMs = Math.max(1, Date.now() - startTimeMs);
      this._telemetry?.recordSeek(latencyMs);

      this._events?.emit('seekfailed', {
        seekId: request.seekId,
        error: errorMsg,
        timestamp: Date.now(),
      });

      return Object.freeze({
        seekId: request.seekId,
        targetTimeSeconds: request.targetTimeSeconds,
        status: 'FAILED',
        latencyMs,
        cancelledPrefetchCount: 0,
        error: errorMsg,
      });
    } finally {
      if (this._activeSeekId === request.seekId) {
        this._activeSeekId = undefined;
      }
    }
  }
}
