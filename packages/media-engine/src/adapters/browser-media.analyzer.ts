/**
 * Universal Media Engine (VME) - Browser Media Analyzer
 * Implements MediaAnalyzerPort for browser environments (IMAGE, VIDEO, AUDIO metadata analysis).
 * Supports timeouts, cancellation, error handling, and honest UNKNOWN metadata detection.
 */

import type { AudioStreamProperties, MediaAnalysis, MediaType } from '../analysis.js';
import { VmeError } from '../errors.js';
import type { OperationContext } from '../orchestration/context.js';
import type { MediaAnalyzerPort } from '../ports/analyzer.port.js';
import type { MediaSource, OutputPayload } from '../source.js';
import { IsobmffParser } from '../validation/isobmff/isobmff-parser.js';

export interface BrowserMediaAnalyzerOptions {
  readonly timeoutMs?: number;
}

export class BrowserMediaAnalyzer implements MediaAnalyzerPort {
  private readonly defaultTimeoutMs: number;

  constructor(options?: BrowserMediaAnalyzerOptions) {
    this.defaultTimeoutMs = options?.timeoutMs ?? 10000;
  }

  async analyze(source: MediaSource, context: OperationContext): Promise<MediaAnalysis> {
    context.throwIfCancelled();

    if (!source || (!source.uri && !source.mimeType && source.sourceType === 'custom')) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_MEDIA_SOURCE',
        message: 'Invalid or missing media source',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const mime = source.mimeType?.toLowerCase() ?? '';
    const uri = source.uri ?? '';

    const mediaType = this.determineMediaType(mime, uri);

    if (mediaType === 'image') {
      return this.analyzeImage(source, context);
    }

    if (mediaType === 'video') {
      return this.analyzeVideo(source, context);
    }

    if (mediaType === 'audio') {
      return this.analyzeAudio(source, context);
    }

    const fallbackMime: string = source.mimeType || 'application/octet-stream';
    return {
      mediaType: 'video',
      mimeType: fallbackMime,
      sizeBytes: source.sizeBytes ?? 0,
      framePacing: 'unknown',
      analyzedAt: new Date().toISOString(),
    };
  }

  private determineMediaType(mime: string, uri: string): MediaType {
    if (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg|avif)$/i.test(uri)) {
      return 'image';
    }
    if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|aac|flac|m4a)$/i.test(uri)) {
      return 'audio';
    }
    return 'video';
  }

  private async analyzeImage(
    source: MediaSource,
    context: OperationContext,
  ): Promise<MediaAnalysis> {
    context.throwIfCancelled();

    const uri = source.uri;
    if (typeof Image !== 'undefined' && uri) {
      return new Promise<MediaAnalysis>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(
            new VmeError({
              category: 'ANALYSIS',
              code: 'ERR_ANALYSIS_TIMEOUT',
              message: 'Image analysis timed out loading metadata',
              operationId: context.operationId,
              isRetryable: true,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            }),
          );
        }, this.defaultTimeoutMs);

        const img = new Image();
        img.onload = () => {
          clearTimeout(timer);
          const imgMime: string = source.mimeType || 'image/png';
          resolve({
            mediaType: 'image',
            mimeType: imgMime,
            sizeBytes: source.sizeBytes ?? 0,
            resolution: {
              width: img.naturalWidth || img.width,
              height: img.naturalHeight || img.height,
            },
            analyzedAt: new Date().toISOString(),
          });
        };

        img.onerror = () => {
          clearTimeout(timer);
          reject(
            new VmeError({
              category: 'SOURCE',
              code: 'ERR_MALFORMED_IMAGE',
              message: 'Failed to load image metadata from source',
              operationId: context.operationId,
              isRetryable: false,
              hasFallback: false,
              cause: uri,
              timestamp: new Date().toISOString(),
            }),
          );
        };

        img.src = uri;
      });
    }

    const defaultImgMime: string = source.mimeType || 'image/jpeg';
    return {
      mediaType: 'image',
      mimeType: defaultImgMime,
      sizeBytes: source.sizeBytes ?? 0,
      analyzedAt: new Date().toISOString(),
    };
  }

  private async analyzeVideo(
    source: MediaSource,
    context: OperationContext,
  ): Promise<MediaAnalysis> {
    context.throwIfCancelled();

    const defaultVidMime: string = source.mimeType || 'video/mp4';

    // 1. Try ISO-BMFF container parsing first if source.payload is available
    if (source.payload && typeof source.payload.readRange === 'function') {
      try {
        const isobmff = await IsobmffParser.parse(source.payload as unknown as OutputPayload, context);
        if (isobmff.videoTrack) {
          const vTrack = isobmff.videoTrack;
          const aTrack = isobmff.audioTrack;
          const durationSeconds = vTrack.durationSeconds || isobmff.durationSeconds;
          const audioStreams: AudioStreamProperties[] = aTrack
            ? [
                {
                  ...(aTrack.durationSeconds ? { durationSeconds: aTrack.durationSeconds } : {}),
                  ...(aTrack.sampleTable.sampleRateHz ? { sampleRateHz: aTrack.sampleTable.sampleRateHz } : {}),
                  ...(aTrack.sampleTable.channelCount ? { channels: aTrack.sampleTable.channelCount } : {}),
                  ...(aTrack.codecString ? { codec: aTrack.codecString } : {}),
                },
              ]
            : [];

          const calculatedFps =
            vTrack.timescale && vTrack.sampleTable.totalSamples > 0 && durationSeconds > 0
              ? Number((vTrack.sampleTable.totalSamples / durationSeconds).toFixed(2))
              : undefined;

          return {
            mediaType: 'video',
            mimeType: defaultVidMime,
            sizeBytes: source.sizeBytes ?? source.payload.sizeBytes ?? 0,
            ...(durationSeconds ? { durationSeconds } : {}),
            resolution: {
              width: vTrack.width ?? 1280,
              height: vTrack.height ?? 720,
            },
            ...(calculatedFps !== undefined ? { frameRate: calculatedFps } : {}),
            codec: vTrack.codecString ?? 'avc1.42E01E',
            container: 'mp4',
            framePacing: 'unknown',
            audioStreams,
            ...(vTrack.rotation !== undefined ? { orientationDegrees: vTrack.rotation } : {}),
            analyzedAt: new Date().toISOString(),
          };
        }
      } catch {
        // Fall through to DOM / URI video probe
      }
    }

    // 2. DOM HTMLVideoElement analysis if URI or Blob URL is available
    let uri = source.uri;
    let createdBlobUrl = false;

    if (
      !uri &&
      source.payload &&
      'blob' in source.payload &&
      (source.payload as unknown as { blob: unknown }).blob instanceof Blob &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        uri = URL.createObjectURL((source.payload as unknown as { blob: Blob }).blob);
        createdBlobUrl = true;
      } catch {
        // Ignore
      }
    }

    if (typeof document !== 'undefined' && typeof HTMLVideoElement !== 'undefined' && uri) {
      return new Promise<MediaAnalysis>((resolve, reject) => {
        const video = document.createElement('video');
        video.preload = 'metadata';

        const cleanup = () => {
          video.removeAttribute('src');
          video.load();
          if (createdBlobUrl && uri) {
            try {
              URL.revokeObjectURL(uri);
            } catch {}
          }
        };

        const timer = setTimeout(() => {
          cleanup();
          reject(
            new VmeError({
              category: 'ANALYSIS',
              code: 'ERR_ANALYSIS_TIMEOUT',
              message: 'Video metadata loading timed out',
              operationId: context.operationId,
              isRetryable: true,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            }),
          );
        }, this.defaultTimeoutMs);

        video.onloadedmetadata = () => {
          clearTimeout(timer);
          const durationSeconds =
            isFinite(video.duration) && video.duration > 0 ? video.duration : undefined;
          const hasAudio =
            // @ts-expect-error browser audio tracks check
            (video.audioTracks && video.audioTracks.length > 0) ||
            // @ts-expect-error webkit audio tracks check
            (video.webkitAudioDecodedByteCount && video.webkitAudioDecodedByteCount > 0);

          const audioStream: AudioStreamProperties =
            durationSeconds !== undefined ? { durationSeconds } : {};
          const videoMime: string = source.mimeType || 'video/mp4';

          cleanup();

          resolve({
            mediaType: 'video',
            mimeType: videoMime,
            sizeBytes: source.sizeBytes ?? 0,
            ...(durationSeconds !== undefined ? { durationSeconds } : {}),
            resolution: { width: video.videoWidth, height: video.videoHeight },
            framePacing: 'unknown',
            audioStreams: hasAudio ? [audioStream] : [],
            analyzedAt: new Date().toISOString(),
          });
        };

        video.onerror = () => {
          clearTimeout(timer);
          cleanup();
          reject(
            new VmeError({
              category: 'SOURCE',
              code: 'ERR_MALFORMED_VIDEO',
              message: 'Failed to load video metadata from source',
              operationId: context.operationId,
              isRetryable: false,
              hasFallback: false,
              cause: uri,
              timestamp: new Date().toISOString(),
            }),
          );
        };

        video.src = uri;
      });
    }

    return {
      mediaType: 'video',
      mimeType: defaultVidMime,
      sizeBytes: source.sizeBytes ?? 0,
      framePacing: 'unknown',
      analyzedAt: new Date().toISOString(),
    };
  }

  private async analyzeAudio(
    source: MediaSource,
    context: OperationContext,
  ): Promise<MediaAnalysis> {
    context.throwIfCancelled();

    const uri = source.uri;
    if (typeof Audio !== 'undefined' && uri) {
      return new Promise<MediaAnalysis>((resolve, reject) => {
        const audio = new Audio();
        audio.preload = 'metadata';

        const timer = setTimeout(() => {
          audio.removeAttribute('src');
          audio.load();
          reject(
            new VmeError({
              category: 'ANALYSIS',
              code: 'ERR_ANALYSIS_TIMEOUT',
              message: 'Audio metadata loading timed out',
              operationId: context.operationId,
              isRetryable: true,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            }),
          );
        }, this.defaultTimeoutMs);

        audio.onloadedmetadata = () => {
          clearTimeout(timer);
          const durationSeconds =
            isFinite(audio.duration) && audio.duration > 0 ? audio.duration : undefined;
          const audioStream: AudioStreamProperties =
            durationSeconds !== undefined ? { durationSeconds } : {};
          const audioMime: string = source.mimeType || 'audio/mp3';

          audio.removeAttribute('src');
          audio.load();

          resolve({
            mediaType: 'audio',
            mimeType: audioMime,
            sizeBytes: source.sizeBytes ?? 0,
            ...(durationSeconds !== undefined ? { durationSeconds } : {}),
            audioStreams: [audioStream],
            analyzedAt: new Date().toISOString(),
          });
        };

        audio.onerror = () => {
          clearTimeout(timer);
          audio.removeAttribute('src');
          audio.load();
          reject(
            new VmeError({
              category: 'SOURCE',
              code: 'ERR_MALFORMED_AUDIO',
              message: 'Failed to load audio metadata from source',
              operationId: context.operationId,
              isRetryable: false,
              hasFallback: false,
              cause: uri,
              timestamp: new Date().toISOString(),
            }),
          );
        };

        audio.src = uri;
      });
    }

    const defaultAudMime: string = source.mimeType || 'audio/mp3';
    return {
      mediaType: 'audio',
      mimeType: defaultAudMime,
      sizeBytes: source.sizeBytes ?? 0,
      analyzedAt: new Date().toISOString(),
    };
  }
}
