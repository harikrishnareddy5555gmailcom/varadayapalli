/**
 * Universal Media Engine (VME) - Chromium WebCodecs End-to-End Canary (VME-1E.6)
 *
 * Proves the existing VME real-media pipeline inside an actual Chromium WebCodecs runtime:
 * MP4 -> IsobmffParser -> Track Discovery -> SampleIndex -> Video/AudioSampleReader ->
 * AVC/AAC Sample Adapters -> TrackTimingResolver -> VideoDecoder/AudioDecoder ->
 * actual VideoFrame/AudioData -> Integrity + Timing Validation.
 *
 * Implements strict classification:
 * - PASS
 * - VME_BUG
 * - EXPECTED_UNSUPPORTED
 * - INVALID_MEDIA
 * - BROWSER_CAPABILITY_LIMITATION
 * - TEST_ENVIRONMENT_LIMITATION
 */

import { VmeError } from '../../errors.js';
import { createMediaAssetId, createMediaOperationId } from '../../id.js';
import { createOperationContext } from '../../orchestration/context.js';
import type { ByteReadablePayload, OutputPayload } from '../../source.js';
import { BrowserBlobPayload } from '../../adapters/browser-source.adapter.js';
import { AacSampleAdapter } from '../../adapters/browser/demux/aac-sample-adapter.js';
import { AudioSampleReader } from '../../adapters/browser/demux/audio-sample-reader.js';
import { AvcSampleAdapter } from '../../adapters/browser/demux/avc-sample-adapter.js';
import { TrackTimingResolver } from '../../adapters/browser/demux/track-timing-resolver.js';
import { VideoSampleReader } from '../../adapters/browser/demux/video-sample-reader.js';
import { AudioDecoderLifecycle } from '../../adapters/browser/webcodecs/audio-decoder-lifecycle.js';
import { VideoDecoderLifecycle } from '../../adapters/browser/webcodecs/decoder-lifecycle.js';
import { WebCodecsProbe } from '../../adapters/browser/webcodecs/webcodecs-probe.js';
import { IsobmffParser } from '../isobmff/isobmff-parser.js';
import { SampleIndexBuilder } from '../isobmff/sample-index-builder.js';

export type ChromiumCanaryStatus =
  | 'PASS'
  | 'VME_BUG'
  | 'EXPECTED_UNSUPPORTED'
  | 'INVALID_MEDIA'
  | 'BROWSER_CAPABILITY_LIMITATION'
  | 'TEST_ENVIRONMENT_LIMITATION';

export interface CanarySampleRecord {
  readonly sampleIndex: number;
  readonly decodeOrder: number;
  readonly dtsUs: number;
  readonly ptsUs: number;
  readonly durationUs: number;
  readonly isKeyframe: boolean;
  readonly sizeBytes: number;
}

export interface FirstVideoFrameInfo {
  readonly codedWidth: number;
  readonly codedHeight: number;
  readonly timestampUs: number;
  readonly durationUs?: number;
  readonly isValid: boolean;
}

export interface FirstAudioDataInfo {
  readonly numberOfFrames: number;
  readonly numberOfChannels: number;
  readonly sampleRate: number;
  readonly timestampUs: number;
  readonly isValid: boolean;
}

export interface ChromiumCanaryReport {
  readonly fixtureName?: string;
  readonly fileSizeBytes: number;
  readonly browser: {
    readonly userAgent: string;
    readonly webCodecsAvailable: boolean;
    readonly videoDecoderAvailable: boolean;
    readonly audioDecoderAvailable: boolean;
  };
  readonly container: {
    readonly isMp4: boolean;
    readonly majorBrand?: string;
    readonly isFastStartStreamable: boolean;
    readonly durationSeconds: number;
    readonly trackCount: number;
    readonly rootBoxes: readonly string[];
  };
  readonly video?: {
    readonly trackId: number;
    readonly codec: string;
    readonly codedWidth: number;
    readonly codedHeight: number;
    readonly timescale: number;
    readonly totalSamples: number;
    readonly decodedFramesCount: number;
    readonly keyframesDecoded: number;
    readonly firstFrame?: FirstVideoFrameInfo;
    readonly decodeOrderPreserved: boolean;
    readonly sampleRecords: readonly CanarySampleRecord[];
  };
  readonly audio?: {
    readonly trackId: number;
    readonly codec: string;
    readonly sampleRate: number;
    readonly numberOfChannels: number;
    readonly timescale: number;
    readonly totalSamples: number;
    readonly decodedAudioDataCount: number;
    readonly firstAudio?: FirstAudioDataInfo;
    readonly sampleRecords: readonly CanarySampleRecord[];
  };
  readonly timing: {
    readonly firstVideoPtsUs?: number;
    readonly firstAudioPtsUs?: number;
    readonly lastVideoPtsUs?: number;
    readonly lastAudioPtsUs?: number;
    readonly videoDurationUs?: number;
    readonly audioDurationUs?: number;
    readonly avSyncOffsetUs?: number;
    readonly durationDifferenceUs?: number;
  };
  readonly decoder: {
    readonly videoConfigured: boolean;
    readonly audioConfigured: boolean;
    readonly videoDecoderSupported?: boolean;
    readonly audioDecoderSupported?: boolean;
    readonly videoErrors: readonly string[];
    readonly audioErrors: readonly string[];
  };
  readonly memory: {
    readonly largestSampleReadBytes: number;
    readonly totalSamplesRead: number;
    readonly executionTimeMs: number;
    readonly parseDurationMs: number;
  };
  readonly performance?: {
    readonly throughputFps: number;
    readonly totalFramesDecoded: number;
    readonly decodeDurationMs: number;
  } | undefined;
  readonly quality?: import('../../validation.js').QualityGateVerdict | undefined;
  readonly result: ChromiumCanaryStatus;
  readonly failures: readonly string[];
  readonly details: readonly string[];
}

export interface CanaryExecutionOptions {
  readonly fixtureName?: string;
  readonly maxVideoSamples?: number;
  readonly maxAudioSamples?: number;
  readonly signal?: AbortSignal;
}

export class ChromiumWebCodecsCanary {
  /**
   * Executes the full VME demux, sample extraction, timing resolution, and WebCodecs decoding canary.
   */
  static async run(
    source: Blob | ByteReadablePayload,
    options?: CanaryExecutionOptions,
  ): Promise<ChromiumCanaryReport> {
    const startTime = performance.now();
    const details: string[] = [];
    const failures: string[] = [];
    const videoErrors: string[] = [];
    const audioErrors: string[] = [];

    let largestSampleReadBytes = 0;
    let totalSamplesRead = 0;

    // Detect browser / WebCodecs environment
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : 'Node.js/Test';
    const isBrowser = typeof window !== 'undefined' || typeof self !== 'undefined';
    const webCodecsAvailable = WebCodecsProbe.isWebCodecsAvailable();
    const videoDecoderAvailable = typeof globalThis.VideoDecoder !== 'undefined';
    const audioDecoderAvailable = typeof globalThis.AudioDecoder !== 'undefined';

    const browserInfo = {
      userAgent,
      webCodecsAvailable,
      videoDecoderAvailable,
      audioDecoderAvailable,
    };

    let payload: ByteReadablePayload;
    try {
      payload = this.wrapPayload(source);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failures.push(`Payload wrapping failed: ${msg}`);
      return {
        ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
        fileSizeBytes: 0,
        browser: browserInfo,
        container: { isMp4: false, isFastStartStreamable: false, durationSeconds: 0, trackCount: 0, rootBoxes: [] },
        timing: {},
        decoder: { videoConfigured: false, audioConfigured: false, videoErrors: [], audioErrors: [] },
        memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs: 0 },
        result: 'INVALID_MEDIA',
        failures,
        details: [`Invalid media payload: ${msg}`],
      };
    }

    const fileSizeBytes = (payload as { sizeBytes?: number }).sizeBytes ?? 0;

    // 1. ISO-BMFF Container Parsing
    const parseStart = performance.now();
    const opContext = createOperationContext({
      operationId: createMediaOperationId('op_canary_e2e'),
      assetId: createMediaAssetId('asset_canary_e2e'),
      ...(options?.signal ? { signal: options.signal } : {}),
    });

    let isobmff;
    try {
      isobmff = await IsobmffParser.parse(payload as OutputPayload, opContext);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failures.push(`ISO-BMFF parsing failed: ${msg}`);
      return {
        ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
        fileSizeBytes,
        browser: browserInfo,
        container: { isMp4: false, isFastStartStreamable: false, durationSeconds: 0, trackCount: 0, rootBoxes: [] },
        timing: {},
        decoder: { videoConfigured: false, audioConfigured: false, videoErrors: [], audioErrors: [] },
        memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs: performance.now() - parseStart },
        result: 'INVALID_MEDIA',
        failures,
        details: [`Container parse failed: ${msg}`],
      };
    }

    const parseDurationMs = performance.now() - parseStart;

    if (isobmff.parseErrors.length > 0 && !isobmff.videoTrack && !isobmff.audioTrack) {
      const errMsgs = isobmff.parseErrors.map((e) => `${e.code}: ${e.message}`);
      failures.push(...errMsgs);
      return {
        ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
        fileSizeBytes,
        browser: browserInfo,
        container: {
          isMp4: isobmff.rootBoxes.includes('ftyp') || isobmff.rootBoxes.includes('moov'),
          ...(isobmff.majorBrand !== undefined ? { majorBrand: isobmff.majorBrand } : {}),
          isFastStartStreamable: isobmff.isFastStartStreamable,
          durationSeconds: isobmff.durationSeconds,
          trackCount: isobmff.tracks.length,
          rootBoxes: isobmff.rootBoxes,
        },
        timing: {},
        decoder: { videoConfigured: false, audioConfigured: false, videoErrors: [], audioErrors: [] },
        memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs },
        result: 'INVALID_MEDIA',
        failures,
        details: errMsgs,
      };
    }

    const containerInfo = {
      isMp4: isobmff.rootBoxes.includes('ftyp') || isobmff.rootBoxes.includes('moov'),
      ...(isobmff.majorBrand !== undefined ? { majorBrand: isobmff.majorBrand } : {}),
      isFastStartStreamable: isobmff.isFastStartStreamable,
      durationSeconds: isobmff.durationSeconds,
      trackCount: isobmff.tracks.length,
      rootBoxes: isobmff.rootBoxes,
    };

    // 2. Video Analysis & Track Preparation
    let videoResult: ChromiumCanaryReport['video'] | undefined;
    let firstVideoPtsUs: number | undefined;
    let lastVideoPtsUs: number | undefined;
    let videoDurationUs: number | undefined;
    let videoSampleIndex: ReturnType<typeof SampleIndexBuilder.build> | undefined;
    let videoResolver: TrackTimingResolver | undefined;
    let avcConfig: ReturnType<typeof AvcSampleAdapter.createDecoderConfig> | undefined;
    let videoSampleLimit = 0;

    if (isobmff.videoTrack) {
      const vTrack = isobmff.videoTrack;
      const rawCodec = vTrack.sampleTable.codec ?? 'avc1';

      if (!AvcSampleAdapter.isAvcCodec(rawCodec)) {
        details.push(`Video codec '${rawCodec}' is unsupported (only H.264/AVC supported).`);
        return {
          ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
          fileSizeBytes,
          browser: browserInfo,
          container: containerInfo,
          timing: {},
          decoder: { videoConfigured: false, audioConfigured: false, videoErrors: [], audioErrors: [] },
          memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs },
          result: 'EXPECTED_UNSUPPORTED',
          failures: [`Unsupported video codec '${rawCodec}'`],
          details,
        };
      }

      videoSampleIndex = SampleIndexBuilder.build(
        vTrack.sampleTable.rawTables,
        fileSizeBytes > 0 ? { sourceSize: fileSizeBytes } : undefined,
      );

      videoResolver = new TrackTimingResolver({
        timescale: vTrack.timescale > 0 ? vTrack.timescale : 1000,
        totalSamples: videoSampleIndex.totalSamples,
        ...(vTrack.sampleTable.stts !== undefined ? { stts: vTrack.sampleTable.stts } : {}),
        ...(vTrack.sampleTable.ctts !== undefined ? { ctts: vTrack.sampleTable.ctts } : {}),
        ...(vTrack.editList !== undefined ? { elst: vTrack.editList } : {}),
        ...(vTrack.sampleTable.keyframeIndices.length > 0
          ? { keyframeIndices: vTrack.sampleTable.keyframeIndices }
          : {}),
      });

      const videoTrackInfo = {
        trackId: vTrack.trackId,
        codec: rawCodec,
        codedWidth: vTrack.width ?? 1920,
        codedHeight: vTrack.height ?? 1080,
        timescale: vTrack.timescale,
        duration: vTrack.durationSeconds,
        sampleCount: videoSampleIndex.totalSamples,
        ...(vTrack.description ? { description: vTrack.description } : {}),
      };

      avcConfig = AvcSampleAdapter.createDecoderConfig(videoTrackInfo);
      const normalizedCodec = avcConfig.codec;

      if (videoResolver.totalSamples > 0) {
        const firstTiming = videoResolver.resolveSampleTiming(0);
        firstVideoPtsUs = firstTiming.ptsUs;
        const lastTiming = videoResolver.resolveSampleTiming(videoResolver.totalSamples - 1);
        lastVideoPtsUs = lastTiming.ptsUs;
        videoDurationUs = lastTiming.ptsUs + lastTiming.durationUs;
      }

      const videoSampleRecords: CanarySampleRecord[] = [];
      videoSampleLimit = Math.min(
        videoSampleIndex.totalSamples,
        options?.maxVideoSamples ?? videoSampleIndex.totalSamples,
      );

      for (let i = 0; i < videoSampleLimit; i++) {
        const timing = videoResolver.resolveSampleTiming(i);
        const entry = videoSampleIndex.entries[i]!;
        videoSampleRecords.push({
          sampleIndex: i,
          decodeOrder: i,
          dtsUs: timing.dtsUs,
          ptsUs: timing.ptsUs,
          durationUs: timing.durationUs,
          isKeyframe: timing.isKeyframe,
          sizeBytes: entry.size,
        });
      }

      videoResult = {
        trackId: vTrack.trackId,
        codec: normalizedCodec,
        codedWidth: vTrack.width ?? 1920,
        codedHeight: vTrack.height ?? 1080,
        timescale: vTrack.timescale,
        totalSamples: videoSampleIndex.totalSamples,
        decodedFramesCount: 0,
        keyframesDecoded: 0,
        decodeOrderPreserved: true,
        sampleRecords: videoSampleRecords,
      };
    }

    // 3. Audio Analysis & Track Preparation
    let audioResult: ChromiumCanaryReport['audio'] | undefined;
    let firstAudioPtsUs: number | undefined;
    let lastAudioPtsUs: number | undefined;
    let audioDurationUs: number | undefined;
    let audioSampleIndex: ReturnType<typeof SampleIndexBuilder.build> | undefined;
    let audioResolver: TrackTimingResolver | undefined;
    let aacConfig: ReturnType<typeof AacSampleAdapter.createDecoderConfig> | undefined;
    let audioSampleLimit = 0;

    if (isobmff.audioTrack) {
      const aTrack = isobmff.audioTrack;
      const rawCodec = aTrack.sampleTable.codec ?? 'mp4a';

      if (!AacSampleAdapter.isAacCodec(rawCodec)) {
        details.push(`Audio codec '${rawCodec}' is unsupported (only AAC supported).`);
        return {
          ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
          fileSizeBytes,
          browser: browserInfo,
          container: containerInfo,
          timing: {},
          decoder: { videoConfigured: false, audioConfigured: false, videoErrors: [], audioErrors: [] },
          memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs },
          result: 'EXPECTED_UNSUPPORTED',
          failures: [`Unsupported audio codec '${rawCodec}'`],
          details,
        };
      }

      audioSampleIndex = SampleIndexBuilder.build(
        aTrack.sampleTable.rawTables,
        fileSizeBytes > 0 ? { sourceSize: fileSizeBytes } : undefined,
      );

      const sampleRate = aTrack.sampleTable.sampleRateHz ?? 44100;
      const numberOfChannels = aTrack.sampleTable.channelCount ?? 2;

      audioResolver = new TrackTimingResolver({
        timescale: aTrack.timescale > 0 ? aTrack.timescale : sampleRate,
        totalSamples: audioSampleIndex.totalSamples,
        ...(aTrack.sampleTable.stts !== undefined ? { stts: aTrack.sampleTable.stts } : {}),
        ...(aTrack.sampleTable.ctts !== undefined ? { ctts: aTrack.sampleTable.ctts } : {}),
        ...(aTrack.editList !== undefined ? { elst: aTrack.editList } : {}),
      });

      const audioDescription =
        aTrack.description ?? AacSampleAdapter.synthesizeAudioSpecificConfig(sampleRate, numberOfChannels);

      const audioTrackInfo = {
        trackId: aTrack.trackId,
        codec: rawCodec,
        sampleRate,
        numberOfChannels,
        timescale: aTrack.timescale > 0 ? aTrack.timescale : sampleRate,
        duration: aTrack.durationSeconds,
        sampleCount: audioSampleIndex.totalSamples,
        description: audioDescription,
      };

      aacConfig = AacSampleAdapter.createDecoderConfig(audioTrackInfo);
      const normalizedCodec = aacConfig.codec;

      if (audioResolver.totalSamples > 0) {
        const firstTiming = audioResolver.resolveSampleTiming(0);
        firstAudioPtsUs = firstTiming.ptsUs;
        const lastTiming = audioResolver.resolveSampleTiming(audioResolver.totalSamples - 1);
        lastAudioPtsUs = lastTiming.ptsUs;
        audioDurationUs = lastTiming.ptsUs + lastTiming.durationUs;
      }

      const audioSampleRecords: CanarySampleRecord[] = [];
      audioSampleLimit = Math.min(
        audioSampleIndex.totalSamples,
        options?.maxAudioSamples ?? audioSampleIndex.totalSamples,
      );

      for (let i = 0; i < audioSampleLimit; i++) {
        const timing = audioResolver.resolveSampleTiming(i);
        const entry = audioSampleIndex.entries[i]!;
        audioSampleRecords.push({
          sampleIndex: i,
          decodeOrder: i,
          dtsUs: timing.dtsUs,
          ptsUs: timing.ptsUs,
          durationUs: timing.durationUs,
          isKeyframe: timing.isKeyframe,
          sizeBytes: entry.size,
        });
      }

      audioResult = {
        trackId: aTrack.trackId,
        codec: normalizedCodec,
        sampleRate,
        numberOfChannels,
        timescale: aTrack.timescale > 0 ? aTrack.timescale : sampleRate,
        totalSamples: audioSampleIndex.totalSamples,
        decodedAudioDataCount: 0,
        sampleRecords: audioSampleRecords,
      };
    }

    // 4. A/V Synchronization & Timing
    let avSyncOffsetUs: number | undefined;
    let durationDifferenceUs: number | undefined;

    if (firstVideoPtsUs !== undefined && firstAudioPtsUs !== undefined) {
      avSyncOffsetUs = firstAudioPtsUs - firstVideoPtsUs;
    }
    if (videoDurationUs !== undefined && audioDurationUs !== undefined) {
      durationDifferenceUs = Math.abs(videoDurationUs - audioDurationUs);
    }

    const timingInfo = {
      ...(firstVideoPtsUs !== undefined ? { firstVideoPtsUs } : {}),
      ...(firstAudioPtsUs !== undefined ? { firstAudioPtsUs } : {}),
      ...(lastVideoPtsUs !== undefined ? { lastVideoPtsUs } : {}),
      ...(lastAudioPtsUs !== undefined ? { lastAudioPtsUs } : {}),
      ...(videoDurationUs !== undefined ? { videoDurationUs } : {}),
      ...(audioDurationUs !== undefined ? { audioDurationUs } : {}),
      ...(avSyncOffsetUs !== undefined ? { avSyncOffsetUs } : {}),
      ...(durationDifferenceUs !== undefined ? { durationDifferenceUs } : {}),
    };

    // 5. Check Environment & Decoder Capability
    if (!webCodecsAvailable || !videoDecoderAvailable) {
      if (!isBrowser) {
        return {
          ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
          fileSizeBytes,
          browser: browserInfo,
          container: containerInfo,
          ...(videoResult !== undefined ? { video: videoResult } : {}),
          ...(audioResult !== undefined ? { audio: audioResult } : {}),
          timing: timingInfo,
          decoder: { videoConfigured: false, audioConfigured: false, videoErrors: [], audioErrors: [] },
          memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs },
          result: 'TEST_ENVIRONMENT_LIMITATION',
          failures: ['WebCodecs VideoDecoder unavailable in Node test environment'],
          details: ['Node test environment detected; real WebCodecs execution requires Chromium browser runtime.'],
        };
      }
      return {
        ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
        fileSizeBytes,
        browser: browserInfo,
        container: containerInfo,
        ...(videoResult !== undefined ? { video: videoResult } : {}),
        ...(audioResult !== undefined ? { audio: audioResult } : {}),
        timing: timingInfo,
        decoder: { videoConfigured: false, audioConfigured: false, videoErrors: [], audioErrors: [] },
        memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs },
        result: 'BROWSER_CAPABILITY_LIMITATION',
        failures: ['WebCodecs VideoDecoder API not supported in browser environment'],
        details: ['Browser lacks global VideoDecoder interface.'],
      };
    }

    let videoConfigured = false;
    let audioConfigured = false;
    let videoDecoderSupported: boolean | undefined;
    let audioDecoderSupported: boolean | undefined;

    // 6. Execute Video Decoder in Browser
    if (isobmff.videoTrack && videoResult && avcConfig && videoSampleIndex && videoResolver) {
      const probeRes = await WebCodecsProbe.probeDecoderSupport({
        codec: avcConfig.codec,
        codedWidth: avcConfig.codedWidth,
        codedHeight: avcConfig.codedHeight,
        ...(avcConfig.description ? { description: avcConfig.description } : {}),
      });
      videoDecoderSupported = probeRes.supported;

      if (!videoDecoderSupported) {
        return {
          ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
          fileSizeBytes,
          browser: browserInfo,
          container: containerInfo,
          ...(videoResult !== undefined ? { video: videoResult } : {}),
          ...(audioResult !== undefined ? { audio: audioResult } : {}),
          timing: timingInfo,
          decoder: { videoConfigured: false, audioConfigured: false, videoDecoderSupported: false, videoErrors: [], audioErrors: [] },
          memory: { largestSampleReadBytes: 0, totalSamplesRead: 0, executionTimeMs: performance.now() - startTime, parseDurationMs },
          result: 'EXPECTED_UNSUPPORTED',
          failures: [`Chromium VideoDecoder does not support codec ${avcConfig.codec}`],
          details: [`Codec probe returned unsupported for ${avcConfig.codec}`],
        };
      }

      const videoSampleReader = new VideoSampleReader({ payload, sampleIndex: videoSampleIndex });
      let decodedFramesCount = 0;
      let keyframesDecoded = 0;
      let firstFrameInfo: FirstVideoFrameInfo | undefined;

      const videoDecoder = new VideoDecoderLifecycle({
        onFrame: (frame) => {
          if (!firstFrameInfo) {
            const codedWidth = (frame as { codedWidth?: number }).codedWidth ?? (frame as { width?: number }).width ?? 0;
            const codedHeight = (frame as { codedHeight?: number }).codedHeight ?? (frame as { height?: number }).height ?? 0;
            const timestamp = (frame as { timestamp?: number }).timestamp ?? 0;
            const duration = (frame as { duration?: number }).duration;

            firstFrameInfo = {
              codedWidth,
              codedHeight,
              timestampUs: timestamp,
              ...(duration !== undefined ? { durationUs: duration } : {}),
              isValid: codedWidth > 0 && codedHeight > 0 && Number.isFinite(timestamp),
            };
          }
          decodedFramesCount++;
          try {
            frame.close();
          } catch {
            // Safe guard
          }
        },
        onError: (err) => {
          videoErrors.push(`${err.code}: ${err.message}`);
        },
      });

      try {
        videoDecoder.configure({
          codec: avcConfig.codec,
          codedWidth: avcConfig.codedWidth,
          codedHeight: avcConfig.codedHeight,
          ...(avcConfig.description ? { description: avcConfig.description } : {}),
        });
        videoConfigured = true;

        const EncodedVideoChunkRef = (globalThis as unknown as Record<string, unknown>).EncodedVideoChunk as
          | (new (init: { type: 'key' | 'delta'; timestamp: number; duration?: number; data: unknown }) => unknown)
          | undefined;

        for (let i = 0; i < videoSampleLimit; i++) {
          options?.signal?.throwIfAborted();
          const rawSampleBytes = await videoSampleReader.readSample(i);
          const sampleBytes = AvcSampleAdapter.prepareSample(
            rawSampleBytes,
            isobmff.videoTrack?.sampleTable.nalLengthSize ?? 4,
          );
          largestSampleReadBytes = Math.max(largestSampleReadBytes, sampleBytes.byteLength);
          totalSamplesRead++;

          const timing = videoResolver.resolveSampleTiming(i);
          if (timing.isKeyframe) keyframesDecoded++;

          if (EncodedVideoChunkRef) {
            const chunk = new EncodedVideoChunkRef({
              type: timing.isKeyframe ? 'key' : 'delta',
              timestamp: timing.ptsUs,
              duration: timing.durationUs,
              data: sampleBytes,
            });
            videoDecoder.decode(chunk as Record<string, unknown>);
          }
        }

        await videoDecoder.flush();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        videoErrors.push(msg);
      } finally {
        videoDecoder.close();
      }

      videoResult = {
        ...videoResult,
        decodedFramesCount,
        keyframesDecoded,
        ...(firstFrameInfo !== undefined ? { firstFrame: firstFrameInfo } : {}),
      };
    }

    // 7. Execute Audio Decoder in Browser
    if (isobmff.audioTrack && audioResult && aacConfig && audioSampleIndex && audioResolver && audioDecoderAvailable) {
      const probeRes = await WebCodecsProbe.probeDecoderSupport({
        codec: aacConfig.codec,
        sampleRate: aacConfig.sampleRate,
        numberOfChannels: aacConfig.numberOfChannels,
      });
      audioDecoderSupported = probeRes.supported;

      if (!audioDecoderSupported) {
        return {
          ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
          fileSizeBytes,
          browser: browserInfo,
          container: containerInfo,
          ...(videoResult !== undefined ? { video: videoResult } : {}),
          ...(audioResult !== undefined ? { audio: audioResult } : {}),
          timing: timingInfo,
          decoder: {
            videoConfigured,
            audioConfigured: false,
            ...(videoDecoderSupported !== undefined ? { videoDecoderSupported } : {}),
            audioDecoderSupported: false,
            videoErrors,
            audioErrors: [],
          },
          memory: { largestSampleReadBytes, totalSamplesRead, executionTimeMs: performance.now() - startTime, parseDurationMs },
          result: 'EXPECTED_UNSUPPORTED',
          failures: [`Chromium AudioDecoder does not support codec ${aacConfig.codec}`],
          details: [`Codec probe returned unsupported for ${aacConfig.codec}`],
        };
      }

      const audioSampleReader = new AudioSampleReader({ payload, sampleIndex: audioSampleIndex });
      let decodedAudioDataCount = 0;
      let firstAudioInfo: FirstAudioDataInfo | undefined;

      const audioDecoder = new AudioDecoderLifecycle({
        onAudioData: (data) => {
          if (!firstAudioInfo) {
            const numFrames = (data as { numberOfFrames?: number }).numberOfFrames ?? 0;
            const numChannels = (data as { numberOfChannels?: number }).numberOfChannels ?? (audioResult?.numberOfChannels ?? 2);
            const sRate = (data as { sampleRate?: number }).sampleRate ?? (audioResult?.sampleRate ?? 44100);
            const timestamp = (data as { timestamp?: number }).timestamp ?? 0;

            firstAudioInfo = {
              numberOfFrames: numFrames,
              numberOfChannels: numChannels,
              sampleRate: sRate,
              timestampUs: timestamp,
              isValid: numFrames > 0 && numChannels > 0 && sRate > 0 && Number.isFinite(timestamp),
            };
          }
          decodedAudioDataCount++;
          try {
            data.close();
          } catch {
            // Safe guard
          }
        },
        onError: (err) => {
          audioErrors.push(`${err.code}: ${err.message}`);
        },
      });

      try {
        audioDecoder.configure({
          codec: aacConfig.codec,
          sampleRate: aacConfig.sampleRate,
          numberOfChannels: aacConfig.numberOfChannels,
          ...(aacConfig.description ? { description: aacConfig.description } : {}),
        });
        audioConfigured = true;

        const EncodedAudioChunkRef = (globalThis as unknown as Record<string, unknown>).EncodedAudioChunk as
          | (new (init: { type: 'key'; timestamp: number; duration?: number; data: unknown }) => unknown)
          | undefined;

        for (let i = 0; i < audioSampleLimit; i++) {
          options?.signal?.throwIfAborted();
          const sampleBytes = await audioSampleReader.readSample(i);
          largestSampleReadBytes = Math.max(largestSampleReadBytes, sampleBytes.byteLength);
          totalSamplesRead++;

          const timing = audioResolver.resolveSampleTiming(i);

          if (EncodedAudioChunkRef) {
            const chunk = new EncodedAudioChunkRef({
              type: 'key',
              timestamp: timing.ptsUs,
              duration: timing.durationUs,
              data: sampleBytes,
            });
            audioDecoder.decode(chunk as Record<string, unknown>);
          }
        }

        await audioDecoder.flush();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        audioErrors.push(msg);
      } finally {
        audioDecoder.close();
      }

      audioResult = {
        ...audioResult,
        decodedAudioDataCount,
        ...(firstAudioInfo !== undefined ? { firstAudio: firstAudioInfo } : {}),
      };
    }

    // 8. Final Status & Summary
    if (videoErrors.length > 0) {
      failures.push(...videoErrors);
    }
    if (audioErrors.length > 0) {
      failures.push(...audioErrors);
    }

    let status: ChromiumCanaryStatus = 'PASS';

    if (failures.length > 0) {
      status = 'VME_BUG';
    } else if (isobmff.videoTrack && videoResult && videoResult.decodedFramesCount === 0 && webCodecsAvailable) {
      failures.push('VideoDecoder produced 0 VideoFrames from valid AVC track');
      status = 'VME_BUG';
    } else if (isobmff.audioTrack && audioResult && audioResult.decodedAudioDataCount === 0 && webCodecsAvailable && audioDecoderAvailable) {
      failures.push('AudioDecoder produced 0 AudioData from valid AAC track');
      status = 'VME_BUG';
    }

    details.push(
      `Container: MP4, ${containerInfo.trackCount} track(s), duration ${containerInfo.durationSeconds.toFixed(2)}s`,
    );
    if (videoResult) {
      details.push(
        `Video: ${videoResult.codec}, ${videoResult.codedWidth}x${videoResult.codedHeight}, ${videoResult.totalSamples} samples, ${videoResult.decodedFramesCount} frames decoded`,
      );
    }
    if (audioResult) {
      details.push(
        `Audio: ${audioResult.codec}, ${audioResult.sampleRate}Hz, ${audioResult.numberOfChannels}ch, ${audioResult.totalSamples} samples, ${audioResult.decodedAudioDataCount} audio outputs`,
      );
    }
    if (avSyncOffsetUs !== undefined) {
      details.push(`A/V initial offset: ${(avSyncOffsetUs / 1000).toFixed(2)}ms`);
    }

    const totalExecutionMs = Math.max(1, performance.now() - startTime);
    const totalFramesDecoded = videoResult?.decodedFramesCount ?? 0;
    const throughputFps = (totalFramesDecoded / (totalExecutionMs / 1000));

    const structuralIntegrity: 'PASS' | 'FAIL' = status === 'PASS' ? 'PASS' : 'FAIL';
    const avSyncIntegrity: 'PASS' | 'FAIL' =
      avSyncOffsetUs === undefined || Math.abs(avSyncOffsetUs) <= 50000 ? 'PASS' : 'FAIL';
    const frameAccountingIntegrity: 'PASS' | 'FAIL' =
      !videoResult || videoResult.decodedFramesCount > 0 ? 'PASS' : 'FAIL';

    const qualityVerdict: import('../../validation.js').QualityGateVerdict = {
      isPassed:
        structuralIntegrity === 'PASS' &&
        avSyncIntegrity === 'PASS' &&
        frameAccountingIntegrity === 'PASS',
      structuralIntegrity,
      avSyncIntegrity,
      frameAccountingIntegrity,
      compressionIntegrity: 'NOT_APPLICABLE',
      gateFailures: failures,
      gateWarnings: [],
    };

    return {
      ...(options?.fixtureName !== undefined ? { fixtureName: options.fixtureName } : {}),
      fileSizeBytes,
      browser: browserInfo,
      container: containerInfo,
      ...(videoResult !== undefined ? { video: videoResult } : {}),
      ...(audioResult !== undefined ? { audio: audioResult } : {}),
      timing: timingInfo,
      decoder: {
        videoConfigured,
        audioConfigured,
        ...(videoDecoderSupported !== undefined ? { videoDecoderSupported } : {}),
        ...(audioDecoderSupported !== undefined ? { audioDecoderSupported } : {}),
        videoErrors,
        audioErrors,
      },
      memory: {
        largestSampleReadBytes,
        totalSamplesRead,
        executionTimeMs: totalExecutionMs,
        parseDurationMs,
      },
      performance: {
        throughputFps,
        totalFramesDecoded,
        decodeDurationMs: totalExecutionMs,
      },
      quality: qualityVerdict,
      result: status,
      failures,
      details,
    };
  }

  private static wrapPayload(source: Blob | ByteReadablePayload): ByteReadablePayload {
    if (typeof Blob !== 'undefined' && source instanceof Blob) {
      return new BrowserBlobPayload(source);
    }
    if (source && typeof (source as ByteReadablePayload).readRange === 'function') {
      return source as ByteReadablePayload;
    }
    throw new VmeError({
      category: 'SOURCE',
      code: 'ERR_SOURCE_PAYLOAD_INVALID',
      message: 'Invalid media source for Chromium canary execution',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }
}
