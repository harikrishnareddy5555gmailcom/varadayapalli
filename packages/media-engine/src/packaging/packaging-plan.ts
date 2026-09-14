/**
 * Universal Media Engine (VME) - Packaging Plan (V2.9)
 * Strongly typed immutable plan for VOD packaging and manifest generation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaAssetId } from '../id.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type { PackagingFormat } from '../streaming/packaging/packaging-types.js';

export interface ManifestOptions {
  readonly generateHls?: boolean | undefined;
  readonly generateDash?: boolean | undefined;
  readonly masterPlaylistName?: string | undefined;
  readonly mpdName?: string | undefined;
}

export interface PackagingValidationPolicy {
  readonly strictContinuousTimeline?: boolean | undefined;
  readonly toleranceSeconds?: number | undefined;
  readonly requireInitializationSegment?: boolean | undefined;
}

export interface PackagingPlan {
  readonly packageId: string;
  readonly assetId: MediaAssetId;
  readonly representations: readonly MediaRepresentation[];
  readonly targetFormat: PackagingFormat;
  readonly targetSegmentDurationSeconds: number;
  readonly outputDirectoryUri: string;
  readonly manifestOptions: ManifestOptions;
  readonly validationPolicy: PackagingValidationPolicy;
  readonly createdAt: string;
}

export interface CreatePackagingPlanOptions {
  readonly packageId: string;
  readonly assetId: MediaAssetId;
  readonly representations: readonly MediaRepresentation[];
  readonly targetFormat: PackagingFormat;
  readonly targetSegmentDurationSeconds: number;
  readonly outputDirectoryUri: string;
  readonly manifestOptions?: ManifestOptions | undefined;
  readonly validationPolicy?: PackagingValidationPolicy | undefined;
  readonly createdAt?: string | undefined;
}

export class PackagingPlanBuilder {
  /**
   * Constructs, validates, and deeply freezes a PackagingPlan.
   * Only CERTIFIED representations are accepted.
   */
  static create(options: CreatePackagingPlanOptions): PackagingPlan {
    if (!options) {
      throw new Error('CreatePackagingPlanOptions is required');
    }

    if (!options.packageId || typeof options.packageId !== 'string') {
      throw new Error(`Invalid packageId: "${options.packageId}"`);
    }

    if (!options.assetId || typeof options.assetId !== 'string') {
      throw new Error(`Invalid assetId: "${options.assetId}"`);
    }

    if (!Array.isArray(options.representations) || options.representations.length === 0) {
      throw new Error('PackagingPlan requires at least one MediaRepresentation');
    }

    if (
      !Number.isFinite(options.targetSegmentDurationSeconds) ||
      options.targetSegmentDurationSeconds <= 0
    ) {
      throw new Error(
        `Invalid targetSegmentDurationSeconds: ${options.targetSegmentDurationSeconds}. Must be a finite number > 0`,
      );
    }

    if (!['standalone', 'fragmented_mp4', 'cmaf', 'segmented_hls', 'segmented_dash'].includes(options.targetFormat)) {
      throw new Error(`Invalid targetFormat: "${options.targetFormat}"`);
    }

    if (!options.outputDirectoryUri || typeof options.outputDirectoryUri !== 'string') {
      throw new Error(`Invalid outputDirectoryUri: "${options.outputDirectoryUri}"`);
    }

    // Verify all representations
    const seenRepIds = new Set<string>();
    for (const rep of options.representations) {
      if (!rep) {
        throw new Error('Null or undefined representation found in packaging plan');
      }

      if (rep.identity.assetId !== options.assetId) {
        throw new Error(
          `Cross-asset representation rejected: representation "${rep.identity.representationId}" belongs to asset "${rep.identity.assetId}", but plan is for asset "${options.assetId}"`,
        );
      }

      if (rep.certificationState !== 'CERTIFIED') {
        throw new Error(
          `Uncertified representation rejected: representation "${rep.identity.representationId}" has state "${rep.certificationState}". Only CERTIFIED representations may be packaged for delivery`,
        );
      }

      if (!Number.isFinite(rep.durationSeconds) || (rep.durationSeconds ?? 0) <= 0) {
        throw new Error(
          `Invalid duration in representation "${rep.identity.representationId}": ${rep.durationSeconds}s. Must be a finite number > 0`,
        );
      }

      if (seenRepIds.has(rep.identity.representationId)) {
        throw new Error(`Duplicate representationId "${rep.identity.representationId}" in packaging plan`);
      }
      seenRepIds.add(rep.identity.representationId);
    }

    const plan: PackagingPlan = Object.freeze({
      packageId: options.packageId,
      assetId: options.assetId,
      representations: Object.freeze(options.representations.map((r) => Object.freeze({ ...r }))),
      targetFormat: options.targetFormat,
      targetSegmentDurationSeconds: options.targetSegmentDurationSeconds,
      outputDirectoryUri: options.outputDirectoryUri,
      manifestOptions: Object.freeze({
        generateHls: options.manifestOptions?.generateHls ?? true,
        generateDash: options.manifestOptions?.generateDash ?? true,
        masterPlaylistName: options.manifestOptions?.masterPlaylistName ?? 'master.m3u8',
        mpdName: options.manifestOptions?.mpdName ?? 'manifest.mpd',
      }),
      validationPolicy: Object.freeze({
        strictContinuousTimeline: options.validationPolicy?.strictContinuousTimeline ?? true,
        toleranceSeconds: options.validationPolicy?.toleranceSeconds ?? 0.001,
        requireInitializationSegment: options.validationPolicy?.requireInitializationSegment ?? false,
      }),
      createdAt: options.createdAt ?? new Date().toISOString(),
    });

    return plan;
  }
}
