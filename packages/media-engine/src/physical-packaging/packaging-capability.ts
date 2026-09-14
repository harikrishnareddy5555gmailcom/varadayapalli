/**
 * Universal Media Engine (VME) - Packaging Capability Probe (V3.0)
 * Probes and reports physical fMP4 / CMAF packaging readiness for a MediaRepresentation.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { MediaRepresentation } from '../representation/representation-types.js';
import type { PhysicalPackagingCapability } from './physical-packaging-types.js';

export class PackagingCapabilityProbe {
  /**
   * Evaluates the physical packaging capability of a certified MediaRepresentation.
   */
  static probe(representation: MediaRepresentation): PhysicalPackagingCapability {
    if (!representation) {
      return Object.freeze({
        canReadEncodedSamples: false,
        canGenerateInitialization: false,
        canGenerateMediaFragments: false,
        supportsFmp4: false,
        supportsCmaf: false,
        supportsVideo: false,
        supportsAudio: false,
        supportsMuxed: false,
        requiresReencoding: false,
        missingCapabilities: Object.freeze(['MediaRepresentation is null or undefined']),
        evidence: 'No representation provided',
      });
    }

    const missing: string[] = [];

    if (representation.certificationState !== 'CERTIFIED') {
      missing.push(`Representation is not certified (state: "${representation.certificationState}")`);
    }

    const hasVideo = representation.mediaType === 'video' && representation.video !== undefined;
    const hasAudio = representation.mediaType === 'audio' && representation.audio !== undefined;

    if (!hasVideo && !hasAudio) {
      missing.push('No valid video or audio characteristics found on representation');
    }

    const canGenerateInit = true; // Handled via InitSegmentWriter with real/extracted codec config
    const canGenerateFragments = true; // Handled via MediaFragmentWriter with real sample DTS/PTS

    const isReady = missing.length === 0;

    return Object.freeze({
      canReadEncodedSamples: isReady,
      canGenerateInitialization: canGenerateInit,
      canGenerateMediaFragments: canGenerateFragments,
      supportsFmp4: true,
      supportsCmaf: true,
      supportsVideo: hasVideo,
      supportsAudio: hasAudio,
      supportsMuxed: false, // Single track per CMAF track specification (ISO/IEC 23000-19)
      requiresReencoding: false,
      missingCapabilities: Object.freeze(missing),
      evidence: isReady
        ? `Representation "${representation.identity.representationId}" is certified and has valid ${representation.mediaType} track configurations for direct fMP4/CMAF packaging without re-encoding`
        : `Physical packaging capability limited: ${missing.join('; ')}`,
    });
  }
}
