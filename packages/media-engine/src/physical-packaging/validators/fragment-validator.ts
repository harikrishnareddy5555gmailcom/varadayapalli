/**
 * Universal Media Engine (VME) - Fragment Byte Validator (V3.0)
 * Deep byte-level structural validator for multi-track ISOBMFF fMP4/CMAF media fragments (styp, moof, mdat).
 * Validates multiple trafs, exact trun data_offset alignment, non-overlapping sample ranges, and strict mdat payload bounds.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { PhysicalFragment } from '../physical-packaging-types.js';

export interface ParsedTrackFragmentInfo {
  readonly trackId: number;
  readonly baseMediaDecodeTimeTicks: bigint;
  readonly sampleCount: number;
  readonly dataOffset: number;
  readonly expectedPayloadSize: number;
  readonly sampleSizes: readonly number[];
}

export interface FragmentValidationReport {
  readonly isValid: boolean;
  readonly errors: readonly string[];
  readonly parsedSequenceNumber?: number | undefined;
  readonly parsedBaseMediaDecodeTimeTicks?: bigint | undefined;
  readonly parsedSampleCount?: number | undefined;
  readonly parsedMdatPayloadSizeBytes?: number | undefined;
  readonly parsedTracks?: readonly ParsedTrackFragmentInfo[] | undefined;
}

export class FragmentValidator {
  /**
   * Performs deep byte-level parsing and validation on a physical media fragment.
   */
  static validate(fragment: PhysicalFragment): FragmentValidationReport {
    const errors: string[] = [];

    if (!fragment) {
      return { isValid: false, errors: ['Fragment is undefined'] };
    }

    if (!fragment.payload || fragment.payload.byteLength === 0) {
      if (fragment.sourceType === 'REAL_BYTES') {
        errors.push(`Fragment "${fragment.segmentId}" marked as REAL_BYTES has empty payload`);
      }
      return { isValid: errors.length === 0, errors };
    }

    const bytes = fragment.payload;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0;

    let hasMoof = false;
    let hasMdat = false;

    let moofSize = 0;
    let mdatSize = 0;

    let parsedSequenceNumber: number | undefined;
    const parsedTracks: ParsedTrackFragmentInfo[] = [];

    // Scan top-level boxes in the fragment payload
    while (offset + 8 <= bytes.byteLength) {
      const boxSize = view.getUint32(offset);
      const boxType = String.fromCharCode(
        bytes[offset + 4] ?? 0,
        bytes[offset + 5] ?? 0,
        bytes[offset + 6] ?? 0,
        bytes[offset + 7] ?? 0,
      );

      if (boxSize < 8 || offset + boxSize > bytes.byteLength) {
        errors.push(
          `Malformed box "${boxType}" at byte offset ${offset}: boxSize ${boxSize} exceeds payload length ${bytes.byteLength}`,
        );
        break;
      }

      if (boxType === 'moof') {
        hasMoof = true;
        moofSize = boxSize;

        // Parse moof interior boxes
        this.parseMoofInterior(
          bytes.subarray(offset + 8, offset + boxSize),
          (seq, tracks, moofErrors) => {
            parsedSequenceNumber = seq;
            parsedTracks.push(...tracks);
            errors.push(...moofErrors);
          },
        );
      } else if (boxType === 'mdat') {
        hasMdat = true;
        mdatSize = boxSize;
      }

      offset += boxSize;
    }


    if (!hasMoof) {
      errors.push(`Fragment "${fragment.segmentId}" is missing required moof box`);
    }

    if (!hasMdat) {
      errors.push(`Fragment "${fragment.segmentId}" is missing required mdat box`);
    }

    const actualMdatPayloadSize = hasMdat ? mdatSize - 8 : 0;
    let totalExpectedMdatSize = 0;
    let totalParsedSampleCount = 0;

    const seenTrackIds = new Set<number>();

    for (let tIdx = 0; tIdx < parsedTracks.length; tIdx++) {
      const t = parsedTracks[tIdx]!;
      totalExpectedMdatSize += t.expectedPayloadSize;
      totalParsedSampleCount += t.sampleCount;

      // Track ID validation
      if (t.trackId <= 0) {
        errors.push(`Invalid trackId ${t.trackId} in fragment traf`);
      }
      if (seenTrackIds.has(t.trackId)) {
        errors.push(`Duplicate trackId ${t.trackId} defined in fragment moof`);
      }
      seenTrackIds.add(t.trackId);

      // Data offset validation: trun.data_offset is relative to start of moof
      // moof starts at moofOffset. mdat payload starts at moofOffset + moofSize + 8
      if (hasMoof && hasMdat) {
        const expectedMinDataOffset = moofSize + 8; // start of mdat payload
        const expectedMaxDataOffset = moofSize + 8 + actualMdatPayloadSize;

        if (t.dataOffset < expectedMinDataOffset || t.dataOffset > expectedMaxDataOffset) {
          errors.push(
            `Invalid trun data_offset ${t.dataOffset} for track ${t.trackId}: outside valid mdat range [${expectedMinDataOffset}, ${expectedMaxDataOffset}]`,
          );
        }
      }
    }

    // Verify trun sample sum matches actual mdat payload size
    if (hasMoof && hasMdat) {
      if (totalExpectedMdatSize !== actualMdatPayloadSize) {
        errors.push(
          `Payload size mismatch in fragment "${fragment.segmentId}": truns specify total ${totalExpectedMdatSize} bytes, but mdat contains ${actualMdatPayloadSize} bytes`,
        );
      }
    }

    // Verify non-overlapping sample ranges between tracks
    if (parsedTracks.length > 1 && hasMoof && hasMdat) {
      for (let i = 0; i < parsedTracks.length - 1; i++) {
        const curr = parsedTracks[i]!;
        const next = parsedTracks[i + 1]!;
        const currEnd = curr.dataOffset + curr.expectedPayloadSize;
        if (currEnd > next.dataOffset) {
          errors.push(
            `Overlapping track sample ranges in fragment: track ${curr.trackId} ends at ${currEnd}, but track ${next.trackId} begins at ${next.dataOffset}`,
          );
        }
      }
    }

    // Verify sequence number
    if (parsedSequenceNumber !== undefined && parsedSequenceNumber !== fragment.sequenceNumber + 1) {
      errors.push(
        `Sequence number mismatch: mfhd has ${parsedSequenceNumber}, expected ${fragment.sequenceNumber + 1}`,
      );
    }

    const firstTrack = parsedTracks[0];

    return Object.freeze({
      isValid: errors.length === 0,
      errors: Object.freeze(errors),
      parsedSequenceNumber,
      parsedBaseMediaDecodeTimeTicks: firstTrack?.baseMediaDecodeTimeTicks,
      parsedSampleCount: totalParsedSampleCount,
      parsedMdatPayloadSizeBytes: actualMdatPayloadSize,
      parsedTracks: Object.freeze(parsedTracks),
    });
  }

  private static parseMoofInterior(
    moofData: Uint8Array,
    onParsed: (seq: number, tracks: ParsedTrackFragmentInfo[], errors: string[]) => void,
  ): void {
    const view = new DataView(moofData.buffer, moofData.byteOffset, moofData.byteLength);
    let offset = 0;

    let seq = 0;
    const tracks: ParsedTrackFragmentInfo[] = [];
    const errors: string[] = [];

    while (offset + 8 <= moofData.byteLength) {
      const size = view.getUint32(offset);
      const type = String.fromCharCode(
        moofData[offset + 4] ?? 0,
        moofData[offset + 5] ?? 0,
        moofData[offset + 6] ?? 0,
        moofData[offset + 7] ?? 0,
      );

      if (size < 8 || offset + size > moofData.byteLength) {
        errors.push(`Malformed moof child box "${type}" at offset ${offset}`);
        break;
      }

      if (type === 'mfhd') {
        seq = view.getUint32(offset + 12);
      } else if (type === 'traf') {
        // Scan inside traf
        let trafOffset = offset + 8;
        const trafEnd = offset + size;

        let trackId = 0;
        let tfdt: bigint = 0n;
        let sampleCount = 0;
        let dataOffset = 0;
        let expectedPayloadSize = 0;
        const sampleSizes: number[] = [];

        while (trafOffset + 8 <= trafEnd) {
          const childSize = view.getUint32(trafOffset);
          const childType = String.fromCharCode(
            moofData[trafOffset + 4] ?? 0,
            moofData[trafOffset + 5] ?? 0,
            moofData[trafOffset + 6] ?? 0,
            moofData[trafOffset + 7] ?? 0,
          );

          if (childSize < 8 || trafOffset + childSize > trafEnd) {
            errors.push(`Malformed traf child box "${childType}" in traf`);
            break;
          }

          if (childType === 'tfhd') {
            trackId = view.getUint32(trafOffset + 12);
          } else if (childType === 'tfdt') {
            const version = moofData[trafOffset + 8] ?? 0;
            if (version === 1) {
              tfdt = view.getBigUint64(trafOffset + 12);
            } else {
              tfdt = BigInt(view.getUint32(trafOffset + 12));
            }
          } else if (childType === 'trun') {
            const trunFlags = (moofData[trafOffset + 9]! << 16) | (moofData[trafOffset + 10]! << 8) | moofData[trafOffset + 11]!;
            sampleCount = view.getUint32(trafOffset + 12);

            let trunFieldOffset = trafOffset + 16;
            const hasDataOffset = (trunFlags & 0x000001) !== 0;
            const hasFirstSampleFlags = (trunFlags & 0x000004) !== 0;
            const hasDuration = (trunFlags & 0x000100) !== 0;
            const hasSize = (trunFlags & 0x000200) !== 0;
            const hasFlags = (trunFlags & 0x000400) !== 0;
            const hasCto = (trunFlags & 0x000800) !== 0;

            if (hasDataOffset) {
              dataOffset = view.getInt32(trunFieldOffset);
              trunFieldOffset += 4;
            }
            if (hasFirstSampleFlags) {
              trunFieldOffset += 4;
            }

            let entrySize = 0;
            if (hasDuration) entrySize += 4;
            if (hasSize) entrySize += 4;
            if (hasFlags) entrySize += 4;
            if (hasCto) entrySize += 4;

            let entryOffset = trunFieldOffset;
            for (let i = 0; i < sampleCount; i++) {
              if (entryOffset + entrySize <= trafOffset + childSize) {
                let sampleFieldOffset = entryOffset;
                if (hasDuration) sampleFieldOffset += 4;
                const sampleSize = hasSize ? view.getUint32(sampleFieldOffset) : 0;
                sampleSizes.push(sampleSize);
                expectedPayloadSize += sampleSize;
                entryOffset += entrySize;
              }
            }
          }

          trafOffset += childSize;
        }

        tracks.push({
          trackId,
          baseMediaDecodeTimeTicks: tfdt,
          sampleCount,
          dataOffset,
          expectedPayloadSize,
          sampleSizes: Object.freeze(sampleSizes),
        });
      }

      offset += size;
    }

    onParsed(seq, tracks, errors);
  }
}

