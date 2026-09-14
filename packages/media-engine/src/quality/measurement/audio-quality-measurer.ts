/**
 * Universal Media Engine (VME) - Audio Quality Measurer (VME-2J)
 * Evaluates audio packet accounting, sample continuity, clipping detection,
 * peak level (dBFS), RMS level (dBFS), and spectral retention.
 */

import type {
  AudioFidelityVerdict,
  AudioQualityEvidence,
} from '../contracts/quality-evidence.js';

export interface AudioTrackDescriptor {
  readonly packetCount: number;
  readonly sampleCount: number;
  readonly sampleRateHz: number;
  readonly channelCount: number;
  readonly durationSeconds: number;
}

export interface AudioPcmBuffer {
  readonly float32Samples: Float32Array;
  readonly sampleRateHz: number;
  readonly channelCount: number;
}

export class AudioQualityMeasurer {
  /**
   * Evaluates audio integrity and fidelity.
   */
  static evaluate(
    sourceDesc: AudioTrackDescriptor,
    targetDesc: AudioTrackDescriptor,
    sourcePcm?: AudioPcmBuffer | undefined,
    targetPcm?: AudioPcmBuffer | undefined,
  ): AudioQualityEvidence {
    const isSampleRatePreserved = sourceDesc.sampleRateHz === targetDesc.sampleRateHz;
    const isChannelCountPreserved = sourceDesc.channelCount === targetDesc.channelCount;
    const isPacketContinuityPreserved =
      Math.abs(sourceDesc.packetCount - targetDesc.packetCount) <= 1; // within 1 packet boundary tolerance

    // Evaluate PCM metrics if PCM data provided
    let clippingEvents = 0;
    let peakLevelDbfs = -100.0;
    let rmsLevelDbfs = -100.0;
    let spectralRetention: number | undefined = undefined;
    let silenceDiscontinuities = 0;

    if (targetPcm && targetPcm.float32Samples.length > 0) {
      const pcmAnalysis = this.analyzePcm(targetPcm.float32Samples);
      clippingEvents = pcmAnalysis.clippingCount;
      peakLevelDbfs = pcmAnalysis.peakDbfs;
      rmsLevelDbfs = pcmAnalysis.rmsDbfs;
      silenceDiscontinuities = pcmAnalysis.silenceDiscontinuities;

      if (sourcePcm && sourcePcm.float32Samples.length > 0) {
        const srcAnalysis = this.analyzePcm(sourcePcm.float32Samples);
        if (srcAnalysis.highFreqEnergy > 0) {
          spectralRetention = Number(
            Math.min(2.0, pcmAnalysis.highFreqEnergy / srcAnalysis.highFreqEnergy).toFixed(3),
          );
        }
      }
    }

    const integrityStatus =
      isSampleRatePreserved && isChannelCountPreserved && isPacketContinuityPreserved
        ? 'PASS'
        : 'FAIL';

    let fidelityVerdict: AudioFidelityVerdict = 'UNKNOWN';
    if (integrityStatus === 'PASS') {
      if (clippingEvents === 0 && (spectralRetention === undefined || spectralRetention >= 0.85)) {
        fidelityVerdict = 'HIGH_FIDELITY';
      } else if (clippingEvents <= 2 && (spectralRetention === undefined || spectralRetention >= 0.70)) {
        fidelityVerdict = 'ACCEPTABLE';
      } else {
        fidelityVerdict = 'DEGRADED';
      }
    } else {
      fidelityVerdict = 'DEGRADED';
    }

    return {
      sourcePacketCount: sourceDesc.packetCount,
      targetPacketCount: targetDesc.packetCount,
      sourceSampleCount: sourceDesc.sampleCount,
      targetSampleCount: targetDesc.sampleCount,
      sampleRateHz: targetDesc.sampleRateHz,
      channelCount: targetDesc.channelCount,
      isSampleRatePreserved,
      isChannelCountPreserved,
      isPacketContinuityPreserved,
      clippingEventsCount: clippingEvents,
      peakLevelDbfs: Number(peakLevelDbfs.toFixed(2)),
      rmsLevelDbfs: Number(rmsLevelDbfs.toFixed(2)),
      spectralEnergyRetentionRatio: spectralRetention,
      silenceDiscontinuitiesCount: silenceDiscontinuities,
      integrityStatus,
      fidelityVerdict,
    };
  }

  /**
   * Analyzes Float32 PCM sample buffer for peak, RMS, clipping and high-frequency energy.
   */
  static analyzePcm(samples: Float32Array): {
    clippingCount: number;
    peakDbfs: number;
    rmsDbfs: number;
    highFreqEnergy: number;
    silenceDiscontinuities: number;
  } {
    if (samples.length === 0) {
      return {
        clippingCount: 0,
        peakDbfs: -100.0,
        rmsDbfs: -100.0,
        highFreqEnergy: 0,
        silenceDiscontinuities: 0,
      };
    }

    let maxMagnitude = 0;
    let sumSquares = 0;
    let clippingCount = 0;
    let highFreqEnergy = 0;
    let silenceDiscontinuities = 0;
    let inSilence = false;

    // High frequency estimation using high-pass differencing filter y[n] = x[n] - x[n-1]
    let prevSample = 0;

    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i]!;
      const absSample = Math.abs(sample);

      if (absSample > maxMagnitude) {
        maxMagnitude = absSample;
      }

      // Clipping check: sample magnitude >= 0.9999 (0 dBFS)
      if (absSample >= 0.9999) {
        clippingCount++;
      }

      sumSquares += sample * sample;

      // High-pass difference filter energy
      const diff = sample - prevSample;
      highFreqEnergy += diff * diff;
      prevSample = sample;

      // Silence discontinuity detection
      const isCurrentSilent = absSample < 0.0001; // ~ -80 dBFS
      if (inSilence && !isCurrentSilent && absSample > 0.5) {
        // Sudden loud jump directly from digital silence
        silenceDiscontinuities++;
      }
      inSilence = isCurrentSilent;
    }

    const peakDbfs = maxMagnitude > 0 ? 20 * Math.log10(maxMagnitude) : -100.0;
    const rms = Math.sqrt(sumSquares / samples.length);
    const rmsDbfs = rms > 0 ? 20 * Math.log10(rms) : -100.0;

    return {
      clippingCount,
      peakDbfs: Math.max(-100.0, Math.min(0.0, peakDbfs)),
      rmsDbfs: Math.max(-100.0, Math.min(0.0, rmsDbfs)),
      highFreqEnergy,
      silenceDiscontinuities,
    };
  }
}
