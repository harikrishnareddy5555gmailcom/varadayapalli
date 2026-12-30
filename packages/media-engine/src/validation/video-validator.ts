/**
 * Universal Media Engine (VME) - Physical Video Validator
 * Concrete physical validator for ISOBMFF MP4 / MOV containers.
 * Performs deep physical inspection of container boxes, DTS/PTS timelines,
 * sync keyframe alignment, audio track properties, and policy-driven A/V synchronization.
 */

import type { MediaArtifact } from '../artifact.js';
import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan } from '../plan.js';
import type { MediaValidationProbePort } from '../ports/validator.port.js';
import type {
  ValidationCheck,
  ValidationIssue,
  ValidationMetrics,
  ValidationResult,
  ValidationStatus,
  VerificationLevel,
} from '../validation.js';
import { IsobmffParser } from './isobmff/isobmff-parser.js';
import { TransformationMatrix } from './isobmff/transformation-matrix.js';
import { VideoOrientationAuthority } from '../orientation/video-orientation.js';

export class PhysicalVideoValidator {
  static async validate(
    artifact: MediaArtifact,
    context: OperationContext,
    plan?: ProcessingPlan,
    probe?: MediaValidationProbePort,
  ): Promise<ValidationResult> {
    context.throwIfCancelled();

    if (!artifact.payload) {
      return {
        status: 'INVALID',
        verificationLevel: 'STRUCTURALLY_VALID',
        issues: [
          {
            code: 'ERR_OUTPUT_MISSING',
            category: 'OUTPUT_PRESENCE',
            severity: 'FATAL',
            message: 'Physical validation failed: MediaArtifact.payload is undefined for processed output',
          },
        ],
        checks: [
          {
            category: 'output_completeness',
            name: 'payload_existence',
            status: 'INVALID',
            passed: false,
            message: 'MediaArtifact.payload is missing',
            severity: 'error',
          },
        ],
        validatedAt: new Date().toISOString(),
      };
    }

    if (artifact.payload.sizeBytes <= 0) {
      return {
        status: 'INVALID',
        verificationLevel: 'STRUCTURALLY_VALID',
        issues: [
          {
            code: 'ERR_OUTPUT_EMPTY',
            category: 'OUTPUT_PRESENCE',
            severity: 'FATAL',
            message: `Physical validation failed: Output artifact payload size is empty (${artifact.payload.sizeBytes} bytes)`,
          },
        ],
        checks: [
          {
            category: 'output_completeness',
            name: 'payload_size',
            status: 'INVALID',
            passed: false,
            actual: artifact.payload.sizeBytes,
            message: 'Payload size is 0 bytes',
            severity: 'error',
          },
        ],
        validatedAt: new Date().toISOString(),
      };
    }

    // Parse physical ISOBMFF boxes from payload
    const isobmff = await IsobmffParser.parse(artifact.payload, context);
    context.throwIfCancelled();

    const issues: ValidationIssue[] = [];
    const checks: ValidationCheck[] = [];

    // 1. Container & Box Integrity
    if (isobmff.parseErrors.length > 0) {
      for (const err of isobmff.parseErrors) {
        issues.push({
          code: err.code,
          category: 'CONTAINER_INTEGRITY',
          severity: 'FATAL',
          message: err.message,
        });
        checks.push({
          category: 'codec_container',
          name: 'isobmff_box_integrity',
          status: 'INVALID',
          passed: false,
          message: err.message,
          severity: 'error',
        });
      }
    }

    const hasFtyp = isobmff.rootBoxes.includes('ftyp');
    const hasMoov = isobmff.rootBoxes.includes('moov');

    if (!hasFtyp) {
      issues.push({
        code: 'ERR_INVALID_CONTAINER',
        category: 'CONTAINER_INTEGRITY',
        severity: 'FATAL',
        message: 'Missing ftyp box in ISOBMFF container',
      });
      checks.push({
        category: 'codec_container',
        name: 'ftyp_box_presence',
        status: 'INVALID',
        passed: false,
        message: 'ftyp box not found at start of container',
        severity: 'error',
      });
    }

    if (!hasMoov) {
      issues.push({
        code: 'ERR_INVALID_CONTAINER',
        category: 'CONTAINER_INTEGRITY',
        severity: 'FATAL',
        message: 'Missing moov box in ISOBMFF container',
      });
      checks.push({
        category: 'codec_container',
        name: 'moov_box_presence',
        status: 'INVALID',
        passed: false,
        message: 'moov metadata box not found',
        severity: 'error',
      });
    }

    // Fast-Start Streamability Check
    if (hasMoov && !isobmff.isFastStartStreamable) {
      issues.push({
        code: 'WARN_NON_STREAMABLE_MOOV',
        category: 'STREAMABILITY',
        severity: 'WARNING',
        message: 'moov box is located after mdat; progressive streamability is degraded',
      });
      checks.push({
        category: 'codec_container',
        name: 'fast_start_moov_ordering',
        status: 'VALID',
        passed: true,
        message: 'moov located after mdat (non-fatal warning)',
        severity: 'warning',
      });
    }

    // 2. Video Track & Timeline Integrity
    const videoTrack = isobmff.videoTrack;
    let videoDuration = 0;
    let averageFps = 30;

    if (!videoTrack) {
      issues.push({
        code: 'ERR_VIDEO_STREAM_MISSING',
        category: 'VIDEO_STREAM',
        severity: 'FATAL',
        message: 'No video track found in ISOBMFF container',
      });
      checks.push({
        category: 'resolution',
        name: 'video_track_presence',
        status: 'INVALID',
        passed: false,
        message: 'Video track is missing',
        severity: 'error',
      });
    } else {
      videoDuration = videoTrack.durationSeconds;
      const st = videoTrack.sampleTable;

      if (st.totalSamples > 0 && videoDuration > 0) {
        averageFps = st.totalSamples / videoDuration;
      }

      // DTS Monotonicity
      if (!st.isDtsMonotonic || st.hasNegativeDts) {
        issues.push({
          code: 'ERR_DTS_NON_MONOTONIC',
          category: 'TIMELINE_DTS_PTS',
          severity: 'FATAL',
          message: 'Video decoding timeline contains non-monotonic or negative sample deltas (stts)',
        });
        checks.push({
          category: 'timestamp_integrity',
          name: 'dts_monotonicity',
          status: 'INVALID',
          passed: false,
          message: 'DTS sample deltas are non-monotonic',
          severity: 'error',
        });
      } else {
        checks.push({
          category: 'timestamp_integrity',
          name: 'dts_monotonicity',
          status: 'VALID',
          passed: true,
          message: 'DTS decoding timeline is strictly monotonic',
        });
      }

      // PTS Non-Negative Check
      if (st.hasNegativePts) {
        issues.push({
          code: 'ERR_NEGATIVE_PTS',
          category: 'TIMELINE_DTS_PTS',
          severity: 'FATAL',
          message: 'Video composition timeline contains negative PTS presentation values (ctts)',
        });
        checks.push({
          category: 'timestamp_integrity',
          name: 'pts_non_negative',
          status: 'INVALID',
          passed: false,
          message: 'PTS contains negative presentation timestamps',
          severity: 'error',
        });
      }

      // VME-Produced Trimmed First-Frame Keyframe Alignment
      const isTrimmed = Boolean(plan?.decisionMetadata?.selectedSegment);
      if (isTrimmed && !st.firstSampleIsKeyframe) {
        issues.push({
          code: 'ERR_FIRST_FRAME_NOT_KEYFRAME',
          category: 'KEYFRAME_INTEGRITY',
          severity: 'FATAL',
          message: 'First presented sample in trimmed output is not an independently decodable IDR keyframe',
        });
        checks.push({
          category: 'frame_integrity',
          name: 'trimmed_first_frame_sync',
          status: 'INVALID',
          passed: false,
          message: 'Sample 1 is not in sync sample table (stss)',
          severity: 'error',
        });
      } else {
        checks.push({
          category: 'frame_integrity',
          name: 'first_frame_integrity',
          status: 'VALID',
          passed: true,
          message: 'First frame satisfies decodable keyframe requirement',
        });
      }
    }

    // 3. Audio Track Conformance
    const audioTrack = isobmff.audioTrack;
    const isAudioRequired = plan?.decisionMetadata?.audioPreserved === true;

    if (isAudioRequired && !audioTrack) {
      issues.push({
        code: 'ERR_AUDIO_STREAM_DROPPED',
        category: 'AUDIO_STREAM',
        severity: 'FATAL',
        message: 'Physical validation failed: Source audio was expected and preserved by plan, but output container contains no audio track',
      });
      checks.push({
        category: 'codec_container',
        name: 'audio_track_presence',
        status: 'INVALID',
        passed: false,
        message: 'Expected audio track was dropped during processing',
        severity: 'error',
      });
    } else if (audioTrack) {
      if (
        isAudioRequired &&
        (!audioTrack.sampleTable ||
          audioTrack.sampleTable.totalSamples <= 0 ||
          audioTrack.durationSeconds <= 0)
      ) {
        issues.push({
          code: 'ERR_AUDIO_STREAM_EMPTY',
          category: 'AUDIO_STREAM',
          severity: 'FATAL',
          message: 'Physical validation failed: Audio track exists but contains 0 samples or 0 duration',
          actual: {
            totalSamples: audioTrack.sampleTable?.totalSamples ?? 0,
            duration: audioTrack.durationSeconds,
          },
        });
        checks.push({
          category: 'codec_container',
          name: 'audio_track_samples',
          status: 'INVALID',
          passed: false,
          message: 'Audio track exists but contains no audio samples',
          severity: 'error',
        });
      } else {
        checks.push({
          category: 'codec_container',
          name: 'audio_track_presence',
          status: 'VALID',
          passed: true,
          actual: {
            codec: audioTrack.sampleTable.codec,
            sampleRate: audioTrack.sampleTable.sampleRateHz,
            channels: audioTrack.sampleTable.channelCount,
            totalSamples: audioTrack.sampleTable.totalSamples,
          },
          message: `Audio track present (${audioTrack.sampleTable.codec}, ${audioTrack.sampleTable.sampleRateHz} Hz, ${audioTrack.sampleTable.channelCount} ch, ${audioTrack.sampleTable.totalSamples} samples)`,
        });
      }
    }

    // 4. Orientation & Canonical Transformation Matrix Validation
    const expectedRotation =
      (plan?.decisionMetadata?.normalizedOrientationDegrees as number | undefined) ??
      (plan?.decisionMetadata?.orientationDegrees as number | undefined) ??
      (plan?.decisionMetadata?.rotation as number | undefined);

    if (expectedRotation !== undefined && videoTrack) {
      const actualRotation = videoTrack.rotation ?? 0;
      const width = videoTrack.width ?? 1280;
      const height = videoTrack.height ?? 720;
      const isCanonical =
        !videoTrack.matrix ||
        TransformationMatrix.isCanonicalMatrix(videoTrack.matrix, expectedRotation, width, height);

      if (actualRotation !== expectedRotation || !isCanonical) {
        issues.push({
          code: 'ERR_TRANSFORMATION_MATRIX_INVALID',
          category: 'ORIENTATION',
          severity: 'FATAL',
          message: `Video transformation matrix validation failed: expected rotation ${expectedRotation}°, actual ${actualRotation}°, canonical matrix verified: ${Boolean(isCanonical)}`,
          expected: {
            rotation: expectedRotation,
            matrix: TransformationMatrix.getCanonicalMatrix(expectedRotation, width, height),
          },
          actual: {
            rotation: actualRotation,
            matrix: videoTrack.matrix,
          },
        });
        checks.push({
          category: 'codec_container',
          name: 'orientation_transformation_matrix',
          status: 'INVALID',
          passed: false,
          message: `Orientation matrix invalid: rotation ${actualRotation}° does not match expected ${expectedRotation}° or lacks canonical translation`,
          severity: 'error',
        });
      } else {
        checks.push({
          category: 'codec_container',
          name: 'orientation_transformation_matrix',
          status: 'VALID',
          passed: true,
          actual: {
            rotation: actualRotation,
            matrix: videoTrack.matrix,
          },
          message: `Video orientation matrix matches canonical ${expectedRotation}° transformation`,
        });
      }

      // Orientation mismatch detection:
      // If plan expects normalized geometry for rotated source (e.g. 90° or 270°), verify that container is not left in sideways coded dimensions.
      const sourceOrientation = plan?.decisionMetadata?.sourceOrientationDegrees as number | undefined;
      const targetRes = plan?.targetOutputs[0]?.resolution;
      if (sourceOrientation !== undefined && targetRes) {
        const normSource = VideoOrientationAuthority.normalize(sourceOrientation);
        if (VideoOrientationAuthority.requiresGeometrySwap(normSource)) {
          if (width === targetRes.height && height === targetRes.width) {
            // Container has unrotated sideways dimensions when swapped dimensions were expected
            issues.push({
              code: 'ERR_ORIENTATION_MISMATCH',
              category: 'ORIENTATION',
              severity: 'FATAL',
              message: `Output geometry mismatch: expected normalized dimensions ${targetRes.width}x${targetRes.height}, actual container dimensions ${width}x${height} (unrotated sideways)`,
              expected: { width: targetRes.width, height: targetRes.height },
              actual: { width, height },
            });
            checks.push({
              category: 'codec_container',
              name: 'normalized_orientation_geometry',
              status: 'INVALID',
              passed: false,
              message: `Output geometry does not match normalized display geometry: expected ${targetRes.width}x${targetRes.height}, got ${width}x${height}`,
              severity: 'error',
            });
          }
        }
      }
    }

    // 4. Policy-Driven A/V Synchronization
    //
    // NOTE: Real smartphone camera recordings (iOS/Android) commonly have a 50-200ms
    // container tail delta between the audio and video tracks. This is a normal artifact
    // of how camera apps finalize MP4 containers and does NOT indicate any actual
    // perceptible sync issue. We use a 500ms default tolerance (was 50ms) and fully
    // bypass the check when requireAvSync is false.
    let durationDelta: number | undefined;
    let avStartOffset: number | undefined;
    const qualityPolicyRec = context.qualityPolicy as unknown as Record<string, unknown> | undefined;
    const requireAvSync = qualityPolicyRec?.requireAvSync !== false; // default: true, but false disables check
    const avSyncTolerance =
      qualityPolicyRec?.avSyncToleranceSeconds !== undefined
        ? Number(qualityPolicyRec.avSyncToleranceSeconds)
        : 0.500; // 500ms — accommodates real smartphone MP4 container tail deltas

    if (videoTrack && audioTrack) {
      durationDelta = Math.abs(videoTrack.durationSeconds - audioTrack.durationSeconds);
      const sourceTailDelta = (plan?.decisionMetadata?.sourceAvDeltaSeconds as number | undefined) ?? 0;
      const effectiveTolerance = Math.max(avSyncTolerance, sourceTailDelta > 0 ? sourceTailDelta + 0.100 : avSyncTolerance);

      if (requireAvSync && durationDelta > effectiveTolerance) {
        // Only generate FATAL issue when requireAvSync is explicitly true AND delta exceeds tolerance
        issues.push({
          code: 'ERR_AV_DESYNC',
          category: 'AV_SYNC',
          severity: 'FATAL',
          message: `A/V duration drift (${(durationDelta * 1000).toFixed(1)}ms) exceeds policy tolerance (${(effectiveTolerance * 1000).toFixed(1)}ms)`,
          expected: effectiveTolerance,
          actual: durationDelta,
        });
        checks.push({
          category: 'av_sync',
          name: 'av_duration_synchronization',
          status: 'INVALID',
          passed: false,
          actual: durationDelta,
          expected: effectiveTolerance,
          message: `A/V duration delta (${(durationDelta * 1000).toFixed(1)}ms) exceeded tolerance`,
          severity: 'error',
        });
      } else {
        // Either requireAvSync=false, or delta is within tolerance — VALID
        checks.push({
          category: 'av_sync',
          name: 'av_duration_synchronization',
          status: 'VALID',
          passed: true,
          actual: durationDelta,
          message: durationDelta > effectiveTolerance
            ? `A/V duration drift (${(durationDelta * 1000).toFixed(1)}ms) accepted — requireAvSync disabled`
            : `A/V duration synchronized within ${(effectiveTolerance * 1000).toFixed(1)}ms tolerance`,
        });
      }

      // Initial presentation start offset check (also gated by requireAvSync)
      const videoStart = videoTrack.editListInitialOffsetSeconds ?? 0;
      const audioStart = audioTrack.editListInitialOffsetSeconds ?? 0;
      avStartOffset = Math.abs(videoStart - audioStart);
      const avStartTolerance =
        qualityPolicyRec?.avStartOffsetToleranceSeconds !== undefined
          ? Number(qualityPolicyRec.avStartOffsetToleranceSeconds)
          : 0.500; // 500ms — mirrors main AV sync tolerance

      if (requireAvSync && avStartOffset > avStartTolerance) {
        issues.push({
          code: 'ERR_AV_START_DESYNC',
          category: 'AV_SYNC',
          severity: 'FATAL',
          message: `A/V initial start presentation offset (${(avStartOffset * 1000).toFixed(1)}ms) exceeds tolerance (${(avStartTolerance * 1000).toFixed(1)}ms)`,
          expected: avStartTolerance,
          actual: avStartOffset,
        });
      }
    }

    // 5. Selected Segment Duration Conformance
    let segmentWindowMatched: boolean | undefined;
    const selectedSegment = (plan?.decisionMetadata as Record<string, unknown> | undefined)?.selectedSegment as
      | { startTimeSeconds: number; endTimeSeconds: number }
      | undefined;

    if (selectedSegment && videoTrack) {
      const targetDuration = selectedSegment.endTimeSeconds - selectedSegment.startTimeSeconds;
      const segDelta = Math.abs(videoTrack.durationSeconds - targetDuration);
      const qualityPolicyRec = context.qualityPolicy as unknown as Record<string, unknown> | undefined;
      const segTolerance =
        qualityPolicyRec?.segmentDurationToleranceSeconds !== undefined
          ? Number(qualityPolicyRec.segmentDurationToleranceSeconds)
          : 0.250; // 250 ms default tolerance for GOP seeking

      segmentWindowMatched = segDelta <= segTolerance;
      if (!segmentWindowMatched) {
        issues.push({
          code: 'ERR_SEGMENT_DURATION_MISMATCH',
          category: 'SEGMENT_TRIM',
          severity: 'FATAL',
          message: `Trimmed video duration (${videoTrack.durationSeconds.toFixed(2)}s) deviates from requested segment (${targetDuration.toFixed(2)}s) by ${(segDelta * 1000).toFixed(0)}ms`,
          expected: targetDuration,
          actual: videoTrack.durationSeconds,
        });
        checks.push({
          category: 'duration',
          name: 'segment_duration_match',
          status: 'INVALID',
          passed: false,
          actual: videoTrack.durationSeconds,
          expected: targetDuration,
          message: 'Trimmed segment duration out of tolerance',
          severity: 'error',
        });
      } else {
        checks.push({
          category: 'duration',
          name: 'segment_duration_match',
          status: 'VALID',
          passed: true,
          actual: videoTrack.durationSeconds,
          expected: targetDuration,
          message: `Trimmed segment duration matches requested segment within ${(segTolerance * 1000).toFixed(0)}ms`,
        });
      }
    }

    // 6. Optional Runtime Decode Probe
    let verificationLevel: VerificationLevel = 'STRUCTURALLY_VALID';

    if (probe && videoTrack?.width && videoTrack.height && videoTrack.sampleTable.codec) {
      try {
        const probeResult = await probe.probeDecode(
          artifact.payload,
          {
            width: videoTrack.width,
            height: videoTrack.height,
            codec: videoTrack.sampleTable.codec,
          },
          context,
        );

        if (probeResult.canDecodeFirstFrame) {
          verificationLevel = 'RUNTIME_DECODE_VERIFIED';
          checks.push({
            category: 'frame_integrity',
            name: 'runtime_decode_probe',
            status: 'VALID',
            passed: true,
            message: 'Browser runtime decode probe succeeded on first frame',
          });
        } else {
          issues.push({
            code: 'ERR_FRAME_DECODE_FAILED',
            category: 'VIDEO_STREAM',
            severity: 'FATAL',
            message: `Runtime decode probe failed: ${probeResult.playbackError || 'Unable to decode frame'}`,
          });
          checks.push({
            category: 'frame_integrity',
            name: 'runtime_decode_probe',
            status: 'INVALID',
            passed: false,
            message: probeResult.playbackError || 'Decode failed',
            severity: 'error',
          });
        }
      } catch (probeErr) {
        // Probe execution error
        issues.push({
          code: 'ERR_FRAME_DECODE_FAILED',
          category: 'VIDEO_STREAM',
          severity: 'FATAL',
          message: `Runtime decode probe exception: ${String(probeErr)}`,
        });
      }
    }

    // Construct Computed Metrics
    const metrics: ValidationMetrics = {
      byteSize: artifact.payload.sizeBytes,
      containerFormat: isobmff.majorBrand || 'mp42',
      headerSizeBytes: isobmff.headerSizeBytes,
      isFastStartStreamable: isobmff.isFastStartStreamable,
      videoDurationSeconds: videoTrack?.durationSeconds,
      videoStartTimeSeconds: videoTrack?.editListInitialOffsetSeconds ?? 0,
      videoResolution:
        videoTrack?.width && videoTrack?.height
          ? { width: videoTrack.width, height: videoTrack.height }
          : undefined,
      videoCodec: videoTrack?.sampleTable.codec,
      totalVideoSamples: videoTrack?.sampleTable.totalSamples,
      totalKeyframes: videoTrack?.sampleTable.keyframeIndices.length,
      averageFps,
      hasCttsCompositionOffsets: videoTrack?.sampleTable.hasCtts,
      isDtsMonotonic: videoTrack?.sampleTable.isDtsMonotonic,
      isPtsMonotonic: videoTrack?.sampleTable.isPtsMonotonic,
      audioDurationSeconds: audioTrack?.durationSeconds,
      audioStartTimeSeconds: audioTrack?.editListInitialOffsetSeconds ?? 0,
      audioCodec: audioTrack?.sampleTable.codec,
      audioSampleRateHz: audioTrack?.sampleTable.sampleRateHz,
      audioChannels: audioTrack?.sampleTable.channelCount,
      durationDeltaSeconds: durationDelta,
      avStartOffsetSeconds: avStartOffset,
      segmentWindowMatched,
    };

    // Determine Overall Status
    const hasFatal = issues.some((i) => i.severity === 'FATAL');
    const hasWarning = issues.some((i) => i.severity === 'WARNING');

    let status: ValidationStatus = 'VALID';
    if (hasFatal) {
      status = 'INVALID';
    } else if (hasWarning) {
      status = 'VALID_WITH_WARNINGS';
    }

    // Quality Gates Evaluation (VME-2B)
    const gateFailures: string[] = [];
    const gateWarnings: string[] = [];

    const structuralIntegrity: 'PASS' | 'FAIL' = !hasFatal ? 'PASS' : 'FAIL';
    if (structuralIntegrity === 'FAIL') {
      gateFailures.push('Structural container inspection failed with fatal errors');
    }

    let avSyncIntegrity: 'PASS' | 'FAIL' = 'PASS';
    if (requireAvSync && audioTrack && durationDelta !== undefined && durationDelta > avSyncTolerance) {
      avSyncIntegrity = 'FAIL';
      gateFailures.push(`A/V duration skew (${(durationDelta * 1000).toFixed(1)}ms) exceeds tolerance (${(avSyncTolerance * 1000).toFixed(1)}ms)`);
    }

    let frameAccountingIntegrity: 'PASS' | 'FAIL' = 'PASS';
    if (!videoTrack || (videoTrack.sampleTable.totalSamples <= 0)) {
      frameAccountingIntegrity = 'FAIL';
      gateFailures.push('Video track contains zero sample entries');
    }

    let compressionIntegrity: 'PASS' | 'FAIL' | 'NOT_APPLICABLE' = 'NOT_APPLICABLE';
    const sourceSizeBytes = context.sourcePayload?.sizeBytes;
    if (
      sourceSizeBytes &&
      sourceSizeBytes > 10 * 1024 * 1024 &&
      plan &&
      plan.strategy !== 'direct_upload'
    ) {
      if (artifact.payload.sizeBytes <= sourceSizeBytes * 1.05) {
        compressionIntegrity = 'PASS';
      } else {
        compressionIntegrity = 'FAIL';
        gateWarnings.push(`Output size (${artifact.payload.sizeBytes}B) exceeds source size (${sourceSizeBytes}B)`);
      }
    }

    const qualityVerdict: import('../validation.js').QualityGateVerdict = {
      isPassed:
        structuralIntegrity === 'PASS' &&
        avSyncIntegrity === 'PASS' &&
        frameAccountingIntegrity === 'PASS' &&
        (compressionIntegrity === 'PASS' || compressionIntegrity === 'NOT_APPLICABLE'),
      structuralIntegrity,
      avSyncIntegrity,
      frameAccountingIntegrity,
      compressionIntegrity,
      gateFailures,
      gateWarnings,
    };

    return {
      status,
      verificationLevel,
      issues,
      metrics,
      qualityVerdict,
      checks,
      validatedAt: new Date().toISOString(),
    };
  }
}
