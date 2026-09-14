/**
 * Universal Media Engine (VME) - Video Muxer Contract
 * Replaceable adapter port interface for multiplexing EncodedVideoChunk / EncodedAudioChunk
 * samples into playable container files (MP4, WebM).
 */

export interface MuxerTrackConfig {
  readonly codec: string;
  readonly width: number;
  readonly height: number;
  readonly timescale?: number;
  readonly description?: Uint8Array;
  readonly rotation?: number;
  readonly matrix?: readonly number[];
}

export interface MuxerAudioTrackConfig {
  readonly codec: string;
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  readonly timescale?: number;
  readonly description?: Uint8Array;
}

export interface EncodedChunkLike {
  readonly type: string;
  readonly timestamp: number;
  readonly duration?: number;
  readonly byteLength: number;
  readonly data?: Uint8Array;
  copyTo?(destination: Uint8Array): void;
}

export interface VideoMuxer {
  addVideoTrack(config: MuxerTrackConfig): void;
  addVideoSample(chunk: EncodedChunkLike): void;
  addAudioTrack?(config: MuxerAudioTrackConfig): void;
  addAudioSample?(chunk: EncodedChunkLike): void;
  finalize(): Promise<Blob>;
  close(): void;
}
