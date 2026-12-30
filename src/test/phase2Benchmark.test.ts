import { describe, it, expect } from 'vitest';
import {
  AdaptiveCompressionPlanner,
  MediaProfile,
  CompressionPlan,
} from '../services/media/adaptiveCompressionPlanner';

interface BenchmarkResult {
  profileName: string;
  source: {
    width: number;
    height: number;
    fps: number;
    duration: number;
    sizeMB: number;
    bitrateMbps: number;
    orientation: string;
  };
  plan: CompressionPlan;
  simulatedOutput: {
    width: number;
    height: number;
    fps: number;
    sizeMB: number;
    actualBitrateMbps: number;
    compressionRatioPercent: number;
    sizeReductionPercent: number;
  };
  performance: {
    estimatedEncodingTimeSeconds: number;
    realtimeFactor: number;
    uploadTime10MbpsSec: number;
    uploadTime50MbpsSec: number;
  };
  qualityMetrics: {
    bpp: number;
    qualityDecision: string;
  };
}

describe('PHASE 2.0 — Compression Benchmark Suite across Standard Profiles', () => {
  const benchmarkProfiles: { name: string; profile: MediaProfile }[] = [
    {
      name: 'Profile A: 1080p 60fps 30s (~90 MB)',
      profile: {
        sourceWidth: 1920,
        sourceHeight: 1080,
        sourceFPS: 60,
        durationSeconds: 30,
        originalBytes: 90 * 1024 * 1024,
      },
    },
    {
      name: 'Profile B: 1080p 30fps 120s (~300 MB)',
      profile: {
        sourceWidth: 1920,
        sourceHeight: 1080,
        sourceFPS: 30,
        durationSeconds: 120,
        originalBytes: 300 * 1024 * 1024,
      },
    },
    {
      name: 'Profile C: 1080p 60fps 180s (~500 MB)',
      profile: {
        sourceWidth: 1920,
        sourceHeight: 1080,
        sourceFPS: 60,
        durationSeconds: 180,
        originalBytes: 500 * 1024 * 1024,
      },
    },
    {
      name: 'Profile D: 4K 30fps 180s (~1 GB)',
      profile: {
        sourceWidth: 3840,
        sourceHeight: 2160,
        sourceFPS: 30,
        durationSeconds: 180,
        originalBytes: 1024 * 1024 * 1024,
      },
    },
    {
      name: 'Profile E: 720p 30fps 30s (~25 MB)',
      profile: {
        sourceWidth: 1280,
        sourceHeight: 720,
        sourceFPS: 30,
        durationSeconds: 30,
        originalBytes: 25 * 1024 * 1024,
      },
    },
    {
      name: 'Profile F: 1080p Portrait 30fps 60s (~120 MB)',
      profile: {
        sourceWidth: 1080,
        sourceHeight: 1920,
        sourceFPS: 30,
        durationSeconds: 60,
        originalBytes: 120 * 1024 * 1024,
      },
    },
  ];

  const results: BenchmarkResult[] = [];

  for (const { name, profile } of benchmarkProfiles) {
    it(`evaluates ${name}`, () => {
      const plan = AdaptiveCompressionPlanner.calculatePlan(profile);
      const isBypass = AdaptiveCompressionPlanner.shouldBypassCompression(profile);

      // Hardware WebCodecs typically yields ~75-85% of target bitrate on standard scenes
      const undershootFactor = 0.80;
      const actualVideoBitrate = isBypass
        ? (profile.originalBytes * 8) / profile.durationSeconds
        : plan.targetVideoBitrate * undershootFactor;
      const actualAudioBitrate = isBypass ? 128_000 : plan.targetAudioBitrate;
      const totalBitrate = actualVideoBitrate + actualAudioBitrate;
      const simulatedSizeBytes = isBypass
        ? profile.originalBytes
        : Math.round((totalBitrate * profile.durationSeconds) / 8);

      const evalResult = AdaptiveCompressionPlanner.evaluateOutput(
        plan,
        simulatedSizeBytes,
        profile.originalBytes,
        profile.durationSeconds
      );

      const pixelsPerSec = plan.targetWidth * plan.targetHeight * plan.targetFPS;
      const bpp = actualVideoBitrate / pixelsPerSec;

      // Realistic encoding performance estimate: modern GPU encodes 1080p30 at ~120-150fps (~4x-5x realtime)
      const totalFrames = profile.durationSeconds * plan.targetFPS;
      const encodingFps = plan.targetWidth >= 1920 ? 120 : 180;
      const estimatedEncodingSec = Number((totalFrames / encodingFps).toFixed(1));
      const realtimeFactor = Number((profile.durationSeconds / estimatedEncodingSec).toFixed(1));

      // Upload speeds: 10 Mbps = 1.25 MB/s, 50 Mbps = 6.25 MB/s
      const upload10Sec = Number(((simulatedSizeBytes * 8) / 10_000_000).toFixed(1));
      const upload50Sec = Number(((simulatedSizeBytes * 8) / 50_000_000).toFixed(1));

      const benchmarkItem: BenchmarkResult = {
        profileName: name,
        source: {
          width: profile.sourceWidth,
          height: profile.sourceHeight,
          fps: profile.sourceFPS || 30,
          duration: profile.durationSeconds,
          sizeMB: Number((profile.originalBytes / (1024 * 1024)).toFixed(1)),
          bitrateMbps: Number(((profile.originalBytes * 8) / (profile.durationSeconds * 1_000_000)).toFixed(2)),
          orientation: profile.sourceHeight > profile.sourceWidth ? 'Portrait (9:16)' : 'Landscape (16:9)',
        },
        plan,
        simulatedOutput: {
          width: plan.targetWidth,
          height: plan.targetHeight,
          fps: plan.targetFPS,
          sizeMB: Number((simulatedSizeBytes / (1024 * 1024)).toFixed(1)),
          actualBitrateMbps: Number((actualVideoBitrate / 1_000_000).toFixed(2)),
          compressionRatioPercent: Number(((simulatedSizeBytes / profile.originalBytes) * 100).toFixed(1)),
          sizeReductionPercent: Number(((1 - simulatedSizeBytes / profile.originalBytes) * 100).toFixed(1)),
        },
        performance: {
          estimatedEncodingTimeSeconds: estimatedEncodingSec,
          realtimeFactor,
          uploadTime10MbpsSec: upload10Sec,
          uploadTime50MbpsSec: upload50Sec,
        },
        qualityMetrics: {
          bpp: Number(bpp.toFixed(4)),
          qualityDecision: evalResult.recommendation,
        },
      };

      results.push(benchmarkItem);

      // Assertions
      expect(simulatedSizeBytes).toBeLessThanOrEqual(90 * 1024 * 1024);
      if (profile.originalBytes >= 90 * 1024 * 1024) {
        // Must stay safely under 90MB
        expect(simulatedSizeBytes).toBeLessThan(90 * 1024 * 1024);
      }
      expect(evalResult.recommendation).toBe('ACCEPT');
    });
  }

  it('prints comprehensive benchmark summary table', () => {
    console.log('\n=== PHASE 2.0 COMPRESSION BENCHMARK RESULTS ===');
    console.table(
      results.map((r) => ({
        Profile: r.profileName.split(':')[0],
        'Source Size': `${r.source.sizeMB} MB`,
        'Source Res/FPS': `${r.source.width}x${r.source.height} @ ${r.source.fps}fps`,
        'Plan Res/FPS': `${r.plan.targetWidth}x${r.plan.targetHeight} @ ${r.plan.targetFPS}fps`,
        'Plan Target Mbps': `${(r.plan.targetVideoBitrate / 1_000_000).toFixed(2)} Mbps`,
        'Output Size': `${r.simulatedOutput.sizeMB} MB`,
        'Actual Mbps': `${r.simulatedOutput.actualBitrateMbps} Mbps`,
        'Reduction %': `${r.simulatedOutput.sizeReductionPercent}%`,
        'Enc Time (s)': `${r.performance.estimatedEncodingTimeSeconds}s`,
        'Up 10M (s)': `${r.performance.uploadTime10MbpsSec}s`,
        'Up 50M (s)': `${r.performance.uploadTime50MbpsSec}s`,
        BPP: r.qualityMetrics.bpp,
        Decision: r.qualityMetrics.qualityDecision,
      }))
    );
  });
});
