/**
 * Universal Media Engine (VME) - AAC Sample Adapter
 * Handles AAC codec validation, AudioDecoder configuration construction from AudioSpecificConfig,
 * and audio sample verification.
 */

import { VmeError } from '../../../errors.js';

export interface AacDecoderConfiguration {
  readonly codec: string;
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  readonly description?: Uint8Array;
}

export class AacSampleAdapter {
  private static readonly AAC_CODEC_PREFIXES = ['mp4a.40.', 'mp4a.66', 'mp4a.67', 'mp4a.68', 'mp4a'];

  /**
   * Checks whether the codec identifier corresponds to an AAC audio format.
   */
  static isAacCodec(codec: string): boolean {
    if (!codec || typeof codec !== 'string') return false;
    const lower = codec.toLowerCase().trim();

    if (lower === 'mp4a' || lower === 'aac' || lower === 'audio/aac' || lower === 'audio/mp4') {
      return true;
    }

    return this.AAC_CODEC_PREFIXES.some((prefix) => lower.startsWith(prefix));
  }

  /**
   * Normalizes an AAC codec identifier into standard RFC 6381 format (e.g. mp4a.40.2).
   */
  static normalizeCodecString(rawCodec?: string, description?: Uint8Array): string {
    if (description && description.length >= 2) {
      const audioObjectType = (description[0]! >> 3) & 0x1f;
      const aot = audioObjectType > 0 ? audioObjectType : 2;
      return `mp4a.40.${aot}`;
    }

    if (rawCodec && rawCodec.toLowerCase().startsWith('mp4a.40.')) {
      return rawCodec.toLowerCase();
    }

    return 'mp4a.40.2'; // Standard AAC-LC fallback
  }

  /**
   * Builds an AudioDecoderConfig conforming to WebCodecs specifications.
   */
  static createDecoderConfig(options: {
    readonly codec?: string;
    readonly sampleRate?: number;
    readonly numberOfChannels?: number;
    readonly description?: Uint8Array;
  }): AacDecoderConfiguration {
    const rawCodec = options.codec ?? 'mp4a.40.2';

    if (!this.isAacCodec(rawCodec)) {
      throw new VmeError({
        category: 'PROCESSING',
        code: 'ERR_CODEC_UNSUPPORTED',
        message: `Unsupported audio codec: '${rawCodec}'. Only AAC audio is supported in VME-1E.3.`,
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    const codec = this.normalizeCodecString(rawCodec, options.description);
    const sampleRate = options.sampleRate !== undefined && options.sampleRate > 0 ? options.sampleRate : 44100;
    const numberOfChannels =
      options.numberOfChannels !== undefined && options.numberOfChannels > 0 ? options.numberOfChannels : 2;

    return {
      codec,
      sampleRate,
      numberOfChannels,
      ...(options.description && options.description.length > 0 ? { description: options.description } : {}),
    };
  }

  /**
   * Synthesizes an AudioSpecificConfig (2 bytes) for standard AAC-LC from sample rate and channel count.
   */
  static synthesizeAudioSpecificConfig(sampleRate: number, channelCount: number): Uint8Array {
    const samplingFreqMap: Record<number, number> = {
      96000: 0x0,
      88200: 0x1,
      64000: 0x2,
      48000: 0x3,
      44100: 0x4,
      32000: 0x5,
      24000: 0x6,
      22050: 0x7,
      16000: 0x8,
      12000: 0x9,
      11025: 0xa,
      8000: 0xb,
      7350: 0xc,
    };

    const audioObjectType = 2; // AAC LC
    const samplingFreqIndex = samplingFreqMap[sampleRate] ?? 4; // default 44100
    const channels = Math.min(Math.max(channelCount, 1), 7);

    // Byte 0: [AOT: 5 bits][SamplingFreq: top 3 bits]
    const byte0 = (audioObjectType << 3) | ((samplingFreqIndex >> 1) & 0x07);
    // Byte 1: [SamplingFreq: bottom 1 bit][Channels: 4 bits][0: 3 bits]
    const byte1 = ((samplingFreqIndex & 0x01) << 7) | (channels << 3);

    return new Uint8Array([byte0, byte1]);
  }
}
