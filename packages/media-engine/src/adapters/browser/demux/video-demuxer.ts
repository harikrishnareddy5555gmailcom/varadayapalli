/**
 * Universal Media Engine (VME) - Video Demuxer Contract
 * Port interface for video container parsing, track information extraction,
 * and encoded sample extraction for WebCodecs VideoDecoder.
 */

export interface VideoTrackInfo {
  readonly codec: string;
  readonly codedWidth: number;
  readonly codedHeight: number;
  readonly displayWidth?: number;
  readonly displayHeight?: number;
  readonly description?: Uint8Array;
  readonly durationUs?: number;
  readonly timescale?: number;
}

export interface DemuxedSample {
  readonly data: Uint8Array;
  readonly ptsUs: number;
  readonly durationUs?: number;
  readonly isKeyframe: boolean;
}

export interface VideoDemuxer {
  parseHeader(
    source: Blob | ReadableStream<Uint8Array>,
    signal?: AbortSignal,
  ): Promise<VideoTrackInfo>;

  extractSamples(
    source: Blob | ReadableStream<Uint8Array>,
    segment?: { startTimeSeconds: number; endTimeSeconds: number },
    signal?: AbortSignal,
  ): AsyncGenerator<DemuxedSample, void, unknown>;

  close(): void;
}
