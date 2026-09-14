/**
 * Universal Media Engine (VME) - MediaAnalysis Contract
 * Observed media properties and technical facts. Pure observations without processing decisions.
 */

export type MediaType = 'video' | 'audio' | 'image';
export type FramePacingMode = 'cfr' | 'vfr' | 'unknown';

export interface AudioStreamProperties {
  readonly codec?: string;
  readonly channels?: number;
  readonly sampleRateHz?: number;
  readonly bitrateBps?: number;
  readonly durationSeconds?: number;
}

export interface HdrInfo {
  readonly colorSpace?: string;
  readonly transferFunction?: string;
  readonly colorMatrix?: string;
  readonly bitDepth?: number;
}

export interface MediaAnalysis {
  readonly mediaType: MediaType;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly durationSeconds?: number;
  readonly resolution?: {
    readonly width: number;
    readonly height: number;
  };
  readonly frameRate?: number;
  readonly framePacing?: FramePacingMode;
  readonly codec?: string;
  readonly container?: string;
  readonly bitrateBps?: number;
  readonly audioStreams?: readonly AudioStreamProperties[];
  readonly orientationDegrees?: number;
  readonly hdrInfo?: HdrInfo;
  readonly analyzedAt: string;
}
