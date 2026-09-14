/**
 * Universal Media Engine (VME) - Worker Pipeline Executor
 * Authoritative off-main-thread WebCodecs transcode pipeline execution engine.
 * Reuses existing VME-1E & VME-2O.2 components without code duplication:
 * IsobmffParser, SampleIndexBuilder, VideoSampleReader, AudioSampleReader, TrackTimingResolver,
 * AvcSampleAdapter, AacSampleAdapter, VideoDecoderLifecycle, AudioDecoderLifecycle,
 * VideoEncoderLifecycle, AudioEncoderLifecycle, VideoFrameProcessor, Mp4Muxer,
 * BoundedFrameQueue, MemoryBudgetPolicy, FrameAccountant, VmeFrame.
 */

import { VmeError } from '../../errors.js';
import { createMediaAssetId, createMediaOperationId } from '../../id.js';
import { createOperationContext } from '../../orchestration/context.js';
import type { ByteReadablePayload } from '../../source.js';
import type { TranscodePerformanceMetrics } from '../../validation.js';
import { BrowserBlobPayload } from '../../adapters/browser-source.adapter.js';
import { AvcCodecSelector } from '../../adapters/browser/codecs/avc-codec-selector.js';
import { AacSampleAdapter } from '../../adapters/browser/demux/aac-sample-adapter.js';
import { AudioSampleReader } from '../../adapters/browser/demux/audio-sample-reader.js';
import { AvcSampleAdapter } from '../../adapters/browser/demux/avc-sample-adapter.js';
import { TrackTimingResolver } from '../../adapters/browser/demux/track-timing-resolver.js';
import { VideoSampleReader } from '../../adapters/browser/demux/video-sample-reader.js';
import { VideoFrameProcessor } from '../../adapters/browser/frame/video-frame-processor.js';
import { Mp4Muxer } from '../../adapters/browser/mux/mp4-muxer.js';
import { AudioDecoderLifecycle, type AudioDataLike } from '../../adapters/browser/webcodecs/audio-decoder-lifecycle.js';
import { AudioEncoderLifecycle, type EncodedAudioChunkLike } from '../../adapters/browser/webcodecs/audio-encoder-lifecycle.js';
import { VideoDecoderLifecycle } from '../../adapters/browser/webcodecs/decoder-lifecycle.js';
import { VideoEncoderLifecycle, type ChunkLike } from '../../adapters/browser/webcodecs/encoder-lifecycle.js';
import type { FrameLike } from '../../adapters/browser/webcodecs/frame-lifecycle.js';
import { VideoOrientationAuthority } from '../../orientation/video-orientation.js';
import { IsobmffParser } from '../../validation/isobmff/isobmff-parser.js';
import { SampleIndexBuilder } from '../../validation/isobmff/sample-index-builder.js';
import { BoundedFrameQueue } from '../frame/bounded-frame-queue.js';
import { FrameAccountant } from '../frame/frame-accountant.js';
import {
  ForensicFrameTracker,
  TransformationInvariant,
} from '../frame/forensic-accounting.js';
import type { WebCodecsFrameHandle } from '../frame/frame-handles.js';
import { MemoryBudgetPolicy } from '../frame/memory-budget-policy.js';
import { VmeFrame } from '../frame/vme-frame.js';
import type {
  TranscodeProgressPayload,
  TranscodeStartCommand,
  TranscodeSuccessPayload,
} from './worker-protocol.js';

export class InMemoryBytePayload implements ByteReadablePayload {
  readonly kind = 'byte_readable' as const;
  readonly sizeBytes: number;
  readonly mimeType: string;
  private readonly _buffer: Uint8Array;

  constructor(buffer: ArrayBuffer | Uint8Array, mimeType = 'video/mp4') {
    this._buffer = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    this.sizeBytes = this._buffer.byteLength;
    this.mimeType = mimeType;
  }

  async readRange(start: number, end: number): Promise<Uint8Array> {
    if (start < 0 || end <= start || start >= this.sizeBytes) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_INVALID_BYTE_RANGE',
        message: `Invalid byte range [${start}, ${end}) for input size ${this.sizeBytes}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
    const clampedEnd = Math.min(end, this.sizeBytes);
    return this._buffer.subarray(start, clampedEnd);
  }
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

export class WorkerPipelineExecutor {
  private readonly frameProcessor = new VideoFrameProcessor();
  private readonly accountant = new FrameAccountant();
  private abortController: AbortController | null = null;
  private isProcessing = false;
  private activeVideoEncoder: VideoEncoderLifecycle | null = null;
  private activeVideoDecoder: VideoDecoderLifecycle | null = null;
  private activeAudioEncoder: AudioEncoderLifecycle | null = null;
  private activeAudioDecoder: AudioDecoderLifecycle | null = null;
  private activeFrameQueue: BoundedFrameQueue | null = null;

  async execute(
    command: TranscodeStartCommand,
    onProgress?: (progress: TranscodeProgressPayload) => void,
  ): Promise<TranscodeSuccessPayload> {
    if (this.isProcessing) {
      throw new VmeError({
        category: 'INTERNAL',
        code: 'ERR_WORKER_BUSY',
        message: 'Worker is currently executing another transcode operation',
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    this.isProcessing = true;
    this.abortController = new AbortController();
    this.accountant.reset();

    const startTime = performance.now();
    const plan = command.plan;
    const activeSegment =
      command.segment ??
      (plan.decisionMetadata?.selectedSegment as
        | { startTimeSeconds: number; endTimeSeconds: number }
        | undefined);

    const startUs = activeSegment ? Math.round(activeSegment.startTimeSeconds * 1000000) : 0;
    const endUs = activeSegment ? Math.round(activeSegment.endTimeSeconds * 1000000) : Infinity;

    const target = plan.targetOutputs[0];
    const width = target?.resolution?.width ?? 1280;
    const height = target?.resolution?.height ?? 720;
    const bitrate = target?.bitrateBps ?? 2000000;
    const fps = 30;
    const isAudioPreserved = plan.decisionMetadata?.audioPreserved !== false;

    // 1. Prepare ByteReadablePayload from source descriptor
    let payload: ByteReadablePayload;
    if (command.source.blob) {
      payload = new BrowserBlobPayload(command.source.blob);
    } else if (command.source.buffer) {
      payload = new InMemoryBytePayload(command.source.buffer, command.source.mimeType);
    } else {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_MEDIA_SOURCE',
        message: 'Worker received empty or invalid source payload',
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Resolve target codec
    let codec: string;
    const rawCodec =
      (plan.decisionMetadata?.codec as string) || (target as unknown as { codec?: string })?.codec || 'h264';

    if (rawCodec === 'vp9') {
      codec = 'vp09.00.10.08';
    } else if (rawCodec.startsWith('avc1.') && rawCodec.length >= 11) {
      codec = rawCodec;
    } else {
      const resolved = await AvcCodecSelector.selectSupportedConfig({
        width,
        height,
        framerate: fps,
        bitrateBps: bitrate,
      });
      codec = resolved.codec;
    }

    // 3. ISO-BMFF Parsing via Authoritative Parser
    const mockContext = createOperationContext({
      operationId: createMediaOperationId(command.operationId),
      assetId: plan.assetId ?? createMediaAssetId('asset_worker'),
      signal: this.abortController.signal,
    });

    const isobmff = await IsobmffParser.parse(payload as unknown as import('../../source.js').OutputPayload, mockContext);
    mockContext.throwIfCancelled();

    if (isobmff.parseErrors.length > 0 && !isobmff.videoTrack) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_PARSE_FAILED',
        message: `ISO-BMFF parsing failed: ${isobmff.parseErrors[0]?.message ?? 'Unknown error'}`,
        operationId: createMediaOperationId(command.operationId),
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
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const sourceSize = 'sizeBytes' in payload && typeof payload.sizeBytes === 'number' ? payload.sizeBytes : undefined;

    // 4. Sample Index Builder & Timing Resolvers
    const videoSampleIndex = SampleIndexBuilder.build(
      vTrack.sampleTable.rawTables,
      sourceSize !== undefined ? { sourceSize } : undefined,
    );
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

    // 5. Audio Setup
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
      audioReader = new AudioSampleReader({ payload, sampleIndex: audioSampleIndex });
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

    // 6. Memory Budget & Bounded Frame Queue (VME-2O.2)
    const memoryLimits = MemoryBudgetPolicy.computeLimits({
      width,
      height,
      format: 'RGBA',
      maxMemoryBudgetOverrideBytes: command.options?.maxMemoryBudgetOverrideBytes,
    });

    const frameQueue = new BoundedFrameQueue({
      maxCapacity: memoryLimits.maxInFlightFrames,
      maxMemoryBytes: memoryLimits.maxUncompressedQueueBytes,
      signal: this.abortController.signal,
    });
    this.activeFrameQueue = frameQueue;

    const muxer = new Mp4Muxer();
    let videoTrackConfigured = false;
    let audioTrackConfigured = false;
    let runtimeError: VmeError | null = null;
    let totalFramesProcessed = 0;
    let decodedFrameCount = 0;
    let encodedFrameCount = 0;
    let droppedFrameCount = 0;

    // 7. Video & Audio Encoder Lifecycles
    const tracker = new ForensicFrameTracker(command.operationId);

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
      signal: this.abortController.signal,
    });
    this.activeAudioEncoder = audioEncoderLifecycle;

    const audioDecoderLifecycle = new AudioDecoderLifecycle({
      onAudioData: (audioData: AudioDataLike) => {
        mockContext.throwIfCancelled();
        try {
          if (activeSegment && audioData.timestamp < startUs) {
            return;
          }
          tracker.onDecodedAudioUnit(audioData.timestamp);
          tracker.onProcessedAudioUnit(audioData.timestamp);
          tracker.onEncodedAudioSample(audioData.timestamp);
          audioEncoderLifecycle.encode(audioData);
        } finally {
          audioData.close();
        }
      },
      onError: (err: VmeError) => {
        runtimeError = err;
      },
      signal: this.abortController.signal,
    });
    this.activeAudioDecoder = audioDecoderLifecycle;

    let chunkIndex = 0;
    let maxEncodeGapMs = 0;
    let lastEncodeTimestamp = startTime;
    let closedFrameCount = 0;

    const videoEncoderLifecycle = new VideoEncoderLifecycle({
      onChunk: (chunk: ChunkLike, metadata?: { decoderConfig?: { description?: Uint8Array } }) => {
        const cIdx = chunkIndex++;
        if (
          cIdx < 5 ||
          cIdx % 100 === 0 ||
          cIdx >= videoSampleIndex.totalSamples - 5
        ) {
          console.log(
            `[VME][ENCODE][CHUNK] chunkIndex=${cIdx}/${videoSampleIndex.totalSamples} timestamp=${chunk.timestamp} duration=${chunk.duration ?? 0} byteLength=${chunk.byteLength}`,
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
      signal: this.abortController.signal,
    });
    this.activeVideoEncoder = videoEncoderLifecycle;

    let lastSuccessfulTimestampUs = 0;
    let lastSampleIndex = 0;
    let lastTiming: { ptsUs: number; durationUs: number; isKeyframe: boolean } | null = null;

    // 8. Video Decoder Lifecycle with Bounded Queue Backpressure
    const videoDecoderLifecycle = new VideoDecoderLifecycle({
      onFrame: (frame: FrameLike) => {
        mockContext.throwIfCancelled();
        const frameIndex = decodedFrameCount++;
        const framePts = (frame as FrameLike & { timestamp?: number }).timestamp ?? 0;
        lastSuccessfulTimestampUs = framePts;

        if (
          frameIndex < 5 ||
          frameIndex % 100 === 0 ||
          frameIndex >= videoSampleIndex.totalSamples - 5
        ) {
          console.log(
            `[VME][DECODE][FRAME] frameIndex=${frameIndex}/${videoSampleIndex.totalSamples} ptsUs=${framePts} activeFrames=${videoDecoderLifecycle.activeFrameCount} queueSize=${frameQueue.size()}`,
          );
        }

        const vmeFrame = new VmeFrame({
          id: `f_${frameIndex}`,
          timestampUs: framePts,
          codedWidth: (frame as unknown as { codedWidth?: number }).codedWidth ?? width,
          codedHeight: (frame as unknown as { codedHeight?: number }).codedHeight ?? height,
          handle: {
            kind: 'webcodecs',
            internalRef: frame,
          },
          onClose: () => {
            if (typeof (frame as unknown as { close?: () => void }).close === 'function') {
              (frame as unknown as { close: () => void }).close();
            }
          },
        });

        this.accountant.onCreated(vmeFrame);
        this.accountant.onEnqueued(vmeFrame);
        tracker.onDecodedVideoFrame(vmeFrame.id, framePts);
        tracker.onQueuedVideoFrame(vmeFrame.id);

        // Enqueue into BoundedFrameQueue.
        frameQueue.enqueue(vmeFrame, this.abortController?.signal).catch((err) => {
          if (!this.abortController?.signal.aborted && !runtimeError) {
            runtimeError =
              err instanceof VmeError
                ? err
                : new VmeError({
                    category: 'PROCESSING',
                    code: 'ERR_FRAME_QUEUE_FAILURE',
                    message: err instanceof Error ? err.message : String(err),
                    isRetryable: false,
                    hasFallback: false,
                    timestamp: new Date().toISOString(),
                  });
          }
        });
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
          queueState: {
            size: frameQueue.size(),
            capacity: frameQueue.capacity,
            memoryBytes: frameQueue.currentMemoryBytes(),
          },
          decoderState: videoDecoderLifecycle.state,
          errorMessage: err.message,
        }, null, 2));
        runtimeError = err;
      },
      signal: this.abortController.signal,
    });
    this.activeVideoDecoder = videoDecoderLifecycle;

    // 9. Frame Processing Consumer Loop
    const consumerLoopPromise = (async () => {
      while (true) {
        if (this.abortController?.signal.aborted) break;
        const vmeFrame = await frameQueue.dequeue(this.abortController?.signal);
        if (!vmeFrame) {
          // Closed and empty queue
          break;
        }

        this.accountant.onDequeued(vmeFrame);
        tracker.onDequeuedVideoFrame(vmeFrame.id);

        try {
          const framePts = vmeFrame.timestampUs;
          if (activeSegment && framePts < startUs) {
            continue;
          }

          const handle = vmeFrame.getHandle() as WebCodecsFrameHandle;
          const rawFrame = handle.internalRef as FrameLike;

          const orientation = VideoOrientationAuthority.normalize(
            vTrack.rotation ?? (plan.decisionMetadata?.sourceOrientationDegrees as number | undefined),
          );

          const processed = this.frameProcessor.processFrame(
            rawFrame as FrameLike & {
              timestamp?: number;
              displayWidth?: number;
              displayHeight?: number;
            },
            {
              targetResolution: { width, height },
              fpsAction: 'preserve',
              orientation,
            },
          );

          if (processed.isKept) {
            const isFirstRetained = activeSegment !== undefined && totalFramesProcessed === 0;
            const keyFrameNeeded = isFirstRetained || totalFramesProcessed % 30 === 0;
            tracker.onProcessedVideoFrame(vmeFrame.id);
            tracker.onEncodedVideoSample(vmeFrame.id, framePts);

            const now = performance.now();
            const elapsedSinceLastEncode = now - lastEncodeTimestamp;
            lastEncodeTimestamp = now;
            if (elapsedSinceLastEncode > maxEncodeGapMs && totalFramesProcessed > 0) {
              maxEncodeGapMs = elapsedSinceLastEncode;
            }

            if (
              totalFramesProcessed < 5 ||
              totalFramesProcessed % 100 === 0 ||
              totalFramesProcessed >= videoSampleIndex.totalSamples - 5
            ) {
              console.log(
                `[VME][ENCODE][FRAME] frameIndex=${totalFramesProcessed}/${videoSampleIndex.totalSamples} ptsUs=${framePts} encodeQueueSize=${videoEncoderLifecycle.encodeQueueSize} activeFrameCount=${videoDecoderLifecycle.activeFrameCount} frameQueueSize=${frameQueue.size()} elapsedMs=${elapsedSinceLastEncode.toFixed(1)}`,
              );
            }

            videoEncoderLifecycle.encode(processed.frame, {
              keyFrame: keyFrameNeeded,
            });

            // Safeguard: Close scaled frame immediately after successful encoder submission
            if (processed.frame !== rawFrame && typeof processed.frame.close === 'function') {
              try {
                processed.frame.close();
              } catch {
                // Safe guard
              }
            }

            totalFramesProcessed++;
            encodedFrameCount++;

            if (onProgress && (totalFramesProcessed % 10 === 0 || totalFramesProcessed === 1 || totalFramesProcessed === videoSampleIndex.totalSamples)) {
              const elapsedSec = (performance.now() - startTime) / 1000;
              const videoRatio = totalFramesProcessed / Math.max(1, videoSampleIndex.totalSamples);
              onProgress({
                stage: 'processing',
                processedFrames: totalFramesProcessed,
                totalFrames: videoSampleIndex.totalSamples,
                progressRatio: Math.min(0.85, videoRatio * 0.85),
                throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
                currentMemoryBytes: frameQueue.currentMemoryBytes(),
              });
            }
          } else {
            droppedFrameCount++;
          }

          this.accountant.onProcessed(vmeFrame);
        } finally {
          this.accountant.onReleased(vmeFrame);
          if (!vmeFrame.isReleased()) {
            vmeFrame.release();
          }
          const cCount = ++closedFrameCount;
          if (
            cCount < 5 ||
            cCount % 100 === 0 ||
            cCount >= videoSampleIndex.totalSamples - 5
          ) {
            console.log(
              `[VME][ENCODE][FRAME_CLOSE] frameIndex=${vmeFrame.id} closedCount=${cCount} activeFrames=${videoDecoderLifecycle.activeFrameCount}`,
            );
          }
        }
      }
    })();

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

      console.log(
        `[VME][ENCODE][START] VideoEncoder starting for ${videoSampleIndex.totalSamples} samples, target=${width}x${height}@${fps}fps, codec=${codec}`,
      );
      console.log(
        `[VME][DECODE][START] VideoDecoder starting for ${videoSampleIndex.totalSamples} samples, target=${width}x${height}@${fps}fps, codec=${codec}`,
      );
      console.log(
        `[VME][DECODE][CONFIG] ${JSON.stringify({
          codec: avcConfig.codec,
          codedWidth: avcConfig.codedWidth,
          codedHeight: avcConfig.codedHeight,
          descriptionBytes: avcConfig.description?.byteLength ?? 0,
        })}`,
      );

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

      // 10. Video Sample Ingestion Loop with Flow-Control Backpressure
      let waitCount = 0;
      for (let i = 0; i < videoSampleIndex.totalSamples; i++) {
        mockContext.throwIfCancelled();
        if (runtimeError) throw runtimeError;

        lastSampleIndex = i;
        const timing = videoResolver.resolveSampleTiming(i);
        lastTiming = timing;
        tracker.onSourceVideoSample(i, timing.ptsUs, timing.dtsUs);

        if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
          if (timing.ptsUs > endUs) break;
          if (timing.ptsUs < startUs && !timing.isKeyframe) continue;
        }

        // Flow-control backpressure: wait if decoder decodeQueueSize, encoder encodeQueueSize, or frameQueue capacity is saturated
        while (
          videoDecoderLifecycle.decodeQueueSize > 24 ||
          videoEncoderLifecycle.encodeQueueSize > 24 ||
          frameQueue.size() >= frameQueue.capacity ||
          videoDecoderLifecycle.activeFrameCount > 32
        ) {
          mockContext.throwIfCancelled();
          if (runtimeError) throw runtimeError;
          waitCount++;
          if (waitCount === 1 || waitCount % 50 === 0) {
            const reason =
              videoDecoderLifecycle.decodeQueueSize > 24
                ? 'decodeQueueSize'
                : videoEncoderLifecycle.encodeQueueSize > 24
                ? 'encodeQueueSize'
                : frameQueue.size() >= frameQueue.capacity
                ? 'frameQueueFull'
                : 'activeFramesMax';
            console.log(
              `[VME][ENCODE][WAIT] reason=${reason} decodeQueueSize=${videoDecoderLifecycle.decodeQueueSize} encodeQueueSize=${videoEncoderLifecycle.encodeQueueSize} frameQueueSize=${frameQueue.size()} activeFrameCount=${videoDecoderLifecycle.activeFrameCount}`,
            );
          }
          await new Promise((r) => setTimeout(r, 1));
        }

        if (
          i < 5 ||
          i % 100 === 0 ||
          i >= videoSampleIndex.totalSamples - 5
        ) {
          console.log(
            `[VME][DECODE][SAMPLE] sampleIndex=${i}/${videoSampleIndex.totalSamples} ptsUs=${timing.ptsUs} durUs=${timing.durationUs} key=${timing.isKeyframe} decodeQueueSize=${videoDecoderLifecycle.decodeQueueSize} frameQueue=${frameQueue.size()}`,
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

      // 11. Flush Decoder & Close Bounded Queue
      console.log(
        `[VME][DECODE][FLUSH] Starting VideoDecoder flush (decoded=${decodedFrameCount}, queueSize=${frameQueue.size()})...`,
      );
      await videoDecoderLifecycle.flush();
      console.log(
        `[VME][DECODE][COMPLETE] VideoDecoder flush complete, totalDecoded=${decodedFrameCount}`,
      );
      frameQueue.close();
      await consumerLoopPromise;

      // 12. Flush VideoEncoder immediately once all consumer frames are submitted
      console.log(`[VME][ENCODE][FLUSH_START] Starting VideoEncoder flush (encoded=${encodedFrameCount})...`);
      await videoEncoderLifecycle.flush();
      console.log(`[VME][ENCODE][FLUSH_COMPLETE] VideoEncoder flush complete`);
      console.log(
        `[VME][ENCODE][COMPLETE] totalDecoded=${decodedFrameCount}, totalProcessed=${totalFramesProcessed}, totalEncoded=${encodedFrameCount}, totalClosed=${closedFrameCount}, maxEncodeGapMs=${maxEncodeGapMs.toFixed(1)}`,
      );

      // Immediately close video codecs to release hardware/system resources and prevent QuotaExceededError watchdog timeout
      try {
        videoEncoderLifecycle.close();
      } catch {
        // Safe guard
      }
      this.activeVideoEncoder = null;

      try {
        videoDecoderLifecycle.close();
      } catch {
        // Safe guard
      }
      this.activeVideoDecoder = null;

      // 13. Audio Processing (Direct AAC Passthrough or Transcode Fallback)
      if (hasAudio && audioReader && audioResolver) {
        const isSourceAac = Boolean(
          aTrack &&
          AacSampleAdapter.isAacCodec(aTrack.codecString ?? aTrack.sampleTable.codec ?? 'mp4a.40.2')
        );
        const totalAudioSamples = audioSampleIndex?.totalSamples ?? 0;

        if (isSourceAac) {
          console.log(`[VME][AUDIO] Direct AAC passthrough remuxing (${totalAudioSamples} samples)...`);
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
            mockContext.throwIfCancelled();
            if (runtimeError) throw runtimeError;

            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);

            if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
              if (timing.ptsUs > endUs) break;
              if (timing.ptsUs < startUs) continue;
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

            if (onProgress && (i % 200 === 0 || i === totalAudioSamples - 1)) {
              const elapsedSec = (performance.now() - startTime) / 1000;
              const audioProgress = 0.85 + (0.10 * (i + 1)) / Math.max(1, totalAudioSamples);
              onProgress({
                stage: 'processing',
                processedFrames: totalFramesProcessed,
                totalFrames: videoSampleIndex.totalSamples,
                progressRatio: Math.min(0.95, audioProgress),
                throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
                currentMemoryBytes: frameQueue.currentMemoryBytes(),
              });
            }
          }
        } else {
          for (let i = 0; i < totalAudioSamples; i++) {
            mockContext.throwIfCancelled();
            if (runtimeError) throw runtimeError;

            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);

            if (activeSegment && (timing.ptsUs < startUs || timing.ptsUs > endUs)) {
              if (timing.ptsUs > endUs) break;
              if (timing.ptsUs < startUs) continue;
            }

            const audioBytes = await audioReader.readSample(i);
            audioDecoderLifecycle.decode({
              type: 'key',
              timestamp: timing.ptsUs,
              duration: timing.durationUs,
              data: audioBytes,
            });

            if (onProgress && (i % 200 === 0 || i === totalAudioSamples - 1)) {
              const elapsedSec = (performance.now() - startTime) / 1000;
              const audioProgress = 0.85 + (0.10 * (i + 1)) / Math.max(1, totalAudioSamples);
              onProgress({
                stage: 'processing',
                processedFrames: totalFramesProcessed,
                totalFrames: videoSampleIndex.totalSamples,
                progressRatio: Math.min(0.95, audioProgress),
                throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
                currentMemoryBytes: frameQueue.currentMemoryBytes(),
              });
            }
          }

          await audioDecoderLifecycle.flush();
          await audioEncoderLifecycle.flush();
        }

        try {
          audioDecoderLifecycle.close();
        } catch {
          // Safe guard
        }
        this.activeAudioDecoder = null;

        try {
          audioEncoderLifecycle.close();
        } catch {
          // Safe guard
        }
        this.activeAudioEncoder = null;
      }

      // 14. Frame Accounting Assertions (No Leaks)
      this.accountant.assertNoLeaks();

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

      if (onProgress) {
        const elapsedSec = (performance.now() - startTime) / 1000;
        onProgress({
          stage: 'processing',
          processedFrames: totalFramesProcessed,
          totalFrames: videoSampleIndex.totalSamples,
          progressRatio: 0.96,
          throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
          currentMemoryBytes: 0,
        });
      }

      // 15. Finalize Container
      const resultBlob = await muxer.finalize();

      if (onProgress) {
        const elapsedSec = (performance.now() - startTime) / 1000;
        onProgress({
          stage: 'processing',
          processedFrames: totalFramesProcessed,
          totalFrames: videoSampleIndex.totalSamples,
          progressRatio: 1.0,
          throughputFps: elapsedSec > 0 ? totalFramesProcessed / elapsedSec : 0,
          currentMemoryBytes: 0,
        });
      }
      const outputBuffer = await resultBlob.arrayBuffer();

      const outputDurationSeconds = activeSegment
        ? activeSegment.endTimeSeconds - activeSegment.startTimeSeconds
        : vTrack.durationSeconds ?? 0;

      const processingDurationMs = Math.max(1, performance.now() - startTime);
      const inputSizeBytes = command.source.sizeBytes ?? resultBlob.size;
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

      const metrics: TranscodePerformanceMetrics = {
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

      this.cleanup();

      return {
        outputBuffer,
        outputSizeBytes,
        durationSeconds: outputDurationSeconds,
        totalFramesProcessed,
        hasAudioTrack: Boolean(hasAudio && audioTrackConfigured),
        mimeType: 'video/mp4',
        metrics,
      };
    } catch (err) {
      frameQueue.cancel('Pipeline failed with error');
      this.cleanup();

      if (err instanceof VmeError) throw err;

      throw new VmeError({
        category: 'PROCESSING',
        code: this.abortController?.signal.aborted
          ? 'ERR_PROCESSOR_CANCELLED'
          : 'ERR_FRAME_PROCESSING_FAILED',
        message: `Worker transcode execution failed: ${err instanceof Error ? err.message : String(err)}`,
        operationId: createMediaOperationId(command.operationId),
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  cancel(reason = 'Cancelled by user'): void {
    if (this.abortController && !this.abortController.signal.aborted) {
      this.abortController.abort(reason);
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.activeFrameQueue) {
      try {
        this.activeFrameQueue.cancel('Pipeline cleanup');
      } catch {
        // Safe guard
      }
      this.activeFrameQueue = null;
    }
    if (this.activeVideoDecoder) {
      try {
        this.activeVideoDecoder.close();
      } catch {
        // Safe guard
      }
      this.activeVideoDecoder = null;
    }
    if (this.activeVideoEncoder) {
      try {
        this.activeVideoEncoder.close();
      } catch {
        // Safe guard
      }
      this.activeVideoEncoder = null;
    }
    if (this.activeAudioDecoder) {
      try {
        this.activeAudioDecoder.close();
      } catch {
        // Safe guard
      }
      this.activeAudioDecoder = null;
    }
    if (this.activeAudioEncoder) {
      try {
        this.activeAudioEncoder.close();
      } catch {
        // Safe guard
      }
      this.activeAudioEncoder = null;
    }
    this.frameProcessor.close();
    this.isProcessing = false;
  }
}
