/**
 * Universal Media Engine (VME) - Segment Delivery Runtime (V3.1)
 * Central VOD runtime coordinating delivery, caching, scheduling, buffer policy, seeking, and telemetry.
 * Composes existing V2.2 DeliveryController and V2.8 SegmentIndex without duplicating algorithms.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaRepresentation } from '../representation.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import type { MediaSegment, InitializationSegment } from '../streaming/segment-types.js';
import type { DeliverySourceAdapter, DeliveryRequest } from '../delivery/ports/delivery-source.port.js';
import { DeliveryController, type DeliveryControllerOptions } from '../delivery/delivery-controller.js';
import type { SegmentCachePort } from '../streaming/delivery/segment-cache.port.js';
import { VodRuntimePolicy } from './vod-runtime-policy.js';
import type {
  RuntimePolicy,
  VodRuntimeSession,
  SegmentDeliveryPriority,
  SegmentDeliveryResult,
  BufferWindow,
  SeekResult,
  RuntimeTelemetrySnapshot,
} from './vod-runtime-types.js';
import { VodRuntimeEventEmitter, type VodRuntimeEventListener, type VodRuntimeEventSubscription, type VodRuntimeEventType } from './vod-runtime-events.js';
import { VodRuntimeTelemetry } from './vod-runtime-telemetry.js';
import { SegmentScheduler } from './segment-scheduler.js';
import { SegmentCacheManager } from './segment-cache-manager.js';
import { SegmentIntegrityChecker } from './segment-integrity-checker.js';
import { PlaybackBufferCoordinator, type EvaluateBufferOptions } from './playback-buffer-coordinator.js';
import { SeekCoordinator } from './seek-coordinator.js';
import { SegmentPrefetcher } from './segment-prefetcher.js';

export interface CreateSegmentDeliveryRuntimeOptions {
  readonly representation: MediaRepresentation;
  readonly segmentIndex: SegmentIndex;
  readonly sourceAdapter?: DeliverySourceAdapter | undefined;
  readonly cachePort?: SegmentCachePort | undefined;
  readonly policy?: Partial<RuntimePolicy> | undefined;
  readonly deliveryControllerOptions?: DeliveryControllerOptions | undefined;
}

export class SegmentDeliveryRuntime {
  private readonly _sessionId: string;
  private readonly _representation: MediaRepresentation;
  private readonly _segmentIndex: SegmentIndex;
  private readonly _policy: RuntimePolicy;
  private readonly _events = new VodRuntimeEventEmitter();
  private readonly _telemetry = new VodRuntimeTelemetry();

  private readonly _deliveryController: DeliveryController;
  private readonly _cacheManager: SegmentCacheManager;
  private readonly _scheduler: SegmentScheduler;
  private readonly _bufferCoordinator: PlaybackBufferCoordinator;
  private readonly _seekCoordinator: SeekCoordinator;
  private readonly _prefetcher: SegmentPrefetcher;

  private _currentPlayheadSeconds = 0;
  private _lastDeliveredSequence = 0;
  private _isDisposed = false;
  private readonly _createdAt: string;
  private readonly _sourceAdapter?: DeliverySourceAdapter | undefined;

  constructor(options: CreateSegmentDeliveryRuntimeOptions) {
    if (!options) {
      throw new Error('Options are required to construct SegmentDeliveryRuntime');
    }

    const { representation, segmentIndex, sourceAdapter, cachePort, policy, deliveryControllerOptions } = options;

    if (!representation) {
      throw new Error('MediaRepresentation is required to construct SegmentDeliveryRuntime');
    }

    if (representation.certificationState !== 'CERTIFIED') {
      throw new Error(
        `Uncertified representation '${representation.identity.representationId}' rejected by SegmentDeliveryRuntime`,
      );
    }

    if (!segmentIndex) {
      throw new Error('SegmentIndex is required to construct SegmentDeliveryRuntime');
    }

    this._sessionId = `vod_session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this._createdAt = new Date().toISOString();
    this._representation = representation;
    this._segmentIndex = segmentIndex;
    this._policy = VodRuntimePolicy.create(policy);
    this._sourceAdapter = sourceAdapter;

    this._telemetry.setCurrentRepresentationId(representation.identity.representationId);



    // 1. Initialize Cache Manager
    this._cacheManager = new SegmentCacheManager({
      cachePort,
      policy: this._policy,
      events: this._events,
      telemetry: this._telemetry,
    });

    // 2. Initialize DeliveryController with existing V2.2 subsystems
    this._deliveryController = new DeliveryController({
      sourceAdapter,
      retryConfig: { maxRetries: this._policy.maxRetries },
      bufferConfig: {
        minBufferSeconds: this._policy.minBufferSeconds,
        targetBufferSeconds: this._policy.targetBufferSeconds,
        maxBufferSeconds: this._policy.maxBufferSeconds,
        startupMinBufferSeconds: this._policy.startupMinBufferSeconds,
        criticalThresholdSeconds: this._policy.criticalThresholdSeconds,
      },
      ...deliveryControllerOptions,
    });

    // 3. Initialize Scheduler, Buffer Coordinator, Seek Coordinator, Prefetcher
    this._scheduler = new SegmentScheduler(this._policy, this._events, this._telemetry);
    this._bufferCoordinator = new PlaybackBufferCoordinator(
      this._policy,
      this._events,
      this._telemetry,
    );
    this._seekCoordinator = new SeekCoordinator(this._events, this._telemetry);
    this._prefetcher = new SegmentPrefetcher(this._policy, this._events, this._telemetry);
  }

  static create(options: CreateSegmentDeliveryRuntimeOptions): SegmentDeliveryRuntime {
    return new SegmentDeliveryRuntime(options);
  }

  get sessionId(): string {
    return this._sessionId;
  }

  get representation(): MediaRepresentation {
    return this._representation;
  }

  get segmentIndex(): SegmentIndex {
    return this._segmentIndex;
  }

  get sourceAdapter(): DeliverySourceAdapter | undefined {
    return this._sourceAdapter;
  }


  get policy(): RuntimePolicy {
    return this._policy;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  on<T extends VodRuntimeEventType>(
    type: T,
    listener: VodRuntimeEventListener<T>,
  ): VodRuntimeEventSubscription {
    return this._events.on(type, listener);
  }

  getSession(): VodRuntimeSession {
    return Object.freeze({
      sessionId: this._sessionId,
      assetId: this._representation.identity.assetId,
      representationId: this._representation.identity.representationId,
      representationVersion: this._representation.identity.version,
      currentSequence: this._lastDeliveredSequence,
      playbackTimeSeconds: this._currentPlayheadSeconds,
      bufferedAheadSeconds: 0,
      isDisposed: this._isDisposed,
      createdAt: this._createdAt,
    });
  }

  getInitializationSegment(): InitializationSegment | undefined {
    return this._segmentIndex.getInitializationSegment();
  }

  /**
   * Delivers a specific MediaSegment via caching, scheduling, range fetching, and integrity validation.
   */
  async requestSegment(
    segment: MediaSegment,
    priority: SegmentDeliveryPriority = 'NORMAL',
  ): Promise<SegmentDeliveryResult> {
    this.throwIfDisposed();

    // 1. Validate request bounds & representation consistency
    try {
      SegmentIntegrityChecker.checkRequest({
        segment,
        activeRepresentation: this._representation,
        expectedAssetId: this._representation.identity.assetId,
        expectedVersion: this._representation.identity.version,
      });
    } catch (err) {
      this._telemetry.recordIntegrityFailure();
      this._events.emit('segmentfailed', {
        segment,
        error: err instanceof Error ? err.message : String(err),
        attemptCount: 1,
        timestamp: Date.now(),
      });
      throw err;
    }

    this._telemetry.recordSegmentRequest();

    // 2. Fast cache hit check
    const cachedData = await this._cacheManager.get(segment);
    if (cachedData) {
      // Validate cached data integrity
      try {
        SegmentIntegrityChecker.checkDeliveredData({
          segment,
          data: cachedData,
          strictChecksum: this._policy.integrityCheckLevel === 'STRICT',
        });
      } catch (integrityErr) {
        // Cached data is corrupted: remove from cache and fall through to fetch
        await this._cacheManager.remove(segment);
        this._telemetry.recordIntegrityFailure();
      }

      if (await this._cacheManager.has(segment)) {
        const byteLen =
          cachedData instanceof Uint8Array ? cachedData.byteLength : cachedData.byteLength;
        this._telemetry.recordSegmentSuccess(byteLen, 0, true);
        this._lastDeliveredSequence = segment.sequenceNumber;

        const result: SegmentDeliveryResult = Object.freeze({
          segment,
          data: cachedData,
          byteLength: byteLen,
          fromCache: true,
          fetchDurationMs: 0,
          state: 'CACHED',
        });

        this._events.emit('segmentdelivered', {
          result,
          timestamp: Date.now(),
        });

        return result;
      }
    }

    // 3. Schedule segment delivery via bounded priority scheduler
    try {
      const result = await this._scheduler.schedule({
        segment,
        priority,
        fetchFn: async (signal) => {
          const startTime = Date.now();

          const deliveryReq: DeliveryRequest = {
            uri: segment.locationUri,
            startByte: segment.byteRange?.start,
            endByte: segment.byteRange?.end,
            signal,
          };

          const deliveryResp = await this._deliveryController.requestRange(deliveryReq);
          const fetchDurationMs = Math.max(1, Date.now() - startTime);

          // 4. Validate delivered payload integrity
          try {
            SegmentIntegrityChecker.checkDeliveredData({
              segment,
              data: deliveryResp.bytes,
              byteLength: deliveryResp.bytes.byteLength,
              strictChecksum: this._policy.integrityCheckLevel === 'STRICT',
            });
          } catch (integrityErr) {
            this._telemetry.recordIntegrityFailure();
            throw integrityErr;
          }

          // 5. Store in cache
          await this._cacheManager.put(segment, deliveryResp.bytes, deliveryResp.bytes.byteLength);

          this._lastDeliveredSequence = segment.sequenceNumber;
          this._telemetry.recordSegmentSuccess(
            deliveryResp.bytes.byteLength,
            fetchDurationMs,
            false,
          );

          const deliveryResult: SegmentDeliveryResult = Object.freeze({
            segment,
            data: deliveryResp.bytes,
            byteLength: deliveryResp.bytes.byteLength,
            fromCache: false,
            fetchDurationMs,
            state: 'DELIVERED',
          });

          this._events.emit('segmentdelivered', {
            result: deliveryResult,
            timestamp: Date.now(),
          });

          return deliveryResult;
        },
      });

      return result;
    } catch (schedErr) {
      this._telemetry.recordSegmentFailure();
      this._events.emit('segmentfailed', {
        segment,
        error: schedErr instanceof Error ? schedErr.message : String(schedErr),
        attemptCount: 1,
        timestamp: Date.now(),
      });
      throw schedErr;
    }

  }

  async requestSegmentBySequence(
    sequenceNumber: number,
    priority: SegmentDeliveryPriority = 'NORMAL',
  ): Promise<SegmentDeliveryResult> {
    const segment = this._segmentIndex.getSegmentBySequence(sequenceNumber);
    if (!segment) {
      throw new Error(
        `Segment sequence ${sequenceNumber} not found in SegmentIndex for representation ${this._representation.identity.representationId}`,
      );
    }
    return await this.requestSegment(segment, priority);
  }

  async requestSegmentAtTime(
    timeSeconds: number,
    priority: SegmentDeliveryPriority = 'NORMAL',
  ): Promise<SegmentDeliveryResult> {
    const segment = this._segmentIndex.getSegmentAtTime(timeSeconds);
    if (!segment) {
      throw new Error(
        `No segment covers presentation time ${timeSeconds}s in representation ${this._representation.identity.representationId}`,
      );
    }
    return await this.requestSegment(segment, priority);
  }

  /**
   * Executes a safe seek to targetTimeSeconds, invalidating obsolete prefetch tasks and prioritizing target.
   */
  async seek(targetTimeSeconds: number): Promise<SeekResult> {
    this.throwIfDisposed();
    this._currentPlayheadSeconds = targetTimeSeconds;

    const seekId = `seek_${Date.now()}_${Math.floor(targetTimeSeconds * 1000)}`;
    const result = await this._seekCoordinator.executeSeek({
      request: {
        seekId,
        targetTimeSeconds,
        currentPlayheadSeconds: this._currentPlayheadSeconds,
        representationId: this._representation.identity.representationId,
      },
      segmentIndex: this._segmentIndex,
      scheduler: this._scheduler,
      deliverSegmentFn: async (segment, priority) => {
        return await this.requestSegment(segment, priority);
      },
    });

    return result;
  }


  /**
   * Evaluates current buffer state using V2.2 BufferPolicy.
   */
  evaluateBuffer(options: EvaluateBufferOptions): BufferWindow {
    this.throwIfDisposed();
    this._currentPlayheadSeconds = options.currentPlayheadSeconds;
    return this._bufferCoordinator.evaluate(options);
  }

  /**
   * Triggers forward prefetch based on current buffer window.
   */
  async triggerPrefetch(bufferWindow: BufferWindow): Promise<readonly MediaSegment[]> {
    this.throwIfDisposed();

    const segmentsToPrefetch = await this._prefetcher.planPrefetch({
      segmentIndex: this._segmentIndex,
      bufferWindow,
      isCachedFn: async (seg) => await this._cacheManager.has(seg),
    });

    for (const seg of segmentsToPrefetch) {
      // Dispatch background prefetch task
      this.requestSegment(seg, 'PREFETCH').catch(() => {
        // Background prefetch error handled via events and telemetry
      });
    }

    return segmentsToPrefetch;
  }

  getTelemetry(): RuntimeTelemetrySnapshot {
    const throughput = this._deliveryController.throughputEstimator.getEstimatedBps();
    this._telemetry.setEstimatedThroughputBps(throughput);
    return this._telemetry.getSnapshot();
  }

  private throwIfDisposed(): void {
    if (this._isDisposed) {
      throw new Error('SegmentDeliveryRuntime has been disposed');
    }
  }

  async dispose(): Promise<void> {
    if (this._isDisposed) return;
    this._isDisposed = true;

    this._events.emit('disposed', { timestamp: Date.now() });

    this._scheduler.dispose();
    await this._cacheManager.dispose();
    await this._deliveryController.dispose();
    this._events.dispose();
  }
}
