/**
 * Universal Media Engine (VME) - Source-Aware Rendition Planner (V2.5)
 * Derives deterministic, aspect-ratio preserving rendition targets without blind upscaling,
 * enforces constraints, and deduplicates against existing certified catalog representations.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import { createRepresentationId } from '../id.js';
import type { RepresentationCatalog } from '../representation/representation-catalog.js';
import type {
  MediaRepresentation,
  RepresentationContainer,
} from '../representation/representation-types.js';
import type {
  LadderPreset,
  RenditionConstraints,
  RenditionPlan,
  RenditionTarget,
  RequestedRenditionSpec,
} from './rendition-types.js';

export class RenditionPlanner {
  private static readonly STANDARD_HEIGHTS = [2160, 1440, 1080, 720, 480, 360, 240] as const;

  /**
   * Plans and derives deterministic RenditionTargets for a RenditionPlan.
   */
  static plan(
    plan: RenditionPlan,
    catalog?: RepresentationCatalog | undefined,
  ): readonly RenditionTarget[] {
    RenditionPlanner.validatePlan(plan);

    const sourceAnalysis = plan.sourceAnalysis;
    const constraints = plan.constraints ?? {};
    const allowUpscaling = Boolean(constraints.allowUpscaling);
    const maxRenditions = Math.max(1, Math.min(constraints.maxRenditions ?? 6, 12));

    const sourceWidth = sourceAnalysis?.resolution?.width ?? 1920;
    const sourceHeight = sourceAnalysis?.resolution?.height ?? 1080;
    const sourceFps = sourceAnalysis?.frameRate ?? 30;
    const sourceBitrate = sourceAnalysis?.bitrateBps ?? 6_000_000;
    const sourceCodec = sourceAnalysis?.codec ?? constraints.preferredCodec ?? 'avc1.640028';
    const sourceContainer: RepresentationContainer = (sourceAnalysis?.container as RepresentationContainer) ?? constraints.preferredContainer ?? 'mp4';
    const sourceAudioBitrate = constraints.audioBitrateBps ?? 128_000;

    const aspectRatio = sourceWidth > 0 && sourceHeight > 0 ? sourceWidth / sourceHeight : 16 / 9;

    // 1. Determine requested heights / specifications
    const requestedSpecs = RenditionPlanner.getRequestedSpecs(plan, sourceHeight);

    const rawTargets: RenditionTarget[] = [];
    const seenHeights = new Set<number>();

    for (const spec of requestedSpecs) {
      const targetHeight = spec.targetHeight;
      if (!Number.isFinite(targetHeight) || targetHeight <= 0) {
        continue;
      }

      // Check upscaling rule
      const isUpscaling = targetHeight > sourceHeight;
      if (isUpscaling && !allowUpscaling) {
        // Skip upscaling candidate
        continue;
      }

      // Skip duplicate heights in same plan
      if (seenHeights.has(targetHeight)) {
        continue;
      }
      seenHeights.add(targetHeight);

      // Calculate width maintaining exact aspect ratio, rounded to even number
      let targetWidth = spec.targetWidth;
      if (targetWidth === undefined || targetWidth <= 0) {
        targetWidth = Math.max(2, Math.round(targetHeight * aspectRatio) & ~1);
      } else {
        targetWidth = Math.round(targetWidth) & ~1;
      }

      // Check dimension constraints
      if (constraints.minWidth !== undefined && targetWidth < constraints.minWidth) continue;
      if (constraints.maxWidth !== undefined && targetWidth > constraints.maxWidth) continue;
      if (constraints.minHeight !== undefined && targetHeight < constraints.minHeight) continue;
      if (constraints.maxHeight !== undefined && targetHeight > constraints.maxHeight) continue;

      const frameRate = Math.min(spec.frameRate ?? sourceFps, constraints.maxFrameRate ?? sourceFps);
      const codec = spec.codec ?? sourceCodec;
      const container = spec.container ?? sourceContainer;

      // Calculate bitrate based on resolution scale and source bitrate
      const videoBitrateBps = RenditionPlanner.deriveVideoBitrate(
        targetWidth,
        targetHeight,
        sourceWidth,
        sourceHeight,
        sourceBitrate,
        spec.bitrateBps,
        constraints,
      );

      const audioBitrateBps = spec.audioBitrateBps ?? sourceAudioBitrate;
      const totalBitrateBps = videoBitrateBps + audioBitrateBps;

      const label = spec.label ?? `${targetHeight}p`;
      const repId = spec.representationId ?? createRepresentationId(`rep_${targetHeight}p`);

      const target: RenditionTarget = {
        targetId: `target_${plan.planId}_${targetHeight}p_${rawTargets.length + 1}`,
        representationId: repId,
        label,
        mediaType: 'video',
        container,
        width: targetWidth,
        height: targetHeight,
        frameRate,
        codec,
        videoBitrateBps,
        audioBitrateBps,
        totalBitrateBps,
        qualityTier: spec.qualityTier ?? (targetHeight >= 1080 ? 'high' : targetHeight >= 720 ? 'medium' : 'low'),
        priority: spec.priority ?? (isUpscaling ? 10 : targetHeight),
        isUpscaling,
      };

      rawTargets.push(target);
    }

    // 2. Sort deterministically (Height desc, Total Bitrate desc, Priority desc, Label asc)
    const sortedTargets = RenditionPlanner.sortTargets(rawTargets);

    // 3. Bound target count
    const boundedTargets = sortedTargets.slice(0, maxRenditions);

    // 4. Catalog Deduplication Check
    if (catalog && !catalog.isDisposed) {
      const certifiedReps = catalog.getCertified(plan.assetId);
      return boundedTargets.map((target) => {
        const existing = RenditionPlanner.findMatchingCertified(target, certifiedReps);
        if (existing) {
          return {
            ...target,
            isAlreadyCertified: true,
            existingRepresentation: existing,
          };
        }
        return target;
      });
    }

    return boundedTargets;
  }

  /**
   * Sorts rendition targets with strict total ordering.
   */
  static sortTargets(targets: readonly RenditionTarget[]): readonly RenditionTarget[] {
    return [...targets].sort((a, b) => {
      if (a.height !== b.height) {
        return b.height - a.height; // Height descending
      }
      if (a.totalBitrateBps !== b.totalBitrateBps) {
        return b.totalBitrateBps - a.totalBitrateBps; // Bitrate descending
      }
      if (a.priority !== b.priority) {
        return b.priority - a.priority; // Priority descending
      }
      return a.label.localeCompare(b.label);
    });
  }

  // ============================================================================
  // INTERNAL DERIVATION HELPERS
  // ============================================================================

  private static getRequestedSpecs(plan: RenditionPlan, sourceHeight: number): readonly RequestedRenditionSpec[] {
    if (plan.requestedTargets && plan.requestedTargets.length > 0) {
      return plan.requestedTargets;
    }

    const preset: LadderPreset = plan.ladderPreset ?? 'standard_vod';

    switch (preset) {
      case 'low_latency':
        return [720, 480, 360]
          .filter((h) => h <= sourceHeight || plan.constraints?.allowUpscaling)
          .map((h) => ({ targetHeight: h }));

      case 'high_fidelity':
        return [2160, 1440, 1080, 720]
          .filter((h) => h <= sourceHeight || plan.constraints?.allowUpscaling)
          .map((h) => ({ targetHeight: h, qualityTier: 'high' }));

      case 'standard_vod':
      default: {
        const candidates = RenditionPlanner.STANDARD_HEIGHTS.filter(
          (h) => h <= sourceHeight || plan.constraints?.allowUpscaling,
        );

        // If sourceHeight is not in standard list (e.g. 900p or 540p), include sourceHeight itself as top rendition
        const specs: RequestedRenditionSpec[] = [];
        if (!RenditionPlanner.STANDARD_HEIGHTS.includes(sourceHeight as any) && sourceHeight > 240) {
          specs.push({ targetHeight: sourceHeight, label: `${sourceHeight}p (Source Match)` });
        }

        for (const h of candidates) {
          specs.push({ targetHeight: h });
        }

        return specs;
      }
    }
  }

  private static deriveVideoBitrate(
    targetWidth: number,
    targetHeight: number,
    sourceWidth: number,
    sourceHeight: number,
    sourceBitrateBps: number,
    explicitBitrateBps: number | undefined,
    constraints: RenditionConstraints,
  ): number {
    if (explicitBitrateBps !== undefined && explicitBitrateBps > 0) {
      let b = explicitBitrateBps;
      if (constraints.minBitrateBps) b = Math.max(b, constraints.minBitrateBps);
      if (constraints.maxBitrateBps) b = Math.min(b, constraints.maxBitrateBps);
      return b;
    }

    // Adaptive pixel-ratio scaling with square-root dampening to preserve quality at lower resolutions
    const sourcePixels = Math.max(1, sourceWidth * sourceHeight);
    const targetPixels = Math.max(1, targetWidth * targetHeight);
    const pixelRatio = targetPixels / sourcePixels;

    // Dampened scaling: bitrate proportional to pixelRatio^0.75
    const scalingFactor = Math.min(1.0, Math.pow(pixelRatio, 0.75));
    let calculated = Math.round(sourceBitrateBps * scalingFactor);

    // Apply baseline minimums and constraint bounds
    calculated = Math.max(200_000, calculated);

    if (constraints.minBitrateBps !== undefined) {
      calculated = Math.max(calculated, constraints.minBitrateBps);
    }
    if (constraints.maxBitrateBps !== undefined) {
      calculated = Math.min(calculated, constraints.maxBitrateBps);
    }

    return calculated;
  }

  private static findMatchingCertified(
    target: RenditionTarget,
    certifiedList: readonly MediaRepresentation[],
  ): MediaRepresentation | undefined {
    return certifiedList.find((rep) => {
      if (rep.mediaType !== target.mediaType) return false;
      if (rep.container !== target.container) return false;
      if (rep.video && (rep.video.width !== target.width || rep.video.height !== target.height)) return false;
      return true;
    });
  }

  private static validatePlan(plan: RenditionPlan): void {
    if (!plan) {
      throw new Error('Rendition plan is required');
    }
    if (!plan.planId || typeof plan.planId !== 'string' || plan.planId.trim() === '') {
      throw new Error('Rendition plan requires a valid non-empty planId');
    }
    if (!plan.assetId || typeof plan.assetId !== 'string' || plan.assetId.trim() === '') {
      throw new Error('Rendition plan requires a valid non-empty assetId');
    }
  }
}
