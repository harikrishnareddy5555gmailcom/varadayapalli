/**
 * Universal Media Engine (VME) - VOD Runtime Types (V3.1)
 * Immutable strongly-typed contracts for VOD segment delivery, scheduling, caching, buffering, and seek coordination.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { MediaSegment } from '../streaming/segment-types.js';
import type { BufferDecision } from '../delivery/buffer-policy.js';


export type SegmentDeliveryState =
  | 'PENDING'
  | 'QUEUED'
  | 'FETCHING'
  | 'CACHED'
  | 'DELIVERED'
  | 'CONSUMED'
  | 'FAILED'
  | 'CANCELLED'
  | 'SKIPPED';

export type SegmentDeliveryPriority =
  | 'IMMEDIATE'
  | 'HIGH'
  | 'NORMAL'
  | 'PREFETCH';

export interface VodRuntimeSession {
  readonly sessionId: string;
  readonly assetId: MediaAssetId;
  readonly representationId: RepresentationId;
  readonly representationVersion: number;
  readonly currentSequence: number;
  readonly playbackTimeSeconds: number;
  readonly bufferedAheadSeconds: number;
  readonly isDisposed: boolean;
  readonly createdAt: string;
}

export interface SegmentDeliveryTask {
  readonly taskId: string;
  readonly segment: MediaSegment;
  readonly priority: SegmentDeliveryPriority;
  readonly state: SegmentDeliveryState;
  readonly attemptCount: number;
  readonly error?: string | undefined;
  readonly startTimeMs?: number | undefined;
  readonly completedTimeMs?: number | undefined;
}

export interface SegmentDeliveryResult {
  readonly segment: MediaSegment;
  readonly data: ArrayBuffer | Uint8Array;
  readonly byteLength: number;
  readonly fromCache: boolean;
  readonly fetchDurationMs: number;
  readonly state: SegmentDeliveryState;
}

export interface PrefetchRequest {
  readonly segment: MediaSegment;
  readonly priority: SegmentDeliveryPriority;
  readonly targetBufferSeconds: number;
}

export interface BufferWindow {
  readonly currentPlayheadSeconds: number;
  readonly bufferedRanges: readonly { readonly start: number; readonly end: number }[];
  readonly bufferedAheadSeconds: number;
  readonly bufferDecision: BufferDecision;
  readonly isBufferLow: boolean;
  readonly isBufferCritical: boolean;
}

export interface SeekRequest {
  readonly seekId: string;
  readonly targetTimeSeconds: number;
  readonly currentPlayheadSeconds: number;
  readonly representationId: RepresentationId;
}


export interface SeekResult {
  readonly seekId: string;
  readonly targetTimeSeconds: number;
  readonly targetSegmentSequence?: number | undefined;
  readonly targetSegment?: MediaSegment | undefined;
  readonly status: 'READY' | 'FAILED' | 'CANCELLED';
  readonly latencyMs: number;
  readonly cancelledPrefetchCount: number;
  readonly error?: string | undefined;
}

export interface RuntimePolicy {
  readonly maxConcurrentRequests: number; // 1..4 (default: 2)
  readonly targetBufferSeconds: number; // Default: 10.0
  readonly minBufferSeconds: number; // Default: 2.0
  readonly maxBufferSeconds: number; // Default: 30.0
  readonly startupMinBufferSeconds: number; // Default: 1.0
  readonly criticalThresholdSeconds: number; // Default: 0.5
  readonly maxPrefetchAheadSeconds: number; // Default: 20.0
  readonly maxRetries: number; // Default: 3
  readonly cacheMaxBytes: number; // Default: 50MB (52,428,800 bytes)
  readonly cacheMaxItems: number; // Default: 100
  readonly integrityCheckLevel: 'STRICT' | 'STANDARD';
}

export interface RuntimeTelemetrySnapshot {
  readonly requestedSegments: number;
  readonly successfulSegments: number;
  readonly failedSegments: number;
  readonly cacheHits: number;
  readonly cacheMisses: number;
  readonly bytesDelivered: number;
  readonly totalRequestDurationMs: number;
  readonly averageRequestDurationMs: number;
  readonly retryCount: number;
  readonly cancellationCount: number;
  readonly bufferLowCount: number;
  readonly bufferCriticalCount: number;
  readonly seekCount: number;
  readonly averageSeekLatencyMs: number;
  readonly prefetchCount: number;
  readonly integrityFailures: number;
  readonly currentRepresentationId?: string | undefined;
  readonly estimatedThroughputBps?: number | undefined;
  readonly cacheItemCount: number;
  readonly cacheBytesUsed: number;
  readonly timestamp: number;
}
