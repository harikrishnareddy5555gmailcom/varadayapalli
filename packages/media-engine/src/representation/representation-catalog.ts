/**
 * Universal Media Engine (VME) - Representation Catalog (V2.4)
 * Bounded, deterministic in-memory catalog holding multi-representation assets,
 * enforcing duplicate protection, lifecycle validity, certified immutability,
 * and capability-filtered discovery.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../id.js';
import type { CapabilityProfile } from '../capabilities.js';
import { RepresentationIdentityHelper } from './representation-identity.js';
import { RepresentationMatcher } from './representation-matcher.js';
import type {
  DuplicateRegistrationPolicy,
  MediaRepresentation,
  RepresentationCatalogConfig,
  RepresentationConstraints,
  RepresentationFilter,
} from './representation-types.js';

export class RepresentationCatalog {
  private readonly _maxCapacity: number;
  private readonly _defaultDuplicatePolicy: DuplicateRegistrationPolicy;
  private readonly _store = new Map<string, MediaRepresentation>();
  private _isDisposed = false;

  constructor(config?: RepresentationCatalogConfig) {
    const rawCapacity = config?.maxCapacity ?? 100;
    this._maxCapacity = Math.max(1, Math.min(rawCapacity, 1000));
    this._defaultDuplicatePolicy = config?.defaultDuplicatePolicy ?? 'reject';
  }

  get size(): number {
    return this._store.size;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  /**
   * Registers a representation into the catalog.
   */
  register(
    representation: MediaRepresentation,
    options?: { onDuplicate?: DuplicateRegistrationPolicy | undefined },
  ): void {
    if (this._isDisposed) {
      throw new Error('Cannot register representation on disposed catalog');
    }

    // 1. Validate numerical and structural integrity
    RepresentationCatalog.validateRepresentation(representation);

    const canonicalKey = representation.canonicalKey;
    const policy = options?.onDuplicate ?? this._defaultDuplicatePolicy;

    // 2. Check for duplicate canonical key
    if (this._store.has(canonicalKey)) {
      const existing = this._store.get(canonicalKey)!;

      // Certified representations cannot be silently overwritten
      if (existing.certificationState === 'CERTIFIED' && existing.lifecycleState === 'CERTIFIED') {
        throw new Error(
          `Cannot overwrite certified representation with key "${canonicalKey}". Material changes require incrementing the representation version.`,
        );
      }

      if (policy === 'reject') {
        throw new Error(`Duplicate representation identity detected for canonical key "${canonicalKey}".`);
      }
    }

    // 3. Enforce bounded capacity limit
    if (!this._store.has(canonicalKey) && this._store.size >= this._maxCapacity) {
      throw new Error(
        `Representation catalog capacity limit reached (${this._maxCapacity}). Cannot register new representation.`,
      );
    }

    // 4. Freeze to guarantee true runtime immutability
    const immutableRep = RepresentationCatalog.deepFreeze({ ...representation });

    this._store.set(canonicalKey, immutableRep);
  }

  /**
   * Retrieves a representation by its canonical key or by assetId + representationId (+ optional version).
   */
  get(identifier: string, version?: number): MediaRepresentation | undefined {
    if (this._isDisposed) return undefined;

    if (this._store.has(identifier)) {
      return this._store.get(identifier);
    }

    // If version is provided, format key
    if (version !== undefined && Number.isInteger(version)) {
      const key = `${identifier}:v${version}`;
      return this._store.get(key);
    }

    // Search by prefix or latest version
    const matches: MediaRepresentation[] = [];
    for (const [key, rep] of this._store.entries()) {
      if (
        key.startsWith(`${identifier}:`) ||
        rep.identity.representationId === identifier ||
        rep.canonicalKey === identifier
      ) {
        matches.push(rep);
      }
    }

    if (matches.length === 0) return undefined;

    // Return the highest version match
    matches.sort((a, b) => b.identity.version - a.identity.version);
    return matches[0];
  }

  /**
   * Removes a representation by canonical key or by assetId + representationId + version.
   */
  remove(identifier: string, version?: number): boolean {
    if (this._isDisposed) return false;

    if (this._store.has(identifier)) {
      return this._store.delete(identifier);
    }

    if (version !== undefined) {
      const key = `${identifier}:v${version}`;
      return this._store.delete(key);
    }

    // Find and remove matching representation
    const rep = this.get(identifier);
    if (rep) {
      return this._store.delete(rep.canonicalKey);
    }

    return false;
  }

  /**
   * Lists all representations matching an optional filter, deterministically sorted.
   */
  list(filter?: RepresentationFilter): readonly MediaRepresentation[] {
    if (this._isDisposed) return [];

    let results: MediaRepresentation[] = Array.from(this._store.values());

    if (filter) {
      if (filter.assetId !== undefined) {
        results = results.filter((r) => r.identity.assetId === filter.assetId);
      }
      if (filter.mediaType !== undefined) {
        results = results.filter((r) => r.mediaType === filter.mediaType);
      }
      if (filter.lifecycleState !== undefined) {
        results = results.filter((r) => r.lifecycleState === filter.lifecycleState);
      }
      if (filter.certificationState !== undefined) {
        results = results.filter((r) => r.certificationState === filter.certificationState);
      }
      if (filter.minWidth !== undefined) {
        results = results.filter((r) => (r.video?.width ?? 0) >= filter.minWidth!);
      }
      if (filter.maxWidth !== undefined) {
        results = results.filter((r) => (r.video?.width ?? Infinity) <= filter.maxWidth!);
      }
      if (filter.maxBitrateBps !== undefined) {
        results = results.filter((r) => (r.totalBitrateBps ?? r.video?.bitrateBps ?? Infinity) <= filter.maxBitrateBps!);
      }
    }

    return RepresentationMatcher.sort(results);
  }

  /**
   * Returns strictly certified and valid delivery candidates for an asset or catalog.
   */
  getCertified(assetId?: MediaAssetId): readonly MediaRepresentation[] {
    if (this._isDisposed) return [];

    return this.list({
      assetId,
      certificationState: 'CERTIFIED',
      lifecycleState: 'CERTIFIED',
    });
  }

  /**
   * Finds representations compatible with the given client capabilities and constraints.
   */
  findCompatible(
    capabilities?: CapabilityProfile | undefined,
    constraints?: RepresentationConstraints | undefined,
    assetId?: MediaAssetId,
  ): readonly MediaRepresentation[] {
    if (this._isDisposed) return [];

    const candidates = assetId ? this.list({ assetId }) : this.list();
    return RepresentationMatcher.findCompatible(candidates, capabilities, constraints);
  }

  /**
   * Clears the catalog and disposes internal storage.
   */
  dispose(): void {
    if (this._isDisposed) return;
    this._store.clear();
    this._isDisposed = true;
  }

  // ============================================================================
  // VALIDATION & IMMUTABILITY GUARDS
  // ============================================================================

  /**
   * Validates structural, numeric, and certification requirements.
   */
  static validateRepresentation(representation: MediaRepresentation): void {
    if (!representation) {
      throw new Error('Representation must be defined');
    }

    // 1. Identity validation
    RepresentationIdentityHelper.validateIdentity(representation.identity);

    const expectedKey = RepresentationIdentityHelper.formatCanonicalKey(representation.identity);
    if (representation.canonicalKey !== expectedKey) {
      throw new Error(
        `Canonical key mismatch: expected "${expectedKey}", received "${representation.canonicalKey}"`,
      );
    }

    // 2. Numeric and characteristic sanity checks
    if (representation.durationSeconds !== undefined) {
      if (!Number.isFinite(representation.durationSeconds) || representation.durationSeconds < 0) {
        throw new Error(`Invalid durationSeconds: ${representation.durationSeconds}`);
      }
    }

    if (representation.sizeBytes !== undefined) {
      if (!Number.isFinite(representation.sizeBytes) || representation.sizeBytes < 0) {
        throw new Error(`Invalid sizeBytes: ${representation.sizeBytes}`);
      }
    }

    if (representation.totalBitrateBps !== undefined) {
      if (!Number.isFinite(representation.totalBitrateBps) || representation.totalBitrateBps <= 0) {
        throw new Error(`Invalid totalBitrateBps: ${representation.totalBitrateBps}`);
      }
    }

    // 3. Media Type Specific checks
    if (representation.mediaType === 'video') {
      if (!representation.video) {
        throw new Error('Video representation must have video characteristics');
      }
      const v = representation.video;
      if (!Number.isFinite(v.width) || v.width <= 0 || !Number.isInteger(v.width)) {
        throw new Error(`Invalid video width: ${v.width}`);
      }
      if (!Number.isFinite(v.height) || v.height <= 0 || !Number.isInteger(v.height)) {
        throw new Error(`Invalid video height: ${v.height}`);
      }
      if (!Number.isFinite(v.frameRate) || v.frameRate <= 0) {
        throw new Error(`Invalid video frameRate: ${v.frameRate}`);
      }
      if (!Number.isFinite(v.bitrateBps) || v.bitrateBps <= 0) {
        throw new Error(`Invalid video bitrateBps: ${v.bitrateBps}`);
      }
      if (!v.codec || typeof v.codec !== 'string' || v.codec.trim() === '') {
        throw new Error('Video codec is required');
      }
    }

    if (representation.mediaType === 'audio') {
      if (!representation.audio) {
        throw new Error('Audio representation must have audio characteristics');
      }
      const a = representation.audio;
      if (!Number.isFinite(a.sampleRate) || a.sampleRate <= 0) {
        throw new Error(`Invalid audio sampleRate: ${a.sampleRate}`);
      }
      if (!Number.isFinite(a.channels) || a.channels <= 0 || !Number.isInteger(a.channels)) {
        throw new Error(`Invalid audio channels: ${a.channels}`);
      }
      if (!Number.isFinite(a.bitrateBps) || a.bitrateBps <= 0) {
        throw new Error(`Invalid audio bitrateBps: ${a.bitrateBps}`);
      }
      if (!a.codec || typeof a.codec !== 'string' || a.codec.trim() === '') {
        throw new Error('Audio codec is required');
      }
    }

    // 4. Certification Validity Enforcement
    if (representation.certificationState === 'CERTIFIED') {
      if (representation.lifecycleState !== 'CERTIFIED') {
        throw new Error(
          `Inconsistent certification: certificationState is CERTIFIED but lifecycleState is ${representation.lifecycleState}`,
        );
      }

      // Must have legitimate quality certificate or verified quality summary
      const cert = representation.qualityCertificate;
      const summary = representation.qualitySummary;

      const hasValidCert = cert && cert.overallEvidenceStatus === 'CERTIFIED_EVIDENCE_GATHERED';
      const hasValidSummary = summary && summary.isIntegrityPreserved === true;

      if (!hasValidCert && !hasValidSummary) {
        throw new Error(
          'Cannot mark representation as CERTIFIED without valid quality evidence (VmeQualityCertificate or verified QualitySummary)',
        );
      }
    }

    // 5. Rejected state enforcement
    if (representation.certificationState === 'REJECTED' && representation.lifecycleState === 'CERTIFIED') {
      throw new Error('Rejected representation cannot be in CERTIFIED lifecycle state');
    }
  }

  /**
   * Deeply freezes an object to ensure true runtime immutability.
   */
  private static deepFreeze<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }

    Object.freeze(obj);

    for (const key of Object.keys(obj)) {
      const val = (obj as Record<string, unknown>)[key];
      if (val !== null && typeof val === 'object' && !Object.isFrozen(val)) {
        RepresentationCatalog.deepFreeze(val);
      }
    }

    return obj;
  }
}
