/**
 * Universal Media Engine (VME) - WebCodecsDirectBackend
 * Concrete MediaProcessingBackend implementation wrapping BrowserVideoTranscoderAdapter.
 * Executes WebCodecs transcoding directly within the caller runtime context.
 */

import { BrowserVideoTranscoderAdapter } from '../../adapters/browser/browser-video-transcoder.adapter.js';
import { WebCodecsProbe } from '../../adapters/browser/webcodecs/webcodecs-probe.js';
import type { MediaAnalysis } from '../../analysis.js';
import type { OperationContext } from '../../orchestration/context.js';
import type { ProcessingPlan } from '../../plan.js';
import type {
  VideoTranscoderExecutionResult,
  VideoTranscoderPort,
} from '../../ports/video-transcoder.port.js';
import type { MediaRuntime } from '../../runtime/media-runtime.js';
import type { MediaPayload } from '../../source.js';
import type {
  BackendCapabilities,
  BackendTranscodeRequest,
  BackendTranscodeResult,
  MediaProcessingBackend,
  VideoProcessingDelegate,
} from '../processing-backend.js';

export interface WebCodecsDirectBackendOptions {
  readonly transcoderAdapter?: VideoTranscoderPort;
}

export class WebCodecsDirectBackend implements MediaProcessingBackend, VideoTranscoderPort, VideoProcessingDelegate {
  readonly id = 'webcodecs-direct';
  readonly name = 'WebCodecs Direct Processing Backend';
  readonly version = '1.0.0';

  private readonly transcoder: VideoTranscoderPort;
  private _isDisposed = false;

  constructor(options?: WebCodecsDirectBackendOptions) {
    this.transcoder = options?.transcoderAdapter ?? new BrowserVideoTranscoderAdapter();
  }

  async queryCapabilities(runtime?: MediaRuntime): Promise<BackendCapabilities> {
    const isAvailable = WebCodecsProbe.isWebCodecsAvailable();
    const systemMetrics = runtime ? await runtime.getSystemMetrics() : undefined;

    return {
      backendId: this.id,
      backendName: this.name,
      supportedMediaKinds: ['video', 'audio'],
      supportedVideoCodecs: isAvailable ? ['avc1.42E01E', 'avc1.4D401F', 'avc1.640028', 'vp09.00.10.08'] : [],
      supportedAudioCodecs: isAvailable ? ['mp4a.40.2', 'opus'] : [],
      supportedImageFormats: [],
      supportedContainers: ['mp4', 'webm'],
      isHardwareAccelerated: systemMetrics?.isHardwareAccelerated ?? true,
      runsOffMainThread: false,
      supportsZeroCopy: true,
      maxConcurrentOperations: 2,
    };
  }

  async supportsPlan(
    plan: ProcessingPlan,
    _source: MediaAnalysis,
    _runtime?: MediaRuntime,
  ): Promise<boolean> {
    if (this._isDisposed) {
      return false;
    }

    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      return false;
    }

    const targetFormat = plan.targetOutputs[0]?.format ?? 'mp4';
    const isSupportedContainer = ['mp4', 'video/mp4', 'webm', 'video/webm'].includes(targetFormat);

    return isSupportedContainer;
  }

  getVideoProcessor(): VideoProcessingDelegate {
    return this;
  }

  async transcode(
    payloadOrRequest: MediaPayload | BackendTranscodeRequest,
    planArg?: ProcessingPlan,
    contextArg?: OperationContext,
    segmentArg?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderExecutionResult & BackendTranscodeResult> {
    if (this._isDisposed) {
      throw new Error('WebCodecsDirectBackend has been disposed');
    }

    // Handle BackendTranscodeRequest object signature
    if ('payload' in payloadOrRequest && 'plan' in payloadOrRequest && 'context' in payloadOrRequest) {
      const req = payloadOrRequest as BackendTranscodeRequest;
      const res = await this.transcoder.transcode(req.payload, req.plan, req.context, req.segment);
      return res;
    }

    // Handle classic VideoTranscoderPort positional arguments
    const res = await this.transcoder.transcode(
      payloadOrRequest as MediaPayload,
      planArg as ProcessingPlan,
      contextArg as OperationContext,
      segmentArg,
    );
    return res;
  }

  dispose(): void {
    this._isDisposed = true;
  }
}
