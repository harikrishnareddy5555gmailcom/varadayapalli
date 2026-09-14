/**
 * Universal Media Engine (VME) - ProcessingBackend SPI
 * Framework-independent, multi-media processing backend abstraction.
 */

import type { MediaAnalysis } from '../analysis.js';
import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan } from '../plan.js';
import type { VideoTranscoderPort } from '../ports/video-transcoder.port.js';
import type { MediaRuntime } from '../runtime/media-runtime.js';
import type { MediaPayload, OutputPayload } from '../source.js';
import type { TranscodePerformanceMetrics } from '../validation.js';

export type SupportedMediaKind = 'video' | 'audio' | 'image' | 'gif';

export interface BackendCapabilities {
  readonly backendId: string;
  readonly backendName: string;
  readonly supportedMediaKinds: readonly SupportedMediaKind[];
  readonly supportedVideoCodecs: readonly string[];
  readonly supportedAudioCodecs: readonly string[];
  readonly supportedImageFormats: readonly string[];
  readonly supportedContainers: readonly string[];
  readonly isHardwareAccelerated: boolean;
  readonly runsOffMainThread: boolean;
  readonly supportsZeroCopy: boolean;
  readonly maxConcurrentOperations: number;
}

export interface BackendTranscodeRequest {
  readonly payload: MediaPayload;
  readonly plan: ProcessingPlan;
  readonly context: OperationContext;
  readonly segment?: { readonly startTimeSeconds: number; readonly endTimeSeconds: number };
}

export interface BackendTranscodeResult {
  readonly payload?: OutputPayload | undefined;
  readonly outputSizeBytes: number;
  readonly durationSeconds: number;
  readonly totalFramesProcessed?: number | undefined;
  readonly hasAudioTrack?: boolean | undefined;
  readonly metrics?: TranscodePerformanceMetrics | undefined;
}

export interface VideoProcessingDelegate {
  transcode(request: BackendTranscodeRequest): Promise<BackendTranscodeResult>;
}

export interface AudioProcessingDelegate {
  transcodeAudio?(request: BackendTranscodeRequest): Promise<BackendTranscodeResult>;
}

export interface ImageProcessingDelegate {
  processImage?(request: BackendTranscodeRequest): Promise<BackendTranscodeResult>;
}

export interface MediaProcessingBackend {
  readonly id: string;
  readonly name: string;
  readonly version: string;

  queryCapabilities(runtime?: MediaRuntime): Promise<BackendCapabilities>;
  supportsPlan(plan: ProcessingPlan, source: MediaAnalysis, runtime?: MediaRuntime): Promise<boolean>;

  getVideoProcessor?(): VideoProcessingDelegate | VideoTranscoderPort;
  getAudioProcessor?(): AudioProcessingDelegate;
  getImageProcessor?(): ImageProcessingDelegate;

  dispose?(): Promise<void> | void;
}

export type ProcessingBackend = MediaProcessingBackend;
