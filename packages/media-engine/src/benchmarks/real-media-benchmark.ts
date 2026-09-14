/**
 * Universal Media Engine (VME) - Real Media Benchmark & Quality Validation (VME-2C)
 * Standardized contracts, discovery, metric capture, and reporting for external real MP4 media.
 * Does NOT fabricate fixtures or mock missing media files.
 */

export type FixtureExpectedCategory =
  | 'TINY'
  | 'SMALL'
  | 'MEDIUM'
  | 'LIGHT'
  | 'REFERENCE'
  | 'REFERENCE_BENCHMARK_79MB'
  | 'LARGE'
  | 'VERY_LARGE'
  | 'STRESS'
  | 'STANDARD_1080P'
  | 'HIGH_MOTION_1080P60'
  | 'SPEECH_AUDIO_SYNC'
  | 'BFRAME_COMPLEXITY'
  | 'UNKNOWN_EXTERNAL';

export interface RealMediaFixtureDescriptor {
  readonly name: string;
  readonly path?: string | undefined;
  readonly sizeBytes?: number | undefined;
  readonly expectedCategory: FixtureExpectedCategory;
  readonly isSynthetic: false;
  readonly isAvailable: boolean;
  readonly description?: string | undefined;
  readonly targetTranscodeSpec?: {
    readonly targetResolution?: { readonly width: number; readonly height: number };
    readonly targetBitrateBps?: number;
    readonly targetFps?: number;
  } | undefined;
}

export interface BenchmarkInputMetrics {
  readonly filename: string;
  readonly sizeBytes: number;
  readonly durationSeconds: number;
  readonly resolution?: { readonly width: number; readonly height: number } | undefined;
  readonly fps?: number | undefined;
  readonly codec: string;
  readonly hasAudio: boolean;
  readonly audioSampleRate?: number | undefined;
  readonly audioChannels?: number | undefined;
}

export interface BenchmarkOutputMetrics {
  readonly sizeBytes: number;
  readonly durationSeconds: number;
  readonly resolution: { readonly width: number; readonly height: number };
  readonly fps: number;
  readonly codec: string;
  readonly hasAudio: boolean;
}

export type CompressionEvaluation = 'REDUCTION_ACHIEVED' | 'NOT_BENEFICIAL' | 'SIZE_INCREASED';

export interface BenchmarkCompressionMetrics {
  readonly compressionRatio: number;
  readonly compressionPercentage: number;
  readonly bitrateReductionPercentage?: number | undefined;
  readonly compressionEvaluation: CompressionEvaluation;
}

export interface BenchmarkPerformanceMetrics {
  readonly processingDurationMs: number;
  readonly throughputFps: number;
  readonly realtimeFactor: number;
}

export interface BenchmarkIntegrityMetrics {
  readonly decodedFrames: number;
  readonly intentionallyDroppedFrames: number;
  readonly encodedFrames: number;
  readonly outputSamples: number;
  readonly reDecodedFrames: number;
  readonly unexplainedFrameDelta: number;
}

export interface BenchmarkTimingMetrics {
  readonly firstVideoPtsUs?: number | undefined;
  readonly firstAudioPtsUs?: number | undefined;
  readonly avSyncOffsetMs: number;
  readonly durationDeltaSeconds: number;
  readonly isDtsMonotonic: boolean;
  readonly isPtsMonotonic: boolean;
}

export interface BenchmarkValidationReport {
  readonly physicalValidationStatus: 'VALID' | 'VALID_WITH_WARNINGS' | 'INVALID';
  readonly canaryReDecodeStatus: 'PASS' | 'FAIL' | 'VME_BUG' | 'ENVIRONMENT_UNSUPPORTED';
  readonly playbackSmokeStatus: 'PASS' | 'FAIL' | 'NOT_TESTED';
  readonly firstVideoFrameValid: boolean;
  readonly firstAudioDataValid?: boolean | undefined;
  readonly qualityGateVerdict: 'PASS' | 'FAIL';
  readonly failureReasons: readonly string[];
}

export interface BenchmarkMemoryMetrics {
  readonly estimatedWorkingSetBytes: number; // Explicitly marked as estimate
  readonly largestSampleReadBytes: number;
  readonly totalBytesBufferedInMuxer?: number | undefined;
}

export interface RealMediaBenchmarkResult {
  readonly fixture: RealMediaFixtureDescriptor;
  readonly status: 'AVAILABLE' | 'NOT_AVAILABLE' | 'PASS' | 'FAILED';
  readonly executedAt?: string | undefined;
  readonly input?: BenchmarkInputMetrics | undefined;
  readonly output?: BenchmarkOutputMetrics | undefined;
  readonly compression?: BenchmarkCompressionMetrics | undefined;
  readonly performance?: BenchmarkPerformanceMetrics | undefined;
  readonly integrity?: BenchmarkIntegrityMetrics | undefined;
  readonly timing?: BenchmarkTimingMetrics | undefined;
  readonly validation?: BenchmarkValidationReport | undefined;
  readonly memory?: BenchmarkMemoryMetrics | undefined;
}

export class RealMediaBenchmarkCalculator {
  static evaluateCompression(inputSizeBytes: number, outputSizeBytes: number): BenchmarkCompressionMetrics {
    if (inputSizeBytes <= 0) {
      return {
        compressionRatio: 1,
        compressionPercentage: 0,
        compressionEvaluation: 'NOT_BENEFICIAL',
      };
    }

    const compressionRatio = outputSizeBytes / inputSizeBytes;
    const compressionPercentage = (1 - compressionRatio) * 100;

    let compressionEvaluation: CompressionEvaluation = 'REDUCTION_ACHIEVED';
    if (outputSizeBytes > inputSizeBytes * 1.02) {
      compressionEvaluation = 'SIZE_INCREASED';
    } else if (compressionPercentage < 5) {
      compressionEvaluation = 'NOT_BENEFICIAL';
    }

    return {
      compressionRatio,
      compressionPercentage,
      compressionEvaluation,
    };
  }

  static evaluateFrameAccounting(
    decodedFrames: number,
    intentionallyDroppedFrames: number,
    encodedFrames: number,
    outputSamples: number,
    reDecodedFrames: number,
  ): BenchmarkIntegrityMetrics {
    const unexplainedFrameDelta = Math.abs(
      decodedFrames - (encodedFrames + intentionallyDroppedFrames),
    );

    return {
      decodedFrames,
      intentionallyDroppedFrames,
      encodedFrames,
      outputSamples,
      reDecodedFrames,
      unexplainedFrameDelta,
    };
  }

  static evaluateTiming(
    firstVideoPtsUs?: number,
    firstAudioPtsUs?: number,
    durationDeltaSeconds = 0,
    isDtsMonotonic = true,
    isPtsMonotonic = true,
  ): BenchmarkTimingMetrics {
    const avSyncOffsetMs =
      firstVideoPtsUs !== undefined && firstAudioPtsUs !== undefined
        ? Math.abs(firstAudioPtsUs - firstVideoPtsUs) / 1000
        : 0;

    return {
      firstVideoPtsUs,
      firstAudioPtsUs,
      avSyncOffsetMs,
      durationDeltaSeconds,
      isDtsMonotonic,
      isPtsMonotonic,
    };
  }
}

export class RealMediaBenchmarkReporter {
  static formatMarkdownReport(results: readonly RealMediaBenchmarkResult[]): string {
    const lines: string[] = [];
    lines.push('# VME REAL MEDIA BENCHMARK');
    lines.push('');
    lines.push('## Executive Summary');
    lines.push('');
    lines.push('| Fixture | Status | Input Size | Output Size | Compression | Resolution | Duration | Throughput | Realtime | A/V Sync | Verdict |');
    lines.push('|---|---|---|---|---|---|---|---|---|---|---|');

    for (const r of results) {
      if (r.status === 'NOT_AVAILABLE') {
        lines.push(
          `| ${r.fixture.name} | NOT_AVAILABLE | - | - | - | - | - | - | - | - | SKIPPED |`,
        );
        continue;
      }

      const inSize = r.input ? `${(r.input.sizeBytes / (1024 * 1024)).toFixed(2)} MB` : '-';
      const outSize = r.output ? `${(r.output.sizeBytes / (1024 * 1024)).toFixed(2)} MB` : '-';
      const comp = r.compression
        ? `${r.compression.compressionPercentage >= 0 ? '-' : '+'}${Math.abs(r.compression.compressionPercentage).toFixed(1)}%`
        : '-';
      const res =
        r.input?.resolution && r.output?.resolution
          ? `${r.input.resolution.width}x${r.input.resolution.height} -> ${r.output.resolution.width}x${r.output.resolution.height}`
          : '-';
      const dur = r.output ? `${r.output.durationSeconds.toFixed(1)}s` : '-';
      const tp = r.performance ? `${r.performance.throughputFps.toFixed(1)} FPS` : '-';
      const rt = r.performance ? `${r.performance.realtimeFactor.toFixed(2)}x` : '-';
      const sync = r.timing ? `${r.timing.avSyncOffsetMs.toFixed(1)} ms` : '-';
      const verdict = r.validation?.qualityGateVerdict ?? (r.status === 'PASS' ? 'PASS' : 'FAIL');

      lines.push(
        `| ${r.fixture.name} | ${r.status} | ${inSize} | ${outSize} | ${comp} | ${res} | ${dur} | ${tp} | ${rt} | ${sync} | ${verdict} |`,
      );
    }

    lines.push('');
    lines.push('## Detailed Per-Fixture Results');
    lines.push('');

    for (const r of results) {
      lines.push(`### Fixture: ${r.fixture.name}`);
      lines.push(`- **Category**: \`${r.fixture.expectedCategory}\``);
      lines.push(`- **Availability**: \`${r.fixture.isAvailable ? 'AVAILABLE' : 'NOT_AVAILABLE'}\``);
      lines.push(`- **Execution Status**: \`${r.status}\``);

      if (r.status === 'NOT_AVAILABLE') {
        lines.push(`- **Note**: File not found in \`fixtures/real/\`. Skipped gracefully without fabrication.`);
        lines.push('');
        continue;
      }

      if (r.input) {
        lines.push(`- **Input**: ${r.input.sizeBytes} bytes, ${r.input.durationSeconds.toFixed(2)}s, codec: \`${r.input.codec}\`, audio: ${r.input.hasAudio}`);
      }
      if (r.output) {
        lines.push(`- **Output**: ${r.output.sizeBytes} bytes, ${r.output.durationSeconds.toFixed(2)}s, resolution: ${r.output.resolution.width}x${r.output.resolution.height}, codec: \`${r.output.codec}\``);
      }
      if (r.compression) {
        lines.push(`- **Compression**: Ratio ${r.compression.compressionRatio.toFixed(3)}, ${r.compression.compressionPercentage.toFixed(1)}% reduction (\`${r.compression.compressionEvaluation}\`)`);
      }
      if (r.performance) {
        lines.push(`- **Performance**: Duration ${r.performance.processingDurationMs.toFixed(1)}ms, Throughput ${r.performance.throughputFps.toFixed(1)} FPS, Realtime Factor ${r.performance.realtimeFactor.toFixed(2)}x`);
      }
      if (r.integrity) {
        lines.push(`- **Frame Accounting**: Decoded: ${r.integrity.decodedFrames}, Dropped: ${r.integrity.intentionallyDroppedFrames}, Encoded: ${r.integrity.encodedFrames}, Output: ${r.integrity.outputSamples}, Re-Decoded: ${r.integrity.reDecodedFrames}, Unexplained Delta: ${r.integrity.unexplainedFrameDelta}`);
      }
      if (r.timing) {
        lines.push(`- **Timing & Sync**: A/V Offset: ${r.timing.avSyncOffsetMs.toFixed(2)}ms (<= 50ms policy), Duration Delta: ${(r.timing.durationDeltaSeconds * 1000).toFixed(1)}ms, DTS Monotonic: ${r.timing.isDtsMonotonic}, PTS Monotonic: ${r.timing.isPtsMonotonic}`);
      }
      if (r.validation) {
        lines.push(`- **Validation**: Physical: \`${r.validation.physicalValidationStatus}\`, Canary Re-Decode: \`${r.validation.canaryReDecodeStatus}\`, Playback Smoke: \`${r.validation.playbackSmokeStatus}\`, Quality Verdict: \`${r.validation.qualityGateVerdict}\``);
      }
      if (r.memory) {
        lines.push(`- **Memory**: Largest Sample: ${r.memory.largestSampleReadBytes} bytes, Estimated Working Set: ${(r.memory.estimatedWorkingSetBytes / (1024 * 1024)).toFixed(2)} MB (ESTIMATE)`);
      }
      lines.push('');
    }

    return lines.join('\n');
  }
}
