import { describe, expect, it } from 'vitest';
import {
  PackagingDescriptorBuilder,
  RepresentationCatalog,
  RepresentationIdentityHelper,
  RepresentationMatcher,
  type MediaRepresentation,
} from './index.js';
import {
  createMediaArtifactId,
  createMediaAssetId,
  createRepresentationId,
} from '../id.js';
import type { CapabilityProfile } from '../capabilities.js';
import type { VmeQualityCertificate } from '../quality/contracts/quality-certificate.js';

describe('VME V2.4: Representation Catalog & Capability Matcher Unit Suite', () => {
  const assetId = createMediaAssetId('asset_79mb_reference');

  const createMockCertificate = (operationId: string): VmeQualityCertificate => ({
    version: '1.0.0',
    certificateId: `cert_${operationId}_123`,
    operationId,
    issuedAt: new Date().toISOString(),
    evidenceLevel: 'REAL_PHYSICAL_PROVEN',
    sourceSummary: {
      name: 'reference.mp4',
      byteSize: 83662210,
      durationSeconds: 79.79,
    },
    outputSummary: {
      byteSize: 25000000,
      durationSeconds: 79.79,
      compressionPercentage: 70.1,
      resolution: { width: 1920, height: 1080 },
      codec: 'avc1.640028',
    },
    frameIntegrityCheck: {
      sourceDecoded: 2393,
      encoded: 2393,
      muxed: 2393,
      unexplainedDelta: 0,
      passed: true,
    },
    avSyncCheck: {
      durationDeltaMs: 0,
      operationalBand: 'OPTIMAL',
      approvedHardLimitMs: 50.0,
      passed: true,
    },
    performanceSummary: {
      engineTranscodeDurationMs: 1200,
      engineThroughputFps: 65,
      certificationDurationMs: 200,
    },
    diagnostics: [],
    overallEvidenceStatus: 'CERTIFIED_EVIDENCE_GATHERED',
  });

  const rep1080p: MediaRepresentation = {
    canonicalKey: `${assetId}:rep_1080p:v1`,
    identity: {
      assetId,
      representationId: createRepresentationId('rep_1080p'),
      version: 1,
      label: '1080p High',
      role: 'main',
    },
    mediaType: 'video',
    container: 'mp4',
    video: {
      width: 1920,
      height: 1080,
      frameRate: 30,
      codec: 'avc1.640028',
      bitrateBps: 5_000_000,
      aspectRatio: '16:9',
    },
    audio: {
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      channels: 2,
      bitrateBps: 192_000,
      language: 'en',
    },
    durationSeconds: 79.79,
    sizeBytes: 50_000_000,
    totalBitrateBps: 5_192_000,
    artifactId: createMediaArtifactId('art_1080p_1'),
    lifecycleState: 'CERTIFIED',
    certificationState: 'CERTIFIED',
    qualityCertificate: createMockCertificate('op_1080p'),
    qualitySummary: {
      isIntegrityPreserved: true,
      avSyncDeltaMs: 0,
      averagePsnrDb: 42.5,
      averageSsim: 0.985,
    },
    packaging: PackagingDescriptorBuilder.createStandalone(),
    createdAt: new Date().toISOString(),
  };

  const rep720p: MediaRepresentation = {
    canonicalKey: `${assetId}:rep_720p:v1`,
    identity: {
      assetId,
      representationId: createRepresentationId('rep_720p'),
      version: 1,
      label: '720p Medium',
      role: 'rendition',
    },
    mediaType: 'video',
    container: 'mp4',
    video: {
      width: 1280,
      height: 720,
      frameRate: 30,
      codec: 'avc1.4d401f',
      bitrateBps: 2_500_000,
      aspectRatio: '16:9',
    },
    audio: {
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      channels: 2,
      bitrateBps: 128_000,
      language: 'en',
    },
    durationSeconds: 79.79,
    sizeBytes: 25_000_000,
    totalBitrateBps: 2_628_000,
    artifactId: createMediaArtifactId('art_720p_1'),
    lifecycleState: 'CERTIFIED',
    certificationState: 'CERTIFIED',
    qualityCertificate: createMockCertificate('op_720p'),
    qualitySummary: {
      isIntegrityPreserved: true,
      avSyncDeltaMs: 0,
    },
    packaging: PackagingDescriptorBuilder.createStandalone(),
    createdAt: new Date().toISOString(),
  };

  const rep480pUnvalidated: MediaRepresentation = {
    canonicalKey: `${assetId}:rep_480p:v1`,
    identity: {
      assetId,
      representationId: createRepresentationId('rep_480p'),
      version: 1,
      label: '480p Low',
      role: 'rendition',
    },
    mediaType: 'video',
    container: 'mp4',
    video: {
      width: 854,
      height: 480,
      frameRate: 30,
      codec: 'avc1.42001e',
      bitrateBps: 1_000_000,
    },
    durationSeconds: 79.79,
    sizeBytes: 10_000_000,
    totalBitrateBps: 1_000_000,
    lifecycleState: 'VALIDATING',
    certificationState: 'UNVALIDATED',
    createdAt: new Date().toISOString(),
  };

  describe('1. Representation Identity & Canonical Key Formatting', () => {
    it('formats and parses canonical keys deterministically', () => {
      const identity = {
        assetId,
        representationId: createRepresentationId('rep_1080p'),
        version: 2,
      };

      const key = RepresentationIdentityHelper.formatCanonicalKey(identity);
      expect(key).toBe(`${assetId}:rep_1080p:v2`);

      const parsed = RepresentationIdentityHelper.parseCanonicalKey(key);
      expect(parsed.assetId).toBe(assetId);
      expect(parsed.representationId).toBe('rep_1080p');
      expect(parsed.version).toBe(2);
    });

    it('rejects invalid or non-integer versions in identity helper', () => {
      expect(() =>
        RepresentationIdentityHelper.formatCanonicalKey({
          assetId,
          representationId: createRepresentationId('rep_test'),
          version: 0,
        }),
      ).toThrow();

      expect(() =>
        RepresentationIdentityHelper.formatCanonicalKey({
          assetId,
          representationId: createRepresentationId('rep_test'),
          version: 1.5,
        }),
      ).toThrow();
    });
  });

  describe('2. Catalog Registration, Retrieval, Removal & Duplicate Policies', () => {
    it('registers and retrieves representations by canonicalKey and representationId', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep1080p);
      catalog.register(rep720p);

      expect(catalog.size).toBe(2);
      expect(catalog.get(rep1080p.canonicalKey)).toBeDefined();
      expect(catalog.get('rep_1080p')?.canonicalKey).toBe(rep1080p.canonicalKey);
      expect(catalog.get('rep_720p')?.canonicalKey).toBe(rep720p.canonicalKey);

      catalog.dispose();
    });

    it('enforces duplicate rejection policy by default', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep480pUnvalidated);

      expect(() => catalog.register(rep480pUnvalidated)).toThrow(/Duplicate representation identity/);
      catalog.dispose();
    });

    it('allows replace policy for unvalidated representations but protects CERTIFIED ones', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep480pUnvalidated);

      // Replace unvalidated works with explicit replace
      const updated480p = { ...rep480pUnvalidated, sizeBytes: 11_000_000 };
      expect(() => catalog.register(updated480p, { onDuplicate: 'replace' })).not.toThrow();
      expect(catalog.get(rep480pUnvalidated.canonicalKey)?.sizeBytes).toBe(11_000_000);

      // Attempting to replace a certified representation must throw
      catalog.register(rep1080p);
      const mutated1080p = { ...rep1080p, sizeBytes: 60_000_000 };
      expect(() => catalog.register(mutated1080p, { onDuplicate: 'replace' })).toThrow(
        /Cannot overwrite certified representation/,
      );

      catalog.dispose();
    });

    it('removes representations accurately by key and cleans up', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep1080p);
      catalog.register(rep720p);

      expect(catalog.remove(rep720p.canonicalKey)).toBe(true);
      expect(catalog.size).toBe(1);
      expect(catalog.get('rep_720p')).toBeUndefined();
      expect(catalog.remove('non_existent')).toBe(false);

      catalog.dispose();
    });
  });

  describe('3. Deterministic Listing & Certified Filtering', () => {
    it('returns deterministically sorted representations (height desc, bitrate desc)', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep720p);
      catalog.register(rep1080p);
      catalog.register(rep480pUnvalidated);

      const list = catalog.list();
      expect(list.length).toBe(3);
      expect(list[0]?.identity.representationId).toBe('rep_1080p');
      expect(list[1]?.identity.representationId).toBe('rep_720p');
      expect(list[2]?.identity.representationId).toBe('rep_480p');

      catalog.dispose();
    });

    it('filters strictly certified representations via getCertified', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep1080p);
      catalog.register(rep720p);
      catalog.register(rep480pUnvalidated);

      const certified = catalog.getCertified(assetId);
      expect(certified.length).toBe(2);
      expect(certified.some((r) => r.identity.representationId === 'rep_480p')).toBe(false);
      expect(certified.every((r) => r.certificationState === 'CERTIFIED')).toBe(true);

      catalog.dispose();
    });
  });

  describe('4. RepresentationMatcher & Capability Matching', () => {
    it('matches supported codecs when present in CapabilityProfile', () => {
      const capabilities: CapabilityProfile = {
        hasWebCodecs: true,
        hasWebWorkers: true,
        hasOffscreenCanvas: true,
        hasWasm: true,
        hardwareAcceleration: 'full',
        supportedEncoders: ['avc1.42001f'],
        supportedDecoders: ['avc1.640028', 'avc1.4d401f', 'mp4a.40.2'],
      };

      const match = RepresentationMatcher.evaluate(rep1080p, capabilities);
      expect(match.overallStatus).toBe('SUPPORTED');
      expect(match.isCompatible).toBe(true);
      expect(match.codecCompatibility.status).toBe('SUPPORTED');
    });

    it('flags UNSUPPORTED when codec is missing from runtime decoders', () => {
      const capabilities: CapabilityProfile = {
        hasWebCodecs: true,
        hasWebWorkers: true,
        hasOffscreenCanvas: true,
        hasWasm: true,
        hardwareAcceleration: 'full',
        supportedEncoders: [],
        supportedDecoders: ['vp09.00.10.08'], // Only VP9 supported
      };

      const match = RepresentationMatcher.evaluate(rep1080p, capabilities);
      expect(match.overallStatus).toBe('UNSUPPORTED');
      expect(match.isCompatible).toBe(false);
      expect(match.codecCompatibility.status).toBe('UNSUPPORTED');
    });

    it('treats unknown capabilities as UNKNOWN with isCompatible = true (Correction 7)', () => {
      const match = RepresentationMatcher.evaluate(rep1080p, undefined);
      expect(match.overallStatus).toBe('UNKNOWN');
      expect(match.isCompatible).toBe(true);
      expect(match.codecCompatibility.status).toBe('UNKNOWN');
    });

    it('enforces dimension and bitrate constraints strictly', () => {
      const constraints = {
        maxWidth: 1280,
        maxHeight: 720,
        maxBitrateBps: 3_000_000,
      };

      const match1080p = RepresentationMatcher.evaluate(rep1080p, undefined, constraints);
      expect(match1080p.isCompatible).toBe(false);
      expect(match1080p.resolutionCompatibility.status).toBe('UNSUPPORTED');

      const match720p = RepresentationMatcher.evaluate(rep720p, undefined, constraints);
      expect(match720p.isCompatible).toBe(true);
      expect(match720p.resolutionCompatibility.status).toBe('SUPPORTED');
    });

    it('finds and sorts compatible representations in catalog deterministically', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep1080p);
      catalog.register(rep720p);
      catalog.register(rep480pUnvalidated);

      const constraints = { maxHeight: 720 };
      const compatible = catalog.findCompatible(undefined, constraints);

      expect(compatible.length).toBe(2);
      expect(compatible[0]?.identity.representationId).toBe('rep_720p');
      expect(compatible[1]?.identity.representationId).toBe('rep_480p');

      catalog.dispose();
    });
  });

  describe('5. True Runtime Immutability & Deep Freeze (Correction 1 & 16)', () => {
    it('deeply freezes registered representations preventing runtime mutations', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep1080p);

      const retrieved = catalog.get(rep1080p.canonicalKey)!;
      expect(Object.isFrozen(retrieved)).toBe(true);
      expect(Object.isFrozen(retrieved.identity)).toBe(true);
      expect(Object.isFrozen(retrieved.video)).toBe(true);
      expect(Object.isFrozen(retrieved.qualitySummary)).toBe(true);

      // Mutation attempt must fail
      expect(() => {
        (retrieved as any).durationSeconds = 999;
      }).toThrow();

      expect(() => {
        (retrieved.identity as any).version = 999;
      }).toThrow();

      catalog.dispose();
    });
  });

  describe('6. Multi-Media & Packaging Seams (Correction 2 & 18)', () => {
    it('supports standalone, fragmented MP4, and HLS packaging descriptors without manifest logic', () => {
      const standalone = PackagingDescriptorBuilder.createStandalone();
      expect(standalone.packagingType).toBe('standalone');

      const fmp4 = PackagingDescriptorBuilder.createFragmentedMp4({ segmentDurationSeconds: 4.0 });
      expect(fmp4.packagingType).toBe('fragmented_mp4');
      expect(fmp4.segmentDurationSeconds).toBe(4.0);

      const hls = PackagingDescriptorBuilder.createSegmentedHls({ manifestRelativeUri: 'stream.m3u8' });
      expect(hls.packagingType).toBe('segmented_hls');
      expect(hls.manifestRelativeUri).toBe('stream.m3u8');
    });

    it('registers audio and image representations cleanly', () => {
      const audioRep: MediaRepresentation = {
        canonicalKey: `${assetId}:rep_audio_es:v1`,
        identity: {
          assetId,
          representationId: createRepresentationId('rep_audio_es'),
          version: 1,
          label: 'Spanish Audio 128k',
          role: 'alternate_audio',
        },
        mediaType: 'audio',
        container: 'aac',
        audio: {
          codec: 'mp4a.40.2',
          sampleRate: 44100,
          channels: 2,
          bitrateBps: 128_000,
          language: 'es',
        },
        durationSeconds: 79.79,
        sizeBytes: 1_280_000,
        totalBitrateBps: 128_000,
        lifecycleState: 'CREATED',
        certificationState: 'UNVALIDATED',
        createdAt: new Date().toISOString(),
      };

      const catalog = new RepresentationCatalog();
      catalog.register(audioRep);

      const audioList = catalog.list({ mediaType: 'audio' });
      expect(audioList.length).toBe(1);
      expect(audioList[0]?.identity.representationId).toBe('rep_audio_es');

      catalog.dispose();
    });
  });

  describe('7. Capacity Bounds & Disposal Lifecycle', () => {
    it('clamps capacity bounds between 1 and 1000 and throws on catalog overflow', () => {
      const catalog = new RepresentationCatalog({ maxCapacity: 2 });
      catalog.register(rep1080p);
      catalog.register(rep720p);

      expect(() => catalog.register(rep480pUnvalidated)).toThrow(/capacity limit reached/);

      catalog.dispose();
    });

    it('handles disposal cleanly and rejects further operations', () => {
      const catalog = new RepresentationCatalog();
      catalog.register(rep1080p);
      catalog.dispose();

      expect(catalog.isDisposed).toBe(true);
      expect(catalog.size).toBe(0);
      expect(catalog.list().length).toBe(0);
      expect(() => catalog.register(rep720p)).toThrow(/disposed/);
    });
  });
});
