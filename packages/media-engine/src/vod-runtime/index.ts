/**
 * Universal Media Engine (VME) - VOD Runtime Module (V3.1)
 * Public exports for VOD segment delivery, scheduling, caching, buffering, and seek coordination.
 */

export { SegmentDeliveryRuntime } from './segment-delivery-runtime.js';
export type { CreateSegmentDeliveryRuntimeOptions } from './segment-delivery-runtime.js';

export { VodRuntimePolicy } from './vod-runtime-policy.js';
export type { CreateRuntimePolicyOptions } from './vod-runtime-policy.js';

export { SegmentScheduler } from './segment-scheduler.js';
export type { ScheduleSegmentOptions } from './segment-scheduler.js';

export { SegmentCacheManager } from './segment-cache-manager.js';
export type { SegmentCacheManagerOptions } from './segment-cache-manager.js';

export { SegmentIntegrityChecker } from './segment-integrity-checker.js';
export type {
  CheckSegmentRequestOptions,
  CheckDeliveredDataOptions,
} from './segment-integrity-checker.js';

export { PlaybackBufferCoordinator } from './playback-buffer-coordinator.js';
export type { EvaluateBufferOptions } from './playback-buffer-coordinator.js';

export { SeekCoordinator } from './seek-coordinator.js';
export type { ExecuteSeekOptions } from './seek-coordinator.js';

export { SegmentPrefetcher } from './segment-prefetcher.js';
export type { PlanPrefetchOptions } from './segment-prefetcher.js';

export {
  VodRuntimeEventEmitter,
} from './vod-runtime-events.js';
export type {
  VodRuntimeEventType,
  VodRuntimeEventListener,
  VodRuntimeEventSubscription,
  VodRuntimeEventMap,
  SegmentRequestedPayload,
  SegmentCachedPayload,
  SegmentFetchStartedPayload,
  SegmentDeliveredPayload,
  SegmentFailedPayload,
  SegmentCancelledPayload,
  PrefetchStartedPayload,
  PrefetchCompletedPayload,
  BufferLowPayload,
  BufferCriticalPayload,
  SeekStartedPayload,
  SeekReadyPayload,
  SeekFailedPayload,
  RuntimeErrorPayload,
  RuntimeDisposedPayload,
} from './vod-runtime-events.js';

export { VodRuntimeTelemetry } from './vod-runtime-telemetry.js';

export { SegmentRequestValidator } from './validators/segment-request-validator.js';
export type { ValidateSegmentRequestOptions } from './validators/segment-request-validator.js';

export { DeliveryIntegrityValidator } from './validators/delivery-integrity-validator.js';
export type { ValidateDeliveryIntegrityOptions } from './validators/delivery-integrity-validator.js';

export type {
  SegmentDeliveryState,
  SegmentDeliveryPriority,
  VodRuntimeSession,
  SegmentDeliveryTask,
  SegmentDeliveryResult,
  PrefetchRequest,
  BufferWindow,
  SeekRequest,
  SeekResult,
  RuntimePolicy,
  RuntimeTelemetrySnapshot,
} from './vod-runtime-types.js';
