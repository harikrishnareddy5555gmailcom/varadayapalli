/**
 * Universal Media Engine (VME) - Physical Representation Packager (V3.0)
 * Generates real physical fMP4 / CMAF initialization and media fragments for a certified MediaRepresentation.
 * Supports VIDEO_ONLY, AUDIO_ONLY, and MUXED_AUDIO_VIDEO packaging modes.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { SegmentTimeline } from '../streaming/segment-timeline.js';
import { SegmentIndex } from '../streaming/segment-index.js';
import type { MediaSegment, InitializationSegment } from '../streaming/segment-types.js';
import type { MediaRepresentation } from '../representation/representation-types.js';
import type {
  EncodedMediaSample,
  PhysicalFragment,
  PhysicalInitialization,
  TrackInitDescriptor,
  TrackSampleGroup,
} from './physical-packaging-types.js';
import { InitSegmentWriter } from './init-segment-writer.js';
import { MediaFragmentWriter } from './media-fragment-writer.js';
import { FragmentBoundaryPlanner } from './fragment-boundary-planner.js';
import { FragmentValidator } from './validators/fragment-validator.js';
import { CmafValidator, type CmafValidationResult } from './validators/cmaf-validator.js';
import {
  AvSyncValidator,
  type AvSyncValidationResult,
  type AvSyncValidationOptions,
} from './validators/av-sync-validator.js';



export interface PhysicalPackagedRepresentationResult {
  readonly representation: MediaRepresentation;
  readonly initialization: PhysicalInitialization;
  readonly fragments: readonly PhysicalFragment[];
  readonly timeline: SegmentTimeline;
  readonly index: SegmentIndex;
  readonly cmafResult: CmafValidationResult;
  readonly avSyncResult?: AvSyncValidationResult | undefined;
  readonly validationErrors: readonly string[];
}

export interface PackagePhysicalRepresentationOptions {
  readonly representation: MediaRepresentation;
  readonly samples?: readonly EncodedMediaSample[] | undefined;
  readonly targetFragmentDurationSeconds: number;
  readonly codecDescription?: Uint8Array | undefined;
  readonly locationTemplate?: ((sequenceNumber: number) => string) | undefined;
  readonly initLocationUri?: string | undefined;
  readonly tracks?: readonly TrackInitDescriptor[] | undefined;
  readonly trackSampleGroups?: readonly TrackSampleGroup[] | undefined;
  readonly avSyncOptions?: AvSyncValidationOptions | undefined;
}


export class PhysicalRepresentationPackager {
  /**
   * Packages a certified representation into real physical fMP4/CMAF byte streams.
   */
  static package(options: PackagePhysicalRepresentationOptions): PhysicalPackagedRepresentationResult {
    const { representation, targetFragmentDurationSeconds } = options;

    if (!representation) {
      throw new Error('MediaRepresentation is required');
    }

    if (representation.certificationState !== 'CERTIFIED') {
      throw new Error(
        `Cannot package representation "${representation.identity.representationId}" with state "${representation.certificationState}". Only CERTIFIED representations are permitted`,
      );
    }

    const hasMultiTrackGroups = options.trackSampleGroups && options.trackSampleGroups.length > 0;
    const hasSingleSamples = options.samples && options.samples.length > 0;

    if (!hasMultiTrackGroups && !hasSingleSamples) {
      throw new Error(
        `Cannot package representation "${representation.identity.representationId}" without encoded media samples`,
      );
    }

    const validationErrors: string[] = [];

    // 1. Generate Physical Initialization Segment
    let initSegment: PhysicalInitialization;
    if (options.tracks && options.tracks.length > 0) {
      initSegment = InitSegmentWriter.writeMultiTrack({
        representation,
        tracks: options.tracks,
        locationUri: options.initLocationUri,
      });
    } else {
      initSegment = InitSegmentWriter.write({
        representation,
        codecDescription: options.codecDescription,
        locationUri: options.initLocationUri,
        timescale: options.samples?.[0]?.timescale ?? options.trackSampleGroups?.[0]?.timescale,
      });
    }

    // 2. Plan Fragment Boundaries & Write Fragments
    const fragments: PhysicalFragment[] = [];
    let avSyncResult: AvSyncValidationResult | undefined;

    if (hasMultiTrackGroups && options.trackSampleGroups!.length > 1) {
      // Multi-track packaging (e.g. video + audio)
      const trackGroups = options.trackSampleGroups!;
      const primaryGroup = trackGroups[0]!;

      // Validate A/V synchronization between video and audio
      const videoGroup = trackGroups.find((g) => g.mediaType === 'video');
      const audioGroup = trackGroups.find((g) => g.mediaType === 'audio');

      if (videoGroup && audioGroup) {
        avSyncResult = AvSyncValidator.validate(
          {
            trackId: videoGroup.trackId,
            mediaType: 'video',
            timescale: videoGroup.timescale,
            samples: videoGroup.samples,
          },
          {
            trackId: audioGroup.trackId,
            mediaType: 'audio',
            timescale: audioGroup.timescale,
            samples: audioGroup.samples,
          },
          options.avSyncOptions,
        );


        if (!avSyncResult.isValid) {
          validationErrors.push(...avSyncResult.errors);
        }
      }

      // Boundary planner runs on primary track keyframes
      const planner = new FragmentBoundaryPlanner({
        targetDurationSeconds: targetFragmentDurationSeconds,
      });
      const primaryPlannedGroups = planner.plan(primaryGroup.samples);

      // Determine time slices for each fragment and group samples accordingly
      for (const pGroup of primaryPlannedGroups) {
        const segStartSec = pGroup.startTimeSeconds;
        const segEndSec = pGroup.endTimeSeconds;

        const fragmentTrackGroups: TrackSampleGroup[] = [];
        for (const tg of trackGroups) {
          if (tg === primaryGroup) {
            fragmentTrackGroups.push({
              trackId: tg.trackId,
              mediaType: tg.mediaType,
              timescale: tg.timescale,
              samples: pGroup.samples,
            });
          } else {
            // Find samples within time window [segStartSec, segEndSec)
            const matchedSamples = tg.samples.filter((s) => {
              const sTime = s.ptsTicks / tg.timescale;
              return sTime >= segStartSec && sTime < segEndSec;
            });

            fragmentTrackGroups.push({
              trackId: tg.trackId,
              mediaType: tg.mediaType,
              timescale: tg.timescale,
              samples: matchedSamples.length > 0 ? matchedSamples : [tg.samples[0]!],
            });
          }
        }

        const fragment = MediaFragmentWriter.writeMultiTrack({
          representation,
          sequenceNumber: pGroup.sequenceNumber,
          trackGroups: fragmentTrackGroups,
          locationUri: options.locationTemplate?.(pGroup.sequenceNumber),
        });

        // Deep validate fragment byte payload
        const fragValidation = FragmentValidator.validate(fragment);
        if (!fragValidation.isValid) {
          validationErrors.push(...fragValidation.errors);
        }

        fragments.push(fragment);
      }
    } else {
      // Single track packaging
      const samples = options.samples ?? options.trackSampleGroups![0]!.samples;
      const planner = new FragmentBoundaryPlanner({
        targetDurationSeconds: targetFragmentDurationSeconds,
      });
      const fragmentGroups = planner.plan(samples);

      for (const group of fragmentGroups) {
        const fragment = MediaFragmentWriter.write({
          representation,
          sequenceNumber: group.sequenceNumber,
          samples: group.samples,
          locationUri: options.locationTemplate?.(group.sequenceNumber),
        });

        // Deep validate fragment byte payload
        const fragValidation = FragmentValidator.validate(fragment);
        if (!fragValidation.isValid) {
          validationErrors.push(...fragValidation.errors);
        }

        fragments.push(fragment);
      }
    }

    // 3. Assemble V2.8 SegmentTimeline and SegmentIndex
    const timeline = new SegmentTimeline();
    for (const frag of fragments) {
      const mediaSeg: MediaSegment = Object.freeze({
        segmentId: frag.segmentId,
        canonicalKey: frag.canonicalKey,
        assetId: frag.assetId,
        representationId: frag.representationId,
        representationVersion: frag.representationVersion,
        sequenceNumber: frag.sequenceNumber,
        startTimeSeconds: frag.startTimeSeconds,
        durationSeconds: frag.durationSeconds,
        endTimeSeconds: frag.endTimeSeconds,
        byteLength: frag.byteLength,
        mediaType: frag.mediaType,
        container: frag.container,
        isInitializationSegment: false,
        locationUri: frag.locationUri,
        checksum: frag.checksum,
        certificationState: representation.certificationState,
        metadata: Object.freeze({
          sourceType: frag.sourceType,
          sampleCount: frag.sampleCount,
          baseMediaDecodeTimeTicks: Number(frag.baseMediaDecodeTimeTicks),
          trackMode: frag.trackMode,
        }),
      });

      timeline.append(mediaSeg);
    }

    const timelineResult = timeline.validate();
    if (!timelineResult.isValid) {
      validationErrors.push(...timelineResult.errors);
    }
    timeline.freeze();

    // Convert PhysicalInitialization to V2.8 InitializationSegment
    const initContract: InitializationSegment = Object.freeze({
      segmentId: initSegment.segmentId,
      canonicalKey: initSegment.canonicalKey,
      assetId: initSegment.assetId,
      representationId: initSegment.representationId,
      representationVersion: initSegment.representationVersion,
      byteLength: initSegment.byteLength,
      mediaType: initSegment.mediaType,
      container: initSegment.container,
      isInitializationSegment: true,
      locationUri: initSegment.locationUri,
      checksum: initSegment.checksum,
      certificationState: representation.certificationState,
      metadata: Object.freeze({
        sourceType: initSegment.sourceType,
        timescale: initSegment.timescale,
        trackMode: initSegment.trackMode,
      }),
    });

    const index = new SegmentIndex(timeline, initContract);

    // 4. Validate CMAF compliance with explicit profile
    const cmafResult = CmafValidator.validate(initSegment, fragments);
    if (!cmafResult.isCmafCompliant) {
      validationErrors.push(...cmafResult.details);
    }

    return Object.freeze({
      representation,
      initialization: initSegment,
      fragments: Object.freeze(fragments),
      timeline,
      index,
      cmafResult,
      avSyncResult,
      validationErrors: Object.freeze(validationErrors),
    });
  }
}

