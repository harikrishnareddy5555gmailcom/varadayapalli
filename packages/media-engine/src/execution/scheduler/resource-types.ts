/**
 * Universal Media Engine (VME) - Resource Types & Scheduling Contracts
 * Defines resource requirements, capacity limits, scheduler configuration, and scheduling decisions.
 */

import type { MediaOperationId } from '../../id.js';
import type { QueueEntry } from '../queue/queue-entry.js';

export interface ResourceRequirements {
  readonly processingSlots?: number | undefined;
  readonly uploadSlots?: number | undefined;
  readonly estimatedMemoryBytes?: number | undefined;
  readonly cpuIntensity?: 'low' | 'moderate' | 'high' | undefined;
}

export interface ResourceCapacity {
  readonly maxProcessingSlots: number;
  readonly maxUploadSlots: number;
  readonly allocatedProcessingSlots: number;
  readonly allocatedUploadSlots: number;
  readonly availableProcessingSlots: number;
  readonly availableUploadSlots: number;
  readonly maxMemoryBudgetBytes?: number | undefined;
  readonly allocatedMemoryBytes: number;
  readonly availableMemoryBytes?: number | undefined;
}

export interface SchedulerConfig {
  readonly maxConcurrentProcessing: number;
  readonly maxConcurrentUploads: number;
  readonly maxMemoryBudgetBytes?: number | undefined;
  readonly clock?: (() => number) | undefined;
  readonly defaultProcessingSlotsPerOperation?: number | undefined;
  readonly defaultUploadSlotsPerOperation?: number | undefined;
}

export interface SchedulingDecision {
  readonly operationId: MediaOperationId;
  readonly queueEntry: QueueEntry;
  readonly allocatedResources: {
    readonly processingSlots: number;
    readonly uploadSlots: number;
    readonly memoryBytes: number;
  };
  readonly dispatchedAt: string; // ISO 8601 string
}
