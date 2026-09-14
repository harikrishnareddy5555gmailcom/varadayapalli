/**
 * src/services/media/vme-engine.ts
 *
 * Village Connect Hub — VME V3.2 Integration Adapter
 *
 * Thin integration layer around the public @universal-media-engine/media-engine API.
 * Provides:
 * - VME engine lifecycle management
 * - Hardware capability probing
 * - Standardized video compression orchestration with structured [VME] diagnostic logging
 * - Robust artifact payload to Blob extraction
 * - Real-time progress forwarding
 * - Safe error normalization
 *
 * Rules:
 * - Framework-independent media operations only.
 * - Zero Village business logic.
 * - Uses only public exports from @universal-media-engine/media-engine.
 */

import {
  MediaEngine,
  BrowserCapabilityDetector,
  BrowserSourceAdapter,
  VmeError,
  getEngineInfo,
  type CapabilityProfile,
  type QualityPolicy,
  type OperationProgress,
  type OperationOrchestrationResult,
  type ValidationResult,
  type MediaAnalysis,
  type MediaSegment,
  type MediaArtifact,
  type EngineProcessingResult,
} from '@universal-media-engine/media-engine';

export { MediaEngine, BrowserCapabilityDetector, VmeError, getEngineInfo };
export type { CapabilityProfile, QualityPolicy, OperationProgress, OperationOrchestrationResult, ValidationResult, MediaAnalysis, MediaSegment };

export interface VmeVideoInputMetadata {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds?: number;
  width?: number;
  height?: number;
  fps?: number;
  codec?: string;
  hasAudio?: boolean;
  audioDurationSeconds?: number;
}

export interface VmeVideoOutputMetadata {
  outputMimeType: string;
  outputSizeBytes: number;
  reductionPercentage: number;
  compressionRatio: number;
  durationSeconds?: number;
  width?: number;
  height?: number;
  fps?: number;
  codec?: string;
  hasAudio?: boolean;
  validated: boolean;
  validationStatus: string;
}

export interface VmeProcessingDiagnostics {
  startTime: number;
  endTime: number;
  durationMs: number;
  hardwareAccelerated: boolean;
  progressEventsCount: number;
  lastProgressPercentage?: number;
  artifactReceived?: boolean;
  artifactType?: string;
  payloadType?: string;
  input: VmeVideoInputMetadata;
  output?: VmeVideoOutputMetadata;
}

export interface VmeCompressVideoOptions {
  qualityPolicy: QualityPolicy;
  signal?: AbortSignal;
  onProgress?: (percentage: number) => void;
  selectedSegment?: MediaSegment;
  jobId?: string;
}

export interface VmeCompressVideoResult {
  success: boolean;
  file?: File;
  diagnostics: VmeProcessingDiagnostics;
  orchestrationResult?: OperationOrchestrationResult;
  validationResult?: ValidationResult;
  error?: {
    message: string;
    category?: string;
    code?: string;
    isVmeError: boolean;
    raw: unknown;
  };
}

let engineInstance: MediaEngine | null = null;
let detectorInstance: BrowserCapabilityDetector | null = null;

/**
 * Returns a lazily-initialized, singleton MediaEngine instance configured with default browser adapters.
 */
export function getVmeEngine(): MediaEngine {
  if (!engineInstance) {
    const info = getEngineInfo();
    console.info(`[VME][INTEGRATION] Initializing ${info.name} v${info.version}`);
    engineInstance = MediaEngine.createDefaultBrowserEngine({
      backendPreference: 'direct',
      enableWorker: false,
    });
  }
  return engineInstance;
}

/**
 * Allows injecting a test or custom MediaEngine instance.
 */
export function setVmeEngineForTest(engine: MediaEngine | null): void {
  engineInstance = engine;
}

/**
 * Returns a lazily-initialized BrowserCapabilityDetector instance.
 */
export function getVmeCapabilityDetector(): BrowserCapabilityDetector {
  if (!detectorInstance) {
    detectorInstance = new BrowserCapabilityDetector();
  }
  return detectorInstance;
}

/**
 * Allows injecting a test capability detector.
 */
export function setVmeCapabilityDetectorForTest(detector: BrowserCapabilityDetector | null): void {
  detectorInstance = detector;
}

/**
 * Probes browser capabilities via VME BrowserCapabilityDetector.
 */
export async function probeVmeCapabilities(): Promise<CapabilityProfile & { hasHardwareAcceleration: boolean; supportedCodecs: string[] }> {
  const detector = getVmeCapabilityDetector();
  const profile = await detector.detect();
  const supportedCodecs = (profile as any).supportedCodecs ?? profile.supportedEncoders ?? [];
  const hasHardwareAcceleration = profile.hardwareAcceleration !== 'none';
  console.info('[VME][CAPABILITY] Browser capability profile resolved:', {
    hasWebCodecs: profile.hasWebCodecs,
    hasHardwareAcceleration,
    supportedCodecs,
    maxVideoDimension: (profile as any).maxVideoDimension ?? 'auto',
  });
  return Object.assign(profile, {
    hasHardwareAcceleration,
    supportedCodecs,
  });
}

/**
 * Robustly extracts a standard browser Blob from any valid VME MediaArtifact or EngineProcessingResult.
 */
export async function extractBlobFromVmeResult(
  result: OperationOrchestrationResult | (EngineProcessingResult & OperationOrchestrationResult),
  primaryArtifact?: MediaArtifact
): Promise<{ blob: Blob; mimeType: string; payloadType: string }> {
  // Strategy 1: Use toBlob() helper if available directly on EngineProcessingResult
  if ('toBlob' in result && typeof (result as any).toBlob === 'function') {
    try {
      const blob = await (result as any).toBlob();
      if (blob instanceof Blob && blob.size > 0) {
        return {
          blob,
          mimeType: blob.type || result.artifact?.mimeType || 'video/mp4',
          payloadType: 'EngineProcessingResult.toBlob()',
        };
      }
    } catch (e) {
      console.warn('[VME][OUTPUT] toBlob() call on result failed, trying artifact payload extraction:', e);
    }
  }

  const artifact = primaryArtifact ?? result.processingResult?.producedArtifacts?.[0] ?? (result as any).artifact;
  if (!artifact) {
    throw new Error('VME processing result contained no artifacts to extract');
  }

  const defaultMime = artifact.mimeType || 'video/mp4';

  // Strategy 2: Direct Blob on payload
  if (artifact.payload && 'blob' in artifact.payload && (artifact.payload as any).blob instanceof Blob) {
    const rawBlob = (artifact.payload as any).blob as Blob;
    if (rawBlob.size > 0) {
      return {
        blob: rawBlob,
        mimeType: rawBlob.type || defaultMime,
        payloadType: 'artifact.payload.blob',
      };
    }
  }

  // Strategy 3: ByteReadablePayload via readRange
  if (artifact.payload && typeof artifact.payload.readRange === 'function') {
    const size = artifact.sizeBytes || artifact.payload.sizeBytes;
    if (size > 0) {
      const bytes = await artifact.payload.readRange(0, size);
      const blob = new Blob([bytes], { type: defaultMime });
      return {
        blob,
        mimeType: defaultMime,
        payloadType: 'artifact.payload.readRange()',
      };
    }
  }

  // Strategy 4: Stream on payload
  if (artifact.payload && typeof artifact.payload.getStream === 'function') {
    const stream = artifact.payload.getStream();
    const response = new Response(stream);
    const blob = await response.blob();
    if (blob.size > 0) {
      return {
        blob: new Blob([await blob.arrayBuffer()], { type: defaultMime }),
        mimeType: defaultMime,
        payloadType: 'artifact.payload.getStream()',
      };
    }
  }

  // Strategy 5: Metadata blob (test mocks)
  const metaBlob =
    (artifact.metadata?.blob as Blob | undefined) ??
    (artifact.metadata?.payload as Blob | undefined);
  if (metaBlob instanceof Blob && metaBlob.size > 0) {
    return {
      blob: metaBlob,
      mimeType: metaBlob.type || defaultMime,
      payloadType: 'artifact.metadata.blob',
    };
  }

  throw new Error(
    `VME artifact did not contain a valid OutputPayload or Blob (artifact role: ${artifact.role}, size: ${artifact.sizeBytes})`
  );
}

/**
 * Core VME video compression execution with complete structured diagnostics and validation.
 */
export async function compressVideoWithVme(
  file: File,
  options: VmeCompressVideoOptions
): Promise<VmeCompressVideoResult> {
  const startTime = performance.now();
  const engine = getVmeEngine();
  const source = BrowserSourceAdapter.fromFile(file);

  const inputMeta: VmeVideoInputMetadata = {
    fileName: file.name,
    mimeType: file.type || 'video/mp4',
    fileSizeBytes: file.size,
  };

  const diagnostics: VmeProcessingDiagnostics = {
    startTime,
    endTime: startTime,
    durationMs: 0,
    hardwareAccelerated: false,
    progressEventsCount: 0,
    input: inputMeta,
  };

  try {
    // 1. Check capability
    const caps = await probeVmeCapabilities();
    diagnostics.hardwareAccelerated = caps.hardwareAcceleration !== "none";

    if (!caps.hasWebCodecs) {
      const err = new Error('WebCodecs is not supported in this browser environment');
      console.warn('[VME][CAPABILITY] WebCodecs unsupported. Cannot execute VME transcoding pipeline.');
      diagnostics.endTime = performance.now();
      diagnostics.durationMs = diagnostics.endTime - startTime;
      return {
        success: false,
        diagnostics,
        error: {
          message: err.message,
          category: 'CAPABILITY_ERROR',
          isVmeError: false,
          raw: err,
        },
      };
    }

    // 2. Pre-Analyze source
    console.info('[VME][ANALYZE] Starting pre-analysis for video:', {
      fileName: file.name,
      sizeBytes: file.size,
      mimeType: file.type,
    });

    try {
      const analysis: MediaAnalysis = await engine.analyze(source, { signal: options.signal });
      const duration = analysis.durationSeconds ?? (analysis as any).video?.durationSeconds;
      const width = analysis.resolution?.width ?? (analysis as any).video?.width;
      const height = analysis.resolution?.height ?? (analysis as any).video?.height;
      const fps = (analysis as any).frameRate ?? (analysis as any).video?.frameRate;
      const codec = (analysis as any).codec ?? (analysis as any).video?.codec;

      if (duration != null) inputMeta.durationSeconds = duration;
      if (width != null) inputMeta.width = width;
      if (height != null) inputMeta.height = height;
      if (fps != null) inputMeta.fps = fps;
      if (codec != null) inputMeta.codec = codec;

      if ((analysis as any).audio || (analysis as any).audioStreams?.length) {
        inputMeta.hasAudio = true;
        inputMeta.audioDurationSeconds = (analysis as any).audio?.durationSeconds ?? analysis.durationSeconds;
      }
      console.info('[VME][ANALYZE] Pre-analysis complete:', inputMeta);
    } catch (analysisErr) {
      console.warn('[VME][ANALYZE] Optional pre-analysis failed, continuing to process:', analysisErr);
    }

    // 3. Process with VME
    console.info('[VME][PROCESS] Starting VME transcoding execution with policy:', {
      qualityTarget: options.qualityPolicy.qualityTarget,
      targetResolution: options.qualityPolicy.targetResolution,
      targetBitrateRange: options.qualityPolicy.targetBitrateRange,
      selectedSegment: options.selectedSegment,
    });

    const orchestrationResult = await engine.process(source, {
      signal: options.signal,
      qualityPolicy: options.qualityPolicy,
      selectedSegment: options.selectedSegment,
      metadata: options.selectedSegment ? { selectedSegment: options.selectedSegment } : undefined,
      onProgress: (progress: OperationProgress) => {
        diagnostics.progressEventsCount += 1;
        if (typeof progress.percentage === 'number') {
          const clamped = Math.max(0, Math.min(99, Math.round(progress.percentage)));
          diagnostics.lastProgressPercentage = clamped;
          if (options.onProgress) {
            options.onProgress(clamped);
          }
        }
      },
    });

    if (options.signal?.aborted) {
      throw new Error('Cancelled by user');
    }

    // 4. Extract Produced Artifacts
    const artifacts = orchestrationResult.processingResult?.producedArtifacts;
    const primaryArtifact = artifacts?.[0];
    diagnostics.artifactReceived = !!primaryArtifact;
    diagnostics.artifactType = primaryArtifact?.role;

    const { blob: rawBlob, mimeType: outputMime, payloadType } = await extractBlobFromVmeResult(
      orchestrationResult,
      primaryArtifact
    );
    diagnostics.payloadType = payloadType;

    // 5. Validate Output Artifact
    console.info('[VME][VALIDATION] Validating VME processed output artifact...');
    const validationResult = await engine.validate(orchestrationResult.processingResult, {
      signal: options.signal,
      metadata: options.selectedSegment ? { selectedSegment: options.selectedSegment } : undefined,
    });

    console.info('[VME][VALIDATION] Validation result:', {
      status: validationResult.status,
      issueCount: validationResult.issues?.length ?? 0,
    });

    if (validationResult.status === 'INVALID') {
      throw new Error(
        `VME output validation failed with status INVALID: ${validationResult.issues?.map(i => i.message).join('; ') || 'Unknown validation defect'}`
      );
    }

    // 6. Assemble Output File & Output Metadata
    const isWebm = outputMime.includes('webm');
    const ext = isWebm ? '.webm' : '.mp4';
    const safeName = (file.name || `video${ext}`).replace(/\.[^/.]+$/, '') + ext;
    const outputFile = new File([rawBlob], safeName, { type: outputMime });

    diagnostics.endTime = performance.now();
    diagnostics.durationMs = diagnostics.endTime - startTime;

    const sizeSaved = file.size - outputFile.size;
    const reductionPercentage = file.size > 0 ? (sizeSaved / file.size) * 100 : 0;
    const compressionRatio = outputFile.size > 0 ? file.size / outputFile.size : 1;

    const outputMeta: VmeVideoOutputMetadata = {
      outputMimeType: outputMime,
      outputSizeBytes: outputFile.size,
      reductionPercentage: Number(reductionPercentage.toFixed(2)),
      compressionRatio: Number(compressionRatio.toFixed(2)),
      durationSeconds: inputMeta.durationSeconds,
      width: options.qualityPolicy.targetResolution?.maxWidth ?? inputMeta.width,
      height: options.qualityPolicy.targetResolution?.maxHeight ?? inputMeta.height,
      fps: inputMeta.fps,
      codec: isWebm ? 'vp09.00.10.08' : 'avc1.42E01E',
      hasAudio: inputMeta.hasAudio,
      validated: validationResult.status === 'VALID' || validationResult.status === 'VALID_WITH_WARNINGS',
      validationStatus: validationResult.status,
    };
    diagnostics.output = outputMeta;

    console.info('[VME][OUTPUT]', {
      inputBytes: inputMeta.fileSizeBytes,
      outputBytes: outputMeta.outputSizeBytes,
      reductionPercent: outputMeta.reductionPercentage,
      compressionRatio: outputMeta.compressionRatio,
      durationMs: Number(diagnostics.durationMs.toFixed(1)),
      resolution: `${outputMeta.width ?? 'unknown'}x${outputMeta.height ?? 'unknown'}`,
      hasAudio: outputMeta.hasAudio ?? false,
      validated: outputMeta.validated,
      payloadType: diagnostics.payloadType,
      progressEvents: diagnostics.progressEventsCount,
    });

    return {
      success: true,
      file: outputFile,
      diagnostics,
      orchestrationResult,
      validationResult,
    };
  } catch (err: unknown) {
    diagnostics.endTime = performance.now();
    diagnostics.durationMs = diagnostics.endTime - startTime;

    if (
      options.signal?.aborted ||
      (err instanceof VmeError && err.category === 'CANCELLATION') ||
      (err instanceof Error && err.message === 'Cancelled by user')
    ) {
      console.info('[VME][PROCESS] Operation cancelled by user signal');
      throw err instanceof Error ? err : new Error('Cancelled by user');
    }

    const isVme = err instanceof VmeError;
    const errorDetails = {
      message: err instanceof Error ? err.message : String(err),
      category: isVme ? err.category : undefined,
      code: isVme ? err.code : undefined,
      isVmeError: isVme,
      raw: err,
    };

    console.error('[VME][ERROR] VME video processing failed:', errorDetails);

    return {
      success: false,
      diagnostics,
      error: errorDetails,
    };
  }
}

/**
 * Diagnostic logger for playback events and frame observation.
 */
export function logVmePlaybackDiagnostic(
  event: 'PLAYBACK' | 'FRAME' | 'BUFFER' | 'AUDIO',
  details: Record<string, unknown>
): void {
  console.info(`[VME][${event}]`, details);
}
