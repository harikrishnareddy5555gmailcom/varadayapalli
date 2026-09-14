/**
 * Universal Media Engine (VME) - Quality Experiment Reporter (VME-2K)
 * Generates human-readable Markdown and machine-readable JSON calibration experiment reports.
 */

import type { QualityCalibrationExperiment } from './contracts/quality-experiment.js';

export class QualityExperimentReporter {
  /**
   * Formats the calibration experiment as an auditable Markdown report.
   */
  static formatMarkdownReport(exp: QualityCalibrationExperiment): string {
    const lines: string[] = [];

    lines.push(`# VME QUALITY CALIBRATION EXPERIMENT: ${exp.experimentName}`);
    lines.push('');
    lines.push(`- **Experiment ID**: \`${exp.experimentId}\``);
    lines.push(`- **Executed At**: \`${exp.executedAt}\``);
    lines.push(`- **Description**: ${exp.description}`);
    lines.push(`- **Source Media**: \`${exp.sourceMedia.name}\` (${(exp.sourceMedia.byteSize / (1024 * 1024)).toFixed(2)} MB, ${exp.sourceMedia.durationSeconds.toFixed(2)}s)`);
    lines.push('');

    // Comparative Table
    lines.push('## Multi-Candidate Comparative Matrix');
    lines.push('');

    const candHeaders = exp.candidates.map((c) => `**${c.candidateSpec.name}**`).join(' | ');
    const alignHeaders = exp.candidates.map(() => '---').join(' | ');

    lines.push(`| Metric | Source Reference | ${candHeaders} |`);
    lines.push(`|---|---|${alignHeaders}|`);

    for (const row of exp.comparativeTable) {
      const candCells = exp.candidates
        .map((c) => row.candidateValues[c.candidateSpec.candidateId] ?? '-')
        .join(' | ');
      lines.push(`| **${row.metricName}** (${row.unit}) | ${row.sourceValue} | ${candCells} |`);
    }

    lines.push('');

    // Calibration Insights & Recommendation
    lines.push('## Calibration Insights & Recommendation');
    lines.push('');
    for (const insight of exp.calibrationInsights) {
      lines.push(`- ${insight}`);
    }
    lines.push('');

    // Detailed Per-Candidate Breakdown
    lines.push('## Detailed Candidate Breakdown');
    lines.push('');

    for (const cand of exp.candidates) {
      lines.push(`### Candidate: ${cand.candidateSpec.name} (\`${cand.candidateSpec.candidateId}\`)`);
      lines.push(`- **Target Parameters**: Video Bitrate: ${Math.round(cand.candidateSpec.videoBitrateBps / 1000)} kbps, Audio Bitrate: ${Math.round(cand.candidateSpec.audioBitrateBps / 1000)} kbps`);
      lines.push(`- **Classification**: \`${cand.classification}\``);
      lines.push(`- **Output Size**: ${(cand.outputSizeBytes / (1024 * 1024)).toFixed(2)} MB (-${cand.compressionPercentage.toFixed(1)}% reduction)`);
      lines.push(`- **Frame Integrity**: Decoded: ${cand.evidence.frameIntegrity.sourceDecodedFrames}, Encoded: ${cand.evidence.frameIntegrity.encodedFrames}, Muxed: ${cand.evidence.frameIntegrity.muxedSamples}, Unexplained Delta: **${cand.evidence.frameIntegrity.unexplainedFrameDelta}**`);
      lines.push(`- **A/V Synchronization**: Duration Delta: ${cand.evidence.avSync.durationDeltaMs.toFixed(2)} ms (\`${cand.evidence.avSync.operationalBand}\`)`);
      lines.push(`- **Visual Quality**: SSIM: ${cand.evidence.visualQuality.averageSsim?.toFixed(4) ?? 'N/A'}, PSNR: ${cand.evidence.visualQuality.averagePsnrDb?.toFixed(2) ?? 'N/A'} dB, BPP: ${cand.evidence.visualQuality.observedBitsPerPixel.toFixed(5)}`);
      lines.push(`- **Audio Quality**: Clipping Events: ${cand.evidence.audioQuality.clippingEventsCount}, Integrity: \`${cand.evidence.audioQuality.integrityStatus}\``);
      lines.push(`- **Playback Telemetry**: Status: \`${cand.evidence.playbackQuality.status}\`, Drops: ${cand.evidence.playbackQuality.renderDroppedFrames}, Stalls: ${cand.evidence.playbackQuality.stallEventsCount}`);
      lines.push(`- **Performance**: Transcode Time: ${cand.evidence.performance.engineTranscodeDurationMs.toFixed(1)} ms, Throughput: ${cand.evidence.performance.engineThroughputFps.toFixed(1)} FPS, Cert Time: ${cand.evidence.performance.certificationDurationMs.toFixed(1)} ms`);
      lines.push(`- **Audit Reasons**: ${cand.classificationReasons.join('; ')}`);
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Formats the calibration experiment as a serialized JSON string.
   */
  static formatJsonReport(exp: QualityCalibrationExperiment): string {
    return JSON.stringify(exp, null, 2);
  }
}
