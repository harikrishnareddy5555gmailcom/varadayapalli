/**
 * Universal Media Engine (VME) - VOD Packager (V2.9)
 * Orchestrates multi-representation VOD packaging, manifest serialization, and structural validation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentBoundaryPolicy } from './segment-boundary-policy.js';
import {
  RepresentationPackager,
  type PackageRepresentationOptions,
  type PackagedRepresentationResult,
} from './representation-packager.js';
import { ManifestSerializer, type GeneratedManifests } from './manifest/manifest-serializer.js';
import { PackagingValidator } from './validators/packaging-validator.js';
import { SegmentOutputValidator } from './validators/segment-output-validator.js';
import { ManifestValidator } from './validators/manifest-validator.js';
import type { PackagingPlan } from './packaging-plan.js';
import type { PackagingResult, PackagingStatus } from './packaging-result.js';
import type { InitializationSegment, MediaSegment } from '../streaming/segment-types.js';
import type { SegmentTimeline } from '../streaming/segment-timeline.js';
import type { SegmentIndex } from '../streaming/segment-index.js';

export interface VodPackagerExecutionOptions {
  readonly representationOptions?:
    | ReadonlyMap<string, Partial<PackageRepresentationOptions>>
    | undefined;
}

export class VodPackager {
  /**
   * Executes a VOD packaging plan across all certified representations.
   */
  static async package(
    plan: PackagingPlan,
    options?: VodPackagerExecutionOptions,
  ): Promise<PackagingResult> {
    const startTime = Date.now();
    const allErrors: string[] = [];
    const allWarnings: string[] = [];

    // 1. Validate Input Plan
    const planValidation = PackagingValidator.validatePlan(plan);
    allErrors.push(...planValidation.errors);
    allWarnings.push(...planValidation.warnings);

    if (!planValidation.isValid) {
      return Object.freeze({
        packageId: plan?.packageId ?? 'unknown_package',
        assetId: plan?.assetId ?? ('' as any),
        status: 'FAILED' as PackagingStatus,
        isCertified: false,
        representations: plan?.representations ?? [],
        packagedRepresentations: [],
        initializationSegments: [],
        mediaSegments: [],
        timelines: new Map(),
        indexes: new Map(),
        manifests: { hlsMediaPlaylists: new Map() },
        outputDirectoryUri: plan?.outputDirectoryUri ?? '',
        validationResult: planValidation,
        warnings: Object.freeze([...allWarnings]),
        errors: Object.freeze([...allErrors]),
        packagingDurationMs: Date.now() - startTime,
        createdAt: new Date().toISOString(),
      });
    }

    // 2. Prepare Boundary Policy
    const boundaryPolicy = new SegmentBoundaryPolicy({
      targetDurationSeconds: plan.targetSegmentDurationSeconds,
    });

    const packagedResults: PackagedRepresentationResult[] = [];
    const timelines = new Map<string, SegmentTimeline>();
    const indexes = new Map<string, SegmentIndex>();
    const initSegments: InitializationSegment[] = [];
    const allMediaSegments: MediaSegment[] = [];

    // 3. Package Each Representation Independently
    for (const rep of plan.representations) {
      const repId = rep.identity.representationId;
      const customOpts = options?.representationOptions?.get(repId);

      try {
        const packagedRep = RepresentationPackager.package({
          representation: rep,
          boundaryPolicy,
          keyframeTimestampsSeconds: customOpts?.keyframeTimestampsSeconds,
          locationTemplate: customOpts?.locationTemplate,
          initLocationUri: customOpts?.initLocationUri,
          byteRanges: customOpts?.byteRanges,
          physicalSegments: customOpts?.physicalSegments,
          initPhysicalBytes: customOpts?.initPhysicalBytes,
          initByteRange: customOpts?.initByteRange,
        });

        packagedResults.push(packagedRep);
        timelines.set(repId, packagedRep.timeline);
        indexes.set(repId, packagedRep.index);
        initSegments.push(packagedRep.initializationSegment);
        allMediaSegments.push(...packagedRep.segments);
      } catch (err: any) {
        allErrors.push(`Failed packaging representation "${repId}": ${err.message}`);
      }
    }

    // 4. Determine Packaging Status
    let status: PackagingStatus = 'FAILED';
    if (packagedResults.length === plan.representations.length) {
      status = 'SUCCESS';
    } else if (packagedResults.length > 0) {
      status = 'PARTIAL_SUCCESS';
    }

    // 5. Generate and Validate Manifests (if at least one representation succeeded)
    let manifests: GeneratedManifests = { hlsMediaPlaylists: new Map() };

    if (packagedResults.length > 0) {
      // Validate Segment Outputs
      const segmentValidation = SegmentOutputValidator.validate(
        packagedResults,
        plan.validationPolicy.toleranceSeconds,
      );
      allErrors.push(...segmentValidation.errors);
      allWarnings.push(...segmentValidation.warnings);

      // Serialize Manifests
      manifests = ManifestSerializer.serialize(plan, packagedResults);

      // Validate Manifests
      const manifestValidation = ManifestValidator.validate(manifests);
      allErrors.push(...manifestValidation.errors);
      allWarnings.push(...manifestValidation.warnings);
    }

    const isCertified = status === 'SUCCESS' && allErrors.length === 0;

    const finalValidationResult = Object.freeze({
      isValid: allErrors.length === 0,
      errors: Object.freeze([...allErrors]),
      warnings: Object.freeze([...allWarnings]),
    });

    return Object.freeze({
      packageId: plan.packageId,
      assetId: plan.assetId,
      status,
      isCertified,
      representations: plan.representations,
      packagedRepresentations: Object.freeze(packagedResults),
      initializationSegments: Object.freeze(initSegments),
      mediaSegments: Object.freeze(allMediaSegments),
      timelines,
      indexes,
      manifests,
      outputDirectoryUri: plan.outputDirectoryUri,
      validationResult: finalValidationResult,
      warnings: Object.freeze(allWarnings),
      errors: Object.freeze(allErrors),
      packagingDurationMs: Date.now() - startTime,
      createdAt: new Date().toISOString(),
    });
  }
}
