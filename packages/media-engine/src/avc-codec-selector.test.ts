import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AvcCodecSelector, H264_LEVELS } from './adapters/browser/codecs/avc-codec-selector.js';
import { WebCodecsProbe } from './adapters/browser/webcodecs/webcodecs-probe.js';
import { VmeError } from './errors.js';

describe('AvcCodecSelector - Unit & Capability Resolution Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('0. H264_LEVELS table contains valid immutable level standards', () => {
    expect(H264_LEVELS.length).toBeGreaterThanOrEqual(9);
    expect(H264_LEVELS[0]?.levelNumber).toBe('3.0');
    expect(H264_LEVELS[H264_LEVELS.length - 1]?.levelNumber).toBe('5.2');
  });

  it('1. 640x360 @ 30 FPS with 1.5 Mbps -> Level 3.0 candidate where all constraints permit', () => {
    const minLevel = AvcCodecSelector.deriveMinimumLevel(640, 360, 30, 1500000);
    expect(minLevel.levelNumber).toBe('3.0');
    expect(minLevel.hexSuffix).toBe('1E');

    const candidates = AvcCodecSelector.generateCandidates({
      width: 640,
      height: 360,
      framerate: 30,
      bitrateBps: 1500000,
    });
    expect(candidates[0]?.codec).toBe('avc1.42E01E');
    expect(candidates[0]?.profile).toBe('baseline');
  });

  it('2. 1280x720 @ 30 FPS with 2 Mbps -> Level 3.1 minimum candidate', () => {
    const minLevel = AvcCodecSelector.deriveMinimumLevel(1280, 720, 30, 2000000);
    expect(minLevel.levelNumber).toBe('3.1');
    expect(minLevel.hexSuffix).toBe('1F');

    const candidates = AvcCodecSelector.generateCandidates({
      width: 1280,
      height: 720,
      framerate: 30,
      bitrateBps: 2000000,
    });
    expect(candidates[0]?.codec).toBe('avc1.42E01F');
    expect(candidates[0]?.level).toBe('3.1');
  });

  it('3. 1280x720 @ 60 FPS -> Level 3.2 or higher as required by MBPS constraints', () => {
    // 1280x720 = 3600 MBs. At 60 FPS: 3600 * 60 = 216,000 MBPS.
    // Level 3.1 MaxMBPS = 108,000 (exceeded). Level 3.2 MaxMBPS = 216,000.
    const minLevel = AvcCodecSelector.deriveMinimumLevel(1280, 720, 60, 4000000);
    expect(minLevel.levelNumber).toBe('3.2');
    expect(minLevel.hexSuffix).toBe('20');
  });

  it('4. 1920x1080 @ 30 FPS with 5 Mbps -> Level 4.0 candidate satisfying all constraints', () => {
    // 1920x1080 = 8160 MBs. At 30 FPS: 8160 * 30 = 244,800 MBPS.
    // Level 4.0 MaxFS = 8192, MaxMBPS = 245,760.
    const minLevel = AvcCodecSelector.deriveMinimumLevel(1920, 1080, 30, 5000000);
    expect(minLevel.levelNumber).toBe('4.0');
    expect(minLevel.hexSuffix).toBe('28');

    const candidates = AvcCodecSelector.generateCandidates({
      width: 1920,
      height: 1080,
      framerate: 30,
      bitrateBps: 5000000,
    });
    expect(candidates[0]?.codec).toBe('avc1.42E028');
  });

  it('5. 1920x1080 @ 60 FPS -> Level 4.2 (MBPS = 489,600 > Level 4.0/4.1 limit of 245,760)', () => {
    const minLevel = AvcCodecSelector.deriveMinimumLevel(1920, 1080, 60, 8000000);
    expect(minLevel.levelNumber).toBe('4.2');
    expect(minLevel.hexSuffix).toBe('2A');
  });

  it('6. 2560x1440 @ 30 FPS -> Level 5.0 candidate (14,400 MBs, 432,000 MBPS)', () => {
    const minLevel = AvcCodecSelector.deriveMinimumLevel(2560, 1440, 30, 12000000);
    expect(minLevel.levelNumber).toBe('5.0');
    expect(minLevel.hexSuffix).toBe('32');
  });

  it('7. 3840x2160 @ 30 FPS -> Level 5.1 candidate (32,400 MBs, 972,000 MBPS)', () => {
    const minLevel = AvcCodecSelector.deriveMinimumLevel(3840, 2160, 30, 25000000);
    expect(minLevel.levelNumber).toBe('5.1');
    expect(minLevel.hexSuffix).toBe('33');
  });

  it('8. High bitrate constraint forces higher level even if dimensions/FPS fit lower level', () => {
    // 1280x720 @ 30 FPS fits Level 3.1 on MBs/MBPS, but Level 3.1 MaxBR = 14 Mbps.
    // With 18 Mbps bitrate (18,000 kbps), it must elevate to Level 3.2 (MaxBR = 20 Mbps).
    const elevatedLevel = AvcCodecSelector.deriveMinimumLevel(1280, 720, 30, 18000000);
    expect(elevatedLevel.levelNumber).toBe('3.2');
    expect(elevatedLevel.hexSuffix).toBe('20');
  });

  it('9. Browser capability probe: minimum candidate rejected, higher valid candidate accepted', async () => {
    vi.spyOn(WebCodecsProbe, 'isWebCodecsAvailable').mockReturnValue(true);
    vi.spyOn(WebCodecsProbe, 'probeEncoderSupport').mockImplementation(async (config: Record<string, unknown>) => {
      const codec = typeof config.codec === 'string' ? config.codec : '';
      if (codec === 'avc1.42E01F') return { supported: false };
      if (codec === 'avc1.42E020') return { supported: true };
      return { supported: false };
    });

    const result = await AvcCodecSelector.selectSupportedConfig({
      width: 1280,
      height: 720,
      framerate: 30,
      bitrateBps: 2000000,
    });

    expect(result.codec).toBe('avc1.42E020');
    expect(result.level).toBe('3.2');
    expect(result.width).toBe(1280);
    expect(result.height).toBe(720);
    expect(result.framerate).toBe(30);
    expect(result.bitrate).toBe(2000000);
  });

  it('10. Profile fallback: Baseline rejected, Main profile accepted -> Main selected', async () => {
    vi.spyOn(WebCodecsProbe, 'isWebCodecsAvailable').mockReturnValue(true);
    vi.spyOn(WebCodecsProbe, 'probeEncoderSupport').mockImplementation(async (config: Record<string, unknown>) => {
      const codec = typeof config.codec === 'string' ? config.codec : '';
      if (codec.startsWith('avc1.42E0')) return { supported: false };
      if (codec === 'avc1.4D001F') return { supported: true };
      return { supported: false };
    });

    const result = await AvcCodecSelector.selectSupportedConfig({
      width: 1280,
      height: 720,
      framerate: 30,
      bitrateBps: 2000000,
    });

    expect(result.codec).toBe('avc1.4D001F');
    expect(result.profile).toBe('main');
    expect(result.level).toBe('3.1');
  });

  it('11. All candidates rejected by browser -> throws ERR_CODEC_UNSUPPORTED with hasFallback: true', async () => {
    vi.spyOn(WebCodecsProbe, 'isWebCodecsAvailable').mockReturnValue(true);
    vi.spyOn(WebCodecsProbe, 'probeEncoderSupport').mockResolvedValue({ supported: false });

    await expect(
      AvcCodecSelector.selectSupportedConfig({
        width: 1280,
        height: 720,
        framerate: 30,
        bitrateBps: 2000000,
      }),
    ).rejects.toMatchObject({
      category: 'CAPABILITY',
      code: 'ERR_CODEC_UNSUPPORTED',
      hasFallback: true,
    });
  });

  it('12. WebCodecs unavailable -> throws ERR_WEBCODECS_UNAVAILABLE with hasFallback: true', async () => {
    vi.spyOn(WebCodecsProbe, 'isWebCodecsAvailable').mockReturnValue(false);

    await expect(
      AvcCodecSelector.selectSupportedConfig({
        width: 1280,
        height: 720,
        framerate: 30,
        bitrateBps: 2000000,
      }),
    ).rejects.toMatchObject({
      category: 'CAPABILITY',
      code: 'ERR_WEBCODECS_UNAVAILABLE',
      hasFallback: true,
    });
  });

  it('13. Requested dimensions, framerate, and bitrate are never mutated in resolved config', async () => {
    vi.spyOn(WebCodecsProbe, 'isWebCodecsAvailable').mockReturnValue(true);
    vi.spyOn(WebCodecsProbe, 'probeEncoderSupport').mockResolvedValue({ supported: true });

    const result = await AvcCodecSelector.selectSupportedConfig({
      width: 854,
      height: 480,
      framerate: 24,
      bitrateBps: 1200000,
    });

    expect(result.width).toBe(854);
    expect(result.height).toBe(480);
    expect(result.framerate).toBe(24);
    expect(result.bitrate).toBe(1200000);
  });

  it('14. Candidate ordering is strictly deterministic across calls', () => {
    const c1 = AvcCodecSelector.generateCandidates({
      width: 1280,
      height: 720,
      framerate: 30,
      bitrateBps: 2000000,
    });

    const c2 = AvcCodecSelector.generateCandidates({
      width: 1280,
      height: 720,
      framerate: 30,
      bitrateBps: 2000000,
    });

    expect(c1.map((c) => c.codec)).toEqual(c2.map((c) => c.codec));
  });

  it('15. Invalid dimensions throw ERR_INVALID_CONFIGURATION', () => {
    expect(() => AvcCodecSelector.deriveMinimumLevel(0, 720)).toThrowError(VmeError);
    expect(() => AvcCodecSelector.deriveMinimumLevel(-1280, 720)).toThrowError(VmeError);
    expect(() => AvcCodecSelector.deriveMinimumLevel(NaN, 720)).toThrowError(VmeError);
  });
});
