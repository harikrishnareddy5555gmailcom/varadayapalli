/**
 * Universal Media Engine (VME) - Packaging Seam (V2.4)
 * Provider-agnostic metadata and contracts for future packaging formats
 * (Fragmented MP4, Segmented HLS, DASH, CMAF).
 * Pure platform-agnostic TypeScript.
 */

import type { PackagingDescriptor, PackagingType } from './representation-types.js';

export class PackagingDescriptorBuilder {
  /**
   * Creates a standalone (single-file progressive) packaging descriptor.
   */
  static createStandalone(): PackagingDescriptor {
    return {
      packagingType: 'standalone',
    };
  }

  /**
   * Creates a fragmented MP4 packaging descriptor.
   */
  static createFragmentedMp4(options?: {
    segmentDurationSeconds?: number;
    initializationSegmentUri?: string;
  }): PackagingDescriptor {
    return {
      packagingType: 'fragmented_mp4',
      segmentDurationSeconds: options?.segmentDurationSeconds ?? 2.0,
      initializationSegmentUri: options?.initializationSegmentUri,
    };
  }

  /**
   * Creates an HLS streaming packaging descriptor seam.
   */
  static createSegmentedHls(options: {
    manifestRelativeUri: string;
    segmentDurationSeconds?: number;
  }): PackagingDescriptor {
    return {
      packagingType: 'segmented_hls',
      manifestRelativeUri: options.manifestRelativeUri,
      segmentDurationSeconds: options.segmentDurationSeconds ?? 2.0,
    };
  }

  /**
   * Creates a DASH streaming packaging descriptor seam.
   */
  static createSegmentedDash(options: {
    manifestRelativeUri: string;
    segmentDurationSeconds?: number;
    initializationSegmentUri?: string;
  }): PackagingDescriptor {
    return {
      packagingType: 'segmented_dash',
      manifestRelativeUri: options.manifestRelativeUri,
      segmentDurationSeconds: options.segmentDurationSeconds ?? 2.0,
      initializationSegmentUri: options.initializationSegmentUri,
    };
  }

  /**
   * Validates packaging descriptor fields.
   */
  static validate(descriptor?: PackagingDescriptor): void {
    if (!descriptor) return;
    const validTypes: PackagingType[] = ['standalone', 'fragmented_mp4', 'segmented_hls', 'segmented_dash', 'cmaf'];
    if (!validTypes.includes(descriptor.packagingType)) {
      throw new Error(`Invalid packaging type: "${descriptor.packagingType}"`);
    }
    if (descriptor.segmentDurationSeconds !== undefined) {
      if (!Number.isFinite(descriptor.segmentDurationSeconds) || descriptor.segmentDurationSeconds <= 0) {
        throw new Error(`Segment duration must be a positive number, received: ${descriptor.segmentDurationSeconds}`);
      }
    }
  }
}
