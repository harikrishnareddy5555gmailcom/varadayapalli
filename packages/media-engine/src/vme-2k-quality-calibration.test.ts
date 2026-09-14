/**
 * Universal Media Engine (VME) - Quality Calibration & Real-Media Experiment Test Suite (VME-2K)
 * Tests multi-candidate calibration experiments, one-variable-at-a-time isolation,
 * comparative matrix generation, smallest safe output selection, and reporting.
 */

import { describe, expect, it } from 'vitest';
import {
  QualityExperimentReporter,
  QualityExperimentRunner,
  type CandidateEvaluationInput,
  type SourceMediaDescriptor,
} from './index.js';

describe('VME-2K — Quality Calibration & Real-Media Experiments', () => {
  // Real reference fixture characteristics (79.79 MiB reference)
  const realReferenceSource: SourceMediaDescriptor = {
    name: '79_79mb_reference.mp4',
    byteSize: 83_662_210, // ~83.66 MB / ~79.79 MiB
    durationSeconds: 76.224,
    videoCodec: 'avc1.64001f', // H.264 High L3.1
    audioCodec: 'mp4a.40.2', // AAC-LC
    resolution: { width: 1280, height: 720 },
    fps: 29.53,
    bitrateBps: 8_780_000, // ~8.78 Mbps
  };

  it('runs controlled multi-candidate experiment across bitrate variations (holding resolution & fps constant)', () => {
    const candidateInputs: CandidateEvaluationInput[] = [
      // Candidate A: High Fidelity @ ~4.0 Mbps
      {
        candidateSpec: {
          candidateId: 'cand_a_4mbps',
          name: 'Candidate A (High Fidelity)',
          description: '4.0 Mbps video target, 160 kbps audio target',
          videoBitrateBps: 4_000_000,
          audioBitrateBps: 160_000,
        },
        outputSizeBytes: 39_500_000, // ~52.8% reduction
        outputBitrateBps: 4_160_000,
        measurementParams: {
          evidenceLevel: 'REAL_PHYSICAL_PROVEN',
          frameCounts: {
            sourceDecodedFrames: 2251,
            encodedFrames: 2251,
            muxedSamples: 2251,
            canaryReDecodedFrames: 2251,
          },
          timing: {
            videoTrack: { totalTicks: 6860160n, timescale: 90000 },
            audioTrack: { totalTicks: 3657728n, timescale: 48000 },
          },
          performance: {
            engineTranscodeDurationMs: 120000,
            certificationDurationMs: 3000,
          },
        },
      },
      // Candidate B: Balanced @ ~2.0 Mbps (VME-2D baseline)
      {
        candidateSpec: {
          candidateId: 'cand_b_2mbps',
          name: 'Candidate B (Balanced Production)',
          description: '2.0 Mbps video target, 128 kbps audio target',
          videoBitrateBps: 2_000_000,
          audioBitrateBps: 128_000,
        },
        outputSizeBytes: 20_524_007, // ~75.47% reduction (Proven real output)
        outputBitrateBps: 2_128_000,
        measurementParams: {
          evidenceLevel: 'REAL_PHYSICAL_PROVEN',
          frameCounts: {
            sourceDecodedFrames: 2251,
            encodedFrames: 2251,
            muxedSamples: 2251,
            canaryReDecodedFrames: 2251,
          },
          timing: {
            videoTrack: { totalTicks: 6860160n, timescale: 90000 },
            audioTrack: { totalTicks: 3657728n, timescale: 48000 },
          },
          performance: {
            engineTranscodeDurationMs: 124912,
            certificationDurationMs: 3500,
          },
        },
      },
      // Candidate C: Compact @ ~1.2 Mbps
      {
        candidateSpec: {
          candidateId: 'cand_c_1_2mbps',
          name: 'Candidate C (Compact Bandwidth)',
          description: '1.2 Mbps video target, 96 kbps audio target',
          videoBitrateBps: 1_200_000,
          audioBitrateBps: 96_000,
        },
        outputSizeBytes: 12_800_000, // ~84.7% reduction
        outputBitrateBps: 1_296_000,
        measurementParams: {
          evidenceLevel: 'REAL_PHYSICAL_PROVEN',
          frameCounts: {
            sourceDecodedFrames: 2251,
            encodedFrames: 2251,
            muxedSamples: 2251,
            canaryReDecodedFrames: 2251,
          },
          timing: {
            videoTrack: { totalTicks: 6860160n, timescale: 90000 },
            audioTrack: { totalTicks: 3657728n, timescale: 48000 },
          },
          performance: {
            engineTranscodeDurationMs: 118000,
            certificationDurationMs: 3200,
          },
        },
      },
    ];

    const experiment = QualityExperimentRunner.runExperiment(
      'exp_vme2k_bitrate_sweep',
      'Real Reference 79.79MB Bitrate Calibration Sweep',
      'Controlled one-variable-at-a-time evaluation of 4.0 Mbps vs 2.0 Mbps vs 1.2 Mbps',
      realReferenceSource,
      candidateInputs,
    );

    expect(experiment.experimentId).toBe('exp_vme2k_bitrate_sweep');
    expect(experiment.candidates.length).toBe(3);

    // Verify all candidates maintained strict frame accounting (0 delta)
    for (const cand of experiment.candidates) {
      expect(cand.evidence.frameIntegrity.unexplainedFrameDelta).toBe(0);
      expect(cand.evidence.frameIntegrity.isIntegrityPreserved).toBe(true);
      expect(cand.evidence.avSync.isCompliant).toBe(true);
      expect(cand.classification).toBe('QUALITY_PASS');
    }

    // Verify smallest safe candidate recommendation
    // Candidate C (12.8 MB) is the smallest safe passing output
    expect(experiment.recommendedCandidateId).toBe('cand_c_1_2mbps');

    // Verify comparative table structure
    expect(experiment.comparativeTable.length).toBe(12);
    const sizeRow = experiment.comparativeTable.find((r) => r.metricName === 'File Size')!;
    expect(sizeRow.sourceValue).toBe('79.79 MB');
    expect(sizeRow.candidateValues['cand_a_4mbps']).toBe('37.67 MB');
    expect(sizeRow.candidateValues['cand_b_2mbps']).toBe('19.57 MB');
    expect(sizeRow.candidateValues['cand_c_1_2mbps']).toBe('12.21 MB');
  });

  it('correctly classifies INTEGRITY_FAIL when a candidate loses frames', () => {
    const candidateInputs: CandidateEvaluationInput[] = [
      {
        candidateSpec: {
          candidateId: 'cand_flawed',
          name: 'Flawed Encoder Candidate',
          description: 'Candidate experiencing unexplained frame loss',
          videoBitrateBps: 2_000_000,
          audioBitrateBps: 128_000,
        },
        outputSizeBytes: 18_000_000,
        outputBitrateBps: 2_000_000,
        measurementParams: {
          evidenceLevel: 'SYNTHETIC_PROVEN',
          frameCounts: {
            sourceDecodedFrames: 100,
            encodedFrames: 95, // 5 frames lost!
            muxedSamples: 95,
          },
          timing: {
            videoTrack: { totalTicks: 300000n, timescale: 90000 },
            audioTrack: { totalTicks: 160000n, timescale: 48000 },
          },
          performance: {
            engineTranscodeDurationMs: 3000,
            certificationDurationMs: 200,
          },
        },
      },
    ];

    const experiment = QualityExperimentRunner.runExperiment(
      'exp_flawed_test',
      'Frame Integrity Fault Test',
      'Verifying that frame loss triggers INTEGRITY_FAIL',
      {
        name: 'synthetic.mp4',
        byteSize: 10_000_000,
        durationSeconds: 3.333,
      },
      candidateInputs,
    );

    expect(experiment.candidates[0]?.classification).toBe('INTEGRITY_FAIL');
    expect(experiment.candidates[0]?.classificationReasons[0]).toContain('Frame loss detected: delta = 5');
    expect(experiment.recommendedCandidateId).toBeUndefined();
  });

  it('generates readable Markdown and machine-readable JSON reports', () => {
    const candidateInputs: CandidateEvaluationInput[] = [
      {
        candidateSpec: {
          candidateId: 'cand_baseline',
          name: 'Baseline 2Mbps',
          description: '2Mbps baseline',
          videoBitrateBps: 2_000_000,
          audioBitrateBps: 128_000,
        },
        outputSizeBytes: 20_524_007,
        outputBitrateBps: 2_128_000,
        measurementParams: {
          evidenceLevel: 'REAL_PHYSICAL_PROVEN',
          frameCounts: {
            sourceDecodedFrames: 2251,
            encodedFrames: 2251,
            muxedSamples: 2251,
            canaryReDecodedFrames: 2251,
          },
          timing: {
            videoTrack: { totalTicks: 6860160n, timescale: 90000 },
            audioTrack: { totalTicks: 3657728n, timescale: 48000 },
          },
          performance: {
            engineTranscodeDurationMs: 124912,
            certificationDurationMs: 3500,
          },
        },
      },
    ];

    const experiment = QualityExperimentRunner.runExperiment(
      'exp_report_test',
      'Reporting Verification',
      'Test report generation',
      realReferenceSource,
      candidateInputs,
    );

    const md = QualityExperimentReporter.formatMarkdownReport(experiment);
    expect(md).toContain('# VME QUALITY CALIBRATION EXPERIMENT: Reporting Verification');
    expect(md).toContain('## Multi-Candidate Comparative Matrix');
    expect(md).toContain('Baseline 2Mbps');
    expect(md).toContain('79.79 MB');

    const json = QualityExperimentReporter.formatJsonReport(experiment);
    const parsed = JSON.parse(json) as { experimentId: string };
    expect(parsed.experimentId).toBe('exp_report_test');
  });
});
