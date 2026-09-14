/**
 * Universal Media Engine (VME) - V1.5.5 Negative Fixture Suite
 * Category E: Container & ISO-BMFF Negative Cases
 */

import { describe, expect, it } from 'vitest';
import { PhysicalVideoValidator } from './validation/video-validator.js';
import {
  createMediaArtifactId,
  createMediaAssetId,
  createMediaOperationId,
  type MediaArtifact,
  type OutputPayload,
} from './index.js';
import type { OperationContext } from './orchestration/context.js';

function createMockContext(): OperationContext {
  return {
    operationId: createMediaOperationId('op-neg-container'),
    assetId: createMediaAssetId('asset-neg-container'),
    state: 'RUNNING',
    metrics: {} as any,
    throwIfCancelled: () => {},
    emitProgress: () => {},
  } as unknown as OperationContext;
}

function createPayloadFromBytes(bytes: Uint8Array, mimeType = 'video/mp4'): OutputPayload {
  return {
    kind: 'blob',
    sizeBytes: bytes.length,
    mimeType,
    readRange: async (start: number, end: number) => {
      const s = Math.max(0, start);
      const e = Math.min(bytes.length, end);
      return bytes.subarray(s, e);
    },
  };
}

function createMockArtifact(bytes: Uint8Array): MediaArtifact {
  return {
    id: createMediaArtifactId('art-neg-container'),
    role: 'processed',
    mimeType: 'video/mp4',
    sizeBytes: bytes.byteLength,
    provenance: {
      assetId: createMediaAssetId('asset-neg-container'),
      producingOperationId: createMediaOperationId('op-neg-container'),
      createdAt: new Date().toISOString(),
      version: 1,
    },
    payload: createPayloadFromBytes(bytes),
  };
}

describe('VME V1.5.5 Negative Fixtures: Container & ISO-BMFF', () => {
  it('TEST 1: Non-MP4 / garbage byte array triggers validation failure with clear diagnostic', async () => {
    const garbageBytes = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);
    const artifact = createMockArtifact(garbageBytes);
    const context = createMockContext();

    const result = await PhysicalVideoValidator.validate(artifact, context);

    expect(result.status).toBe('INVALID');
    expect(result.checks.some((c) => c.category === 'codec_container' && !c.passed)).toBe(true);
    expect(result.issues?.some((i) => i.code === 'CONTAINER_FORMAT_INVALID' || i.category === 'CONTAINER_INTEGRITY')).toBe(true);
  });

  it('TEST 2: Truncated MP4 container (ftyp present, but missing moov box) is rejected', async () => {
    const ftypBox = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, // size: 24
      0x66, 0x74, 0x79, 0x70, // 'ftyp'
      0x69, 0x73, 0x6f, 0x6d, // major_brand: 'isom'
      0x00, 0x00, 0x02, 0x00, // minor_version: 512
      0x69, 0x73, 0x6f, 0x6d, // compatible_brands: 'isom'
      0x6d, 0x70, 0x34, 0x32, // 'mp42'
    ]);
    const artifact = createMockArtifact(ftypBox);
    const context = createMockContext();

    const result = await PhysicalVideoValidator.validate(artifact, context);

    expect(result.status).toBe('INVALID');
    expect(result.issues?.some((i) => i.code === 'CONTAINER_TRUNCATED' || i.category === 'CONTAINER_INTEGRITY')).toBe(true);
  });

  it('TEST 3: Zero-length byte buffer fails output completeness check', async () => {
    const emptyBytes = new Uint8Array(0);
    const artifact = createMockArtifact(emptyBytes);
    const context = createMockContext();

    const result = await PhysicalVideoValidator.validate(artifact, context);

    expect(result.status).toBe('INVALID');
    expect(result.checks.some((c) => c.category === 'output_completeness' && !c.passed)).toBe(true);
    expect(result.issues?.some((i) => i.code === 'OUTPUT_EMPTY' || i.category === 'OUTPUT_PRESENCE')).toBe(true);
  });

  it('TEST 4: MP4 with oversized declared box length (buffer underflow) is safely caught without unhandled crash', async () => {
    const malformedBox = new Uint8Array([
      0x00, 0x00, 0x27, 0x10, // size: 10000
      0x6d, 0x6f, 0x6f, 0x76, // 'moov'
      0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
    ]);
    const artifact = createMockArtifact(malformedBox);
    const context = createMockContext();

    const result = await PhysicalVideoValidator.validate(artifact, context);

    expect(result.status).toBe('INVALID');
    expect(result.issues?.some((i) => i.category === 'CONTAINER_INTEGRITY')).toBe(true);
  });

  it('TEST 5: QualityGate verdict on invalid container marks structuralIntegrity as FAIL', async () => {
    const brokenData = new Uint8Array([0x00, 0x00, 0x00, 0x08, 0x66, 0x72, 0x65, 0x65]); // only 'free' box
    const artifact = createMockArtifact(brokenData);
    const context = createMockContext();

    const result = await PhysicalVideoValidator.validate(artifact, context);

    expect(result.qualityVerdict?.isPassed).toBe(false);
    expect(result.qualityVerdict?.structuralIntegrity).toBe('FAIL');
    expect(result.qualityVerdict?.gateFailures.length).toBeGreaterThan(0);
  });
});
