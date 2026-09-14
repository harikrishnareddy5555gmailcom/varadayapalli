/**
 * Universal Media Engine (VME) - Representation Matcher (V2.4)
 * Evaluates MediaRepresentation compatibility against client/platform capabilities
 * and explicit constraints with deterministic, stable tie-breaking.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { CapabilityProfile } from '../capabilities.js';
import type {
  CompatibilityEvaluation,
  CompatibilityStatus,
  MediaRepresentation,
  RepresentationCompatibility,
  RepresentationConstraints,
} from './representation-types.js';

export class RepresentationMatcher {
  /**
   * Evaluates if a representation is compatible with client capabilities and constraints.
   * Answers: "Can this runtime consume this representation?"
   * (Does NOT make dynamic ABR switching decisions).
   */
  static evaluate(
    representation: MediaRepresentation,
    capabilities?: CapabilityProfile | undefined,
    constraints?: RepresentationConstraints | undefined,
  ): RepresentationCompatibility {
    const details: string[] = [];

    // 1. Codec Compatibility
    const codecEval = RepresentationMatcher.checkCodec(representation, capabilities, constraints);
    if (codecEval.reason) details.push(codecEval.reason);

    // 2. Container Compatibility
    const containerEval = RepresentationMatcher.checkContainer(representation, constraints);
    if (containerEval.reason) details.push(containerEval.reason);

    // 3. Resolution Compatibility
    const resolutionEval = RepresentationMatcher.checkResolution(representation, constraints);
    if (resolutionEval.reason) details.push(resolutionEval.reason);

    // 4. Bitrate Compatibility
    const bitrateEval = RepresentationMatcher.checkBitrate(representation, constraints);
    if (bitrateEval.reason) details.push(bitrateEval.reason);

    // 5. Frame Rate Compatibility
    const frameRateEval = RepresentationMatcher.checkFrameRate(representation, constraints);
    if (frameRateEval.reason) details.push(frameRateEval.reason);

    // 6. Audio Compatibility
    const audioEval = RepresentationMatcher.checkAudio(representation, constraints);
    if (audioEval.reason) details.push(audioEval.reason);

    // Aggregate overall status
    const evals = [codecEval, containerEval, resolutionEval, bitrateEval, frameRateEval, audioEval];
    let overallStatus: CompatibilityStatus = 'SUPPORTED';

    if (evals.some((e) => e.status === 'UNSUPPORTED')) {
      overallStatus = 'UNSUPPORTED';
    } else if (evals.some((e) => e.status === 'UNKNOWN')) {
      overallStatus = 'UNKNOWN';
    }

    const isCompatible = overallStatus !== 'UNSUPPORTED';

    return {
      representation,
      overallStatus,
      isCompatible,
      codecCompatibility: codecEval,
      containerCompatibility: containerEval,
      resolutionCompatibility: resolutionEval,
      bitrateCompatibility: bitrateEval,
      frameRateCompatibility: frameRateEval,
      audioCompatibility: audioEval,
      details,
    };
  }

  /**
   * Filters and deterministically sorts compatible representations.
   */
  static findCompatible(
    representations: readonly MediaRepresentation[],
    capabilities?: CapabilityProfile | undefined,
    constraints?: RepresentationConstraints | undefined,
  ): readonly MediaRepresentation[] {
    const evaluations = representations.map((rep) =>
      RepresentationMatcher.evaluate(rep, capabilities, constraints),
    );

    const compatible = evaluations.filter((e) => e.isCompatible).map((e) => e.representation);

    return RepresentationMatcher.sort(compatible);
  }

  /**
   * Deterministically sorts representations (Stable, strict total ordering).
   * Primary: Height descending (highest resolution first)
   * Secondary: Total Bitrate descending
   * Tertiary: Version descending
   * Quaternary: Canonical Key ascending
   */
  static sort(representations: readonly MediaRepresentation[]): readonly MediaRepresentation[] {
    return [...representations].sort((a, b) => {
      const heightA = a.video?.height ?? (a.image?.height ?? 0);
      const heightB = b.video?.height ?? (b.image?.height ?? 0);
      if (heightA !== heightB) {
        return heightB - heightA;
      }

      const bitrateA = a.totalBitrateBps ?? (a.video?.bitrateBps ?? 0);
      const bitrateB = b.totalBitrateBps ?? (b.video?.bitrateBps ?? 0);
      if (bitrateA !== bitrateB) {
        return bitrateB - bitrateA;
      }

      if (a.identity.version !== b.identity.version) {
        return b.identity.version - a.identity.version;
      }

      return a.canonicalKey.localeCompare(b.canonicalKey);
    });
  }

  // ============================================================================
  // INTERNAL EVALUATORS
  // ============================================================================

  private static checkCodec(
    representation: MediaRepresentation,
    capabilities?: CapabilityProfile | undefined,
    constraints?: RepresentationConstraints | undefined,
  ): CompatibilityEvaluation {
    const videoCodec = representation.video?.codec;
    const audioCodec = representation.audio?.codec;

    // Check against explicit constraints first
    if (constraints?.supportedCodecs && constraints.supportedCodecs.length > 0) {
      if (videoCodec && !constraints.supportedCodecs.some((c) => videoCodec.startsWith(c) || c.startsWith(videoCodec))) {
        return { status: 'UNSUPPORTED', reason: `Video codec "${videoCodec}" not in constraint list` };
      }
      if (audioCodec && !constraints.supportedCodecs.some((c) => audioCodec.startsWith(c) || c.startsWith(audioCodec))) {
        return { status: 'UNSUPPORTED', reason: `Audio codec "${audioCodec}" not in constraint list` };
      }
    }

    // Check against capability profile
    if (!capabilities) {
      return { status: 'UNKNOWN', reason: 'No runtime capabilities provided' };
    }

    if (capabilities.supportedDecoders && capabilities.supportedDecoders.length > 0) {
      if (videoCodec) {
        const matches = capabilities.supportedDecoders.some(
          (d) => videoCodec.toLowerCase().startsWith(d.toLowerCase()) || d.toLowerCase().startsWith(videoCodec.toLowerCase()),
        );
        if (!matches) {
          return { status: 'UNSUPPORTED', reason: `Video codec "${videoCodec}" not supported by runtime decoders` };
        }
      }
      return { status: 'SUPPORTED' };
    }

    // If capabilities exist but decoders list is empty/unknown
    return { status: 'UNKNOWN', reason: 'Runtime decoder capabilities are unmeasured' };
  }

  private static checkContainer(
    representation: MediaRepresentation,
    constraints?: RepresentationConstraints | undefined,
  ): CompatibilityEvaluation {
    if (!constraints?.supportedContainers || constraints.supportedContainers.length === 0) {
      return { status: 'SUPPORTED' };
    }

    const container = representation.container;
    if (constraints.supportedContainers.includes(container)) {
      return { status: 'SUPPORTED' };
    }

    return { status: 'UNSUPPORTED', reason: `Container "${container}" not in supported containers` };
  }

  private static checkResolution(
    representation: MediaRepresentation,
    constraints?: RepresentationConstraints | undefined,
  ): CompatibilityEvaluation {
    const width = representation.video?.width ?? representation.image?.width;
    const height = representation.video?.height ?? representation.image?.height;

    if (width !== undefined && constraints?.maxWidth !== undefined) {
      if (width > constraints.maxWidth) {
        return { status: 'UNSUPPORTED', reason: `Width ${width}px exceeds maxWidth constraint ${constraints.maxWidth}px` };
      }
    }

    if (height !== undefined && constraints?.maxHeight !== undefined) {
      if (height > constraints.maxHeight) {
        return { status: 'UNSUPPORTED', reason: `Height ${height}px exceeds maxHeight constraint ${constraints.maxHeight}px` };
      }
    }

    return { status: 'SUPPORTED' };
  }

  private static checkBitrate(
    representation: MediaRepresentation,
    constraints?: RepresentationConstraints | undefined,
  ): CompatibilityEvaluation {
    const bitrate = representation.totalBitrateBps ?? representation.video?.bitrateBps;

    if (bitrate !== undefined && constraints?.maxBitrateBps !== undefined) {
      if (bitrate > constraints.maxBitrateBps) {
        return { status: 'UNSUPPORTED', reason: `Bitrate ${bitrate}bps exceeds maxBitrateBps constraint ${constraints.maxBitrateBps}bps` };
      }
    }

    return { status: 'SUPPORTED' };
  }

  private static checkFrameRate(
    representation: MediaRepresentation,
    constraints?: RepresentationConstraints | undefined,
  ): CompatibilityEvaluation {
    const fps = representation.video?.frameRate;

    if (fps !== undefined && constraints?.maxFrameRate !== undefined) {
      if (fps > constraints.maxFrameRate) {
        return { status: 'UNSUPPORTED', reason: `Frame rate ${fps}fps exceeds maxFrameRate constraint ${constraints.maxFrameRate}fps` };
      }
    }

    return { status: 'SUPPORTED' };
  }

  private static checkAudio(
    representation: MediaRepresentation,
    constraints?: RepresentationConstraints | undefined,
  ): CompatibilityEvaluation {
    if (constraints?.requireAudio) {
      if (!representation.audio && representation.mediaType !== 'audio') {
        return { status: 'UNSUPPORTED', reason: 'Audio is required by constraint but missing from representation' };
      }
    }

    if (constraints?.requireVideo) {
      if (!representation.video && representation.mediaType !== 'video') {
        return { status: 'UNSUPPORTED', reason: 'Video is required by constraint but missing from representation' };
      }
    }

    return { status: 'SUPPORTED' };
  }
}
