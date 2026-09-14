/**
 * Universal Media Engine (VME) - Real Media Compatibility & Validation Harness (VME-1E.5)
 *
 * Validates arbitrary MP4 media payloads through the complete VME demux and timing pipeline:
 * Container -> Track Discovery -> Sample Tables -> Sample Index -> Bounded Sample Readers ->
 * Codec Config -> TrackTimingResolver -> A/V Synchronization -> WebCodecs Capability Probe.
 *
 * Implements strict classification taxonomy:
 * - PASS
 * - EXPECTED_UNSUPPORTED
 * - INVALID_MEDIA
 * - BROWSER_CAPABILITY_LIMITATION
 * - TEST_ENVIRONMENT_LIMITATION
 * - VME_BUG
 */

import { VmeError } from '../../errors.js';
import { createMediaAssetId, createMediaOperationId } from '../../id.js';
import { createOperationContext } from '../../orchestration/context.js';
import type { ByteReadablePayload, OutputPayload } from '../../source.js';
import { BrowserBlobPayload } from '../../adapters/browser-source.adapter.js';
import { AacSampleAdapter } from '../../adapters/browser/demux/aac-sample-adapter.js';
import { AudioSampleReader } from '../../adapters/browser/demux/audio-sample-reader.js';
import { AvcSampleAdapter } from '../../adapters/browser/demux/avc-sample-adapter.js';
import {
  MediaTimeline,
  TrackTimingResolver,
} from '../../adapters/browser/demux/track-timing-resolver.js';
import { VideoSampleReader } from '../../adapters/browser/demux/video-sample-reader.js';
import { WebCodecsProbe } from '../../adapters/browser/webcodecs/webcodecs-probe.js';
import { IsobmffParser } from '../isobmff/isobmff-parser.js';
import { SampleIndexBuilder } from '../isobmff/sample-index-builder.js';

export type CompatibilityStatus =
  | 'PASS'
  | 'EXPECTED_UNSUPPORTED'
  | 'INVALID_MEDIA'
  | 'BROWSER_CAPABILITY_LIMITATION'
  | 'TEST_ENVIRONMENT_LIMITATION'
  | 'VME_BUG';

export interface SampleInspectionResult {
  readonly sampleIndex: number;
  readonly offset: number;
  readonly size: number;
  readonly byteLength: number;
  readonly dtsUs: number;
  readonly ptsUs: number;
  readonly durationUs: number;
  readonly isKeyframe: boolean;
}

export interface MediaCompatibilityReport {
  readonly fixtureName?: string;
  readonly fileSizeBytes: number;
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
    readonly width: number;
    readonly height: number;
    readonly timescale: number;
    readonly sampleCount: number;
    readonly keyframeCount: number;
    readonly isSupported: boolean;
    readonly sampleInspection: {
      readonly firstSample?: SampleInspectionResult;
      readonly middleSample?: SampleInspectionResult;
      readonly lastSample?: SampleInspectionResult;
    };
  };
  readonly audio?: {
    readonly trackId: number;
    readonly codec: string;
    readonly sampleRate: number;
    readonly channels: number;
    readonly timescale: number;
    readonly sampleCount: number;
    readonly isSupported: boolean;
    readonly sampleInspection: {
      readonly firstSample?: SampleInspectionResult;
      readonly middleSample?: SampleInspectionResult;
      readonly lastSample?: SampleInspectionResult;
    };
  };
  readonly timing: {
    readonly videoDurationUs?: number;
    readonly audioDurationUs?: number;
    readonly avSyncOffsetUs?: number;
    readonly durationDifferenceUs?: number;
  };
  readonly decoder: {
    readonly webCodecsAvailable: boolean;
    readonly videoDecoderSupported?: boolean;
    readonly audioDecoderSupported?: boolean;
  };
  readonly memory: {
    readonly timingRunsCount: number;
    readonly largestSampleReadBytes: number;
    readonly totalSamplesRead: number;
  };
  readonly status: CompatibilityStatus;
  readonly failureReason?: string;
  readonly details: readonly string[];
}

export interface CompatibilityValidationOptions {
  readonly fixtureName?: string;
  readonly signal?: AbortSignal;
}

export class MediaCompatibilityValidator {
  /**
   * Validates a media source against the VME real-media pipeline and produces a structured report.
   */
  static async validate(
    source: Blob | ByteReadablePayload,
    options?: CompatibilityValidationOptions,
  ): Promise<MediaCompatibilityReport> {
    const details: string[] = [];
    let largestSampleReadBytes = 0;
    let totalSamplesRead = 0;
    let totalTimingRuns = 0;

    const payload = this.wrapPayload(source);
    const fileSizeBytes = (payload as { sizeBytes?: number }).sizeBytes ?? 0;

    // 1. Container Parsing
    const opContext = createOperationContext({
      operationId: createMediaOperationId('op_compat_validate'),
      assetId: createMediaAssetId('asset_compat_validate'),
      ...(options?.signal ? { signal: options.signal } : {}),
    });

    let isobmff;
    try {
      isobmff = await IsobmffParser.parse(payload as OutputPayload, opContext);
    } catch (err: unknown) {
      const vmeErr = err instanceof VmeError ? err : null;
      return {
        ...(options?.fixtureName ? { fixtureName: options.fixtureName } : {}),
        fileSizeBytes,
        container: {
          isMp4: false,
          isFastStartStreamable: false,
          durationSeconds: 0,
          trackCount: 0,
          rootBoxes: [],
        },
        timing: {},
        decoder: { webCodecsAvailable: WebCodecsProbe.isWebCodecsAvailable() },
        memory: { timingRunsCount: 0, largestSampleReadBytes: 0, totalSamplesRead: 0 },
        status: 'INVALID_MEDIA',
        failureReason: vmeErr ? `${vmeErr.code}: ${vmeErr.message}` : String(err),
        details: [`Container parse failed: ${String(err)}`],
      };
    }

    if (isobmff.parseErrors.length > 0 && !isobmff.videoTrack && !isobmff.audioTrack) {
      return {
        ...(options?.fixtureName ? { fixtureName: options.fixtureName } : {}),
        fileSizeBytes,
        container: {
          isMp4: isobmff.rootBoxes.includes('ftyp') || isobmff.rootBoxes.includes('moov'),
          ...(isobmff.majorBrand !== undefined ? { majorBrand: isobmff.majorBrand } : {}),
          isFastStartStreamable: isobmff.isFastStartStreamable,
          durationSeconds: isobmff.durationSeconds,
          trackCount: isobmff.tracks.length,
          rootBoxes: isobmff.rootBoxes,
        },
        timing: {},
        decoder: { webCodecsAvailable: WebCodecsProbe.isWebCodecsAvailable() },
        memory: { timingRunsCount: 0, largestSampleReadBytes: 0, totalSamplesRead: 0 },
        status: 'INVALID_MEDIA',
        failureReason: `ISO-BMFF parse errors: ${isobmff.parseErrors.map((e) => `${e.code}: ${e.message}`).join(', ')}`,
        details: isobmff.parseErrors.map((e) => `${e.code}: ${e.message}`),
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

    // 2. Video Track Validation
    let videoResult: MediaCompatibilityReport['video'] | undefined;
    let videoResolver: TrackTimingResolver | undefined;

    if (isobmff.videoTrack) {
      const vTrack = isobmff.videoTrack;
      const rawCodec = vTrack.sampleTable.codec ?? 'avc1';
      const isAvcSupported = AvcSampleAdapter.isAvcCodec(rawCodec);

      if (!isAvcSupported) {
        details.push(`Video codec '${rawCodec}' is unsupported (only H.264/AVC supported).`);
        return {
          ...(options?.fixtureName ? { fixtureName: options.fixtureName } : {}),
          fileSizeBytes,
          container: containerInfo,
          timing: {},
          decoder: { webCodecsAvailable: WebCodecsProbe.isWebCodecsAvailable() },
          memory: { timingRunsCount: 0, largestSampleReadBytes: 0, totalSamplesRead: 0 },
          status: 'EXPECTED_UNSUPPORTED',
          failureReason: `Unsupported video codec '${rawCodec}'`,
          details,
        };
      }

      const sampleIndex = SampleIndexBuilder.build(
        vTrack.sampleTable.rawTables,
        fileSizeBytes > 0 ? { sourceSize: fileSizeBytes } : undefined,
      );

      const sampleReader = new VideoSampleReader({ payload, sampleIndex });

      videoResolver = new TrackTimingResolver({
        timescale: vTrack.timescale > 0 ? vTrack.timescale : 1000,
        totalSamples: sampleIndex.totalSamples,
        ...(vTrack.sampleTable.stts !== undefined ? { stts: vTrack.sampleTable.stts } : {}),
        ...(vTrack.sampleTable.ctts !== undefined ? { ctts: vTrack.sampleTable.ctts } : {}),
        ...(vTrack.editList !== undefined ? { elst: vTrack.editList } : {}),
        ...(vTrack.sampleTable.keyframeIndices.length > 0
          ? { keyframeIndices: vTrack.sampleTable.keyframeIndices }
          : {}),
      });

      totalTimingRuns +=
        (vTrack.sampleTable.stts?.length ?? 1) + (vTrack.sampleTable.ctts?.length ?? 0);

      // Inspect representative samples: first, middle, last
      const sampleInspection: {
        firstSample?: SampleInspectionResult;
        middleSample?: SampleInspectionResult;
        lastSample?: SampleInspectionResult;
      } = {};
      const inspectIndices: { [K in 'firstSample' | 'middleSample' | 'lastSample']?: number } = {};

      if (sampleIndex.totalSamples > 0) {
        inspectIndices.firstSample = 0;
        if (sampleIndex.totalSamples > 2) {
          inspectIndices.middleSample = Math.floor(sampleIndex.totalSamples / 2);
        }
        if (sampleIndex.totalSamples > 1) {
          inspectIndices.lastSample = sampleIndex.totalSamples - 1;
        }
      }

      for (const [key, idx] of Object.entries(inspectIndices) as [
        'firstSample' | 'middleSample' | 'lastSample',
        number,
      ][]) {
        const rawBytes = await sampleReader.readSample(idx);
        const timing = videoResolver.resolveSampleTiming(idx);
        const entry = sampleIndex.entries[idx]!;

        if (rawBytes.byteLength !== entry.size) {
          details.push(
            `Video sample ${idx} byteLength mismatch: expected ${entry.size}, got ${rawBytes.byteLength}`,
          );
          return {
            ...(options?.fixtureName ? { fixtureName: options.fixtureName } : {}),
            fileSizeBytes,
            container: containerInfo,
            timing: {},
            decoder: { webCodecsAvailable: WebCodecsProbe.isWebCodecsAvailable() },
            memory: { timingRunsCount: totalTimingRuns, largestSampleReadBytes, totalSamplesRead },
            status: 'VME_BUG',
            failureReason: `Sample extraction size mismatch on video sample ${idx}`,
            details,
          };
        }

        largestSampleReadBytes = Math.max(largestSampleReadBytes, rawBytes.byteLength);
        totalSamplesRead++;

        sampleInspection[key] = {
          sampleIndex: idx,
          offset: entry.offset,
          size: entry.size,
          byteLength: rawBytes.byteLength,
          dtsUs: timing.dtsUs,
          ptsUs: timing.ptsUs,
          durationUs: timing.durationUs,
          isKeyframe: timing.isKeyframe,
        };
      }

      const normalizedCodec =
        vTrack.codecString ??
        AvcSampleAdapter.normalizeCodecString(rawCodec, vTrack.description);

      videoResult = {
        trackId: vTrack.trackId,
        codec: normalizedCodec,
        width: vTrack.width ?? 1920,
        height: vTrack.height ?? 1080,
        timescale: vTrack.timescale,
        sampleCount: sampleIndex.totalSamples,
        keyframeCount: vTrack.sampleTable.keyframeIndices.length,
        isSupported: true,
        sampleInspection,
      };
    }

    // 3. Audio Track Validation
    let audioResult: MediaCompatibilityReport['audio'] | undefined;
    let audioResolver: TrackTimingResolver | undefined;

    if (isobmff.audioTrack) {
      const aTrack = isobmff.audioTrack;
      const rawCodec = aTrack.sampleTable.codec ?? 'mp4a';
      const isAacSupported = AacSampleAdapter.isAacCodec(rawCodec);

      if (!isAacSupported) {
        details.push(`Audio codec '${rawCodec}' is unsupported (only AAC supported).`);
        return {
          ...(options?.fixtureName ? { fixtureName: options.fixtureName } : {}),
          fileSizeBytes,
          container: containerInfo,
          timing: {},
          decoder: { webCodecsAvailable: WebCodecsProbe.isWebCodecsAvailable() },
          memory: { timingRunsCount: totalTimingRuns, largestSampleReadBytes, totalSamplesRead },
          status: 'EXPECTED_UNSUPPORTED',
          failureReason: `Unsupported audio codec '${rawCodec}'`,
          details,
        };
      }

      const sampleIndex = SampleIndexBuilder.build(
        aTrack.sampleTable.rawTables,
        fileSizeBytes > 0 ? { sourceSize: fileSizeBytes } : undefined,
      );

      const sampleReader = new AudioSampleReader({ payload, sampleIndex });
      const sampleRate = aTrack.sampleTable.sampleRateHz ?? 44100;
      const numberOfChannels = aTrack.sampleTable.channelCount ?? 2;

      audioResolver = new TrackTimingResolver({
        timescale: aTrack.timescale > 0 ? aTrack.timescale : sampleRate,
        totalSamples: sampleIndex.totalSamples,
        ...(aTrack.sampleTable.stts !== undefined ? { stts: aTrack.sampleTable.stts } : {}),
        ...(aTrack.sampleTable.ctts !== undefined ? { ctts: aTrack.sampleTable.ctts } : {}),
        ...(aTrack.editList !== undefined ? { elst: aTrack.editList } : {}),
      });

      totalTimingRuns +=
        (aTrack.sampleTable.stts?.length ?? 1) + (aTrack.sampleTable.ctts?.length ?? 0);

      // Inspect representative audio samples
      const sampleInspection: {
        firstSample?: SampleInspectionResult;
        middleSample?: SampleInspectionResult;
        lastSample?: SampleInspectionResult;
      } = {};
      const inspectIndices: { [K in 'firstSample' | 'middleSample' | 'lastSample']?: number } = {};

      if (sampleIndex.totalSamples > 0) {
        inspectIndices.firstSample = 0;
        if (sampleIndex.totalSamples > 2) {
          inspectIndices.middleSample = Math.floor(sampleIndex.totalSamples / 2);
        }
        if (sampleIndex.totalSamples > 1) {
          inspectIndices.lastSample = sampleIndex.totalSamples - 1;
        }
      }

      for (const [key, idx] of Object.entries(inspectIndices) as [
        'firstSample' | 'middleSample' | 'lastSample',
        number,
      ][]) {
        const rawBytes = await sampleReader.readSample(idx);
        const timing = audioResolver.resolveSampleTiming(idx);
        const entry = sampleIndex.entries[idx]!;

        if (rawBytes.byteLength !== entry.size) {
          details.push(
            `Audio sample ${idx} byteLength mismatch: expected ${entry.size}, got ${rawBytes.byteLength}`,
          );
          return {
            ...(options?.fixtureName ? { fixtureName: options.fixtureName } : {}),
            fileSizeBytes,
            container: containerInfo,
            timing: {},
            decoder: { webCodecsAvailable: WebCodecsProbe.isWebCodecsAvailable() },
            memory: { timingRunsCount: totalTimingRuns, largestSampleReadBytes, totalSamplesRead },
            status: 'VME_BUG',
            failureReason: `Sample extraction size mismatch on audio sample ${idx}`,
            details,
          };
        }

        largestSampleReadBytes = Math.max(largestSampleReadBytes, rawBytes.byteLength);
        totalSamplesRead++;

        sampleInspection[key] = {
          sampleIndex: idx,
          offset: entry.offset,
          size: entry.size,
          byteLength: rawBytes.byteLength,
          dtsUs: timing.dtsUs,
          ptsUs: timing.ptsUs,
          durationUs: timing.durationUs,
          isKeyframe: timing.isKeyframe,
        };
      }

      const description =
        aTrack.description ??
        AacSampleAdapter.synthesizeAudioSpecificConfig(sampleRate, numberOfChannels);
      const normalizedCodec =
        aTrack.sampleTable.codecString ??
        AacSampleAdapter.normalizeCodecString(rawCodec, description);

      audioResult = {
        trackId: aTrack.trackId,
        codec: normalizedCodec,
        sampleRate,
        channels: numberOfChannels,
        timescale: aTrack.timescale > 0 ? aTrack.timescale : sampleRate,
        sampleCount: sampleIndex.totalSamples,
        isSupported: true,
        sampleInspection,
      };
    }

    // 4. Timing & A/V Synchronization Validation
    let videoDurationUs: number | undefined;
    let audioDurationUs: number | undefined;
    let avSyncOffsetUs: number | undefined;
    let durationDifferenceUs: number | undefined;

    if (videoResolver && videoResolver.totalSamples > 0) {
      const lastVideo = videoResolver.resolveSampleTiming(videoResolver.totalSamples - 1);
      videoDurationUs = lastVideo.ptsUs + lastVideo.durationUs;
    }

    if (audioResolver && audioResolver.totalSamples > 0) {
      const lastAudio = audioResolver.resolveSampleTiming(audioResolver.totalSamples - 1);
      audioDurationUs = lastAudio.ptsUs + lastAudio.durationUs;
    }

    if (videoResolver && audioResolver) {
      const alignment = MediaTimeline.calculatePresentationAlignment(
        videoResolver,
        audioResolver,
      );
      avSyncOffsetUs = alignment.trackLeadUs;
      if (videoDurationUs !== undefined && audioDurationUs !== undefined) {
        durationDifferenceUs = Math.abs(videoDurationUs - audioDurationUs);
      }
    }

    // 5. WebCodecs Decoder Capability Probing
    const webCodecsAvailable = WebCodecsProbe.isWebCodecsAvailable();
    let videoDecoderSupported: boolean | undefined;
    let audioDecoderSupported: boolean | undefined;

    if (webCodecsAvailable) {
      if (videoResult) {
        const probeRes = await WebCodecsProbe.probeDecoderSupport({
          codec: videoResult.codec,
        });
        videoDecoderSupported = probeRes.supported;
      }
      if (audioResult) {
        const probeRes = await WebCodecsProbe.probeDecoderSupport({
          codec: audioResult.codec,
        });
        audioDecoderSupported = probeRes.supported;
      }
    }

    return {
      ...(options?.fixtureName ? { fixtureName: options.fixtureName } : {}),
      fileSizeBytes,
      container: containerInfo,
      ...(videoResult !== undefined ? { video: videoResult } : {}),
      ...(audioResult !== undefined ? { audio: audioResult } : {}),
      timing: {
        ...(videoDurationUs !== undefined ? { videoDurationUs } : {}),
        ...(audioDurationUs !== undefined ? { audioDurationUs } : {}),
        ...(avSyncOffsetUs !== undefined ? { avSyncOffsetUs } : {}),
        ...(durationDifferenceUs !== undefined ? { durationDifferenceUs } : {}),
      },
      decoder: {
        webCodecsAvailable,
        ...(videoDecoderSupported !== undefined ? { videoDecoderSupported } : {}),
        ...(audioDecoderSupported !== undefined ? { audioDecoderSupported } : {}),
      },
      memory: {
        timingRunsCount: totalTimingRuns,
        largestSampleReadBytes,
        totalSamplesRead,
      },
      status: 'PASS',
      details: [
        `Container: MP4, ${containerInfo.trackCount} track(s), duration ${containerInfo.durationSeconds.toFixed(2)}s`,
        ...(videoResult
          ? [
              `Video: ${videoResult.codec}, ${videoResult.width}x${videoResult.height}, ${videoResult.sampleCount} samples, ${videoResult.keyframeCount} keyframes`,
            ]
          : []),
        ...(audioResult
          ? [
              `Audio: ${audioResult.codec}, ${audioResult.sampleRate}Hz, ${audioResult.channels}ch, ${audioResult.sampleCount} samples`,
            ]
          : []),
        ...(avSyncOffsetUs !== undefined
          ? [`A/V initial lead/lag offset: ${(avSyncOffsetUs / 1000).toFixed(2)}ms`]
          : []),
      ],
    };
  }

  private static wrapPayload(
    source: Blob | ByteReadablePayload,
  ): ByteReadablePayload {
    if (typeof Blob !== 'undefined' && source instanceof Blob) {
      return new BrowserBlobPayload(source);
    }
    if (source && typeof (source as ByteReadablePayload).readRange === 'function') {
      return source as ByteReadablePayload;
    }
    throw new VmeError({
      category: 'SOURCE',
      code: 'ERR_SOURCE_PAYLOAD_INVALID',
      message: 'Invalid media source for compatibility validation',
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    });
  }
}
