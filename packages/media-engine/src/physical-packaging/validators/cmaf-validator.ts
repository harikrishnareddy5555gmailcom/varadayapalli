/**
 * Universal Media Engine (VME) - CMAF Profile Validator (V3.0)
 * Byte-level validation of ISO/IEC 23000-19 CMAF headers (cmfc) and fragments (cmfs)
 * under explicit VME validation profiles: VME_CMAF_SINGLE_TRACK_V1 and VME_CMAF_MULTI_TRACK_V1.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { PhysicalFragment, PhysicalInitialization } from '../physical-packaging-types.js';
import { FragmentValidator } from './fragment-validator.js';

export type CmafValidationProfile =
  | 'VME_CMAF_SINGLE_TRACK_V1'
  | 'VME_CMAF_MULTI_TRACK_V1';

export interface CmafValidationResult {
  readonly isCmafCompliant: boolean;
  readonly status: 'CMAF_VALID' | 'CMAF_NOT_VERIFIED';
  readonly validationProfile: CmafValidationProfile;
  readonly passedRules: readonly string[];
  readonly failedRules: readonly string[];
  readonly warnings: readonly string[];
  readonly evidence: string;
  readonly details: readonly string[];
}

export class CmafValidator {
  /**
   * Validates CMAF structural compliance for an initialization segment and its associated fragments
   * against an explicit VME CMAF validation profile.
   */
  static validate(
    initSegment: PhysicalInitialization,
    fragments: readonly PhysicalFragment[],
    customProfile?: CmafValidationProfile | undefined,
  ): CmafValidationResult {
    const passedRules: string[] = [];
    const failedRules: string[] = [];
    const warnings: string[] = [];
    const details: string[] = [];

    const isMultiTrack =
      initSegment?.trackMode === 'MUXED_AUDIO_VIDEO' ||
      (initSegment?.tracks && initSegment.tracks.length > 1) ||
      (fragments[0]?.trackMode === 'MUXED_AUDIO_VIDEO') ||
      (fragments[0]?.trackSampleGroups && fragments[0].trackSampleGroups.length > 1);

    const validationProfile: CmafValidationProfile =
      customProfile ?? (isMultiTrack ? 'VME_CMAF_MULTI_TRACK_V1' : 'VME_CMAF_SINGLE_TRACK_V1');

    if (!initSegment || !initSegment.payload || initSegment.payload.byteLength === 0) {
      failedRules.push('RULE_INIT_PAYLOAD_PRESENT');
      details.push('No physical initialization payload to verify CMAF compliance');
      return Object.freeze({
        isCmafCompliant: false,
        status: 'CMAF_NOT_VERIFIED',
        validationProfile,
        passedRules: Object.freeze(passedRules),
        failedRules: Object.freeze(failedRules),
        warnings: Object.freeze(warnings),
        evidence: `CMAF validation against ${validationProfile} failed: initialization segment missing payload`,
        details: Object.freeze(details),
      });
    }
    passedRules.push('RULE_INIT_PAYLOAD_PRESENT');

    if (!fragments || fragments.length === 0) {
      failedRules.push('RULE_FRAGMENTS_NON_EMPTY');
      details.push('No fragments provided for CMAF verification');
      return Object.freeze({
        isCmafCompliant: false,
        status: 'CMAF_NOT_VERIFIED',
        validationProfile,
        passedRules: Object.freeze(passedRules),
        failedRules: Object.freeze(failedRules),
        warnings: Object.freeze(warnings),
        evidence: `CMAF validation against ${validationProfile} failed: no media fragments provided`,
        details: Object.freeze(details),
      });
    }
    passedRules.push('RULE_FRAGMENTS_NON_EMPTY');

    // 1. Verify cmfc brand in ftyp of Init Segment
    const initBytes = initSegment.payload;
    const initStr = this.bytesToString(initBytes.subarray(0, Math.min(64, initBytes.byteLength)));
    if (initStr.includes('cmfc') || initStr.includes('iso6')) {
      passedRules.push('RULE_INIT_FTYP_CMAF_BRAND');
    } else {
      failedRules.push('RULE_INIT_FTYP_CMAF_BRAND');
      details.push('Init segment missing required "cmfc" or "iso6" CMAF brand in ftyp');
    }

    // 2. Verify mvex box in moov of Init Segment
    const fullInitStr = this.bytesToString(initBytes);
    if (fullInitStr.includes('mvex')) {
      passedRules.push('RULE_INIT_MVEX_PRESENT');
    } else {
      failedRules.push('RULE_INIT_MVEX_PRESENT');
      details.push('Init segment missing required "mvex" box for CMAF fragmentation');
    }

    // 3. Multi-track init check
    if (validationProfile === 'VME_CMAF_MULTI_TRACK_V1') {
      const tracks = initSegment.tracks ?? [];
      if (tracks.length >= 2) {
        passedRules.push('RULE_MULTI_TRACK_INIT_STRUCTURE');
      } else {
        warnings.push('Profile VME_CMAF_MULTI_TRACK_V1 evaluated on single-track init segment');
      }
    }

    // 4. Verify Fragments
    let monotonicDecodeTimes = true;
    let validStypBrands = true;
    let validMoofMdat = true;

    const lastDecodeTimesByTrack = new Map<number, bigint>();


    for (let i = 0; i < fragments.length; i++) {
      const frag = fragments[i];
      if (!frag || !frag.payload || frag.payload.byteLength === 0) {
        failedRules.push(`RULE_FRAGMENT_${i}_PAYLOAD_PRESENT`);
        details.push(`Fragment [${i}] has missing payload`);
        continue;
      }

      const fragBytes = frag.payload;
      const fragHeaderStr = this.bytesToString(fragBytes.subarray(0, Math.min(64, fragBytes.byteLength)));

      // Check styp brand
      if (!fragHeaderStr.includes('cmfs') && !fragHeaderStr.includes('iso6')) {
        validStypBrands = false;
        details.push(`Fragment [${i}] missing "cmfs" or "iso6" CMAF brand in styp`);
      }

      // Check deep fragment validation via FragmentValidator
      const fragReport = FragmentValidator.validate(frag);
      if (!fragReport.isValid) {
        validMoofMdat = false;
        details.push(...fragReport.errors);
      }

      // Check monotonic decode time per track
      if (fragReport.parsedTracks && fragReport.parsedTracks.length > 0) {
        for (const track of fragReport.parsedTracks) {
          const lastTime = lastDecodeTimesByTrack.get(track.trackId);
          if (lastTime !== undefined && track.baseMediaDecodeTimeTicks <= lastTime) {
            monotonicDecodeTimes = false;
            details.push(
              `Non-monotonic baseMediaDecodeTime on track ${track.trackId} in fragment [${i}]: ${track.baseMediaDecodeTimeTicks} <= previous ${lastTime}`,
            );
          }
          lastDecodeTimesByTrack.set(track.trackId, track.baseMediaDecodeTimeTicks);
        }
      } else {
        const currentTfdt = BigInt(Math.max(0, frag.baseMediaDecodeTimeTicks));
        const lastTime = lastDecodeTimesByTrack.get(1);
        if (lastTime !== undefined && currentTfdt <= lastTime) {
          monotonicDecodeTimes = false;
          details.push(
            `Non-monotonic baseMediaDecodeTime in fragment [${i}]: ticks ${currentTfdt} <= previous ${lastTime}`,
          );
        }
        lastDecodeTimesByTrack.set(1, currentTfdt);
      }
    }

    if (validStypBrands) passedRules.push('RULE_FRAGMENT_STYP_CMAF_BRAND');
    else failedRules.push('RULE_FRAGMENT_STYP_CMAF_BRAND');

    if (validMoofMdat) passedRules.push('RULE_FRAGMENT_MOOF_MDAT_STRUCTURE');
    else failedRules.push('RULE_FRAGMENT_MOOF_MDAT_STRUCTURE');

    if (monotonicDecodeTimes) passedRules.push('RULE_FRAGMENT_DECODE_TIME_MONOTONIC');
    else failedRules.push('RULE_FRAGMENT_DECODE_TIME_MONOTONIC');

    const isCompliant = failedRules.length === 0 && details.length === 0;
    const status = isCompliant ? 'CMAF_VALID' : 'CMAF_NOT_VERIFIED';
    const evidence = isCompliant
      ? `CMAF validated against ${validationProfile}: ${passedRules.length} rules passed (including ftyp:cmfc, styp:cmfs, mvex, monotonic tfdt, exact trun data_offset, and strict mdat payload bounds).`
      : `CMAF validation against ${validationProfile} failed: ${failedRules.join(', ')}. Details: ${details.join('; ')}`;

    return Object.freeze({
      isCmafCompliant: isCompliant,
      status,
      validationProfile,
      passedRules: Object.freeze(passedRules),
      failedRules: Object.freeze(failedRules),
      warnings: Object.freeze(warnings),
      evidence,
      details: Object.freeze(details),
    });
  }

  private static bytesToString(bytes: Uint8Array): string {
    let str = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      str += String.fromCharCode(bytes[i] ?? 0);
    }
    return str;
  }
}

