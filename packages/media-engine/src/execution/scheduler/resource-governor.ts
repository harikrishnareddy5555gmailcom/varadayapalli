/**
 * Universal Media Engine (VME) - Resource Governor
 * Atomic admission, dual-pool slot tracking, memory budget enforcement, and leak-proof release.
 */

import { VmeError } from '../../errors.js';
import type { MediaOperationId } from '../../id.js';
import type { ResourceCapacity, ResourceRequirements, SchedulerConfig } from './resource-types.js';

interface ActiveAllocation {
  readonly operationId: MediaOperationId;
  readonly processingSlots: number;
  readonly uploadSlots: number;
  readonly memoryBytes: number;
  readonly allocatedAt: string;
}

export class ResourceGovernor {
  private readonly _maxProcessing: number;
  private readonly _maxUploads: number;
  private readonly _maxMemoryBudgetBytes?: number | undefined;
  private readonly _defaultProcSlots: number;
  private readonly _defaultUploadSlots: number;
  private readonly _clock: () => number;

  private _allocatedProcessing = 0;
  private _allocatedUploads = 0;
  private _allocatedMemoryBytes = 0;

  private readonly _activeAllocations: Map<MediaOperationId, ActiveAllocation> = new Map();

  constructor(config: SchedulerConfig) {
    this._maxProcessing = Math.max(0, config.maxConcurrentProcessing);
    this._maxUploads = Math.max(0, config.maxConcurrentUploads);
    this._maxMemoryBudgetBytes =
      config.maxMemoryBudgetBytes !== undefined ? Math.max(0, config.maxMemoryBudgetBytes) : undefined;
    this._defaultProcSlots = config.defaultProcessingSlotsPerOperation ?? 1;
    this._defaultUploadSlots = config.defaultUploadSlotsPerOperation ?? 0;
    this._clock = config.clock ?? (() => Date.now());
  }

  canAdmit(requirements?: ResourceRequirements): boolean {
    const procNeeded = Math.max(0, requirements?.processingSlots ?? this._defaultProcSlots);
    const uploadNeeded = Math.max(0, requirements?.uploadSlots ?? this._defaultUploadSlots);
    const memNeeded = Math.max(0, requirements?.estimatedMemoryBytes ?? 0);

    const procAvailable = this._maxProcessing - this._allocatedProcessing;
    const uploadAvailable = this._maxUploads - this._allocatedUploads;

    if (procNeeded > procAvailable || uploadNeeded > uploadAvailable) {
      return false;
    }

    if (this._maxMemoryBudgetBytes !== undefined) {
      const memAvailable = this._maxMemoryBudgetBytes - this._allocatedMemoryBytes;
      if (memNeeded > memAvailable) {
        return false;
      }
    }

    return true;
  }

  tryAllocate(operationId: MediaOperationId, requirements?: ResourceRequirements): ActiveAllocation | undefined {
    if (this._activeAllocations.has(operationId)) {
      throw new VmeError({
        category: 'RESOURCE',
        code: 'ERR_DUPLICATE_ACTIVE_OPERATION',
        message: `Operation '${operationId}' is already actively allocated in the resource governor`,
        operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date(this._clock()).toISOString(),
      });
    }

    const procNeeded = Math.max(0, requirements?.processingSlots ?? this._defaultProcSlots);
    const uploadNeeded = Math.max(0, requirements?.uploadSlots ?? this._defaultUploadSlots);
    const memNeeded = Math.max(0, requirements?.estimatedMemoryBytes ?? 0);

    // ATOMIC CHECK: Ensure all required resources can be acquired together
    if (!this.canAdmit(requirements)) {
      return undefined;
    }

    // ATOMIC RESERVATION
    this._allocatedProcessing += procNeeded;
    this._allocatedUploads += uploadNeeded;
    this._allocatedMemoryBytes += memNeeded;

    const allocation: ActiveAllocation = {
      operationId,
      processingSlots: procNeeded,
      uploadSlots: uploadNeeded,
      memoryBytes: memNeeded,
      allocatedAt: new Date(this._clock()).toISOString(),
    };

    this._activeAllocations.set(operationId, allocation);
    return allocation;
  }

  release(operationId: MediaOperationId): boolean {
    const allocation = this._activeAllocations.get(operationId);
    if (!allocation) {
      return false; // Idempotent: double release or unknown operation is safely ignored
    }

    // Restore capacity atomically
    this._allocatedProcessing = Math.max(0, this._allocatedProcessing - allocation.processingSlots);
    this._allocatedUploads = Math.max(0, this._allocatedUploads - allocation.uploadSlots);
    this._allocatedMemoryBytes = Math.max(0, this._allocatedMemoryBytes - allocation.memoryBytes);

    this._activeAllocations.delete(operationId);
    return true;
  }

  isOperationActive(operationId: MediaOperationId): boolean {
    return this._activeAllocations.has(operationId);
  }

  getAllocation(operationId: MediaOperationId): ActiveAllocation | undefined {
    return this._activeAllocations.get(operationId);
  }

  getActiveCount(): number {
    return this._activeAllocations.size;
  }

  getActiveOperationIds(): readonly MediaOperationId[] {
    return Array.from(this._activeAllocations.keys());
  }

  getCapacity(): ResourceCapacity {
    const availableProc = Math.max(0, this._maxProcessing - this._allocatedProcessing);
    const availableUpload = Math.max(0, this._maxUploads - this._allocatedUploads);
    const availableMem =
      this._maxMemoryBudgetBytes !== undefined
        ? Math.max(0, this._maxMemoryBudgetBytes - this._allocatedMemoryBytes)
        : undefined;

    return {
      maxProcessingSlots: this._maxProcessing,
      maxUploadSlots: this._maxUploads,
      allocatedProcessingSlots: this._allocatedProcessing,
      allocatedUploadSlots: this._allocatedUploads,
      availableProcessingSlots: availableProc,
      availableUploadSlots: availableUpload,
      ...(this._maxMemoryBudgetBytes !== undefined ? { maxMemoryBudgetBytes: this._maxMemoryBudgetBytes } : {}),
      allocatedMemoryBytes: this._allocatedMemoryBytes,
      ...(availableMem !== undefined ? { availableMemoryBytes: availableMem } : {}),
    };
  }

  clear(): void {
    this._allocatedProcessing = 0;
    this._allocatedUploads = 0;
    this._allocatedMemoryBytes = 0;
    this._activeAllocations.clear();
  }
}
