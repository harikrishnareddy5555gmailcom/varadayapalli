/**
 * Universal Media Engine (VME) - Physical Packaging Plan (V3.0)
 * Immutable plan specification for physical fMP4 / CMAF media fragment generation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { PhysicalPackagingMode } from './physical-packaging-types.js';
import type { ManifestOptions } from '../packaging/packaging-plan.js';

export interface CmafValidationPolicy {
  readonly strictBrands?: boolean | undefined;
  readonly requireIndependentKeyframeIntervals?: boolean | undefined;
  readonly maxAvSyncDeltaMs?: number | undefined; // Target <= 50ms
}

export interface PhysicalPackagingPlan {
  readonly planId: string;
  readonly assetId: MediaAssetId;
  readonly representations: readonly MediaRepresentation[];
  readonly targetFormat: 'fragmented_mp4' | 'cmaf';
  readonly mode: PhysicalPackagingMode;
  readonly targetFragmentDurationSeconds: number;
  readonly outputDirectoryUri: string;
  readonly cmafPolicy: CmafValidationPolicy;
  readonly manifestOptions: ManifestOptions;
  readonly createdAt: string;
}

export interface CreatePhysicalPackagingPlanOptions {
  readonly planId: string;
  readonly assetId: MediaAssetId;
  readonly representations: readonly MediaRepresentation[];
  readonly targetFormat?: 'fragmented_mp4' | 'cmaf' | undefined;
  readonly mode?: PhysicalPackagingMode | undefined;
  readonly targetFragmentDurationSeconds: number;
  readonly outputDirectoryUri: string;
  readonly cmafPolicy?: CmafValidationPolicy | undefined;
  readonly manifestOptions?: ManifestOptions | undefined;
  readonly createdAt?: string | undefined;
}

export class PhysicalPackagingPlanBuilder {
  /**
   * Builds, validates, and freezes a PhysicalPackagingPlan.
   * Rejects uncertified representations, invalid durations, or cross-asset representations.
   */
  static create(options: CreatePhysicalPackagingPlanOptions): PhysicalPackagingPlan {
    if (!options) {
      throw new Error('CreatePhysicalPackagingPlanOptions is required');
    }

    if (!options.planId || typeof options.planId !== 'string') {
      throw new Error(`Invalid planId: "${options.planId}"`);
    }

    if (!options.assetId || typeof options.assetId !== 'string') {
      throw new Error(`Invalid assetId: "${options.assetId}"`);
    }

    if (!Array.isArray(options.representations) || options.representations.length === 0) {
      throw new Error('PhysicalPackagingPlan requires at least one MediaRepresentation');
    }

    if (
      !Number.isFinite(options.targetFragmentDurationSeconds) ||
      options.targetFragmentDurationSeconds <= 0
    ) {
      throw new Error(
        `Invalid targetFragmentDurationSeconds: ${options.targetFragmentDurationSeconds}. Must be a finite number > 0`,
      );
    }

    const targetFormat = options.targetFormat ?? 'cmaf';
    if (targetFormat !== 'fragmented_mp4' && targetFormat !== 'cmaf') {
      throw new Error(`Invalid targetFormat: "${targetFormat}". Expected "fragmented_mp4" or "cmaf"`);
    }

    const seenRepIds = new Set<string>();
    for (const rep of options.representations) {
      if (!rep) {
        throw new Error('Plan contains null or undefined representation');
      }

      if (rep.identity.assetId !== options.assetId) {
        throw new Error(
          `Cross-asset representation rejected: representation "${rep.identity.representationId}" belongs to asset "${rep.identity.assetId}", expected "${options.assetId}"`,
        );
      }

      if (rep.certificationState !== 'CERTIFIED') {
        throw new Error(
          `Uncertified representation rejected: representation "${rep.identity.representationId}" has certificationState "${rep.certificationState}". Only CERTIFIED representations may be physically packaged`,
        );
      }

      if (!Number.isFinite(rep.durationSeconds) || (rep.durationSeconds ?? 0) <= 0) {
        throw new Error(
          `Invalid duration in representation "${rep.identity.representationId}": ${rep.durationSeconds}s. Must be a finite number > 0`,
        );
      }

      if (seenRepIds.has(rep.identity.representationId)) {
        throw new Error(`Duplicate representationId "${rep.identity.representationId}" in plan`);
      }
      seenRepIds.add(rep.identity.representationId);
    }

    const plan: PhysicalPackagingPlan = Object.freeze({
      planId: options.planId,
      assetId: options.assetId,
      representations: Object.freeze(options.representations.map((r) => Object.freeze({ ...r }))),
      targetFormat,
      mode: options.mode ?? 'REAL_BYTES',
      targetFragmentDurationSeconds: options.targetFragmentDurationSeconds,
      outputDirectoryUri: options.outputDirectoryUri,
      cmafPolicy: Object.freeze({
        strictBrands: options.cmafPolicy?.strictBrands ?? true,
        requireIndependentKeyframeIntervals:
          options.cmafPolicy?.requireIndependentKeyframeIntervals ?? true,
        maxAvSyncDeltaMs: options.cmafPolicy?.maxAvSyncDeltaMs ?? 50,
      }),
      manifestOptions: Object.freeze({
        generateHls: options.manifestOptions?.generateHls ?? true,
        generateDash: options.manifestOptions?.generateDash ?? true,
        masterPlaylistName: options.manifestOptions?.masterPlaylistName ?? 'master.m3u8',
        mpdName: options.manifestOptions?.mpdName ?? 'manifest.mpd',
      }),
      createdAt: options.createdAt ?? new Date().toISOString(),
    });

    return plan;
  }
}
