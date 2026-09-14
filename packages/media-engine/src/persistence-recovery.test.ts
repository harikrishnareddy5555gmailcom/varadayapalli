/**
 * Universal Media Engine (VME) - VME-1D.5 Persistence & Restart Recovery Unit Tests
 * Rigorous behavioral tests for operation persistence, schema validation, corrupt-record detection,
 * source recoverability classification, restart simulation, and queue reconstruction.
 */

import { describe, expect, it } from 'vitest';
import {
  InMemoryPersistenceAdapter,
  PriorityQueue,
  RecoveryEngine,
  Scheduler,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  validatePersistedRecord,
  type PersistedOperationRecord,
} from './index.js';

describe('VME-1D.5: Persistence & Restart Recovery', () => {
  const BASE_TIME = 1700000000000;

  function makeRecord(overrides?: Partial<PersistedOperationRecord>): PersistedOperationRecord {
    const id = overrides?.operationId ?? createMediaOperationId('op_test_1');
    return {
      operationId: id,
      assetId: createMediaAssetId('asset_test_1'),
      state: 'queued',
      declaredPriority: 'NORMAL',
      queuedAt: new Date(BASE_TIME).toISOString(),
      createdAt: new Date(BASE_TIME).toISOString(),
      updatedAt: new Date(BASE_TIME).toISOString(),
      currentStage: 'analyzing',
      overallProgress: 0.0,
      stageProgress: 0.0,
      attempt: 1,
      sourceReference: {
        referenceType: 'durable_storage',
        identifier: 'storage_key_123',
        uri: 'file:///path/to/video.mp4',
        sizeBytes: 10485760,
        mimeType: 'video/mp4',
      },
      sourceRecoveryStatus: 'RECOVERABLE',
      ...overrides,
    };
  }

  it('1-5. verifies basic CRUD operations (save, get, update, delete, clear)', async () => {
    const adapter = new InMemoryPersistenceAdapter();
    const record = makeRecord();

    // 1. Save
    await adapter.saveOperation(record);
    expect(await adapter.listAllOperations()).toHaveLength(1);

    // 2. Get
    const fetched = await adapter.getOperation(record.operationId);
    expect(fetched).toEqual(record);

    // 3. Update
    const updated = { ...record, overallProgress: 0.5, currentStage: 'processing' as const };
    await adapter.updateOperation(updated);
    const fetchedUpdated = await adapter.getOperation(record.operationId);
    expect(fetchedUpdated?.overallProgress).toBe(0.5);
    expect(fetchedUpdated?.currentStage).toBe('processing');

    // 4. Delete
    expect(await adapter.deleteOperation(record.operationId)).toBe(true);
    expect(await adapter.getOperation(record.operationId)).toBeUndefined();
    expect(await adapter.deleteOperation(record.operationId)).toBe(false);

    // 5. Clear
    await adapter.saveOperation(record);
    await adapter.clear();
    expect(await adapter.listAllOperations()).toHaveLength(0);
  });

  it('6-7. verifies non-terminal listing excludes completed and cancelled operations', async () => {
    const adapter = new InMemoryPersistenceAdapter();

    await adapter.saveOperation(makeRecord({ operationId: createMediaOperationId('op_q'), state: 'queued' }));
    await adapter.saveOperation(makeRecord({ operationId: createMediaOperationId('op_p'), state: 'processing' }));
    await adapter.saveOperation(makeRecord({ operationId: createMediaOperationId('op_done'), state: 'completed' }));
    await adapter.saveOperation(makeRecord({ operationId: createMediaOperationId('op_canc'), state: 'cancelled' }));

    const nonTerminal = await adapter.listNonTerminalOperations();
    expect(nonTerminal.map((r) => r.operationId)).toEqual([
      createMediaOperationId('op_q'),
      createMediaOperationId('op_p'),
    ]);
  });

  it('8-11. verifies corrupt record validation detects malformed records', () => {
    // 1. Missing fields
    expect(validatePersistedRecord(null).isValid).toBe(false);
    expect(validatePersistedRecord({}).isValid).toBe(false);

    // 2. Invalid state
    expect(validatePersistedRecord(makeRecord({ state: 'invalid_state' as any })).isValid).toBe(false);

    // 3. Invalid priority
    expect(validatePersistedRecord(makeRecord({ declaredPriority: 'URGENT' as any })).isValid).toBe(false);

    // 4. Invalid progress
    expect(validatePersistedRecord(makeRecord({ overallProgress: 1.5 })).isValid).toBe(false);
    expect(validatePersistedRecord(makeRecord({ overallProgress: -0.1 })).isValid).toBe(false);

    // 5. Invalid timestamps
    expect(validatePersistedRecord(makeRecord({ queuedAt: 'not-a-date' })).isValid).toBe(false);

    // 6. Valid record passes
    const valid = validatePersistedRecord(makeRecord());
    expect(valid.isValid).toBe(true);
  });

  it('12-14. verifies recovery scanning and classification (RECOVERABLE vs RECOVERY_BLOCKED vs CORRUPT)', async () => {
    const adapter = new InMemoryPersistenceAdapter();
    const recoveryEngine = new RecoveryEngine(adapter, { clock: () => BASE_TIME });

    // 1. Valid durable operation -> RECOVERABLE
    await adapter.saveOperation(
      makeRecord({
        operationId: createMediaOperationId('op_durable'),
        sourceRecoveryStatus: 'RECOVERABLE',
      }),
    );

    // 2. Ephemeral source operation -> RECOVERY_BLOCKED
    await adapter.saveOperation(
      makeRecord({
        operationId: createMediaOperationId('op_ephemeral'),
        sourceRecoveryStatus: 'RECOVERY_BLOCKED',
        sourceReference: {
          referenceType: 'ephemeral_browser_file',
          name: 'recording.mp4',
        },
      }),
    );

    // 3. Failed operation with remaining retries -> RECOVERABLE
    await adapter.saveOperation(
      makeRecord({
        operationId: createMediaOperationId('op_failed_retryable'),
        state: 'failed',
        retryMetadata: { retryCount: 1, maxRetries: 3 },
      }),
    );

    // 4. Failed operation with retries exhausted -> RECOVERY_BLOCKED
    await adapter.saveOperation(
      makeRecord({
        operationId: createMediaOperationId('op_failed_exhausted'),
        state: 'failed',
        retryMetadata: { retryCount: 3, maxRetries: 3 },
      }),
    );

    // 5. Insert corrupt record directly
    (adapter as any)._records.set(createMediaOperationId('op_corrupt'), {
      operationId: 'op_corrupt',
      state: 'NON_EXISTENT_STATE',
    });

    const result = await recoveryEngine.scan();

    expect(result.totalScanned).toBe(5);
    expect(result.recoverable.map((c) => c.record.operationId)).toEqual([
      createMediaOperationId('op_durable'),
      createMediaOperationId('op_failed_retryable'),
    ]);
    expect(result.recoveryBlocked.map((c) => c.record.operationId)).toEqual([
      createMediaOperationId('op_ephemeral'),
      createMediaOperationId('op_failed_exhausted'),
    ]);
    expect(result.corrupt).toHaveLength(1);
  });

  it('15-18. verifies browser restart simulation & queue reconstruction', async () => {
    const adapter = new InMemoryPersistenceAdapter();
    const recoveryEngine = new RecoveryEngine(adapter, { clock: () => BASE_TIME });

    // Simulate state before crash/restart
    await adapter.saveOperation(
      makeRecord({
        operationId: createMediaOperationId('op_high_1'),
        declaredPriority: 'HIGH',
        state: 'queued',
      }),
    );
    await adapter.saveOperation(
      makeRecord({
        operationId: createMediaOperationId('op_norm_1'),
        declaredPriority: 'NORMAL',
        state: 'processing', // interrupted mid-processing
      }),
    );
    await adapter.saveOperation(
      makeRecord({
        operationId: createMediaOperationId('op_blocked'),
        declaredPriority: 'HIGH',
        sourceRecoveryStatus: 'RECOVERY_BLOCKED',
      }),
    );

    // RESTART: Run recovery scan
    const scanResult = await recoveryEngine.scan();
    expect(scanResult.recoverable).toHaveLength(2);
    expect(scanResult.recoveryBlocked).toHaveLength(1);

    // Reconstruct Queue
    const reconstructedQueueEntries = recoveryEngine.reconstructQueueEntries(scanResult);
    expect(reconstructedQueueEntries).toHaveLength(2);

    // Populate fresh runtime PriorityQueue
    const queue = new PriorityQueue({ clock: () => BASE_TIME });
    for (const entry of reconstructedQueueEntries) {
      queue.enqueue(entry);
    }

    expect(queue.size()).toBe(2);

    // Fresh Scheduler starts with 0 active allocations
    const scheduler = new Scheduler({
      queue,
      maxConcurrentProcessing: 1,
      maxConcurrentUploads: 1,
      clock: () => BASE_TIME,
    });

    expect(scheduler.getActiveCount()).toBe(0);
    expect(scheduler.getCapacity().availableProcessingSlots).toBe(1);

    // Dispatch recovers in priority order (op_high_1 first)
    const d1 = scheduler.tryDispatch();
    expect(d1?.operationId).toBe(createMediaOperationId('op_high_1'));
  });

  it('19. verifies source reattachment unblocks recovery-blocked operation', async () => {
    const adapter = new InMemoryPersistenceAdapter();
    const recoveryEngine = new RecoveryEngine(adapter, { clock: () => BASE_TIME });

    const opId = createMediaOperationId('op_needs_reattach');
    await adapter.saveOperation(
      makeRecord({
        operationId: opId,
        sourceRecoveryStatus: 'RECOVERY_BLOCKED',
        sourceReference: {
          referenceType: 'ephemeral_browser_file',
          name: 'clip.mp4',
        },
      }),
    );

    // Initial scan: blocked
    let scan = await recoveryEngine.scan();
    expect(scan.recoveryBlocked).toHaveLength(1);
    expect(scan.recoverable).toHaveLength(0);

    // Application reattaches a fresh durable source
    await recoveryEngine.reattachSource(opId, {
      referenceType: 'durable_storage',
      identifier: 'storage_clip_999',
      uri: 'file:///reattached/clip.mp4',
    });

    // Second scan: now RECOVERABLE
    scan = await recoveryEngine.scan();
    expect(scan.recoverable).toHaveLength(1);
    expect(scan.recoveryBlocked).toHaveLength(0);
    expect(scan.recoverable[0]!.record.operationId).toBe(opId);
  });

  it('20. verifies reattaching source to unknown operation throws structured error', async () => {
    const adapter = new InMemoryPersistenceAdapter();
    const recoveryEngine = new RecoveryEngine(adapter);

    await expect(
      recoveryEngine.reattachSource(createMediaOperationId('op_ghost'), {
        referenceType: 'durable_storage',
      }),
    ).rejects.toThrowError(VmeError);
  });

  it('21. verifies memory safety: no large media blobs/arrays are stored in persisted records', () => {
    const record = makeRecord();
    const serialized = JSON.stringify(record);

    // Record must be compact metadata
    expect(serialized.length).toBeLessThan(1024); // < 1 KB
    expect(record.sourceReference).not.toHaveProperty('payload');
    expect(record.sourceReference).not.toHaveProperty('buffer');
    expect(record.sourceReference).not.toHaveProperty('blob');
  });
});
