import { describe, expect, it } from 'vitest';
import {
  RepresentationCatalog,
  type MediaRepresentation,
} from './index.js';
import {
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';

describe('VME V2.4: Representation Catalog Adversarial & Boundary Suite', () => {
  const assetId = createMediaAssetId('asset_adversarial');

  it('rejects representations with NaN or Infinity dimensions/bitrates', () => {
    const catalog = new RepresentationCatalog();

    const repNaNWidth: MediaRepresentation = {
      canonicalKey: `${assetId}:rep_nan:v1`,
      identity: {
        assetId,
        representationId: createRepresentationId('rep_nan'),
        version: 1,
      },
      mediaType: 'video',
      container: 'mp4',
      video: {
        width: NaN,
        height: 1080,
        frameRate: 30,
        codec: 'avc1.640028',
        bitrateBps: 5_000_000,
      },
      lifecycleState: 'CREATED',
      certificationState: 'UNVALIDATED',
      createdAt: new Date().toISOString(),
    };

    expect(() => catalog.register(repNaNWidth)).toThrow(/Invalid video width/);

    const repInfBitrate = {
      ...repNaNWidth,
      video: {
        width: 1920,
        height: 1080,
        frameRate: 30,
        codec: 'avc1.640028',
        bitrateBps: Infinity,
      },
    };
    expect(() => catalog.register(repInfBitrate)).toThrow(/Invalid video bitrateBps/);

    catalog.dispose();
  });

  it('rejects representations with negative dimensions, duration, or size', () => {
    const catalog = new RepresentationCatalog();

    const repNegative: MediaRepresentation = {
      canonicalKey: `${assetId}:rep_neg:v1`,
      identity: {
        assetId,
        representationId: createRepresentationId('rep_neg'),
        version: 1,
      },
      mediaType: 'video',
      container: 'mp4',
      video: {
        width: -1920,
        height: 1080,
        frameRate: 30,
        codec: 'avc1.640028',
        bitrateBps: 5_000_000,
      },
      durationSeconds: -10,
      sizeBytes: -500,
      lifecycleState: 'CREATED',
      certificationState: 'UNVALIDATED',
      createdAt: new Date().toISOString(),
    };

    expect(() => catalog.register(repNegative)).toThrow();
    catalog.dispose();
  });

  it('rejects video representation missing video metadata', () => {
    const catalog = new RepresentationCatalog();

    const repNoVideo: MediaRepresentation = {
      canonicalKey: `${assetId}:rep_novideo:v1`,
      identity: {
        assetId,
        representationId: createRepresentationId('rep_novideo'),
        version: 1,
      },
      mediaType: 'video',
      container: 'mp4',
      lifecycleState: 'CREATED',
      certificationState: 'UNVALIDATED',
      createdAt: new Date().toISOString(),
    };

    expect(() => catalog.register(repNoVideo)).toThrow(/must have video characteristics/);
    catalog.dispose();
  });

  it('rejects unverified certification claims without quality certificate (Correction 5)', () => {
    const catalog = new RepresentationCatalog();

    const fakeCertified: MediaRepresentation = {
      canonicalKey: `${assetId}:rep_fake_cert:v1`,
      identity: {
        assetId,
        representationId: createRepresentationId('rep_fake_cert'),
        version: 1,
      },
      mediaType: 'video',
      container: 'mp4',
      video: {
        width: 1920,
        height: 1080,
        frameRate: 30,
        codec: 'avc1.640028',
        bitrateBps: 5_000_000,
      },
      lifecycleState: 'CERTIFIED',
      certificationState: 'CERTIFIED', // False claim without certificate or evidence
      createdAt: new Date().toISOString(),
    };

    expect(() => catalog.register(fakeCertified)).toThrow(/Cannot mark representation as CERTIFIED without valid quality evidence/);
    catalog.dispose();
  });

  it('rejects REJECTED representation in CERTIFIED lifecycle state', () => {
    const catalog = new RepresentationCatalog();

    const rejectedRep: MediaRepresentation = {
      canonicalKey: `${assetId}:rep_rejected:v1`,
      identity: {
        assetId,
        representationId: createRepresentationId('rep_rejected'),
        version: 1,
      },
      mediaType: 'video',
      container: 'mp4',
      video: {
        width: 1920,
        height: 1080,
        frameRate: 30,
        codec: 'avc1.640028',
        bitrateBps: 5_000_000,
      },
      lifecycleState: 'CERTIFIED',
      certificationState: 'REJECTED',
      createdAt: new Date().toISOString(),
    };

    expect(() => catalog.register(rejectedRep)).toThrow(/Rejected representation cannot be in CERTIFIED lifecycle state/);
    catalog.dispose();
  });

  it('allows same representationId with distinct versions without collision (Correction 3)', () => {
    const catalog = new RepresentationCatalog();

    const repV1: MediaRepresentation = {
      canonicalKey: `${assetId}:rep_multi:v1`,
      identity: {
        assetId,
        representationId: createRepresentationId('rep_multi'),
        version: 1,
      },
      mediaType: 'video',
      container: 'mp4',
      video: {
        width: 1920,
        height: 1080,
        frameRate: 30,
        codec: 'avc1.640028',
        bitrateBps: 5_000_000,
      },
      lifecycleState: 'CREATED',
      certificationState: 'UNVALIDATED',
      createdAt: new Date().toISOString(),
    };

    const repV2: MediaRepresentation = {
      canonicalKey: `${assetId}:rep_multi:v2`,
      identity: {
        assetId,
        representationId: createRepresentationId('rep_multi'),
        version: 2,
      },
      mediaType: 'video',
      container: 'mp4',
      video: {
        width: 1920,
        height: 1080,
        frameRate: 60, // higher fps in v2
        codec: 'avc1.640028',
        bitrateBps: 6_000_000,
      },
      lifecycleState: 'CREATED',
      certificationState: 'UNVALIDATED',
      createdAt: new Date().toISOString(),
    };

    catalog.register(repV1);
    catalog.register(repV2);

    expect(catalog.size).toBe(2);
    expect(catalog.get(`${assetId}:rep_multi:v1`)?.video?.frameRate).toBe(30);
    expect(catalog.get(`${assetId}:rep_multi:v2`)?.video?.frameRate).toBe(60);

    // Default query without version returns latest version (v2)
    expect(catalog.get('rep_multi')?.identity.version).toBe(2);

    catalog.dispose();
  });

  it('detects canonical key mismatch with identity descriptor', () => {
    const catalog = new RepresentationCatalog();

    const mismatched: MediaRepresentation = {
      canonicalKey: `${assetId}:wrong_key:v1`, // Mismatched key
      identity: {
        assetId,
        representationId: createRepresentationId('correct_id'),
        version: 1,
      },
      mediaType: 'video',
      container: 'mp4',
      video: {
        width: 1920,
        height: 1080,
        frameRate: 30,
        codec: 'avc1.640028',
        bitrateBps: 5_000_000,
      },
      lifecycleState: 'CREATED',
      certificationState: 'UNVALIDATED',
      createdAt: new Date().toISOString(),
    };

    expect(() => catalog.register(mismatched)).toThrow(/Canonical key mismatch/);
    catalog.dispose();
  });
});
