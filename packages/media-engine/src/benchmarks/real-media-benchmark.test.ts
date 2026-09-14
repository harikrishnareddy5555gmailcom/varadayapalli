/**
 * Universal Media Engine (VME) - VME-2C/2D Real-Media Benchmark & Fixture Harness Suite
 * Tests fixture discovery, arbitrary filenames, size categories, environment overrides, metrics, and reporting.
 */

import { describe, expect, it } from 'vitest';
import {
  RealMediaBenchmarkCalculator,
  RealMediaBenchmarkReporter,
  type RealMediaBenchmarkResult,
} from './real-media-benchmark.js';
import { RealMediaFixtureHarness } from '../validation/compatibility/fixture-harness.js';

describe('VME-2D: Real-Media Fixture Infrastructure & Benchmark Suite', () => {
  it('1. verifies standard fixtures/real default directory path', () => {
    const defaultDir = RealMediaFixtureHarness.getStandardFixtureDirectory();
    expect(defaultDir).toBe('fixtures/real');
  });

  it('2. supports arbitrary MP4 filenames without hardcoded naming requirements', () => {
    const arbitraryNames = ['user_holiday_video.mp4', 'drone_4k_sample.mp4', 'clip_01.mp4'];
    for (const name of arbitraryNames) {
      expect(RealMediaFixtureHarness.isSupportedMediaExtension(name)).toBe(true);
      const desc = RealMediaFixtureHarness.getDescriptor(name, `fixtures/real/${name}`, 12000000);
      expect(desc.fixtureName).toBe(name);
      expect(desc.isAvailable).toBe(true);
    }
  });

  it('3. handles missing directory and missing files as NOT_AVAILABLE without failing', () => {
    const missing = RealMediaFixtureHarness.getDescriptor('non_existent.mp4', undefined, undefined);
    expect(missing.isAvailable).toBe(false);
    expect(missing.path).toBeUndefined();
    expect(missing.sizeBytes).toBeUndefined();
  });

  it('4. handles empty directory / zero-byte files as unavailable', () => {
    const zeroByte = RealMediaFixtureHarness.getDescriptor('empty.mp4', 'fixtures/real/empty.mp4', 0);
    expect(zeroByte.isAvailable).toBe(false);
  });

  it('5. handles multiple MP4 files simultaneously with independent descriptors', () => {
    const files = [
      { name: 'clip1.mp4', size: 500000 },
      { name: 'clip2.mp4', size: 15000000 },
      { name: 'clip3.mp4', size: 250000000 },
    ];
    const descriptors = files.map((f) =>
      RealMediaFixtureHarness.getDescriptor(f.name, `fixtures/real/${f.name}`, f.size),
    );
    expect(descriptors).toHaveLength(3);
    const d0 = descriptors[0];
    const d1 = descriptors[1];
    const d2 = descriptors[2];
    expect(d0?.sizeCategory).toBe('TINY');
    expect(d1?.sizeCategory).toBe('MEDIUM');
    expect(d2?.sizeCategory).toBe('LARGE');
    expect(descriptors.every((d) => d.isAvailable)).toBe(true);
  });

  it('6. verifies environment variable override VME_REAL_FIXTURE_PATH support', () => {
    const origEnv = process.env.VME_REAL_FIXTURE_PATH;
    try {
      process.env.VME_REAL_FIXTURE_PATH = 'C:\\custom\\external_video.mp4';
      const envPath = RealMediaFixtureHarness.getEnvironmentFixturePath();
      expect(envPath).toBe('C:\\custom\\external_video.mp4');

      const desc = RealMediaFixtureHarness.getDescriptor('external_video.mp4', envPath, 45000000);
      expect(desc.path).toBe('C:\\custom\\external_video.mp4');
      expect(desc.isAvailable).toBe(true);
    } finally {
      if (origEnv !== undefined) {
        process.env.VME_REAL_FIXTURE_PATH = origEnv;
      } else {
        delete process.env.VME_REAL_FIXTURE_PATH;
      }
    }
  });

  it('7. handles missing/empty environment variable gracefully', () => {
    const origEnv = process.env.VME_REAL_FIXTURE_PATH;
    try {
      delete process.env.VME_REAL_FIXTURE_PATH;
      expect(RealMediaFixtureHarness.getEnvironmentFixturePath()).toBeUndefined();

      process.env.VME_REAL_FIXTURE_PATH = '   ';
      expect(RealMediaFixtureHarness.getEnvironmentFixturePath()).toBeUndefined();
    } finally {
      if (origEnv !== undefined) {
        process.env.VME_REAL_FIXTURE_PATH = origEnv;
      } else {
        delete process.env.VME_REAL_FIXTURE_PATH;
      }
    }
  });

  it('8. ignores non-MP4 files (e.g. .txt, .mov, .jpg)', () => {
    expect(RealMediaFixtureHarness.isSupportedMediaExtension('notes.txt')).toBe(false);
    expect(RealMediaFixtureHarness.isSupportedMediaExtension('image.jpg')).toBe(false);
    expect(RealMediaFixtureHarness.isSupportedMediaExtension('document.pdf')).toBe(false);
    expect(RealMediaFixtureHarness.isSupportedMediaExtension('video.MP4')).toBe(true);
  });

  it('9. classifies 79.79 MB reference fixture role without conflating with size category', () => {
    // 79.79 MB is ~83.66 MB
    const refSizeBytes = 83665800;
    const refDescriptor = RealMediaFixtureHarness.getDescriptor(
      '79_79mb_real_fixture.mp4',
      'fixtures/real/79_79mb_real_fixture.mp4',
      refSizeBytes,
    );

    // It is in analytical size category LIGHT (30–100 MB)
    expect(refDescriptor.sizeCategory).toBe('LIGHT');
    // Its fixture role is REFERENCE_79MB
    expect(refDescriptor.fixtureRole).toBe('REFERENCE_79MB');
    expect(refDescriptor.classification).toBe('REAL_79MB_REFERENCE');

    // Random other MP4 files in LIGHT category are GENERIC_EXTERNAL
    const genericLight = RealMediaFixtureHarness.getDescriptor('drone_sunset.mp4', 'fixtures/real/drone_sunset.mp4', 50000000);
    expect(genericLight.sizeCategory).toBe('LIGHT');
    expect(genericLight.fixtureRole).toBe('GENERIC_EXTERNAL');
  });

  it('10. classifies analytical size categories across entire spectrum (TINY to STRESS)', () => {
    const MB = 1024 * 1024;
    expect(RealMediaFixtureHarness.classifySizeCategory(500 * 1024)).toBe('TINY'); // 500 KB
    expect(RealMediaFixtureHarness.classifySizeCategory(5 * MB)).toBe('SMALL'); // 5 MB
    expect(RealMediaFixtureHarness.classifySizeCategory(20 * MB)).toBe('MEDIUM'); // 20 MB
    expect(RealMediaFixtureHarness.classifySizeCategory(60 * MB)).toBe('LIGHT'); // 60 MB
    expect(RealMediaFixtureHarness.classifySizeCategory(83665800)).toBe('LIGHT'); // 79.79 MB is LIGHT size
    expect(RealMediaFixtureHarness.classifySizeCategory(200 * MB)).toBe('LARGE'); // 200 MB
    expect(RealMediaFixtureHarness.classifySizeCategory(700 * MB)).toBe('VERY_LARGE'); // 700 MB
    expect(RealMediaFixtureHarness.classifySizeCategory(1500 * MB)).toBe('STRESS'); // 1.5 GB
  });

  it('11. calculates compression metrics and classifies REDUCTION_ACHIEVED', () => {
    const comp = RealMediaBenchmarkCalculator.evaluateCompression(10000000, 4000000);
    expect(comp.compressionRatio).toBe(0.4);
    expect(comp.compressionPercentage).toBe(60);
    expect(comp.compressionEvaluation).toBe('REDUCTION_ACHIEVED');
  });

  it('12. calculates exact frame accounting and unexplained frame delta', () => {
    const integrityClean = RealMediaBenchmarkCalculator.evaluateFrameAccounting(100, 10, 90, 90, 90);
    expect(integrityClean.unexplainedFrameDelta).toBe(0);

    const integrityAnomaly = RealMediaBenchmarkCalculator.evaluateFrameAccounting(100, 0, 95, 95, 95);
    expect(integrityAnomaly.unexplainedFrameDelta).toBe(5);
  });

  it('13. formats structured Markdown report with executive summary table and detail sections', () => {
    const results: RealMediaBenchmarkResult[] = [
      {
        fixture: {
          name: '79_79mb_real_fixture.mp4',
          expectedCategory: 'REFERENCE_BENCHMARK_79MB',
          isSynthetic: false,
          isAvailable: false,
        },
        status: 'NOT_AVAILABLE',
      },
      {
        fixture: {
          name: 'camera_1080p_30fps.mp4',
          expectedCategory: 'STANDARD_1080P',
          isSynthetic: false,
          isAvailable: true,
          sizeBytes: 25000000,
        },
        status: 'PASS',
        input: {
          filename: 'camera_1080p_30fps.mp4',
          sizeBytes: 25000000,
          durationSeconds: 10,
          resolution: { width: 1920, height: 1080 },
          fps: 30,
          codec: 'avc1.42E01E',
          hasAudio: true,
        },
        output: {
          sizeBytes: 10000000,
          durationSeconds: 10,
          resolution: { width: 1280, height: 720 },
          fps: 30,
          codec: 'avc1.42E01E',
          hasAudio: true,
        },
        compression: {
          compressionRatio: 0.4,
          compressionPercentage: 60,
          compressionEvaluation: 'REDUCTION_ACHIEVED',
        },
        performance: {
          processingDurationMs: 400,
          throughputFps: 25,
          realtimeFactor: 0.04,
        },
        integrity: {
          decodedFrames: 300,
          intentionallyDroppedFrames: 0,
          encodedFrames: 300,
          outputSamples: 300,
          reDecodedFrames: 300,
          unexplainedFrameDelta: 0,
        },
        timing: {
          avSyncOffsetMs: 8,
          durationDeltaSeconds: 0.01,
          isDtsMonotonic: true,
          isPtsMonotonic: true,
        },
        validation: {
          physicalValidationStatus: 'VALID',
          canaryReDecodeStatus: 'PASS',
          playbackSmokeStatus: 'PASS',
          firstVideoFrameValid: true,
          firstAudioDataValid: true,
          qualityGateVerdict: 'PASS',
          failureReasons: [],
        },
        memory: {
          estimatedWorkingSetBytes: 30000000,
          largestSampleReadBytes: 150000,
        },
      },
    ];

    const markdown = RealMediaBenchmarkReporter.formatMarkdownReport(results);
    expect(markdown).toContain('# VME REAL MEDIA BENCHMARK');
    expect(markdown).toContain('| 79_79mb_real_fixture.mp4 | NOT_AVAILABLE |');
    expect(markdown).toContain('| camera_1080p_30fps.mp4 | PASS |');
    expect(markdown).toContain('fixtures/real/');
  });
});
