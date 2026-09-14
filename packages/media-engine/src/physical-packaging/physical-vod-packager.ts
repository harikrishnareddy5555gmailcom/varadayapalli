/**
 * Universal Media Engine (VME) - Physical VOD Packager (V3.0)
 * Orchestrates multi-representation physical fMP4/CMAF packaging, manifest serialization, and byte-level validation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { PhysicalPackagingPlan } from './physical-packaging-plan.js';
import type { PhysicalPackageResult } from './physical-package-result.js';
import type {
  EncodedMediaSample,
  PhysicalFragment,
  PhysicalInitialization,
  TrackInitDescriptor,
  TrackSampleGroup,
} from './physical-packaging-types.js';

import {
  PhysicalRepresentationPackager,
  type PhysicalPackagedRepresentationResult,
} from './physical-representation-packager.js';
import { ManifestSerializer, type GeneratedManifests } from '../packaging/manifest/manifest-serializer.js';
import { PackagingPlanBuilder } from '../packaging/packaging-plan.js';
import { PhysicalPackagingValidator } from './validators/physical-packaging-validator.js';
import type { SegmentTimeline } from '../streaming/segment-timeline.js';
import type { SegmentIndex } from '../streaming/segment-index.js';
import type { PackagingStatus } from '../packaging/packaging-result.js';

export interface PhysicalVodPackagerOptions {
  readonly samplesByRepresentation?: ReadonlyMap<string, readonly EncodedMediaSample[]> | undefined;
  readonly trackGroupsByRepresentation?: ReadonlyMap<string, readonly TrackSampleGroup[]> | undefined;
  readonly trackDescriptorsByRepresentation?: ReadonlyMap<string, readonly TrackInitDescriptor[]> | undefined;
  readonly codecDescriptions?: ReadonlyMap<string, Uint8Array> | undefined;
  readonly locationTemplates?: ReadonlyMap<string, (sequenceNumber: number) => string> | undefined;
  readonly initLocationUris?: ReadonlyMap<string, string> | undefined;
}

export class PhysicalVodPackager {
  /**
   * Executes physical fMP4 / CMAF packaging across all certified representations in a plan.
   */
  static async package(
    plan: PhysicalPackagingPlan,
    options: PhysicalVodPackagerOptions,
  ): Promise<PhysicalPackageResult> {
    const startTime = Date.now();

    const packagedResults: PhysicalPackagedRepresentationResult[] = [];
    const timelines = new Map<string, SegmentTimeline>();
    const indexes = new Map<string, SegmentIndex>();
    const initSegments: PhysicalInitialization[] = [];
    const allFragments: PhysicalFragment[] = [];

    let totalBytesProcessed = 0;
    let totalFragmentCount = 0;
    let allCmafCompliant = true;

    // 1. Package Each Representation to Physical Bytes
    for (const rep of plan.representations) {
      const repId = rep.identity.representationId;
      const samples = options.samplesByRepresentation?.get(repId);
      const trackGroups = options.trackGroupsByRepresentation?.get(repId);
      const trackDescriptors = options.trackDescriptorsByRepresentation?.get(repId);
      const codecDesc = options.codecDescriptions?.get(repId);
      const locTemplate = options.locationTemplates?.get(repId);
      const initLocUri = options.initLocationUris?.get(repId);

      try {
        const result = PhysicalRepresentationPackager.package({
          representation: rep,
          samples,
          trackSampleGroups: trackGroups,
          tracks: trackDescriptors,
          targetFragmentDurationSeconds: plan.targetFragmentDurationSeconds,
          codecDescription: codecDesc,
          locationTemplate: locTemplate,
          initLocationUri: initLocUri,
        });


        packagedResults.push(result);
        timelines.set(repId, result.timeline);
        indexes.set(repId, result.index);
        initSegments.push(result.initialization);
        allFragments.push(...result.fragments);

        totalBytesProcessed += result.initialization.byteLength;
        for (const frag of result.fragments) {
          totalBytesProcessed += frag.byteLength;
          totalFragmentCount++;
        }

        if (!result.cmafResult.isCmafCompliant) {
          allCmafCompliant = false;
        }
      } catch (err: any) {
        allCmafCompliant = false;
      }
    }

    // 2. Determine Status
    let status: PackagingStatus = 'FAILED';
    if (packagedResults.length === plan.representations.length) {
      status = 'SUCCESS';
    } else if (packagedResults.length > 0) {
      status = 'PARTIAL_SUCCESS';
    }

    // 3. Serialize HLS / DASH Manifests using V2.9 Serializer
    let manifests: GeneratedManifests = { hlsMediaPlaylists: new Map() };
    if (packagedResults.length > 0) {
      // Build compatible V2.9 PackagingPlan
      const v29Plan = PackagingPlanBuilder.create({
        packageId: plan.planId,
        assetId: plan.assetId,
        representations: plan.representations,
        targetFormat: plan.targetFormat,
        targetSegmentDurationSeconds: plan.targetFragmentDurationSeconds,
        outputDirectoryUri: plan.outputDirectoryUri,
        manifestOptions: plan.manifestOptions,
      });

      // Map to V2.9 compatible packaged results
      const v29PackagedResults = packagedResults.map((pr) => ({
        representation: pr.representation,
        initializationSegment: {
          segmentId: pr.initialization.segmentId,
          canonicalKey: pr.initialization.canonicalKey,
          assetId: pr.initialization.assetId,
          representationId: pr.initialization.representationId,
          representationVersion: pr.initialization.representationVersion,
          byteLength: pr.initialization.byteLength,
          mediaType: pr.initialization.mediaType,
          container: pr.initialization.container,
          isInitializationSegment: true as const,
          locationUri: pr.initialization.locationUri,
          checksum: pr.initialization.checksum,
          certificationState: pr.representation.certificationState,
        },
        segments: pr.fragments.map((f) => ({
          segmentId: f.segmentId,
          canonicalKey: f.canonicalKey,
          assetId: f.assetId,
          representationId: f.representationId,
          representationVersion: f.representationVersion,
          sequenceNumber: f.sequenceNumber,
          startTimeSeconds: f.startTimeSeconds,
          durationSeconds: f.durationSeconds,
          endTimeSeconds: f.endTimeSeconds,
          byteLength: f.byteLength,
          mediaType: f.mediaType,
          container: f.container,
          isInitializationSegment: false,
          locationUri: f.locationUri,
          checksum: f.checksum,
          certificationState: pr.representation.certificationState,
        })),
        timeline: pr.timeline,
        index: pr.index,
        initSourceType: 'PHYSICALLY_GENERATED_INIT' as const,
        segmentSourceType: 'REAL_PHYSICAL_SEGMENTS' as const,
      }));

      manifests = ManifestSerializer.serialize(v29Plan, v29PackagedResults);
    }

    // 4. Validate Physical Package
    const validationResult = PhysicalPackagingValidator.validate(
      plan,
      packagedResults,
      manifests,
    );

    const isCertified = status === 'SUCCESS' && validationResult.isValid;

    return Object.freeze({
      packageId: plan.planId,
      assetId: plan.assetId,
      status,
      mode: plan.mode,
      isCertified,
      isCmafCompliant: allCmafCompliant && isCertified,
      representations: plan.representations,
      initializationSegments: Object.freeze(initSegments),
      fragments: Object.freeze(allFragments),
      timelines,
      indexes,
      manifests,
      outputDirectoryUri: plan.outputDirectoryUri,
      validationResult,
      totalBytesProcessed,
      fragmentCount: totalFragmentCount,
      packagingDurationMs: Date.now() - startTime,
      createdAt: new Date().toISOString(),
    });
  }
}
