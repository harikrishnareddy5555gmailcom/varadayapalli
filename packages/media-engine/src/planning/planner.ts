/**
 * Universal Media Engine (VME) - Processing Planner
 * Concrete implementation of MediaPlannerPort.
 * Performs deterministic decision reasoning from MediaAnalysis, CapabilityProfile,
 * QualityPolicy, ResourcePolicy, and RetryPolicy to produce a declarative ProcessingPlan.
 * Does NOT perform encoding, decoding, or browser media processing.
 */

import type { MediaAnalysis } from '../analysis.js';
import type { CapabilityProfile } from '../capabilities.js';
import { VmeError } from '../errors.js';
import { createProcessingPlanId } from '../id.js';
import { VideoOrientationAuthority } from '../orientation/video-orientation.js';
import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan, TargetOutputSpec } from '../plan.js';
import type { QualityPolicy, QualityTargetPreset, ResourcePolicy } from '../policies.js';
import type { MediaPlannerPort, PlanInput } from '../ports/planner.port.js';

export type DeviceClass = 'HIGH_END' | 'MID_RANGE' | 'LOW_END' | 'UNKNOWN';
export type MotionClassification = 'HIGH_MOTION' | 'LOW_MOTION' | 'UNKNOWN';
export type ContentClassification =
  | 'talking_head'
  | 'landscape'
  | 'village_event'
  | 'dance'
  | 'sports'
  | 'screen_recording'
  | 'night_video'
  | 'high_motion'
  | 'low_motion'
  | 'generic';

export class ProcessingPlanner implements MediaPlannerPort {
  readonly planVersion = '1.0.0';

  async createPlan(input: PlanInput, context: OperationContext): Promise<ProcessingPlan> {
    context.throwIfCancelled();

    const analysis = input.analysis;
    const capabilities = input.capabilities ?? context.capabilities ?? {
      hasWebCodecs: true,
      supportedVideoCodecs: ['avc1.42E01E'],
      supportedAudioCodecs: ['mp4a.40.2'],
      maxVideoDimension: 4096,
      isHardwareAccelerated: true,
    };
    const qualityPolicy = input.qualityPolicy ?? {
      qualityTarget: 'standard',
      requireFrameIntegrity: true,
      requireAvSync: true,
    };
    const resourcePolicy = input.resourcePolicy ?? context.resourcePolicy ?? {
      maxConcurrency: 2,
      memoryBudgetBytes: 256 * 1024 * 1024,
    };
    const retryPolicy = input.retryPolicy ?? context.retryPolicy;

    const reasons: string[] = [];

    // 1. Device Classification
    const deviceClass = this.classifyDevice(capabilities);
    reasons.push(`Device classified as ${deviceClass}`);

    // 2. Compression Tier & Strategy
    const sizeBytes = analysis.sizeBytes ?? 0;
    const { strategy, fallbackStrategy } = this.determineCompressionStrategy(
      sizeBytes,
      qualityPolicy.qualityTarget,
      reasons,
    );

    // 3. Content & Motion Classification
    const classification = this.classifyContent(analysis, reasons);
    const motion = this.classifyMotion(analysis, reasons);

    // 4. Codec & Container Selection
    const codec = this.selectCodec(capabilities, qualityPolicy, reasons);
    const container = this.selectContainer(codec);

    // 5. Resolution Planning (Orientation-aware visual display geometry)
    let targetResolution = this.planResolution(
      analysis.resolution,
      analysis.orientationDegrees,
      qualityPolicy.qualityTarget,
      deviceClass,
      reasons,
    );

    // Apply explicit qualityPolicy targetResolution bounding if provided
    if (qualityPolicy.targetResolution) {
      const tr = qualityPolicy.targetResolution as any;
      let maxW: number | undefined = tr.width ?? tr.maxWidth;
      let maxH: number | undefined = tr.height ?? tr.maxHeight;
      if (maxW && maxH && targetResolution) {
        if (targetResolution.height > targetResolution.width && maxW > maxH) {
          const tmp = maxW;
          maxW = maxH;
          maxH = tmp;
        } else if (targetResolution.width > targetResolution.height && maxH > maxW) {
          const tmp = maxW;
          maxW = maxH;
          maxH = tmp;
        }
        const scale = Math.min(maxW / targetResolution.width, maxH / targetResolution.height, 1.0);
        if (scale < 1.0) {
          const scaledW = Math.round((targetResolution.width * scale) / 2) * 2;
          const scaledH = Math.round((targetResolution.height * scale) / 2) * 2;
          reasons.push(`Target resolution bounded by qualityPolicy to ${scaledW}x${scaledH}`);
          targetResolution = { width: scaledW, height: scaledH };
        }
      }
    }

    // 6. FPS Planning (Conservative & Motion Safe)
    let { targetFps, fpsAction } = this.planFps(
      analysis.frameRate,
      analysis.framePacing,
      motion,
      deviceClass,
      capabilities,
      reasons,
    );

    // Cap at 30 fps for balanced web/cloud distribution to prevent bitrate inflation
    if (targetFps && targetFps > 30 && qualityPolicy.qualityTarget !== 'maximum') {
      targetFps = 30;
      fpsAction = 'reduce';
      reasons.push('FPS capped at 30 to prevent excessive bitrate on high-fps source media');
    }

    // 7. Bitrate Planning
    let { targetBitrateBps, minBitrateBps, maxBitrateBps } = this.planBitrate(
      analysis,
      targetResolution,
      targetFps,
      qualityPolicy.qualityTarget,
      motion,
      reasons,
    );

    // Clamp by explicit policy target bitrate if provided
    if (qualityPolicy.targetBitrateRange?.targetBps) {
      targetBitrateBps = Math.min(targetBitrateBps, qualityPolicy.targetBitrateRange.targetBps);
      minBitrateBps = qualityPolicy.targetBitrateRange.minBps ?? Math.round(targetBitrateBps * 0.7);
      maxBitrateBps = qualityPolicy.targetBitrateRange.maxBps ?? Math.round(targetBitrateBps * 1.3);
      reasons.push(`Target bitrate clamped to qualityPolicy targetBps: ${targetBitrateBps}`);
    }

    // Clamp by duration-aware maxSizeBytes cap if provided
    const duration = analysis.durationSeconds ?? (context.metadata?.selectedSegment as any)?.endTimeSeconds;
    if (qualityPolicy.maxSizeBytes && duration && duration > 0) {
      const maxBpsFromSize = Math.round((qualityPolicy.maxSizeBytes * 8 * 0.85) / duration);
      if (maxBpsFromSize < targetBitrateBps) {
        targetBitrateBps = Math.max(1_000_000, maxBpsFromSize);
        minBitrateBps = Math.round(targetBitrateBps * 0.7);
        maxBitrateBps = Math.round(targetBitrateBps * 1.25);
        reasons.push(`Target bitrate capped to ${targetBitrateBps} to satisfy maxSizeBytes`);
      }
    }

    // 8. Audio Planning
    const explicitStripAudio =
      (context.metadata?.stripAudio as boolean | undefined) === true ||
      (qualityPolicy as unknown as Record<string, unknown>)?.stripAudio === true;

    let audioPreserved = false;
    if (explicitStripAudio) {
      audioPreserved = false;
      reasons.push('Audio stripped by explicit policy');
    } else if (analysis.mediaType === 'audio') {
      audioPreserved = true;
      reasons.push('Audio stream preserved (audio-only media)');
    } else if (analysis.audioStreams !== undefined) {
      if (analysis.audioStreams.length > 0) {
        audioPreserved = true;
        reasons.push('Audio stream definitively detected and preserved');
      } else {
        audioPreserved = false;
        reasons.push('No audio stream detected in source container');
      }
    } else {
      audioPreserved = true;
      reasons.push('Audio presence unanalyzed: preserving audio stream if present in container');
    }

    // 9. Trimmed Segment Handling & Validation
    const selectedSegment = context.metadata?.selectedSegment as
      { startTimeSeconds: number; endTimeSeconds: number } | undefined;
    if (selectedSegment) {
      const { startTimeSeconds, endTimeSeconds } = selectedSegment;
      const duration = analysis.durationSeconds;
      if (
        startTimeSeconds < 0 ||
        endTimeSeconds <= startTimeSeconds ||
        (duration !== undefined && endTimeSeconds > duration)
      ) {
        throw new VmeError({
          category: 'PLANNING',
          code: 'ERR_INVALID_SELECTED_SEGMENT',
          message: `Invalid selectedSegment: start ${startTimeSeconds}s, end ${endTimeSeconds}s (duration: ${duration ?? 'unknown'}s)`,
          operationId: context.operationId,
          isRetryable: false,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      reasons.push(
        `Trimmed segment selected: ${startTimeSeconds}s to ${endTimeSeconds}s (target window strictly set)`,
      );
    }

    // 10. Target Output Spec
    const targetOutput: TargetOutputSpec = {
      role: 'processed',
      format: container,
      ...(targetResolution ? { resolution: targetResolution } : {}),
      bitrateBps: targetBitrateBps,
    };

    // 11. Resource Budget & Constraints
    const resourceBudget = this.planResourceBudget(
      capabilities,
      deviceClass,
      resourcePolicy,
      sizeBytes,
    );
    const maxOutputSizeBytes = context.metadata?.maxOutputSizeBytes as number | undefined;

    const isProcessingRequired = strategy !== 'direct_upload';
    const sourceOrientation = VideoOrientationAuthority.normalize(analysis.orientationDegrees);

    const decisionMetadata: Record<string, unknown> = {
      plannerVersion: this.planVersion,
      deviceClass,
      classification,
      motion,
      fpsAction,
      targetFps,
      isProcessingRequired,
      observedSourceBitrateBps: analysis.bitrateBps ?? 'unknown',
      plannedTargetBitrateBps: targetBitrateBps,
      targetBitrateRangeBps: {
        min: minBitrateBps,
        target: targetBitrateBps,
        max: maxBitrateBps,
      },
      codec,
      container,
      audioPreserved,
      sourceOrientationDegrees: sourceOrientation,
      normalizedOrientationDegrees: 0,
      orientationDegrees: 0,
      ...(analysis.audioStreams?.[0]?.durationSeconds !== undefined && analysis.durationSeconds !== undefined
        ? { sourceAvDeltaSeconds: Math.abs(analysis.durationSeconds - analysis.audioStreams[0].durationSeconds) }
        : {}),
      ...(selectedSegment ? { selectedSegment } : {}),
      ...(maxOutputSizeBytes !== undefined ? { maxOutputSizeBytes } : {}),
      constraints: {
        minQualityThreshold: 0.75,
        durationToleranceMs: 100,
        audioSyncToleranceMs: 50,
        frameIntegrityRequired: qualityPolicy.requireFrameIntegrity,
        avSyncRequired: qualityPolicy.requireAvSync,
      },
      resourceBudget,
      reasons,
      priorities: [
        '1. Frame integrity',
        '2. Audio/video synchronization',
        '3. Duration preservation',
        '4. Playback compatibility',
        '5. Quality preservation',
        '6. Resource efficiency',
        '7. Compression speed',
      ],
    };

    return {
      id: createProcessingPlanId(`plan_${context.operationId}`),
      assetId: context.assetId,
      planVersion: this.planVersion,
      targetOutputs: [targetOutput],
      strategy,
      qualityPolicy,
      resourcePolicy,
      retryPolicy,
      capabilitiesUsed: {
        hasWebCodecs: capabilities.hasWebCodecs,
        hasWebWorkers: capabilities.hasWebWorkers,
        hasOffscreenCanvas: capabilities.hasOffscreenCanvas,
        hardwareAcceleration: capabilities.hardwareAcceleration,
      },
      ...(fallbackStrategy ? { fallbackStrategy } : {}),
      decisionMetadata,
      isImmutable: true,
    };
  }

  private classifyDevice(caps?: CapabilityProfile): DeviceClass {
    if (!caps || (caps.cpuCores === undefined && caps.memoryBudgetMb === undefined)) {
      return 'UNKNOWN';
    }

    const cores = caps.cpuCores ?? 2;
    const ram = caps.memoryBudgetMb ?? 2048;
    const isBatteryLow = caps.batteryLevel !== undefined && caps.batteryLevel < 0.2;

    if (isBatteryLow || cores < 4 || ram < 4096) {
      return 'LOW_END';
    }

    if (cores >= 8 || ram >= 8192) {
      return 'HIGH_END';
    }

    return 'MID_RANGE';
  }

  private determineCompressionStrategy(
    sizeBytes: number,
    preset: QualityTargetPreset,
    reasons: string[],
  ): { strategy: string; fallbackStrategy?: string } {
    const sizeMb = sizeBytes / (1024 * 1024);

    if (preset === 'custom') {
      reasons.push('Custom quality mode requested -> using custom_strategy');
      return { strategy: 'custom_strategy', fallbackStrategy: 'light_compression' };
    }

    if (sizeMb < 10) {
      reasons.push(
        `Source size (${sizeMb.toFixed(1)}MB < 10MB) -> direct_upload recommended to protect visual quality`,
      );
      return { strategy: 'direct_upload', fallbackStrategy: 'light_compression' };
    }

    if (sizeMb <= 30) {
      reasons.push(`Source size (${sizeMb.toFixed(1)}MB 10-30MB) -> light_compression recommended`);
      return { strategy: 'light_compression', fallbackStrategy: 'direct_upload' };
    }

    if (sizeMb <= 100) {
      reasons.push(
        `Source size (${sizeMb.toFixed(1)}MB 30-100MB) -> light_compression recommended`,
      );
      return { strategy: 'light_compression', fallbackStrategy: 'direct_upload' };
    }

    if (sizeMb <= 500) {
      reasons.push(
        `Source size (${sizeMb.toFixed(1)}MB 100-500MB) -> adaptive_compression recommended`,
      );
      return { strategy: 'adaptive_compression', fallbackStrategy: 'light_compression' };
    }

    reasons.push(
      `Source size (${sizeMb.toFixed(1)}MB > 500MB) -> high_resource_aware_compression recommended (no file size ceiling)`,
    );
    return {
      strategy: 'high_resource_aware_compression',
      fallbackStrategy: 'adaptive_compression',
    };
  }

  private classifyContent(analysis: MediaAnalysis, reasons: string[]): ContentClassification {
    const mime = analysis.mimeType?.toLowerCase() ?? '';
    const container = analysis.container?.toLowerCase() ?? '';

    if (mime.includes('png') || container.includes('screen') || mime.includes('webm')) {
      reasons.push('Content classified as screen_recording based on container/mime heuristic');
      return 'screen_recording';
    }

    if (analysis.resolution) {
      const orientation = VideoOrientationAuthority.normalize(analysis.orientationDegrees);
      const displayDims = VideoOrientationAuthority.getDisplayDimensions(
        analysis.resolution.width,
        analysis.resolution.height,
        orientation,
      );
      const aspectRatio = displayDims.width / displayDims.height;
      if (aspectRatio > 1.7) {
        reasons.push('Content classified as landscape based on aspect ratio > 1.7');
        return 'landscape';
      }
      if (aspectRatio < 0.65) {
        reasons.push('Content classified as portrait based on aspect ratio < 0.65');
        return 'talking_head';
      }
    }

    reasons.push('Content classified as generic due to insufficient domain metadata');
    return 'generic';
  }

  private classifyMotion(analysis: MediaAnalysis, reasons: string[]): MotionClassification {
    const fps = analysis.frameRate;
    const bitrate = analysis.bitrateBps;

    if (
      (fps !== undefined && fps >= 50 && bitrate !== undefined && bitrate >= 8000000) ||
      (bitrate !== undefined && bitrate >= 10000000)
    ) {
      reasons.push(
        `Motion classified HIGH_MOTION based on high FPS (${fps ?? 'unknown'}) and high bitrate (${bitrate} Bps)`,
      );
      return 'HIGH_MOTION';
    }

    if (fps !== undefined && fps <= 24 && (bitrate === undefined || bitrate < 2000000)) {
      reasons.push('Motion classified LOW_MOTION based on low FPS and bitrate');
      return 'LOW_MOTION';
    }

    reasons.push('Motion classified UNKNOWN due to missing or inconclusive motion signals');
    return 'UNKNOWN';
  }

  private selectCodec(
    caps: CapabilityProfile,
    qualityPolicy: QualityPolicy,
    reasons: string[],
  ): string {
    const encoders = caps.supportedEncoders ?? [];

    if (!caps.hasWebCodecs || encoders.length === 0) {
      reasons.push('Codec selected: h264 (fallback because WebCodecs encoders unavailable)');
      return 'h264';
    }

    if (qualityPolicy.qualityTarget === 'maximum' && encoders.includes('vp09.00.10.08')) {
      reasons.push('Codec selected: vp9 (maximum quality mode with VP9 encoder support)');
      return 'vp9';
    }

    reasons.push('Codec selected: h264 (default compatible baseline)');
    return 'h264';
  }

  private selectContainer(codec: string): string {
    return codec === 'vp9' ? 'webm' : 'mp4';
  }

  private planResolution(
    res: { readonly width: number; readonly height: number } | undefined,
    orientationDegrees: number | undefined,
    preset: QualityTargetPreset,
    deviceClass: DeviceClass,
    reasons: string[],
  ): { width: number; height: number } | undefined {
    if (!res) {
      reasons.push('Resolution: preserved (source resolution unknown)');
      return undefined;
    }

    const orientation = VideoOrientationAuthority.normalize(orientationDegrees);
    const displayDims = VideoOrientationAuthority.getDisplayDimensions(
      res.width,
      res.height,
      orientation,
    );
    const { width, height } = displayDims;
    const isPortrait = height > width;
    const minDim = Math.min(width, height);

    let maxTargetMinDim = 1080;
    if (preset === 'fast' || deviceClass === 'LOW_END') {
      maxTargetMinDim = 720;
    } else if (preset === 'maximum' && deviceClass === 'HIGH_END') {
      maxTargetMinDim = 2160;
    }

    if (minDim <= maxTargetMinDim) {
      reasons.push(
        `Resolution preserved (${width}x${height}): below or equal to max target threshold (${maxTargetMinDim}p)`,
      );
      return { width, height };
    }

    const scale = maxTargetMinDim / minDim;
    const targetWidth = Math.round((width * scale) / 2) * 2;
    const targetHeight = Math.round((height * scale) / 2) * 2;

    reasons.push(
      `Resolution scaled down to ${targetWidth}x${targetHeight} (${isPortrait ? 'portrait' : 'landscape'})`,
    );
    return { width: targetWidth, height: targetHeight };
  }

  private planFps(
    fps: number | undefined,
    framePacing: string | undefined,
    motion: MotionClassification,
    deviceClass: DeviceClass,
    caps: CapabilityProfile,
    reasons: string[],
  ): { targetFps?: number; fpsAction: 'preserve' | 'reduce' | 'defer' } {
    if (fps === undefined) {
      reasons.push('FPS action: defer (source FPS unknown)');
      return { fpsAction: 'defer' };
    }

    if (framePacing === 'vfr') {
      reasons.push(`FPS action: preserve (VFR pacing preserved at ${fps} FPS)`);
      return { targetFps: fps, fpsAction: 'preserve' };
    }

    // Motion quality takes precedence over processing speed per policy priorities.
    // If motion is HIGH_MOTION, preserve 60 FPS even on LOW_END devices or low battery.
    if (motion === 'HIGH_MOTION' && fps >= 50) {
      reasons.push(
        `FPS action: preserve (${fps} FPS preserved for HIGH_MOTION content despite resource constraints)`,
      );
      return { targetFps: fps, fpsAction: 'preserve' };
    }

    if (
      fps > 30 &&
      (deviceClass === 'LOW_END' || (caps.batteryLevel !== undefined && caps.batteryLevel < 0.2))
    ) {
      reasons.push(
        `FPS action: reduce (60 FPS reduced to 30 FPS due to ${deviceClass} device / low battery)`,
      );
      return { targetFps: 30, fpsAction: 'reduce' };
    }

    reasons.push(`FPS action: preserve (${fps} FPS preserved)`);
    return { targetFps: fps, fpsAction: 'preserve' };
  }

  private planBitrate(
    analysis: MediaAnalysis,
    res: { width: number; height: number } | undefined,
    fps: number | undefined,
    preset: QualityTargetPreset,
    motion: MotionClassification,
    reasons: string[],
  ): { targetBitrateBps: number; minBitrateBps: number; maxBitrateBps: number } {
    const observedBitrate = analysis.bitrateBps;
    const width = res?.width ?? analysis.resolution?.width ?? 1280;
    const height = res?.height ?? analysis.resolution?.height ?? 720;
    const pixels = width * height;
    const targetFps = fps ?? 30;

    let baseBpp = 0.07;
    if (preset === 'fast') baseBpp = 0.05;
    if (preset === 'maximum') baseBpp = 0.1;
    if (motion === 'HIGH_MOTION') baseBpp *= 1.3;

    let calculatedTarget = Math.round(pixels * targetFps * baseBpp);

    if (observedBitrate && observedBitrate < calculatedTarget) {
      calculatedTarget = observedBitrate;
    }

    const minBitrate = Math.round(calculatedTarget * 0.7);
    const maxBitrate = Math.round(calculatedTarget * 1.4);

    reasons.push(
      `Planned target bitrate: ${calculatedTarget} Bps (range: ${minBitrate}-${maxBitrate} Bps)`,
    );
    return {
      targetBitrateBps: calculatedTarget,
      minBitrateBps: minBitrate,
      maxBitrateBps: maxBitrate,
    };
  }

  private planResourceBudget(
    caps: CapabilityProfile,
    deviceClass: DeviceClass,
    policy: ResourcePolicy,
    sizeBytes: number,
  ): Record<string, unknown> {
    const cpuCores = caps.cpuCores ?? 2;
    let maxConcurrency = Math.min(cpuCores, policy.maxConcurrency);

    const sizeMb = sizeBytes / (1024 * 1024);
    const isLargeMedia = sizeMb > 500;

    if (isLargeMedia) {
      maxConcurrency = Math.min(2, maxConcurrency);
    }

    let cpuIntensity = 'medium';
    if (deviceClass === 'LOW_END' || policy.cpuPreference === 'efficiency') cpuIntensity = 'low';
    if (deviceClass === 'HIGH_END' && policy.cpuPreference === 'performance' && !isLargeMedia)
      cpuIntensity = 'high';

    let networkSensitivity = 'low';
    if (caps.networkType === 'cellular') networkSensitivity = 'medium';

    return {
      maxConcurrency,
      cpuIntensity,
      memoryBudgetMb: caps.memoryBudgetMb ?? policy.memoryBudgetMb ?? 512,
      networkSensitivity,
      processingPriority: deviceClass === 'LOW_END' ? 'low' : 'normal',
      ...(isLargeMedia
        ? {
            largeMediaMode: 'stream_oriented',
            chunkingRecommended: true,
            memoryCeilingMb: 1024,
          }
        : {}),
    };
  }
}
