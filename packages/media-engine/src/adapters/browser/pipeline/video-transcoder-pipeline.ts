/**
 * Universal Media Engine (VME) - Video & Audio Transcoder Pipeline
 * End-to-end browser transcoding pipeline with A/V sync and audio/video MP4 container interleaving.
 * Uses the authoritative VME-1E real-media foundation:
 * MediaPayload -> IsobmffParser -> SampleIndexBuilder -> VideoSampleReader / AudioSampleReader ->
 * AvcSampleAdapter / AacSampleAdapter -> TrackTimingResolver -> VideoDecoder / AudioDecoder ->
 * FrameScheduler -> VideoFrameProcessor / AvSyncEngine -> VideoEncoder / AudioEncoder -> Mp4Muxer -> Playable Blob.
 */

import { VmeError } from '../../../errors.js';
import { createEventId } from '../../../id.js';
import type { OperationContext } from '../../../orchestration/context.js';
import type { ProcessingPlan } from '../../../plan.js';
import type { ByteReadablePayload } from '../../../source.js';
import { BrowserBlobPayload } from '../../browser-source.adapter.js';
import { IsobmffParser } from '../../../validation/isobmff/isobmff-parser.js';
import { SampleIndexBuilder } from '../../../validation/isobmff/sample-index-builder.js';
import { AacSampleAdapter } from '../demux/aac-sample-adapter.js';
import { AudioSampleReader } from '../demux/audio-sample-reader.js';
import { AvcSampleAdapter } from '../demux/avc-sample-adapter.js';
import { TrackTimingResolver } from '../demux/track-timing-resolver.js';
import { VideoSampleReader } from '../demux/video-sample-reader.js';
import { FrameScheduler } from '../frame/frame-scheduler.js';
import { VideoFrameProcessor } from '../frame/video-frame-processor.js';
import { Mp4Muxer } from '../mux/mp4-muxer.js';
import type { TranscodePerformanceMetrics } from '../../../validation.js';
import { AvSyncEngine } from '../timing/av-sync-engine.js';
import type { AudioDataLike } from '../webcodecs/audio-decoder-lifecycle.js';
import { AudioDecoderLifecycle } from '../webcodecs/audio-decoder-lifecycle.js';
import type { EncodedAudioChunkLike } from '../webcodecs/audio-encoder-lifecycle.js';
import { AudioEncoderLifecycle } from '../webcodecs/audio-encoder-lifecycle.js';
import { VideoDecoderLifecycle } from '../webcodecs/decoder-lifecycle.js';
import type { ChunkLike } from '../webcodecs/encoder-lifecycle.js';
import { VideoEncoderLifecycle } from '../webcodecs/encoder-lifecycle.js';
import type { FrameLike } from '../webcodecs/frame-lifecycle.js';
import { VideoFrameLifecycleManager } from '../webcodecs/frame-lifecycle.js';
import { WebCodecsProbe } from '../webcodecs/webcodecs-probe.js';
import { AvcCodecSelector } from '../codecs/avc-codec-selector.js';
import { VideoOrientationAuthority } from '../../../orientation/video-orientation.js';
import {
  ForensicFrameTracker,
  TransformationInvariant,
} from '../../../backends/frame/forensic-accounting.js';

export interface VideoTranscoderResult {
  readonly blob: Blob;
  readonly totalFramesProcessed: number;
  readonly durationSeconds: number;
  readonly outputSizeBytes: number;
  readonly hasAudioTrack: boolean;
  readonly metrics?: TranscodePerformanceMetrics | undefined;
}

function normalizeExtradata(desc: unknown): Uint8Array | undefined {
  if (!desc) return undefined;
  if (desc instanceof Uint8Array) return desc;
  if (desc instanceof ArrayBuffer) return new Uint8Array(desc);
  if (ArrayBuffer.isView(desc)) {
    return new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength);
  }
  return undefined;
}

export class VideoTranscoderPipeline {
  private readonly frameProcessor = new VideoFrameProcessor();
  private readonly frameManager = new VideoFrameLifecycleManager();
  private readonly avSync = new AvSyncEngine({ maxDriftToleranceMs: 50, requireAvSync: true });

  async run(
    source: Blob | ByteReadablePayload,
    plan: ProcessingPlan,
    context: OperationContext,
    segment?: { startTimeSeconds: number; endTimeSeconds: number },
  ): Promise<VideoTranscoderResult> {
    context.throwIfCancelled();

    const activeSegment =
      segment ??
      (plan.decisionMetadata?.selectedSegment as
        | { startTimeSeconds: number; endTimeSeconds: number }
        | undefined);
    const startUs = activeSegment ? Math.round(activeSegment.startTimeSeconds * 1000000) : 0;
    const endUs = activeSegment ? Math.round(activeSegment.endTimeSeconds * 1000000) : Infinity;

    const target = plan.targetOutputs[0];
    const width = target?.resolution?.width ?? 1280;
    const height = target?.resolution?.height ?? 720;
    const bitrate = target?.bitrateBps ?? 2000000;
    const fps = (plan.decisionMetadata?.targetFps as number | undefined) ?? 30;
    const isAudioPreserved = plan.decisionMetadata?.audioPreserved !== false;

    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'WebCodecs is not supported in current environment',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    let codec: string;
    const rawCodec =
      (plan.decisionMetadata?.codec as string) || (target as unknown as { codec?: string })?.codec || 'h264';

    if (rawCodec === 'vp9') {
      codec = 'vp09.00.10.08';
      const encoderSupport = await WebCodecsProbe.probeEncoderSupport({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (!encoderSupport.supported) {
        throw new VmeError({
          category: 'CAPABILITY',
          code: 'ERR_CODEC_UNSUPPORTED',
          message: `VideoEncoder does not support codec ${codec} (${width}x${height})`,
          operationId: context.operationId,
          isRetryable: false,
          hasFallback: true,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (rawCodec.startsWith('avc1.') && rawCodec.length >= 11) {
      codec = rawCodec;
      const encoderSupport = await WebCodecsProbe.probeEncoderSupport({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (!encoderSupport.supported) {
        throw new VmeError({
          category: 'CAPABILITY',
          code: 'ERR_CODEC_UNSUPPORTED',
          message: `VideoEncoder does not support codec ${codec} (${width}x${height})`,
          operationId: context.operationId,
          isRetryable: false,
          hasFallback: true,
          timestamp: new Date().toISOString(),
        });
      }
    } else {
      const resolved = await AvcCodecSelector.selectSupportedConfig({
        width,
        height,
        framerate: fps,
        bitrateBps: bitrate,
      });
      codec = resolved.codec;
    }

    // Wrap source into ByteReadablePayload
    const payload: ByteReadablePayload =
      typeof (source as ByteReadablePayload).readRange === 'function'
        ? (source as ByteReadablePayload)
        : new BrowserBlobPayload(source as Blob);

    // 1. ISO-BMFF Parsing via Authoritative VME-1E Parser
    const demuxStartTime = performance.now();
    const isobmff = await IsobmffParser.parse(payload as unknown as import('../../../source.js').OutputPayload, context);
    context.throwIfCancelled();

    if (isobmff.parseErrors.length > 0 && !isobmff.videoTrack) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_PARSE_FAILED',
        message: `ISO-BMFF parsing failed: ${isobmff.parseErrors[0]?.message ?? 'Unknown error'}`,
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const vTrack = isobmff.videoTrack;
    if (!vTrack) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_VIDEO_STREAM_MISSING',
        message: 'No video track found in source container for transcoding',
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const sourceSize = 'sizeBytes' in payload && typeof payload.sizeBytes === 'number' ? payload.sizeBytes : undefined;

    // 2. Video Sample Index, Reader, and Timing Resolver
    const videoSampleIndex = SampleIndexBuilder.build(
      vTrack.sampleTable.rawTables,
      sourceSize !== undefined ? { sourceSize } : undefined,
    );
    const demuxDurationMs = performance.now() - demuxStartTime;
    console.info(`[VME][STAGE]\njobId=${context.operationId}\nstage=DEMUX\ndurationMs=${demuxDurationMs.toFixed(1)}`);
    const videoReader = new VideoSampleReader({ payload, sampleIndex: videoSampleIndex });
    const videoResolver = new TrackTimingResolver({
      timescale: vTrack.timescale > 0 ? vTrack.timescale : 1000,
      totalSamples: videoSampleIndex.totalSamples,
      ...(vTrack.sampleTable.stts !== undefined ? { stts: vTrack.sampleTable.stts } : {}),
      ...(vTrack.sampleTable.ctts !== undefined ? { ctts: vTrack.sampleTable.ctts } : {}),
      ...(vTrack.editList !== undefined ? { elst: vTrack.editList } : {}),
      ...(vTrack.sampleTable.keyframeIndices.length > 0
        ? { keyframeIndices: vTrack.sampleTable.keyframeIndices }
        : {}),
    });

    const avcConfig = AvcSampleAdapter.createDecoderConfig({
      codec: vTrack.codecString ?? vTrack.sampleTable.codec ?? 'avc1.42E01E',
      codedWidth: vTrack.width ?? width,
      codedHeight: vTrack.height ?? height,
      ...(vTrack.description ? { description: vTrack.description } : {}),
    });

    // 3. Audio Setup if present and preserved
    const aTrack = isobmff.audioTrack;
    const hasAudio = Boolean(isAudioPreserved && aTrack && aTrack.sampleTable.totalSamples > 0);
    let audioSampleIndex: ReturnType<typeof SampleIndexBuilder.build> | undefined;
    let audioReader: AudioSampleReader | undefined;
    let audioResolver: TrackTimingResolver | undefined;
    let audioConfig: ReturnType<typeof AacSampleAdapter.createDecoderConfig> | undefined;

    if (hasAudio && aTrack) {
      audioSampleIndex = SampleIndexBuilder.build(
        aTrack.sampleTable.rawTables,
        sourceSize !== undefined ? { sourceSize } : undefined,
      );
      audioReader = new AudioSampleReader({
        payload,
        sampleIndex: audioSampleIndex,
        batchWindowBytes: 512 * 1024,
      });
      audioResolver = new TrackTimingResolver({
        timescale: aTrack.timescale > 0 ? aTrack.timescale : 44100,
        totalSamples: audioSampleIndex.totalSamples,
        ...(aTrack.sampleTable.stts !== undefined ? { stts: aTrack.sampleTable.stts } : {}),
        ...(aTrack.editList !== undefined ? { elst: aTrack.editList } : {}),
      });

      audioConfig = AacSampleAdapter.createDecoderConfig({
        codec: aTrack.codecString ?? aTrack.sampleTable.codec ?? 'mp4a.40.2',
        sampleRate: aTrack.sampleTable.sampleRateHz ?? 44100,
        numberOfChannels: aTrack.sampleTable.channelCount ?? 2,
        ...(aTrack.description ? { description: aTrack.description } : {}),
      });
    }

    const muxer = new Mp4Muxer();
    let videoTrackConfigured = false;
    let audioTrackConfigured = false;

    const schedulerOptions = context.signal
      ? { maxQueueSize: 4, signal: context.signal }
      : { maxQueueSize: 4 };
    const scheduler = new FrameScheduler(schedulerOptions);

    let totalFramesProcessed = 0;
    let runtimeError: VmeError | null = null;

    const tracker = new ForensicFrameTracker(context.operationId);

    let progressSeq = 0;
    let lastEmittedPct = -1;
    const emitProgress = (percentage: number, processedFrames?: number) => {
      if (!context.eventSink) return;
      const clamped = Math.max(1, Math.min(100, Math.round(percentage)));
      if (clamped === lastEmittedPct && clamped !== 100) return;
      lastEmittedPct = clamped;
      void context.eventSink.emit({
        id: createEventId(`evt_prog_${Date.now()}_${++progressSeq}`),
        type: 'processing.progress',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        sequenceNumber: progressSeq,
        operationId: context.operationId,
        assetId: context.assetId,
        payload: {
          stage: 'processing',
          percentage: clamped,
          processedItems: processedFrames ?? totalFramesProcessed,
          totalItems: videoSampleIndex.totalSamples,
        },
      });
    };

    // 4. Audio Encoder Lifecycle
    const audioEncoderLifecycle = new AudioEncoderLifecycle({
      onChunk: (
        chunk: EncodedAudioChunkLike,
        metadata?: { decoderConfig?: { description?: Uint8Array } },
      ) => {
        tracker.onMuxedAudioSample(chunk.timestamp);
        if (!audioTrackConfigured && muxer.addAudioTrack) {
          const desc = normalizeExtradata(
            chunk.description ??
              metadata?.decoderConfig?.description ??
              audioConfig?.description,
          );
          if (!desc || desc.byteLength === 0) {
            runtimeError = new VmeError({
              category: 'PROCESSING',
              code: 'ERR_FRAME_PROCESSING_FAILED',
              message:
                'Missing required dynamic AudioSpecificConfig description from AudioEncoder output metadata',
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            });
            return;
          }
          muxer.addAudioTrack({
            codec: 'mp4a.40.2',
            sampleRate: audioConfig?.sampleRate ?? 44100,
            numberOfChannels: audioConfig?.numberOfChannels ?? 2,
            description: desc,
          });
          audioTrackConfigured = true;
        }
        if (muxer.addAudioSample) {
          const normalizedChunk =
            startUs > 0
              ? { ...chunk, timestamp: Math.max(0, chunk.timestamp - startUs) }
              : chunk;
          muxer.addAudioSample(normalizedChunk);
        }
      },
      onError: (err: VmeError) => {
        runtimeError = err;
      },
      ...(context.signal ? { signal: context.signal } : {}),
    });

    // 5. Audio Decoder Lifecycle
    const audioDecoderLifecycle = new AudioDecoderLifecycle({
      onAudioData: (audioData: AudioDataLike) => {
        context.throwIfCancelled();
        try {
          if (activeSegment && audioData.timestamp < startUs) {
            return;
          }
          tracker.onDecodedAudioUnit(audioData.timestamp);
          tracker.onProcessedAudioUnit(audioData.timestamp);
          tracker.onEncodedAudioSample(audioData.timestamp);
          this.avSync.registerAudioPts(Math.max(0, audioData.timestamp - startUs));
          audioEncoderLifecycle.encode(audioData);
        } finally {
          audioData.close();
        }
      },
      onError: (err: VmeError) => {
        runtimeError = err;
      },
      ...(context.signal ? { signal: context.signal } : {}),
    });

    let chunkIndex = 0;
    let maxEncodeGapMs = 0;
    let lastEncodeTimestamp = performance.now();
    let closedFrameCount = 0;

    // 6. Video Encoder Lifecycle
    const videoEncoderLifecycle = new VideoEncoderLifecycle({
      onChunk: (chunk: ChunkLike, metadata?: { decoderConfig?: { description?: Uint8Array } }) => {
        const cIdx = chunkIndex++;
        if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
          (globalThis as any).__vmeActiveRecordActivity('ENCODE_CHUNK', { chunkIndex: cIdx, timestamp: chunk.timestamp });
        }
        if (cIdx < 5 || cIdx % 100 === 0 || cIdx >= videoSampleIndex.totalSamples - 5) {
          console.log(
            `[VME][ENCODE][CHUNK] chunkIndex=${cIdx}/${videoSampleIndex.totalSamples} timestamp=${chunk.timestamp} duration=${chunk.duration ?? 0} byteLength=${chunk.byteLength}`
          );
        }
        tracker.onMuxedVideoSample(chunk.timestamp);
        if (!videoTrackConfigured) {
          const description = normalizeExtradata(
            chunk.description ??
              metadata?.decoderConfig?.description ??
              avcConfig.description,
          );
          if (!description || description.byteLength === 0) {
            runtimeError = new VmeError({
              category: 'PROCESSING',
              code: 'ERR_FRAME_PROCESSING_FAILED',
              message: 'Missing required AVC description from VideoEncoder output metadata',
              isRetryable: false,
              hasFallback: false,
              timestamp: new Date().toISOString(),
            });
            return;
          }
          muxer.addVideoTrack({
            codec,
            width,
            height,
            description,
            rotation: 0,
          });
          videoTrackConfigured = true;
        }
        const normalizedChunk =
          startUs > 0 ? { ...chunk, timestamp: Math.max(0, chunk.timestamp - startUs) } : chunk;
        muxer.addVideoSample(normalizedChunk);
      },
      onError: (err: VmeError) => {
        runtimeError = err;
      },
      ...(context.signal ? { signal: context.signal } : {}),
    });

    let decodedFrameCount = 0;
    let droppedFrameCount = 0;
    let encodedFrameCount = 0;
    const startTime = performance.now();

    const processAndEncodeQueuedFrame = (frame: FrameLike): void => {
      const framePts = (frame as FrameLike & { timestamp?: number }).timestamp ?? 0;
      if (activeSegment && framePts < startUs) {
        if (typeof (frame as unknown as { close?: () => void }).close === 'function') {
          (frame as unknown as { close: () => void }).close();
        }
        return;
      }

      try {
        this.avSync.registerVideoPts(Math.max(0, framePts - startUs));
        const orientation = VideoOrientationAuthority.normalize(
          vTrack.rotation ?? (plan.decisionMetadata?.sourceOrientationDegrees as number | undefined),
        );
        const effectiveFpsAction = (plan.decisionMetadata?.fpsAction as 'preserve' | 'reduce' | undefined) ?? 'preserve';
        const processed = this.frameProcessor.processFrame(frame, {
          targetResolution: { width, height },
          fpsAction: effectiveFpsAction,
          targetFps: fps,
          orientation,
        });

        if (processed.isKept) {
          const isFirstRetained = activeSegment !== undefined && totalFramesProcessed === 0;
          const keyFrameInterval = Math.max(30, Math.round(fps * 2));
          const keyFrameNeeded = isFirstRetained || totalFramesProcessed % keyFrameInterval === 0;
          tracker.onProcessedVideoFrame(`f_${totalFramesProcessed}`);
          tracker.onEncodedVideoSample(`f_${totalFramesProcessed}`, framePts);

          const now = performance.now();
          const elapsedSinceLastEncode = now - lastEncodeTimestamp;
          lastEncodeTimestamp = now;
          if (elapsedSinceLastEncode > maxEncodeGapMs && totalFramesProcessed > 0) {
            maxEncodeGapMs = elapsedSinceLastEncode;
          }

          videoEncoderLifecycle.encode(processed.frame, {
            keyFrame: keyFrameNeeded,
          });

          // Close scaled frame immediately after encoder submission
          if (processed.frame !== frame && typeof processed.frame.close === 'function') {
            try {
              processed.frame.close();
            } catch {
              // Safe guard
            }
          }

          totalFramesProcessed++;
          encodedFrameCount++;

          if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
            (globalThis as any).__vmeActiveRecordActivity('ENCODE_FRAME', { frameIndex: totalFramesProcessed, ptsUs: framePts });
          }

          if (totalFramesProcessed % 250 === 0 || totalFramesProcessed === 1) {
            console.log(`[PIPELINE] Processed & Encoded ${totalFramesProcessed}/${videoSampleIndex.totalSamples} frames (${((totalFramesProcessed / videoSampleIndex.totalSamples) * 100).toFixed(1)}%)...`);
          }

          const pct = Math.min(95, Math.round((totalFramesProcessed / Math.max(1, videoSampleIndex.totalSamples)) * 95));
          emitProgress(pct, totalFramesProcessed);
        } else {
          droppedFrameCount++;
        }
      } finally {
        if (typeof frame.close === 'function') {
          try {
            frame.close();
          } catch {
            // Safe double-close guard
          }
        }
        const cCount = ++closedFrameCount;
        if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity && (cCount < 5 || cCount % 100 === 0 || cCount >= videoSampleIndex.totalSamples - 5)) {
          (globalThis as any).__vmeActiveRecordActivity('FRAME_CLOSE', { closedCount: cCount });
        }
        if (cCount < 5 || cCount % 100 === 0 || cCount >= videoSampleIndex.totalSamples - 5) {
          console.log(
            `[VME][ENCODE][FRAME_CLOSE] closedCount=${cCount} activeFrames=${videoDecoderLifecycle.activeFrameCount}`
          );
        }
      }
    };

    let lastSuccessfulTimestampUs = 0;
    let lastSampleIndex = 0;
    let lastTiming: { ptsUs: number; durationUs: number; isKeyframe: boolean } | null = null;

    // 7. Video Decoder Lifecycle
    const videoDecoderLifecycle = new VideoDecoderLifecycle({
      onFrame: (frame: FrameLike) => {
        context.throwIfCancelled();
        const frameIndex = decodedFrameCount++;
        const framePts = (frame as FrameLike & { timestamp?: number }).timestamp ?? 0;
        lastSuccessfulTimestampUs = framePts;

        if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
          (globalThis as any).__vmeActiveRecordActivity('DECODE_FRAME', { frameIndex, ptsUs: framePts });
        }
        if (frameIndex < 5 || frameIndex % 100 === 0 || frameIndex >= videoSampleIndex.totalSamples - 5) {
          console.log(
            `[VME][DECODE][FRAME] frameIndex=${frameIndex}/${videoSampleIndex.totalSamples} ptsUs=${framePts} activeFrames=${videoDecoderLifecycle.activeFrameCount}`
          );
        }

        tracker.onDecodedVideoFrame(`f_${frameIndex}`, framePts);
        processAndEncodeQueuedFrame(frame);
      },
      onError: (err: VmeError) => {
        console.error('[VME][DECODE][ERROR]', JSON.stringify({
          sampleIndex: lastSampleIndex,
          timestampUs: lastTiming?.ptsUs ?? 0,
          durationUs: lastTiming?.durationUs ?? 0,
          keyFrame: lastTiming?.isKeyframe ?? false,
          decodedFrameCount,
          lastSuccessfulTimestampUs,
          expectedDurationUs: vTrack.durationSeconds ? Math.round(vTrack.durationSeconds * 1000000) : 0,
          decoderState: videoDecoderLifecycle.state,
          errorMessage: err.message,
        }, null, 2));
        runtimeError = err;
      },
      ...(context.signal ? { signal: context.signal } : {}),
    });

    try {
      videoEncoderLifecycle.configure({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration: 'prefer-hardware',
        bitrateMode: 'variable',
        latencyMode: 'quality',
        avc: { format: 'avc' },
      });

      emitProgress(2, 0);

      videoDecoderLifecycle.configure({
        hardwareAcceleration: 'prefer-hardware',
        ...(avcConfig as unknown as Record<string, unknown>),
      });

      if (hasAudio && audioConfig) {
        audioEncoderLifecycle.configure({
          codec: 'mp4a.40.2',
          sampleRate: audioConfig.sampleRate,
          numberOfChannels: audioConfig.numberOfChannels,
          bitrate: 128000,
        });
        audioDecoderLifecycle.configure(audioConfig as unknown as Record<string, unknown>);
      }

      // 8. Video Sample Ingestion via VideoSampleReader & TrackTimingResolver with Flow-Control Backpressure
      const videoProcessingStartTime = performance.now();
      let lastWaitLogTime = 0;
      const backpressureScheduler = typeof MessageChannel !== 'undefined'
        ? (() => {
            const channel = new MessageChannel();
            let resolveTick: (() => void) | null = null;
            channel.port1.onmessage = () => {
              const cb = resolveTick;
              resolveTick = null;
              if (cb) cb();
            };
            let consecutiveTicks = 0;
            let lastYieldTime = performance.now();
            return {
              tick: () => {
                consecutiveTicks++;
                const now = performance.now();
                if (consecutiveTicks >= 32 || now - lastYieldTime >= 16) {
                  consecutiveTicks = 0;
                  lastYieldTime = now;
                  return new Promise<void>((r) => setTimeout(r, 1));
                }
                return new Promise<void>((r) => {
                  resolveTick = r;
                  channel.port2.postMessage(null);
                });
              },
              dispose: () => {
                resolveTick = null;
                channel.port1.onmessage = null;
                channel.port1.close();
                channel.port2.close();
              },
            };
          })()
        : {
            tick: () => new Promise<void>((r) => setTimeout(r, 1)),
            dispose: () => {},
          };

      try {
        for (let i = 0; i < videoSampleIndex.totalSamples; i++) {
          context.throwIfCancelled();
          if (runtimeError) throw runtimeError;

          lastSampleIndex = i;
          const timing = videoResolver.resolveSampleTiming(i);
          lastTiming = timing;
          tracker.onSourceVideoSample(i, timing.ptsUs, timing.dtsUs);

          if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
            // If before startUs and not needed for reference, skip
            if (timing.ptsUs > endUs) break;
            if (timing.ptsUs < startUs && !timing.isKeyframe) continue;
          }

          // Flow-control backpressure
          while (
            videoDecoderLifecycle.decodeQueueSize > 24 ||
            videoEncoderLifecycle.encodeQueueSize > 24 ||
            videoDecoderLifecycle.activeFrameCount > 32
          ) {
            context.throwIfCancelled();
            if (runtimeError) throw runtimeError;
            const now = performance.now();
            const isDebug = typeof globalThis !== 'undefined' && Boolean((globalThis as any).__VME_DEBUG__);
            if (isDebug || now - lastWaitLogTime >= 1000) {
              lastWaitLogTime = now;
              const reason =
                videoDecoderLifecycle.decodeQueueSize > 24
                  ? 'decodeQueueSize'
                  : videoEncoderLifecycle.encodeQueueSize > 24
                    ? 'encodeQueueSize'
                    : 'activeFramesMax';
              console.log(
                `[VME][ENCODE][WAIT] reason=${reason} decodeQueueSize=${videoDecoderLifecycle.decodeQueueSize} encodeQueueSize=${videoEncoderLifecycle.encodeQueueSize} activeFrameCount=${videoDecoderLifecycle.activeFrameCount}`
              );
            }
            await backpressureScheduler.tick();
          }

          if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity && (i % 50 === 0 || i < 5 || i >= videoSampleIndex.totalSamples - 5)) {
            (globalThis as any).__vmeActiveRecordActivity('DECODE_SAMPLE', { sampleIndex: i, ptsUs: timing.ptsUs });
          }
          if (i < 5 || i % 100 === 0 || i >= videoSampleIndex.totalSamples - 5) {
            console.log(
              `[VME][DECODE][SAMPLE] sampleIndex=${i}/${videoSampleIndex.totalSamples} ptsUs=${timing.ptsUs} durUs=${timing.durationUs} key=${timing.isKeyframe} decodeQueueSize=${videoDecoderLifecycle.decodeQueueSize}`
            );
          }

          const sampleBytes = await videoReader.readSample(i);
          const preparedBytes = AvcSampleAdapter.prepareSample(
            sampleBytes,
            vTrack.nalLengthSize ?? 4,
          );

          videoDecoderLifecycle.decode({
            type: timing.isKeyframe ? 'key' : 'delta',
            timestamp: timing.ptsUs,
            duration: timing.durationUs,
            data: preparedBytes,
          });
        }
      } finally {
        backpressureScheduler.dispose();
      }

      emitProgress(96, totalFramesProcessed);
      console.log(
        `[VME][DECODE][FLUSH] Starting direct VideoDecoder flush (decoded=${decodedFrameCount})...`
      );
      if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
        (globalThis as any).__vmeActiveRecordActivity('DECODE_FLUSH', { decoded: decodedFrameCount });
      }
      await videoDecoderLifecycle.flush();
      console.log(
        `[VME][DECODE][COMPLETE] VideoDecoder flush complete, totalDecoded=${decodedFrameCount}`
      );
      if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
        (globalThis as any).__vmeActiveRecordActivity('DECODE_COMPLETE', { totalDecoded: decodedFrameCount });
      }

      emitProgress(97, totalFramesProcessed);
      console.log(`[VME][ENCODE][FLUSH_START] Starting direct VideoEncoder flush (encoded=${encodedFrameCount})...`);
      if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
        (globalThis as any).__vmeActiveRecordActivity('ENCODE_FLUSH_START', { encoded: encodedFrameCount });
      }
      await videoEncoderLifecycle.flush();
      console.log(`[VME][ENCODE][FLUSH_COMPLETE] VideoEncoder flush complete`);
      if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
        (globalThis as any).__vmeActiveRecordActivity('ENCODE_FLUSH_COMPLETE', { totalEncoded: encodedFrameCount });
      }
      console.log(
        `[VME][ENCODE][COMPLETE] totalDecoded=${decodedFrameCount}, totalProcessed=${totalFramesProcessed}, totalEncoded=${encodedFrameCount}, totalClosed=${closedFrameCount}, maxEncodeGapMs=${maxEncodeGapMs.toFixed(1)}`
      );

      const videoProcessingDurationMs = performance.now() - videoProcessingStartTime;
      const frameStats = this.frameProcessor.getStats();
      console.info(`[VME][STAGE]\njobId=${context.operationId}\nstage=DECODE\ndurationMs=${videoProcessingDurationMs.toFixed(1)}`);
      console.info(`[VME][STAGE]\njobId=${context.operationId}\nstage=FRAME_PROCESSING\ndurationMs=${videoProcessingDurationMs.toFixed(1)}\nframesProcessed=${frameStats.totalFrames}\nframesDropped=${frameStats.droppedFrames}`);
      console.info(`[VME][STAGE]\njobId=${context.operationId}\nstage=SCALING\ndurationMs=${(frameStats.canvasFrames > 0 ? (videoProcessingDurationMs * (frameStats.canvasFrames / Math.max(1, frameStats.totalFrames))) : 0).toFixed(1)}`);
      console.info(`[VME][STAGE]\njobId=${context.operationId}\nstage=ENCODE\ndurationMs=${videoProcessingDurationMs.toFixed(1)}\nframesEncoded=${encodedFrameCount}`);

      // Immediately close video codecs to release hardware/system resources and prevent QuotaExceededError watchdog timeout
      try {
        videoEncoderLifecycle.close();
      } catch {
        // Safe guard
      }

      try {
        videoDecoderLifecycle.close();
      } catch {
        // Safe guard
      }

      // Compute effective video timeline boundary for safe tail normalization
      const lastVideoTiming = vTrack.sampleTable.stts && videoSampleIndex.totalSamples > 0
        ? videoResolver.resolveSampleTiming(videoSampleIndex.totalSamples - 1)
        : null;
      const videoEndTimeUs = Math.max(
        lastSuccessfulTimestampUs,
        lastVideoTiming ? (lastVideoTiming.ptsUs + lastVideoTiming.durationUs) : 0
      );

      // 9. Audio Processing via Direct AAC Passthrough or Fallback Transcode
      const audioStartTime = performance.now();
      if (hasAudio && audioReader && audioResolver) {
        const isSourceAac = Boolean(
          aTrack &&
          AacSampleAdapter.isAacCodec(aTrack.codecString ?? aTrack.sampleTable.codec ?? 'mp4a.40.2')
        );
        const totalAudioSamples = audioSampleIndex?.totalSamples ?? 0;

        if (isSourceAac) {
          if (!audioTrackConfigured && muxer.addAudioTrack) {
            const aacDescription =
              audioConfig?.description ??
              (aTrack?.description && aTrack.description.byteLength > 0
                ? aTrack.description
                : AacSampleAdapter.synthesizeAudioSpecificConfig(
                    aTrack?.sampleTable.sampleRateHz ?? 44100,
                    aTrack?.sampleTable.channelCount ?? 2,
                  ));

            muxer.addAudioTrack({
              codec: audioConfig?.codec ?? 'mp4a.40.2',
              sampleRate: audioConfig?.sampleRate ?? 44100,
              numberOfChannels: audioConfig?.numberOfChannels ?? 2,
              description: aacDescription,
            });
            audioTrackConfigured = true;
          }

          for (let i = 0; i < totalAudioSamples; i++) {
            context.throwIfCancelled();
            if (runtimeError) throw runtimeError;

            if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity && (i % 100 === 0 || i === 0)) {
              (globalThis as any).__vmeActiveRecordActivity('AUDIO_SAMPLE', { sampleIndex: i, isPassthrough: true });
            }

            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);

            if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
              if (timing.ptsUs > endUs) break;
              if (timing.ptsUs < startUs) continue;
            } else if (!activeSegment && videoEndTimeUs > 0) {
              // Clamp trailing audio that extends > 50ms past video end to preserve tight A/V container alignment
              if (timing.ptsUs > videoEndTimeUs + 50000) {
                break;
              }
            }

            const sampleBytes = await audioReader.readSample(i);
            const samplePtsUs = startUs > 0 ? Math.max(0, timing.ptsUs - startUs) : timing.ptsUs;

            tracker.onDecodedAudioUnit(timing.ptsUs);
            tracker.onProcessedAudioUnit(timing.ptsUs);
            tracker.onEncodedAudioSample(timing.ptsUs);
            tracker.onMuxedAudioSample(samplePtsUs);

            if (muxer.addAudioSample) {
              muxer.addAudioSample({
                type: 'key',
                timestamp: samplePtsUs,
                duration: timing.durationUs,
                byteLength: sampleBytes.byteLength,
                copyTo: (dest: Uint8Array) => dest.set(sampleBytes),
              });
            }
          }
        } else {
          for (let i = 0; i < totalAudioSamples; i++) {
            context.throwIfCancelled();
            if (runtimeError) throw runtimeError;

            if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity && (i % 100 === 0 || i === 0)) {
              (globalThis as any).__vmeActiveRecordActivity('AUDIO_SAMPLE', { sampleIndex: i, isPassthrough: false });
            }

            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);

            if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
              continue;
            } else if (!activeSegment && videoEndTimeUs > 0) {
              // Clamp trailing audio that extends > 50ms past video end to preserve tight A/V container alignment
              if (timing.ptsUs > videoEndTimeUs + 50000) {
                break;
              }
            }

            const audioBytes = await audioReader.readSample(i);
            audioDecoderLifecycle.decode({
              type: 'key',
              timestamp: timing.ptsUs,
              duration: timing.durationUs,
              data: audioBytes,
            });
          }

          if (!audioTrackConfigured && muxer.addAudioTrack && audioConfig) {
            const fallbackDesc = audioConfig.description ?? new Uint8Array([0x12, 0x10]);
            muxer.addAudioTrack({
              codec: 'mp4a.40.2',
              sampleRate: audioConfig.sampleRate,
              numberOfChannels: audioConfig.numberOfChannels,
              description: fallbackDesc,
            });
          }

          if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
            (globalThis as any).__vmeActiveRecordActivity('AUDIO_FLUSH', {});
          }
          await audioDecoderLifecycle.flush();
          await audioEncoderLifecycle.flush();
        }

        try {
          audioDecoderLifecycle.close();
        } catch {
          // Safe guard
        }
        try {
          audioEncoderLifecycle.close();
        } catch {
          // Safe guard
        }
      }

      const audioDurationMs = performance.now() - audioStartTime;
      console.info(`[VME][STAGE]\njobId=${context.operationId}\nstage=AUDIO\ndurationMs=${audioDurationMs.toFixed(1)}`);

      emitProgress(98, totalFramesProcessed);

      if (!videoTrackConfigured) {
        if (!avcConfig.description || avcConfig.description.byteLength === 0) {
          throw new VmeError({
            category: 'PROCESSING',
            code: 'ERR_FRAME_PROCESSING_FAILED',
            message: 'No video frames were encoded or missing AVC description',
            isRetryable: false,
            hasFallback: false,
            timestamp: new Date().toISOString(),
          });
        }
        muxer.addVideoTrack({
          codec,
          width,
          height,
          description: avcConfig.description,
          rotation: 0,
        });
      }

      // 11. Finalize Container and Produce Result
      const muxStartTime = performance.now();
      if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
        (globalThis as any).__vmeActiveRecordActivity('MUX_START', {});
      }
      const resultBlob = await muxer.finalize();
      if (typeof globalThis !== 'undefined' && (globalThis as any).__vmeActiveRecordActivity) {
        (globalThis as any).__vmeActiveRecordActivity('MUX_FINALIZE', { size: resultBlob.size });
      }
      const muxDurationMs = performance.now() - muxStartTime;
      console.info(`[VME][STAGE]\njobId=${context.operationId}\nstage=MUX\ndurationMs=${muxDurationMs.toFixed(1)}`);

      console.info(`[VME][FRAME_ACCOUNTING]\njobId=${context.operationId}\ntotalFrames=${frameStats.totalFrames}\nzeroCopyFrames=${frameStats.zeroCopyFrames}\ncanvasFrames=${frameStats.canvasFrames}\ndroppedFrames=${frameStats.droppedFrames}`);

      const resolvedSourceFps = vTrack.timescale && vTrack.sampleTable.stts ? (1000000 / (videoResolver.resolveSampleTiming(0).durationUs || 33333)).toFixed(1) : (fps || 30);
      console.info(`[VME][FPS_ACCOUNTING]\njobId=${context.operationId}\nsourceFps=${resolvedSourceFps}\nsourceFrameCount=${videoSampleIndex.totalSamples}\ntargetFps=${fps}\nframesKept=${frameStats.totalFrames - frameStats.droppedFrames}\nframesDropped=${frameStats.droppedFrames}\nptsIntervalSamples=${frameStats.ptsIntervalsUs.slice(0, 10).join(', ')}`);

      emitProgress(100, totalFramesProcessed);
      const outputDurationSeconds = activeSegment
        ? activeSegment.endTimeSeconds - activeSegment.startTimeSeconds
        : vTrack.durationSeconds ?? 0;

      const processingDurationMs = Math.max(1, performance.now() - startTime);
      const inputSizeBytes =
        (source as { size?: number }).size ??
        (source as { sizeBytes?: number }).sizeBytes ??
        isobmff.headerSizeBytes;
      const outputSizeBytes = resultBlob.size;
      const compressionRatio = inputSizeBytes > 0 ? outputSizeBytes / inputSizeBytes : 1;
      const compressionPercentage = inputSizeBytes > 0 ? (1 - compressionRatio) * 100 : 0;
      const inputDurationSeconds = vTrack.durationSeconds ?? outputDurationSeconds;
      const durationDeltaSeconds = Math.abs(inputDurationSeconds - outputDurationSeconds);
      const actualBitrateBps =
        outputDurationSeconds > 0 ? Math.round((outputSizeBytes * 8) / outputDurationSeconds) : bitrate;
      const throughputFps =
        processingDurationMs > 0 ? totalFramesProcessed / (processingDurationMs / 1000) : 0;
      const realtimeFactor =
        inputDurationSeconds > 0 ? processingDurationMs / 1000 / inputDurationSeconds : 0;
      const unexplainedFrameDelta = Math.abs(
        decodedFrameCount - (encodedFrameCount + droppedFrameCount),
      );

      const observedSourceBitrate =
        typeof plan.decisionMetadata?.observedSourceBitrateBps === 'number'
          ? plan.decisionMetadata.observedSourceBitrateBps
          : undefined;

      const bitrateReductionPercentage =
        observedSourceBitrate && observedSourceBitrate > 0
          ? ((observedSourceBitrate - actualBitrateBps) / observedSourceBitrate) * 100
          : undefined;

      const invariant = activeSegment
        ? TransformationInvariant.createTrim(
            videoSampleIndex.totalSamples,
            totalFramesProcessed,
            audioSampleIndex?.totalSamples ?? 0,
            hasAudio ? totalFramesProcessed : 0,
          )
        : (vTrack.width !== width || vTrack.height !== height)
        ? TransformationInvariant.createSpatialRescale(
            videoSampleIndex.totalSamples,
            audioSampleIndex?.totalSamples ?? 0,
            {
              from: { width: vTrack.width ?? width, height: vTrack.height ?? height },
              to: { width, height },
            },
          )
        : TransformationInvariant.createNoOpTranscode(
            videoSampleIndex.totalSamples,
            audioSampleIndex?.totalSamples ?? 0,
          );

      tracker.markCompleted();
      const forensics = tracker.generateReport(invariant);

      const performanceMetrics: TranscodePerformanceMetrics = {
        inputSizeBytes,
        outputSizeBytes,
        compressionRatio,
        compressionPercentage,
        ...(bitrateReductionPercentage !== undefined ? { bitrateReductionPercentage } : {}),
        inputDurationSeconds,
        outputDurationSeconds,
        durationDeltaSeconds,
        ...(vTrack.width && vTrack.height
          ? { inputResolution: { width: vTrack.width, height: vTrack.height } }
          : {}),
        outputResolution: { width, height },
        ...(observedSourceBitrate !== undefined ? { sourceBitrateBps: observedSourceBitrate } : {}),
        actualBitrateBps,
        processingDurationMs,
        throughputFps,
        realtimeFactor,
        decodedFrameCount,
        encodedFrameCount,
        droppedFrameCount,
        outputSampleCount: totalFramesProcessed,
        unexplainedFrameDelta,
        avSyncOffsetMs: 0,
        peakEstimatedWorkingSetBytes: Math.round(outputSizeBytes * 2.5 + 5000000),
        forensics,
      };

      this.frameProcessor.close();
      try {
        videoDecoderLifecycle.close();
      } catch {
        // Safe guard
      }
      try {
        videoEncoderLifecycle.close();
      } catch {
        // Safe guard
      }
      try {
        audioDecoderLifecycle.close();
      } catch {
        // Safe guard
      }
      try {
        audioEncoderLifecycle.close();
      } catch {
        // Safe guard
      }

      return {
        blob: resultBlob,
        totalFramesProcessed,
        durationSeconds: outputDurationSeconds,
        outputSizeBytes: resultBlob.size,
        hasAudioTrack: Boolean(hasAudio && audioTrackConfigured),
        metrics: performanceMetrics,
      };
    } catch (err) {
      this.frameProcessor.close();
      scheduler.close();
      muxer.close();
      videoDecoderLifecycle.close();
      videoEncoderLifecycle.close();
      audioDecoderLifecycle.close();
      audioEncoderLifecycle.close();
      this.close();

      if (err instanceof VmeError) throw err;

      throw new VmeError({
        category: 'PROCESSING',
        code: context.signal?.aborted ? 'ERR_PROCESSOR_CANCELLED' : 'ERR_FRAME_PROCESSING_FAILED',
        message: `Video/Audio transcoding pipeline failed: ${err instanceof Error ? err.message : String(err)}`,
        operationId: context.operationId,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  close(): void {
    this.frameProcessor.close();
    this.frameManager.closeAll();
    this.avSync.reset();
  }
}
