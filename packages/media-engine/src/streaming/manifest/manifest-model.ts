/**
 * Universal Media Engine (VME) - Manifest Model (V2.8)
 * Immutable builder and validator for neutral StreamingManifest domain models.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../../id.js';
import type { ManifestRepresentationSummary, StreamingManifest } from './manifest-types.js';

export interface CreateManifestOptions {
  readonly manifestId: string;
  readonly assetId: MediaAssetId;
  readonly durationSeconds: number;
  readonly representations: readonly ManifestRepresentationSummary[];
  readonly createdAt?: string | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export class StreamingManifestBuilder {
  /**
   * Constructs, validates, and deeply freezes a neutral StreamingManifest instance.
   */
  static create(options: CreateManifestOptions): StreamingManifest {
    if (!options) {
      throw new Error('CreateManifestOptions is required');
    }

    if (!options.manifestId || typeof options.manifestId !== 'string') {
      throw new Error(`Invalid manifestId: "${options.manifestId}"`);
    }

    if (!options.assetId || typeof options.assetId !== 'string') {
      throw new Error(`Invalid assetId: "${options.assetId}"`);
    }

    if (!Number.isFinite(options.durationSeconds) || options.durationSeconds < 0) {
      throw new Error(
        `Invalid durationSeconds: ${options.durationSeconds}. Must be a finite number >= 0`,
      );
    }

    if (!Array.isArray(options.representations)) {
      throw new Error('representations must be an array');
    }

    // Validate representation summaries
    const repIds = new Set<string>();
    for (const rep of options.representations) {
      if (!rep.representationId) {
        throw new Error('Each representation in manifest must have a valid representationId');
      }
      if (repIds.has(rep.representationId)) {
        throw new Error(`Duplicate representationId "${rep.representationId}" in manifest`);
      }
      repIds.add(rep.representationId);

      if (!Number.isFinite(rep.bitrateBps) || rep.bitrateBps <= 0) {
        throw new Error(`Invalid bitrateBps for representation "${rep.representationId}": ${rep.bitrateBps}`);
      }
    }

    const manifest: StreamingManifest = Object.freeze({
      manifestId: options.manifestId,
      assetId: options.assetId,
      durationSeconds: options.durationSeconds,
      representations: Object.freeze(options.representations.map((r) => Object.freeze({ ...r }))),
      createdAt: options.createdAt ?? new Date().toISOString(),
      ...(options.metadata ? { metadata: Object.freeze({ ...options.metadata }) } : {}),
    });

    return manifest;
  }
}
