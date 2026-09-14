/**
 * Universal Media Engine (VME) - AVC/H.264 Codec & Level Selector
 * Resolution, framerate, and bitrate-aware H.264 profile/level calculation
 * and WebCodecs capability probing.
 */

import { VmeError } from '../../../errors.js';
import { WebCodecsProbe } from '../webcodecs/webcodecs-probe.js';

export interface H264LevelDefinition {
  readonly levelNumber: string; // e.g. '3.0', '3.1', '4.0', '5.1'
  readonly hexSuffix: string;   // e.g. '1E', '1F', '28', '33'
  readonly maxFS: number;       // Max Frame Size in macroblocks (16x16)
  readonly maxMBPS: number;     // Max Macroblocks Per Second
  readonly maxBRKbps: number;   // Max Bitrate in kbps (Base/Main profile reference)
}

/**
 * Standard ITU-T H.264 / ISO/IEC 14496-10 Table A-1 Level Limits.
 */
export const H264_LEVELS: readonly H264LevelDefinition[] = [
  { levelNumber: '3.0', hexSuffix: '1E', maxFS: 1620, maxMBPS: 40500, maxBRKbps: 10000 },
  { levelNumber: '3.1', hexSuffix: '1F', maxFS: 3600, maxMBPS: 108000, maxBRKbps: 14000 },
  { levelNumber: '3.2', hexSuffix: '20', maxFS: 5120, maxMBPS: 216000, maxBRKbps: 20000 },
  { levelNumber: '4.0', hexSuffix: '28', maxFS: 8192, maxMBPS: 245760, maxBRKbps: 20000 },
  { levelNumber: '4.1', hexSuffix: '29', maxFS: 8192, maxMBPS: 245760, maxBRKbps: 50000 },
  { levelNumber: '4.2', hexSuffix: '2A', maxFS: 8704, maxMBPS: 522240, maxBRKbps: 50000 },
  { levelNumber: '5.0', hexSuffix: '32', maxFS: 22080, maxMBPS: 552960, maxBRKbps: 135000 },
  { levelNumber: '5.1', hexSuffix: '33', maxFS: 36864, maxMBPS: 983040, maxBRKbps: 240000 },
  { levelNumber: '5.2', hexSuffix: '34', maxFS: 36864, maxMBPS: 2073600, maxBRKbps: 240000 },
];

export interface AvcEncoderSelectionOptions {
  readonly width: number;
  readonly height: number;
  readonly framerate?: number;
  readonly bitrateBps?: number;
  readonly preferredProfile?: 'baseline' | 'main' | 'high';
}

export interface ResolvedAvcEncoderConfig {
  readonly codec: string;
  readonly profile: 'baseline' | 'main' | 'high';
  readonly level: string;
  readonly width: number;
  readonly height: number;
  readonly bitrate: number;
  readonly framerate: number;
}

export interface AvcCandidate {
  readonly codec: string;
  readonly profile: 'baseline' | 'main' | 'high';
  readonly level: string;
}

export class AvcCodecSelector {
  /**
   * Calculates minimum required H.264 level based on dimensions, framerate, and bitrate.
   */
  static deriveMinimumLevel(
    width: number,
    height: number,
    framerate = 30,
    bitrateBps = 2000000,
  ): H264LevelDefinition {
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new VmeError({
        category: 'VALIDATION',
        code: 'ERR_INVALID_CONFIGURATION',
        message: `Invalid dimensions for H.264 level calculation: ${width}x${height}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const safeFps = Math.max(1, framerate);
    const safeBitrateKbps = Math.max(1, Math.round(bitrateBps / 1000));

    const mbWidth = Math.ceil(width / 16);
    const mbHeight = Math.ceil(height / 16);
    const frameMBs = mbWidth * mbHeight;
    const mbps = frameMBs * safeFps;

    for (const level of H264_LEVELS) {
      if (frameMBs <= level.maxFS && mbps <= level.maxMBPS && safeBitrateKbps <= level.maxBRKbps) {
        return level;
      }
    }

    // Default to highest defined level (5.2) if exceeding standard limits
    return H264_LEVELS[H264_LEVELS.length - 1]!;
  }

  /**
   * Generates deterministic candidate codec strings in priority order:
   * 1. Constrained Baseline (avc1.42E0LL) from minimum level upwards
   * 2. Main Profile (avc1.4D00LL) from minimum level upwards
   * 3. High Profile (avc1.6400LL) from minimum level upwards
   */
  static generateCandidates(options: AvcEncoderSelectionOptions): readonly AvcCandidate[] {
    const { width, height, framerate = 30, bitrateBps = 2000000, preferredProfile = 'baseline' } = options;
    const minLevel = this.deriveMinimumLevel(width, height, framerate, bitrateBps);
    const minLevelIdx = H264_LEVELS.findIndex((l) => l.levelNumber === minLevel.levelNumber);
    const startIndex = minLevelIdx >= 0 ? minLevelIdx : 0;

    const profileOrder: Array<'baseline' | 'main' | 'high'> =
      preferredProfile === 'high'
        ? ['high', 'main', 'baseline']
        : preferredProfile === 'main'
          ? ['main', 'baseline', 'high']
          : ['baseline', 'main', 'high'];

    const candidates: AvcCandidate[] = [];

    for (const prof of profileOrder) {
      const prefix =
        prof === 'baseline' ? 'avc1.42E0' : prof === 'main' ? 'avc1.4D00' : 'avc1.6400';

      for (let i = startIndex; i < H264_LEVELS.length; i++) {
        const lvl = H264_LEVELS[i]!;
        candidates.push({
          codec: `${prefix}${lvl.hexSuffix}`,
          profile: prof,
          level: lvl.levelNumber,
        });
      }
    }

    return candidates;
  }

  /**
   * Probes browser WebCodecs support for candidate codecs and returns the first supported config.
   * If all candidates are rejected, throws ERR_CODEC_UNSUPPORTED with hasFallback = true.
   */
  static async selectSupportedConfig(
    options: AvcEncoderSelectionOptions,
  ): Promise<ResolvedAvcEncoderConfig> {
    const { width, height, framerate = 30, bitrateBps = 2000000 } = options;

    if (!WebCodecsProbe.isWebCodecsAvailable()) {
      throw new VmeError({
        category: 'CAPABILITY',
        code: 'ERR_WEBCODECS_UNAVAILABLE',
        message: 'WebCodecs is not available in current environment',
        isRetryable: false,
        hasFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    const candidates = this.generateCandidates(options);

    for (const candidate of candidates) {
      const probeResult = await WebCodecsProbe.probeEncoderSupport({
        codec: candidate.codec,
        width,
        height,
        bitrate: bitrateBps,
        framerate,
      });

      if (probeResult.supported) {
        return {
          codec: candidate.codec,
          profile: candidate.profile,
          level: candidate.level,
          width,
          height,
          bitrate: bitrateBps,
          framerate,
        };
      }
    }

    // All candidates rejected by browser
    const minLevel = this.deriveMinimumLevel(width, height, framerate, bitrateBps);
    throw new VmeError({
      category: 'CAPABILITY',
      code: 'ERR_CODEC_UNSUPPORTED',
      message: `No browser-supported H.264 encoder configuration found for ${width}x${height} @ ${framerate}fps (minimum required level: ${minLevel.levelNumber})`,
      isRetryable: false,
      hasFallback: true,
      timestamp: new Date().toISOString(),
    });
  }
}
