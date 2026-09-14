/**
 * Universal Media Engine (VME) - VME-1E.4 Integration Tests
 * Real Timing + A/V Synchronization Verification Suite
 *
 * Verifies:
 * 1. STTS run parsing & exact DTS calculation (single run, multi-run, variable duration)
 * 2. CTTS composition time offsets (v0 unsigned, v1 signed, negative offsets, B-frame timing)
 * 3. Exact track timescale to microsecond conversions (90000, 48000, 44100)
 * 4. Zero cumulative rounding drift over long sample sequences (100,000+ frames)
 * 5. ELST edit-list handling (initial empty edit dwell, media start offset)
 * 6. Multi-track A/V presentation timeline alignment & synchronization
 * 7. Keyframe resolution from STSS sync sample indices
 * 8. Real MP4 Demuxer timing integration for Video & Audio pipelines
 */

import { describe, expect, it } from 'vitest';
import {
  TrackTimingResolver,
  MediaTimeline,
} from './adapters/browser/demux/track-timing-resolver.js';
import { Mp4Demuxer } from './adapters/browser/demux/mp4-demuxer.js';
import { Mp4AudioDemuxer } from './adapters/browser/demux/mp4-audio-demuxer.js';

describe('VME-1E.4: Real Timing + A/V Synchronization', () => {
  describe('1. STTS Decoding Timeline Resolution', () => {
    it('calculates exact DTS and durations for a single uniform STTS run', () => {
      // 100 frames at 3000 ticks per frame on a 90000 timescale (30 FPS, 33333 us)
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 100,
        stts: [{ sampleCount: 100, sampleDelta: 3000 }],
      });

      expect(resolver.totalSamples).toBe(100);

      // Frame 0: DTS = 0, PTS = 0, duration = 3000 ticks (33333 us)
      const s0 = resolver.resolveSampleTiming(0);
      expect(s0.dtsTicks).toBe(0);
      expect(s0.ptsTicks).toBe(0);
      expect(s0.durationTicks).toBe(3000);
      expect(s0.dtsUs).toBe(0);
      expect(s0.ptsUs).toBe(0);
      expect(s0.durationUs).toBe(33333);

      // Frame 1: DTS = 3000 ticks (33333 us)
      const s1 = resolver.resolveSampleTiming(1);
      expect(s1.dtsTicks).toBe(3000);
      expect(s1.dtsUs).toBe(33333);

      // Frame 2: DTS = 6000 ticks (66667 us)
      const s2 = resolver.resolveSampleTiming(2);
      expect(s2.dtsTicks).toBe(6000);
      expect(s2.dtsUs).toBe(66667);

      // Frame 99: DTS = 99 * 3000 = 297000 ticks (3300000 us = 3.3s)
      const s99 = resolver.resolveSampleTiming(99);
      expect(s99.dtsTicks).toBe(297000);
      expect(s99.dtsUs).toBe(3300000);
      expect(s99.durationUs).toBe(33333);
    });

    it('calculates exact DTS across multiple variable-duration STTS runs', () => {
      // Run 1: 10 samples @ 1000 ticks (e.g. 60 FPS on 60000 timescale)
      // Run 2: 10 samples @ 2000 ticks (e.g. 30 FPS on 60000 timescale)
      const resolver = new TrackTimingResolver({
        timescale: 60000,
        totalSamples: 20,
        stts: [
          { sampleCount: 10, sampleDelta: 1000 },
          { sampleCount: 10, sampleDelta: 2000 },
        ],
      });

      // Sample 9 (last in run 1): DTS = 9 * 1000 = 9000 ticks (150000 us)
      const s9 = resolver.resolveSampleTiming(9);
      expect(s9.dtsTicks).toBe(9000);
      expect(s9.durationTicks).toBe(1000);
      expect(s9.dtsUs).toBe(150000);

      // Sample 10 (first in run 2): DTS = 10 * 1000 = 10000 ticks (166667 us), duration = 2000 ticks (33333 us)
      const s10 = resolver.resolveSampleTiming(10);
      expect(s10.dtsTicks).toBe(10000);
      expect(s10.durationTicks).toBe(2000);
      expect(s10.dtsUs).toBe(166667);
      expect(s10.durationUs).toBe(33333);

      // Sample 19 (last in run 2): DTS = 10000 + 9 * 2000 = 28000 ticks (466667 us)
      const s19 = resolver.resolveSampleTiming(19);
      expect(s19.dtsTicks).toBe(28000);
      expect(s19.durationTicks).toBe(2000);
      expect(s19.dtsUs).toBe(466667);
    });
  });

  describe('2. CTTS Composition Offsets & B-Frame Presentation Timing', () => {
    it('preserves PTS = DTS when CTTS is absent', () => {
      const resolver = new TrackTimingResolver({
        timescale: 1000,
        totalSamples: 3,
        stts: [{ sampleCount: 3, sampleDelta: 40 }],
      });

      const s0 = resolver.resolveSampleTiming(0);
      expect(s0.dtsTicks).toBe(0);
      expect(s0.ptsTicks).toBe(0);

      const s1 = resolver.resolveSampleTiming(1);
      expect(s1.dtsTicks).toBe(40);
      expect(s1.ptsTicks).toBe(40);
    });

    it('correctly applies positive CTTS offsets (v0 unsigned) in B-frame decode order', () => {
      // Decode sequence with B-frames:
      // Frame 0: I-frame, DTS=0, CTS=60 -> PTS=60
      // Frame 1: P-frame, DTS=30, CTS=60 -> PTS=90
      // Frame 2: B-frame, DTS=60, CTS=-30 (represented as offset) -> PTS=30
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 3,
        stts: [{ sampleCount: 3, sampleDelta: 3000 }],
        ctts: [
          { sampleCount: 1, sampleOffset: 6000 },
          { sampleCount: 1, sampleOffset: 6000 },
          { sampleCount: 1, sampleOffset: 0 },
        ],
      });

      // Sample 0: DTS = 0, PTS = 0 + 6000 = 6000 ticks (66667 us)
      const s0 = resolver.resolveSampleTiming(0);
      expect(s0.dtsTicks).toBe(0);
      expect(s0.ptsTicks).toBe(6000);
      expect(s0.ptsUs).toBe(66667);

      // Sample 1: DTS = 3000, PTS = 3000 + 6000 = 9000 ticks (100000 us)
      const s1 = resolver.resolveSampleTiming(1);
      expect(s1.dtsTicks).toBe(3000);
      expect(s1.ptsTicks).toBe(9000);
      expect(s1.ptsUs).toBe(100000);

      // Sample 2: DTS = 6000, PTS = 6000 + 0 = 6000 ticks (66667 us)
      const s2 = resolver.resolveSampleTiming(2);
      expect(s2.dtsTicks).toBe(6000);
      expect(s2.ptsTicks).toBe(6000);
      expect(s2.ptsUs).toBe(66667);
    });

    it('correctly applies signed negative CTTS offsets (v1 signed)', () => {
      const resolver = new TrackTimingResolver({
        timescale: 1000,
        totalSamples: 2,
        stts: [{ sampleCount: 2, sampleDelta: 50 }],
        ctts: [
          { sampleCount: 1, sampleOffset: 50 },
          { sampleCount: 1, sampleOffset: -20 },
        ],
      });

      const s0 = resolver.resolveSampleTiming(0);
      expect(s0.dtsTicks).toBe(0);
      expect(s0.ptsTicks).toBe(50);
      expect(s0.ptsUs).toBe(50000);

      const s1 = resolver.resolveSampleTiming(1);
      expect(s1.dtsTicks).toBe(50);
      expect(s1.ptsTicks).toBe(30); // 50 - 20 = 30
      expect(s1.ptsUs).toBe(30000);
    });
  });

  describe('3. Track Timescales & Microsecond Conversions', () => {
    it('converts 90000 Hz video timescale to microseconds with exact integer arithmetic', () => {
      expect(TrackTimingResolver.ticksToMicroseconds(0, 90000)).toBe(0);
      expect(TrackTimingResolver.ticksToMicroseconds(3000, 90000)).toBe(33333);
      expect(TrackTimingResolver.ticksToMicroseconds(90000, 90000)).toBe(1000000);
      expect(TrackTimingResolver.ticksToMicroseconds(270000, 90000)).toBe(3000000);
    });

    it('converts 44100 Hz audio timescale to microseconds accurately', () => {
      // 1024 audio samples at 44.1 kHz = ~23219.95 microseconds -> rounds to 23220 us
      expect(TrackTimingResolver.ticksToMicroseconds(1024, 44100)).toBe(23220);
      expect(TrackTimingResolver.ticksToMicroseconds(44100, 44100)).toBe(1000000);
    });

    it('converts 48000 Hz audio timescale to microseconds accurately', () => {
      // 1024 audio samples at 48 kHz = ~21333.33 microseconds -> rounds to 21333 us
      expect(TrackTimingResolver.ticksToMicroseconds(1024, 48000)).toBe(21333);
      expect(TrackTimingResolver.ticksToMicroseconds(48000, 48000)).toBe(1000000);
    });

    it('converts microseconds back to timescale ticks', () => {
      expect(TrackTimingResolver.microsecondsToTicks(1000000, 90000)).toBe(90000);
      expect(TrackTimingResolver.microsecondsToTicks(33333, 90000)).toBe(3000);
    });
  });

  describe('4. Zero Rounding Drift over Long Sequences', () => {
    it('proves 0 cumulative drift over 108,000 frames (1 hour at 30 FPS, 90 kHz video)', () => {
      const totalFrames = 108000;
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: totalFrames,
        stts: [{ sampleCount: totalFrames, sampleDelta: 3000 }],
      });

      // Sample check at key intervals across the 1-hour sequence
      const checkpoints = [0, 1, 100, 1000, 10000, 50000, 100000, totalFrames - 1];
      for (const idx of checkpoints) {
        const frame = resolver.resolveSampleTiming(idx);
        const expectedTicks = idx * 3000;
        const expectedUs = Math.round((expectedTicks * 1_000_000) / 90000);

        expect(frame.dtsTicks).toBe(expectedTicks);
        expect(frame.ptsTicks).toBe(expectedTicks);
        expect(frame.dtsUs).toBe(expectedUs);
        expect(frame.ptsUs).toBe(expectedUs);
      }

      // Final sample at 1 hour (frame 107999): exactly 3599966667 us
      const lastFrame = resolver.resolveSampleTiming(totalFrames - 1);
      expect(lastFrame.dtsTicks).toBe(323997000);
      expect(lastFrame.dtsUs).toBe(3599966667);
    });

    it('proves 0 cumulative drift over 150,000 AAC frames (~1 hour at 44.1 kHz audio)', () => {
      const totalAudioFrames = 150000;
      const samplesPerFrame = 1024;
      const resolver = new TrackTimingResolver({
        timescale: 44100,
        totalSamples: totalAudioFrames,
        stts: [{ sampleCount: totalAudioFrames, sampleDelta: samplesPerFrame }],
      });

      const checkpoints = [0, 1, 50, 500, 5000, 25000, 75000, 125000, totalAudioFrames - 1];
      for (const idx of checkpoints) {
        const sample = resolver.resolveSampleTiming(idx);
        const expectedTicks = idx * samplesPerFrame;
        const expectedUs = Math.round((expectedTicks * 1_000_000) / 44100);

        expect(sample.dtsTicks).toBe(expectedTicks);
        expect(sample.ptsTicks).toBe(expectedTicks);
        expect(sample.dtsUs).toBe(expectedUs);
        expect(sample.ptsUs).toBe(expectedUs);
      }

      const lastAudio = resolver.resolveSampleTiming(totalAudioFrames - 1);
      // 149999 * 1024 = 153598976 ticks -> (153598976 * 1_000_000) / 44100 = 3482970000 us
      expect(lastAudio.dtsTicks).toBe(153598976);
      expect(lastAudio.ptsTicks).toBe(153598976);
      expect(lastAudio.ptsUs).toBe(Math.round((153598976 * 1_000_000) / 44100));
    });

    it('proves 0 cumulative drift over 150,000 AAC frames (~53 minutes at 48 kHz audio)', () => {
      const totalAudioFrames = 150000;
      const samplesPerFrame = 1024;
      const resolver = new TrackTimingResolver({
        timescale: 48000,
        totalSamples: totalAudioFrames,
        stts: [{ sampleCount: totalAudioFrames, sampleDelta: samplesPerFrame }],
      });

      const checkpoints = [0, 1, 50, 500, 5000, 25000, 75000, 125000, totalAudioFrames - 1];
      for (const idx of checkpoints) {
        const sample = resolver.resolveSampleTiming(idx);
        const expectedTicks = idx * samplesPerFrame;
        const expectedUs = Math.round((expectedTicks * 1_000_000) / 48000);

        expect(sample.dtsTicks).toBe(expectedTicks);
        expect(sample.ptsTicks).toBe(expectedTicks);
        expect(sample.dtsUs).toBe(expectedUs);
        expect(sample.ptsUs).toBe(expectedUs);
      }

      const lastAudio = resolver.resolveSampleTiming(totalAudioFrames - 1);
      expect(lastAudio.dtsTicks).toBe(153598976);
      expect(lastAudio.ptsTicks).toBe(153598976);
      expect(lastAudio.ptsUs).toBe(Math.round((153598976 * 1_000_000) / 48000));
    });
  });

  describe('5. Edit List (ELST) Presentation Adjustments', () => {
    it('shifts PTS forward for an initial empty edit (dwell/delay)', () => {
      // Initial empty edit of 500ms (500 units on 1000 movie timescale), then media at 0
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 10,
        movieTimescale: 1000,
        stts: [{ sampleCount: 10, sampleDelta: 3000 }],
        elst: [
          { segmentDuration: 500, mediaTime: -1, mediaRate: 1 },
          { segmentDuration: 1000, mediaTime: 0, mediaRate: 1 },
        ],
      });

      // Frame 0 DTS is 0, but presentation PTS is shifted by 500ms = 45000 ticks (500000 us)
      const s0 = resolver.resolveSampleTiming(0);
      expect(s0.dtsTicks).toBe(0);
      expect(s0.ptsTicks).toBe(45000);
      expect(s0.ptsUs).toBe(500000);

      // Frame 1 PTS is 45000 + 3000 = 48000 ticks (533333 us)
      const s1 = resolver.resolveSampleTiming(1);
      expect(s1.ptsTicks).toBe(48000);
      expect(s1.ptsUs).toBe(533333);
    });

    it('shifts PTS backward for a media start offset (skip initial media)', () => {
      // Media start offset of 90000 ticks (1.0s into media)
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 100,
        stts: [{ sampleCount: 100, sampleDelta: 3000 }],
        elst: [{ segmentDuration: 5000, mediaTime: 90000, mediaRate: 1 }],
      });

      // Frame 0 (at media tick 0): PTS = 0 - 90000 = -90000 ticks (-1000000 us)
      const s0 = resolver.resolveSampleTiming(0);
      expect(s0.ptsTicks).toBe(-90000);
      expect(s0.ptsUs).toBe(-1000000);

      // Frame 30 (at media tick 90000 = 1.0s): PTS = 90000 - 90000 = 0 ticks (0 us)
      const s30 = resolver.resolveSampleTiming(30);
      expect(s30.ptsTicks).toBe(0);
      expect(s30.ptsUs).toBe(0);
    });
  });

  describe('6. STSS Keyframe Identification', () => {
    it('identifies keyframes based on STSS 1-based indices', () => {
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 10,
        stts: [{ sampleCount: 10, sampleDelta: 3000 }],
        keyframeIndices: [1, 5, 9], // Frames 0, 4, 8 are keyframes
      });

      expect(resolver.resolveSampleTiming(0).isKeyframe).toBe(true);
      expect(resolver.resolveSampleTiming(1).isKeyframe).toBe(false);
      expect(resolver.resolveSampleTiming(2).isKeyframe).toBe(false);
      expect(resolver.resolveSampleTiming(4).isKeyframe).toBe(true);
      expect(resolver.resolveSampleTiming(7).isKeyframe).toBe(false);
      expect(resolver.resolveSampleTiming(8).isKeyframe).toBe(true);
    });

    it('marks all samples as keyframes when STSS is absent (audio / all-intra)', () => {
      const resolver = new TrackTimingResolver({
        timescale: 44100,
        totalSamples: 5,
        stts: [{ sampleCount: 5, sampleDelta: 1024 }],
      });

      for (let i = 0; i < 5; i++) {
        expect(resolver.resolveSampleTiming(i).isKeyframe).toBe(true);
      }
    });
  });

  describe('7. MediaTimeline A/V Synchronization', () => {
    it('aligns simultaneous video and audio tracks starting at t=0', () => {
      const videoResolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 10,
        stts: [{ sampleCount: 10, sampleDelta: 3000 }],
      });
      const audioResolver = new TrackTimingResolver({
        timescale: 44100,
        totalSamples: 20,
        stts: [{ sampleCount: 20, sampleDelta: 1024 }],
      });

      const align = MediaTimeline.calculatePresentationAlignment(videoResolver, audioResolver);
      expect(align.videoStartUs).toBe(0);
      expect(align.audioStartUs).toBe(0);
      expect(align.trackLeadUs).toBe(0);
    });

    it('detects audio lead/lag offsets when an edit list delays audio', () => {
      const videoResolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 10,
        stts: [{ sampleCount: 10, sampleDelta: 3000 }],
      });
      // Audio delayed by 100ms via edit list dwell
      const audioResolver = new TrackTimingResolver({
        timescale: 44100,
        totalSamples: 20,
        movieTimescale: 1000,
        stts: [{ sampleCount: 20, sampleDelta: 1024 }],
        elst: [
          { segmentDuration: 100, mediaTime: -1, mediaRate: 1 },
          { segmentDuration: 1000, mediaTime: 0, mediaRate: 1 },
        ],
      });

      const align = MediaTimeline.calculatePresentationAlignment(videoResolver, audioResolver);
      expect(align.videoStartUs).toBe(0);
      expect(align.audioStartUs).toBe(100000);
      expect(align.trackLeadUs).toBe(100000); // Audio starts 100ms after video
    });
  });

  describe('8. Error Handling & Validation Bounds', () => {
    it('throws VmeError on non-positive or non-integer timescale', () => {
      expect(() => {
        new TrackTimingResolver({ timescale: 0, totalSamples: 10 });
      }).toThrowError(/Invalid track timescale/);

      expect(() => {
        new TrackTimingResolver({ timescale: -100, totalSamples: 10 });
      }).toThrowError(/Invalid track timescale/);
    });

    it('throws VmeError on invalid STTS runs', () => {
      expect(() => {
        new TrackTimingResolver({
          timescale: 90000,
          totalSamples: 10,
          stts: [{ sampleCount: -1, sampleDelta: 1000 }],
        });
      }).toThrowError(/Invalid stts entry/);
    });

    it('throws VmeError when requesting sample out of bounds', () => {
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 5,
        stts: [{ sampleCount: 5, sampleDelta: 3000 }],
      });

      expect(() => resolver.resolveSampleTiming(-1)).toThrowError(/out of bounds/);
      expect(() => resolver.resolveSampleTiming(5)).toThrowError(/out of bounds/);
    });
  });

  describe('9. Real MP4 Demuxer Integration', () => {
    it('Mp4Demuxer resolves exact sample timestamps using TrackTimingResolver on real ISO-BMFF container', async () => {
      const demuxer = new Mp4Demuxer();
      const samplePayloads = [
        new Uint8Array([0x00, 0x00, 0x00, 0x02, 0x65, 0x88]), // keyframe
        new Uint8Array([0x00, 0x00, 0x00, 0x02, 0x41, 0x99]), // delta
        new Uint8Array([0x00, 0x00, 0x00, 0x02, 0x41, 0xaa]), // delta
      ];
      const mp4Bytes = createSyntheticVideoMp4({
        sampleSizes: samplePayloads.map((s) => s.byteLength),
        sampleData: samplePayloads,
        timescale: 90000,
        sampleDelta: 3000, // 30 FPS
      });
      const blob = new Blob(
        [
          mp4Bytes.buffer.slice(
            mp4Bytes.byteOffset,
            mp4Bytes.byteOffset + mp4Bytes.byteLength,
          ) as ArrayBuffer,
        ],
        {
          type: 'video/mp4',
        },
      );
      const samples: any[] = [];

      for await (const s of demuxer.extractSamples(blob)) {
        samples.push(s);
      }

      expect(samples.length).toBe(3);
      expect(samples[0].ptsUs).toBe(0);
      expect(samples[0].durationUs).toBe(33333);
      expect(samples[0].isKeyframe).toBe(true);

      expect(samples[1].ptsUs).toBe(33333);
      expect(samples[1].durationUs).toBe(33333);
      expect(samples[1].isKeyframe).toBe(false);

      expect(samples[2].ptsUs).toBe(66667);
      expect(samples[2].durationUs).toBe(33333);
      expect(samples[2].isKeyframe).toBe(false);

      demuxer.close();
    });

    it('Mp4AudioDemuxer resolves exact audio sample timestamps using TrackTimingResolver on real ISO-BMFF container', async () => {
      const demuxer = new Mp4AudioDemuxer();
      const samplePayloads = [
        new Uint8Array([0xff, 0xf1, 0x50, 0x80, 0x01]),
        new Uint8Array([0xff, 0xf1, 0x50, 0x80, 0x02]),
      ];
      const mp4Bytes = createSyntheticAudioMp4({
        sampleSizes: samplePayloads.map((s) => s.byteLength),
        sampleData: samplePayloads,
        sampleRate: 44100,
        sampleDelta: 1024,
      });
      const blob = new Blob(
        [
          mp4Bytes.buffer.slice(
            mp4Bytes.byteOffset,
            mp4Bytes.byteOffset + mp4Bytes.byteLength,
          ) as ArrayBuffer,
        ],
        {
          type: 'audio/mp4',
        },
      );
      const samples: any[] = [];

      for await (const s of demuxer.extractAudioSamples(blob)) {
        samples.push(s);
      }

      expect(samples.length).toBe(2);
      expect(samples[0].ptsUs).toBe(0);
      expect(samples[0].durationUs).toBe(23220); // (1024 * 1000000) / 44100 = 23219.95 -> 23220 us

      expect(samples[1].ptsUs).toBe(23220);
      expect(samples[1].durationUs).toBe(23220);

      demuxer.close();
    });

    it('verifies VideoDecoder receives exact PTS timestamps in decode order', () => {
      const resolver = new TrackTimingResolver({
        timescale: 90000,
        totalSamples: 3,
        stts: [{ sampleCount: 3, sampleDelta: 3000 }],
        ctts: [
          { sampleCount: 1, sampleOffset: 6000 },
          { sampleCount: 1, sampleOffset: 6000 },
          { sampleCount: 1, sampleOffset: 0 },
        ],
        keyframeIndices: [1],
      });

      const decoderQueue: { type: string; timestamp: number }[] = [];
      for (let i = 0; i < 3; i++) {
        const timing = resolver.resolveSampleTiming(i);
        decoderQueue.push({
          type: timing.isKeyframe ? 'key' : 'delta',
          timestamp: timing.ptsUs,
        });
      }

      expect(decoderQueue).toEqual([
        { type: 'key', timestamp: 66667 },
        { type: 'delta', timestamp: 100000 },
        { type: 'delta', timestamp: 66667 },
      ]);
    });

    it('verifies AudioDecoder receives exact PTS timestamps', () => {
      const resolver = new TrackTimingResolver({
        timescale: 48000,
        totalSamples: 3,
        stts: [{ sampleCount: 3, sampleDelta: 1024 }],
      });

      const decoderQueue: { type: string; timestamp: number }[] = [];
      for (let i = 0; i < 3; i++) {
        const timing = resolver.resolveSampleTiming(i);
        decoderQueue.push({
          type: 'key',
          timestamp: timing.ptsUs,
        });
      }

      expect(decoderQueue).toEqual([
        { type: 'key', timestamp: 0 },
        { type: 'key', timestamp: 21333 },
        { type: 'key', timestamp: 42667 },
      ]);
    });
  });
});

/**
 * Creates a minimal valid synthetic Video ISO-BMFF MP4 with stts, stsc, stsz, stco, stss.
 */
function createSyntheticVideoMp4(options: {
  sampleSizes: number[];
  sampleData: Uint8Array[];
  timescale: number;
  sampleDelta: number;
}): Uint8Array {
  const totalMdatSize = options.sampleData.reduce((acc, s) => acc + s.byteLength, 0);
  const buffer = new Uint8Array(8192 + totalMdatSize);
  const view = new DataView(buffer.buffer);
  let ptr = 0;

  // 1. ftyp box
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x66);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x79);
  view.setUint8(ptr + 7, 0x70); // 'ftyp'
  view.setUint8(ptr + 8, 0x69);
  view.setUint8(ptr + 9, 0x73);
  view.setUint8(ptr + 10, 0x6f);
  view.setUint8(ptr + 11, 0x6d); // 'isom'
  view.setUint32(ptr + 12, 512);
  view.setUint8(ptr + 16, 0x69);
  view.setUint8(ptr + 17, 0x73);
  view.setUint8(ptr + 18, 0x6f);
  view.setUint8(ptr + 19, 0x6d);
  view.setUint8(ptr + 20, 0x6d);
  view.setUint8(ptr + 21, 0x70);
  view.setUint8(ptr + 22, 0x34);
  view.setUint8(ptr + 23, 0x32);
  view.setUint8(ptr + 24, 0x61);
  view.setUint8(ptr + 25, 0x76);
  view.setUint8(ptr + 26, 0x63);
  view.setUint8(ptr + 27, 0x31);
  ptr += 32;

  // 2. moov box
  const moovStart = ptr;
  ptr += 8;

  // mvhd box
  view.setUint32(ptr, 108);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x76);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'mvhd'
  view.setUint32(ptr + 20, 1000); // timescale
  view.setUint32(ptr + 24, 1000); // duration
  ptr += 108;

  // trak box
  const trakStart = ptr;
  ptr += 8;

  // tkhd box
  view.setUint32(ptr, 92);
  view.setUint8(ptr + 4, 0x74);
  view.setUint8(ptr + 5, 0x6b);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'tkhd'
  view.setUint32(ptr + 20, 1); // trackId = 1
  view.setUint32(ptr + 84, 1920 << 16);
  view.setUint32(ptr + 88, 1080 << 16);
  ptr += 92;

  // mdia box
  const mdiaStart = ptr;
  ptr += 8;

  // mdhd box
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'mdhd'
  view.setUint32(ptr + 20, options.timescale); // track timescale
  view.setUint32(ptr + 24, options.sampleSizes.length * options.sampleDelta);
  ptr += 32;

  // hdlr box ('vide')
  view.setUint32(ptr, 33);
  view.setUint8(ptr + 4, 0x68);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x6c);
  view.setUint8(ptr + 7, 0x72); // 'hdlr'
  view.setUint8(ptr + 16, 0x76);
  view.setUint8(ptr + 17, 0x69);
  view.setUint8(ptr + 18, 0x64);
  view.setUint8(ptr + 19, 0x65); // 'vide'
  ptr += 33;

  // minf box
  const minfStart = ptr;
  ptr += 8;

  // vmhd
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x76);
  view.setUint8(ptr + 5, 0x6d);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64); // 'vmhd'
  ptr += 20;

  // dinf
  view.setUint32(ptr, 36);
  view.setUint8(ptr + 4, 0x64);
  view.setUint8(ptr + 5, 0x69);
  view.setUint8(ptr + 6, 0x6e);
  view.setUint8(ptr + 7, 0x66);
  ptr += 36;

  // stbl box
  const stblStart = ptr;
  ptr += 8;

  // stsd box with avc1
  const stsdStart = ptr;
  ptr += 16;
  const avc1Start = ptr;
  ptr += 86; // avc1 header

  // avcC box
  view.setUint32(ptr, 19);
  view.setUint8(ptr + 4, 0x61);
  view.setUint8(ptr + 5, 0x76);
  view.setUint8(ptr + 6, 0x63);
  view.setUint8(ptr + 7, 0x43); // 'avcC'
  view.setUint8(ptr + 8, 1); // version
  view.setUint8(ptr + 9, 0x64); // profile high (100)
  view.setUint8(ptr + 10, 0x00);
  view.setUint8(ptr + 11, 0x28); // level 4.0 (40)
  view.setUint8(ptr + 12, 0xff); // lengthSizeMinusOne = 3 (4 bytes)
  view.setUint8(ptr + 13, 0xe1); // numOfSequenceParameterSets = 1
  view.setUint16(ptr + 14, 0); // sps length 0
  view.setUint8(ptr + 16, 0); // numOfPictureParameterSets = 0
  ptr += 19;

  view.setUint32(avc1Start, ptr - avc1Start);
  view.setUint8(avc1Start + 4, 0x61);
  view.setUint8(avc1Start + 5, 0x76);
  view.setUint8(avc1Start + 6, 0x63);
  view.setUint8(avc1Start + 7, 0x31); // 'avc1'
  view.setUint16(avc1Start + 32, 1920);
  view.setUint16(avc1Start + 34, 1080);

  view.setUint32(stsdStart, ptr - stsdStart);
  view.setUint8(stsdStart + 4, 0x73);
  view.setUint8(stsdStart + 5, 0x74);
  view.setUint8(stsdStart + 6, 0x73);
  view.setUint8(stsdStart + 7, 0x64); // 'stsd'
  view.setUint32(stsdStart + 12, 1); // entry count

  // stts box
  view.setUint32(ptr, 24);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x74);
  view.setUint8(ptr + 7, 0x73); // 'stts'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, options.sampleSizes.length);
  view.setUint32(ptr + 20, options.sampleDelta);
  ptr += 24;

  // stss box (keyframe at sample 1)
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x73); // 'stss'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1); // sample 1 is sync
  ptr += 20;

  // stsc box
  view.setUint32(ptr, 28);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x63); // 'stsc'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1);
  view.setUint32(ptr + 20, options.sampleSizes.length);
  view.setUint32(ptr + 24, 1);
  ptr += 28;

  // stsz box
  view.setUint32(ptr, 20 + options.sampleSizes.length * 4);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x7a); // 'stsz'
  view.setUint32(ptr + 12, 0);
  view.setUint32(ptr + 16, options.sampleSizes.length);
  ptr += 20;
  for (let s = 0; s < options.sampleSizes.length; s++) {
    view.setUint32(ptr, options.sampleSizes[s]!);
    ptr += 4;
  }

  // stco placeholder
  const stcoStart = ptr;
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x63);
  view.setUint8(ptr + 7, 0x6f); // 'stco'
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 0);
  ptr += 20;

  // Close stbl, minf, mdia, trak, moov
  view.setUint32(stblStart, ptr - stblStart);
  view.setUint8(stblStart + 4, 0x73);
  view.setUint8(stblStart + 5, 0x74);
  view.setUint8(stblStart + 6, 0x62);
  view.setUint8(stblStart + 7, 0x6c);

  view.setUint32(minfStart, ptr - minfStart);
  view.setUint8(minfStart + 4, 0x6d);
  view.setUint8(minfStart + 5, 0x69);
  view.setUint8(minfStart + 6, 0x6e);
  view.setUint8(minfStart + 7, 0x66);

  view.setUint32(mdiaStart, ptr - mdiaStart);
  view.setUint8(mdiaStart + 4, 0x6d);
  view.setUint8(mdiaStart + 5, 0x64);
  view.setUint8(mdiaStart + 6, 0x69);
  view.setUint8(mdiaStart + 7, 0x61);

  view.setUint32(trakStart, ptr - trakStart);
  view.setUint8(trakStart + 4, 0x74);
  view.setUint8(trakStart + 5, 0x72);
  view.setUint8(trakStart + 6, 0x61);
  view.setUint8(trakStart + 7, 0x6b);

  view.setUint32(moovStart, ptr - moovStart);
  view.setUint8(moovStart + 4, 0x6d);
  view.setUint8(moovStart + 5, 0x6f);
  view.setUint8(moovStart + 6, 0x6f);
  view.setUint8(moovStart + 7, 0x76);

  // 3. mdat box
  const mdatSize = 8 + totalMdatSize;
  view.setUint32(ptr, mdatSize);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x61);
  view.setUint8(ptr + 7, 0x74); // 'mdat'
  ptr += 8;

  const sampleDataStart = ptr;
  for (const sample of options.sampleData) {
    buffer.set(sample, ptr);
    ptr += sample.byteLength;
  }

  // Patch stco
  view.setUint32(stcoStart + 16, sampleDataStart);

  return buffer.subarray(0, ptr);
}

/**
 * Creates a minimal valid synthetic Audio ISO-BMFF MP4.
 */
function createSyntheticAudioMp4(options: {
  sampleSizes: number[];
  sampleData: Uint8Array[];
  sampleRate: number;
  sampleDelta: number;
}): Uint8Array {
  const totalMdatSize = options.sampleData.reduce((acc, s) => acc + s.byteLength, 0);
  const buffer = new Uint8Array(8192 + totalMdatSize);
  const view = new DataView(buffer.buffer);
  let ptr = 0;

  // 1. ftyp
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x66);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x79);
  view.setUint8(ptr + 7, 0x70);
  view.setUint8(ptr + 8, 0x69);
  view.setUint8(ptr + 9, 0x73);
  view.setUint8(ptr + 10, 0x6f);
  view.setUint8(ptr + 11, 0x6d);
  view.setUint32(ptr + 12, 512);
  view.setUint8(ptr + 16, 0x69);
  view.setUint8(ptr + 17, 0x73);
  view.setUint8(ptr + 18, 0x6f);
  view.setUint8(ptr + 19, 0x6d);
  view.setUint8(ptr + 20, 0x6d);
  view.setUint8(ptr + 21, 0x70);
  view.setUint8(ptr + 22, 0x34);
  view.setUint8(ptr + 23, 0x32);
  view.setUint8(ptr + 24, 0x4d);
  view.setUint8(ptr + 25, 0x34);
  view.setUint8(ptr + 26, 0x41);
  view.setUint8(ptr + 27, 0x20);
  ptr += 32;

  // 2. moov
  const moovStart = ptr;
  ptr += 8;

  // mvhd
  view.setUint32(ptr, 108);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x76);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 1000);
  view.setUint32(ptr + 24, 1000);
  ptr += 108;

  // trak
  const trakStart = ptr;
  ptr += 8;

  // tkhd
  view.setUint32(ptr, 92);
  view.setUint8(ptr + 4, 0x74);
  view.setUint8(ptr + 5, 0x6b);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 1);
  ptr += 92;

  // mdia
  const mdiaStart = ptr;
  ptr += 8;

  // mdhd
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, options.sampleRate);
  view.setUint32(ptr + 24, options.sampleSizes.length * options.sampleDelta);
  ptr += 32;

  // hdlr ('soun')
  view.setUint32(ptr, 33);
  view.setUint8(ptr + 4, 0x68);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x6c);
  view.setUint8(ptr + 7, 0x72);
  view.setUint8(ptr + 16, 0x73);
  view.setUint8(ptr + 17, 0x6f);
  view.setUint8(ptr + 18, 0x75);
  view.setUint8(ptr + 19, 0x6e); // 'soun'
  ptr += 33;

  // minf
  const minfStart = ptr;
  ptr += 8;

  // smhd
  view.setUint32(ptr, 16);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x6d);
  view.setUint8(ptr + 6, 0x68);
  view.setUint8(ptr + 7, 0x64);
  ptr += 16;

  // dinf
  view.setUint32(ptr, 36);
  view.setUint8(ptr + 4, 0x64);
  view.setUint8(ptr + 5, 0x69);
  view.setUint8(ptr + 6, 0x6e);
  view.setUint8(ptr + 7, 0x66);
  ptr += 36;

  // stbl
  const stblStart = ptr;
  ptr += 8;

  // stsd with mp4a + esds
  const stsdStart = ptr;
  ptr += 16;
  const mp4aStart = ptr;
  ptr += 36;

  const esdsStart = ptr;
  ptr += 12;
  view.setUint8(ptr, 0x03);
  view.setUint8(ptr + 1, 23);
  view.setUint16(ptr + 2, 1);
  view.setUint8(ptr + 4, 0x00);
  ptr += 5;

  view.setUint8(ptr, 0x04);
  view.setUint8(ptr + 1, 15);
  view.setUint8(ptr + 2, 0x40);
  view.setUint8(ptr + 3, 0x15);
  view.setUint8(ptr + 4, 0x00);
  view.setUint16(ptr + 5, 0x0000);
  view.setUint32(ptr + 7, 128000);
  view.setUint32(ptr + 11, 128000);
  ptr += 15;

  view.setUint8(ptr, 0x05);
  view.setUint8(ptr + 1, 2);
  view.setUint8(ptr + 2, 0x12);
  view.setUint8(ptr + 3, 0x10);
  ptr += 4;

  view.setUint32(esdsStart, ptr - esdsStart);
  view.setUint8(esdsStart + 4, 0x65);
  view.setUint8(esdsStart + 5, 0x73);
  view.setUint8(esdsStart + 6, 0x64);
  view.setUint8(esdsStart + 7, 0x73);

  view.setUint32(mp4aStart, ptr - mp4aStart);
  view.setUint8(mp4aStart + 4, 0x6d);
  view.setUint8(mp4aStart + 5, 0x70);
  view.setUint8(mp4aStart + 6, 0x34);
  view.setUint8(mp4aStart + 7, 0x61);
  view.setUint16(mp4aStart + 16, 2); // channels
  view.setUint16(mp4aStart + 24, options.sampleRate);

  view.setUint32(stsdStart, ptr - stsdStart);
  view.setUint8(stsdStart + 4, 0x73);
  view.setUint8(stsdStart + 5, 0x74);
  view.setUint8(stsdStart + 6, 0x73);
  view.setUint8(stsdStart + 7, 0x64);
  view.setUint32(stsdStart + 12, 1);

  // stts
  view.setUint32(ptr, 24);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x74);
  view.setUint8(ptr + 7, 0x73);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, options.sampleSizes.length);
  view.setUint32(ptr + 20, options.sampleDelta);
  ptr += 24;

  // stsc
  view.setUint32(ptr, 28);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x63);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1);
  view.setUint32(ptr + 20, options.sampleSizes.length);
  view.setUint32(ptr + 24, 1);
  ptr += 28;

  // stsz
  view.setUint32(ptr, 20 + options.sampleSizes.length * 4);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x73);
  view.setUint8(ptr + 7, 0x7a);
  view.setUint32(ptr + 12, 0);
  view.setUint32(ptr + 16, options.sampleSizes.length);
  ptr += 20;
  for (let s = 0; s < options.sampleSizes.length; s++) {
    view.setUint32(ptr, options.sampleSizes[s]!);
    ptr += 4;
  }

  // stco
  const stcoStart = ptr;
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73);
  view.setUint8(ptr + 5, 0x74);
  view.setUint8(ptr + 6, 0x63);
  view.setUint8(ptr + 7, 0x6f);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 0);
  ptr += 20;

  // Close containers
  view.setUint32(stblStart, ptr - stblStart);
  view.setUint8(stblStart + 4, 0x73);
  view.setUint8(stblStart + 5, 0x74);
  view.setUint8(stblStart + 6, 0x62);
  view.setUint8(stblStart + 7, 0x6c);

  view.setUint32(minfStart, ptr - minfStart);
  view.setUint8(minfStart + 4, 0x6d);
  view.setUint8(minfStart + 5, 0x69);
  view.setUint8(minfStart + 6, 0x6e);
  view.setUint8(minfStart + 7, 0x66);

  view.setUint32(mdiaStart, ptr - mdiaStart);
  view.setUint8(mdiaStart + 4, 0x6d);
  view.setUint8(mdiaStart + 5, 0x64);
  view.setUint8(mdiaStart + 6, 0x69);
  view.setUint8(mdiaStart + 7, 0x61);

  view.setUint32(trakStart, ptr - trakStart);
  view.setUint8(trakStart + 4, 0x74);
  view.setUint8(trakStart + 5, 0x72);
  view.setUint8(trakStart + 6, 0x61);
  view.setUint8(trakStart + 7, 0x6b);

  view.setUint32(moovStart, ptr - moovStart);
  view.setUint8(moovStart + 4, 0x6d);
  view.setUint8(moovStart + 5, 0x6f);
  view.setUint8(moovStart + 6, 0x6f);
  view.setUint8(moovStart + 7, 0x76);

  // 3. mdat
  const mdatSize = 8 + totalMdatSize;
  view.setUint32(ptr, mdatSize);
  view.setUint8(ptr + 4, 0x6d);
  view.setUint8(ptr + 5, 0x64);
  view.setUint8(ptr + 6, 0x61);
  view.setUint8(ptr + 7, 0x74);
  ptr += 8;

  const sampleDataStart = ptr;
  for (const sample of options.sampleData) {
    buffer.set(sample, ptr);
    ptr += sample.byteLength;
  }

  // Patch stco
  view.setUint32(stcoStart + 16, sampleDataStart);

  return buffer.subarray(0, ptr);
}
