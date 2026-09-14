/**
 * Universal Media Engine (VME) - WebCodecs Capability Probe
 * Probes browser WebCodecs API availability and validates specific encoder/decoder configurations.
 */

import { VmeError } from '../../../errors.js';

export interface CodecSupportResult {
  readonly supported: boolean;
  readonly config?: Record<string, unknown>;
}

export class WebCodecsProbe {
  static isWebCodecsAvailable(): boolean {
    return (
      typeof globalThis !== 'undefined' &&
      'VideoDecoder' in globalThis &&
      'VideoEncoder' in globalThis
    );
  }

  static async probeEncoderSupport(config: Record<string, unknown>): Promise<CodecSupportResult> {
    if (typeof globalThis === 'undefined') {
      return { supported: false };
    }

    const isAudio =
      typeof config.codec === 'string' &&
      (config.codec.startsWith('mp4a') ||
        config.codec.startsWith('opus') ||
        config.codec.startsWith('aac') ||
        config.codec.startsWith('vorbis') ||
        config.codec.startsWith('flac') ||
        'sampleRate' in config ||
        'numberOfChannels' in config);

    const targetRef = isAudio
      ? (globalThis as unknown as Record<string, unknown>).AudioEncoder
      : (globalThis as unknown as Record<string, unknown>).VideoEncoder;

    if (!targetRef || typeof (targetRef as { isConfigSupported?: unknown }).isConfigSupported !== 'function') {
      return { supported: false };
    }

    try {
      const res = await (
        targetRef as {
          isConfigSupported: (cfg: unknown) => Promise<{ supported: boolean; config?: unknown }>;
        }
      ).isConfigSupported(config);
      return {
        supported: res.supported,
        ...(res.config ? { config: res.config as Record<string, unknown> } : {}),
      };
    } catch {
      return { supported: false };
    }
  }

  static async probeDecoderSupport(config: Record<string, unknown>): Promise<CodecSupportResult> {
    if (typeof globalThis === 'undefined') {
      return { supported: false };
    }

    const isAudio =
      typeof config.codec === 'string' &&
      (config.codec.startsWith('mp4a') ||
        config.codec.startsWith('opus') ||
        config.codec.startsWith('aac') ||
        config.codec.startsWith('vorbis') ||
        config.codec.startsWith('flac') ||
        'sampleRate' in config ||
        'numberOfChannels' in config);

    const targetRef = isAudio
      ? (globalThis as unknown as Record<string, unknown>).AudioDecoder
      : (globalThis as unknown as Record<string, unknown>).VideoDecoder;

    if (!targetRef || typeof (targetRef as { isConfigSupported?: unknown }).isConfigSupported !== 'function') {
      return { supported: false };
    }

    try {
      const res = await (
        targetRef as {
          isConfigSupported: (cfg: unknown) => Promise<{ supported: boolean; config?: unknown }>;
        }
      ).isConfigSupported(config);
      return {
        supported: res.supported,
        ...(res.config ? { config: res.config as Record<string, unknown> } : {}),
      };
    } catch {
      return { supported: false };
    }
  }

  static assertWebCodecsAvailable(): void {
    if (!this.isWebCodecsAvailable()) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'WebCodecs API (VideoDecoder / VideoEncoder) is not available in this environment',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }
  }
}
