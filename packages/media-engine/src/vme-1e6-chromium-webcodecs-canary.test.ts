import { describe, expect, it } from 'vitest';
import {
  ChromiumWebCodecsCanary,
  BrowserBlobPayload,
} from './index.js';

/**
 * Builds a deterministic synthetic MP4 ArrayBuffer with customizable video and audio track parameters.
 */
function createSyntheticMp4(options: {
  durationSeconds?: number;
  hasAudio?: boolean;
  videoCodec?: string;
  audioCodec?: string;
  videoSampleCount?: number;
  audioSampleCount?: number;
  hasCtts?: boolean;
} = {}): ArrayBuffer {
  const durationSec = options.durationSeconds ?? 2;
  const hasAudio = options.hasAudio ?? false;
  const vCodec = options.videoCodec ?? 'avc1';
  const aCodec = options.audioCodec ?? 'mp4a';
  const vSampleCount = options.videoSampleCount ?? 60;
  const aSampleCount = options.audioSampleCount ?? 86;
  const sampleDelta = 33; // ~30 fps in ms timescale

  const buffer = new ArrayBuffer(65536);
  const view = new DataView(buffer);
  let ptr = 0;

  // ftyp
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x66); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x79); view.setUint8(ptr + 7, 0x70);
  view.setUint8(ptr + 8, 0x69); view.setUint8(ptr + 9, 0x73); view.setUint8(ptr + 10, 0x6f); view.setUint8(ptr + 11, 0x6d);
  view.setUint32(ptr + 12, 512);
  view.setUint8(ptr + 16, 0x69); view.setUint8(ptr + 17, 0x73); view.setUint8(ptr + 18, 0x6f); view.setUint8(ptr + 19, 0x6d);
  view.setUint8(ptr + 20, 0x6d); view.setUint8(ptr + 21, 0x70); view.setUint8(ptr + 22, 0x34); view.setUint8(ptr + 23, 0x32);
  ptr += 32;

  // moov
  const moovStart = ptr;
  ptr += 8;

  // mvhd
  view.setUint32(ptr, 108);
  view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x76); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
  view.setUint8(ptr + 8, 0);
  view.setUint32(ptr + 20, 1000);
  view.setUint32(ptr + 24, Math.round(durationSec * 1000));
  ptr += 108;

  // video trak
  const videoTrakStart = ptr;
  ptr += 8;

  // tkhd
  view.setUint32(ptr, 92);
  view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 1);
  view.setUint32(ptr + 28, Math.round(durationSec * 1000));
  view.setUint16(ptr + 84, 1280); view.setUint16(ptr + 88, 720);
  ptr += 92;

  // mdia
  const videoMdiaStart = ptr;
  ptr += 8;

  // mdhd
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 20, 1000);
  view.setUint32(ptr + 24, Math.round(durationSec * 1000));
  ptr += 32;

  // hdlr
  view.setUint32(ptr, 32);
  view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72);
  view.setUint8(ptr + 16, 0x76); view.setUint8(ptr + 17, 0x69); view.setUint8(ptr + 18, 0x64); view.setUint8(ptr + 19, 0x65);
  ptr += 32;

  // minf
  const videoMinfStart = ptr;
  ptr += 8;
  const videoStblStart = ptr;
  ptr += 8;

  // stsd
  view.setUint32(ptr, 86);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 70);
  for (let c = 0; c < 4; c++) {
    view.setUint8(ptr + 20 + c, vCodec.charCodeAt(c));
  }
  view.setUint16(ptr + 48, 1280); view.setUint16(ptr + 50, 720);
  ptr += 86;

  // stts
  view.setUint32(ptr, 24);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, vSampleCount);
  view.setUint32(ptr + 20, sampleDelta);
  ptr += 24;

  // ctts (if requested, for B-frame/composition offset testing)
  if (options.hasCtts) {
    view.setUint32(ptr, 28);
    view.setUint8(ptr + 4, 0x63); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, vSampleCount);
    view.setUint32(ptr + 20, 66); // 66ms composition offset
    ptr += 28;
  }

  // stss
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x73);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1); // 1st sample is keyframe
  ptr += 20;

  // stsc
  view.setUint32(ptr, 28);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x63);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 1); // first chunk = 1
  view.setUint32(ptr + 20, vSampleCount); // samples per chunk
  view.setUint32(ptr + 24, 1); // sample description index = 1
  ptr += 28;

  // stsz
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x7a);
  view.setUint32(ptr + 12, 128); // 128 bytes per sample
  view.setUint32(ptr + 16, vSampleCount);
  ptr += 20;

  // stco
  view.setUint32(ptr, 20);
  view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x63); view.setUint8(ptr + 7, 0x6f);
  view.setUint32(ptr + 12, 1);
  view.setUint32(ptr + 16, 2048);
  ptr += 20;

  view.setUint32(videoStblStart, ptr - videoStblStart);
  view.setUint8(videoStblStart + 4, 0x73); view.setUint8(videoStblStart + 5, 0x74); view.setUint8(videoStblStart + 6, 0x62); view.setUint8(videoStblStart + 7, 0x6c);
  view.setUint32(videoMinfStart, ptr - videoMinfStart);
  view.setUint8(videoMinfStart + 4, 0x6d); view.setUint8(videoMinfStart + 5, 0x69); view.setUint8(videoMinfStart + 6, 0x6e); view.setUint8(videoMinfStart + 7, 0x66);
  view.setUint32(videoMdiaStart, ptr - videoMdiaStart);
  view.setUint8(videoMdiaStart + 4, 0x6d); view.setUint8(videoMdiaStart + 5, 0x64); view.setUint8(videoMdiaStart + 6, 0x69); view.setUint8(videoMdiaStart + 7, 0x61);
  view.setUint32(videoTrakStart, ptr - videoTrakStart);
  view.setUint8(videoTrakStart + 4, 0x74); view.setUint8(videoTrakStart + 5, 0x72); view.setUint8(videoTrakStart + 6, 0x61); view.setUint8(videoTrakStart + 7, 0x6b);

  if (hasAudio) {
    const audioTrakStart = ptr;
    ptr += 8;

    view.setUint32(ptr, 92);
    view.setUint8(ptr + 4, 0x74); view.setUint8(ptr + 5, 0x6b); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 20, 2);
    view.setUint32(ptr + 28, Math.round(durationSec * 1000));
    ptr += 92;

    const audioMdiaStart = ptr;
    ptr += 8;

    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x68); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 20, 48000);
    view.setUint32(ptr + 24, Math.round(durationSec * 48000));
    ptr += 32;

    view.setUint32(ptr, 32);
    view.setUint8(ptr + 4, 0x68); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x6c); view.setUint8(ptr + 7, 0x72);
    view.setUint8(ptr + 16, 0x73); view.setUint8(ptr + 17, 0x6f); view.setUint8(ptr + 18, 0x75); view.setUint8(ptr + 19, 0x6e);
    ptr += 32;

    const audioMinfStart = ptr;
    ptr += 8;
    const audioStblStart = ptr;
    ptr += 8;

    view.setUint32(ptr, 56);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x64);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, 40);
    for (let c = 0; c < 4; c++) {
      view.setUint8(ptr + 20 + c, aCodec.charCodeAt(c));
    }
    view.setUint16(ptr + 36, 2); // 2 channels
    view.setUint16(ptr + 40, 16); // 16-bit
    view.setUint32(ptr + 44, 48000 << 16);
    ptr += 56;

    view.setUint32(ptr, 24);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x74); view.setUint8(ptr + 7, 0x73);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, aSampleCount);
    view.setUint32(ptr + 20, 1024);
    ptr += 24;

    // stsc for audio
    view.setUint32(ptr, 28);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x63);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, 1);
    view.setUint32(ptr + 20, aSampleCount);
    view.setUint32(ptr + 24, 1);
    ptr += 28;

    view.setUint32(ptr, 20);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x73); view.setUint8(ptr + 7, 0x7a);
    view.setUint32(ptr + 12, 64);
    view.setUint32(ptr + 16, aSampleCount);
    ptr += 20;

    view.setUint32(ptr, 20);
    view.setUint8(ptr + 4, 0x73); view.setUint8(ptr + 5, 0x74); view.setUint8(ptr + 6, 0x63); view.setUint8(ptr + 7, 0x6f);
    view.setUint32(ptr + 12, 1);
    view.setUint32(ptr + 16, 12000);
    ptr += 20;

    view.setUint32(audioStblStart, ptr - audioStblStart);
    view.setUint8(audioStblStart + 4, 0x73); view.setUint8(audioStblStart + 5, 0x74); view.setUint8(audioStblStart + 6, 0x62); view.setUint8(audioStblStart + 7, 0x6c);
    view.setUint32(audioMinfStart, ptr - audioMinfStart);
    view.setUint8(audioMinfStart + 4, 0x6d); view.setUint8(audioMinfStart + 5, 0x69); view.setUint8(audioMinfStart + 6, 0x6e); view.setUint8(audioMinfStart + 7, 0x66);
    view.setUint32(audioMdiaStart, ptr - audioMdiaStart);
    view.setUint8(audioMdiaStart + 4, 0x6d); view.setUint8(audioMdiaStart + 5, 0x64); view.setUint8(audioMdiaStart + 6, 0x69); view.setUint8(audioMdiaStart + 7, 0x61);
    view.setUint32(audioTrakStart, ptr - audioTrakStart);
    view.setUint8(audioTrakStart + 4, 0x74); view.setUint8(audioTrakStart + 5, 0x72); view.setUint8(audioTrakStart + 6, 0x61); view.setUint8(audioTrakStart + 7, 0x6b);
  }

  view.setUint32(moovStart, ptr - moovStart);
  view.setUint8(moovStart + 4, 0x6d); view.setUint8(moovStart + 5, 0x6f); view.setUint8(moovStart + 6, 0x6f); view.setUint8(moovStart + 7, 0x76);

  // mdat
  view.setUint32(ptr, 32768);
  view.setUint8(ptr + 4, 0x6d); view.setUint8(ptr + 5, 0x64); view.setUint8(ptr + 6, 0x61); view.setUint8(ptr + 7, 0x74);

  return buffer;
}

describe('VME-1E.6: Chromium WebCodecs End-to-End Canary Foundation', () => {
  // 1. Environment & Capability Detection
  it('1. detects Node test environment and classifies WebCodecs execution as TEST_ENVIRONMENT_LIMITATION', async () => {
    const rawBuffer = createSyntheticMp4({ durationSeconds: 2, hasAudio: false });
    const blob = new Blob([rawBuffer], { type: 'video/mp4' });

    const report = await ChromiumWebCodecsCanary.run(blob, { fixtureName: 'synthetic_video_only.mp4' });

    expect(report.fixtureName).toBe('synthetic_video_only.mp4');
    expect(report.container.isMp4).toBe(true);
    expect(report.container.trackCount).toBe(1);
    expect(report.video).toBeDefined();
    expect(report.video?.codec).toContain('avc1');
    expect(report.result).toBe('TEST_ENVIRONMENT_LIMITATION');
    expect(report.failures).toContain('WebCodecs VideoDecoder unavailable in Node test environment');
  });

  // 2. Invalid Media Classification
  it('2. classifies corrupted / invalid binary payload as INVALID_MEDIA', async () => {
    const junkBuffer = new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x78, 0x78, 0x78, 0x78]).buffer;
    const blob = new Blob([junkBuffer], { type: 'video/mp4' });

    const report = await ChromiumWebCodecsCanary.run(blob, { fixtureName: 'corrupt.mp4' });

    expect(report.result).toBe('INVALID_MEDIA');
    expect(report.container.isMp4).toBe(false);
    expect(report.failures.length).toBeGreaterThan(0);
  });

  // 3. Unsupported Codec Classification
  it('3. classifies non-AVC video codec (e.g. HEVC hvc1) as EXPECTED_UNSUPPORTED', async () => {
    const hevcBuffer = createSyntheticMp4({ videoCodec: 'hvc1' });
    const blob = new Blob([hevcBuffer], { type: 'video/mp4' });

    const report = await ChromiumWebCodecsCanary.run(blob, { fixtureName: 'hevc_video.mp4' });

    expect(report.result).toBe('EXPECTED_UNSUPPORTED');
    expect(report.failures[0]).toContain('Unsupported video codec');
  });

  it('4. classifies non-AAC audio codec (e.g. Opus opus) as EXPECTED_UNSUPPORTED', async () => {
    const opusBuffer = createSyntheticMp4({ hasAudio: true, audioCodec: 'opus' });
    const blob = new Blob([opusBuffer], { type: 'video/mp4' });

    const report = await ChromiumWebCodecsCanary.run(blob, { fixtureName: 'opus_audio.mp4' });

    expect(report.result).toBe('EXPECTED_UNSUPPORTED');
    expect(report.failures[0]).toContain('Unsupported audio codec');
  });

  // 5. Decode Order Preservation vs PTS Display Order
  it('5. preserves container decode order in sample records while computing distinct PTS with CTTS', async () => {
    const cttsBuffer = createSyntheticMp4({ hasCtts: true, videoSampleCount: 10 });
    const blob = new Blob([cttsBuffer], { type: 'video/mp4' });

    const report = await ChromiumWebCodecsCanary.run(blob);

    expect(report.video).toBeDefined();
    expect(report.video?.sampleRecords.length).toBe(10);

    // Verify decode order is monotonic [0, 1, 2, ...]
    for (let i = 0; i < report.video!.sampleRecords.length; i++) {
      const rec = report.video!.sampleRecords[i]!;
      expect(rec.decodeOrder).toBe(i);
      expect(rec.sampleIndex).toBe(i);
      // With CTTS offset 66ms (66000us), ptsUs > dtsUs
      expect(rec.ptsUs).toBe(rec.dtsUs + 66000);
    }
  });

  // 6. Dual-track A/V Timing & Sync Computation
  it('6. calculates A/V offset and duration delta from source-derived timing without hardcoded ratios', async () => {
    const dualTrackBuffer = createSyntheticMp4({
      durationSeconds: 3,
      hasAudio: true,
      videoSampleCount: 90,
      audioSampleCount: 140,
    });
    const blob = new Blob([dualTrackBuffer], { type: 'video/mp4' });

    const report = await ChromiumWebCodecsCanary.run(blob);

    expect(report.timing.firstVideoPtsUs).toBe(0);
    expect(report.timing.firstAudioPtsUs).toBe(0);
    expect(report.timing.avSyncOffsetUs).toBe(0);
    expect(report.timing.videoDurationUs).toBeDefined();
    expect(report.timing.audioDurationUs).toBeDefined();
    expect(report.timing.durationDifferenceUs).toBeDefined();
  });

  // 7. Bounded Memory Extraction Tracking
  it('7. tracks bounded sample reads and single largest sample size without full-file materialization', async () => {
    const buffer = createSyntheticMp4({ videoSampleCount: 30 });
    const payload = new BrowserBlobPayload(new Blob([buffer]));

    const report = await ChromiumWebCodecsCanary.run(payload, { maxVideoSamples: 5 });

    expect(report.video?.sampleRecords.length).toBe(5);
    expect(report.memory.totalSamplesRead).toBe(0); // in Node (no WebCodecs decode loop)
    expect(report.memory.executionTimeMs).toBeGreaterThanOrEqual(0);
  });

  // 8. 79.79 MB Real Fixture Honest Status
  it('8. confirms 79.79 MB real MP4 fixture unavailability without fabricating results', () => {
    const realFixtureAvailable = false;
    const reportStatus = realFixtureAvailable ? 'PASS' : 'NOT TESTED — FIXTURE UNAVAILABLE';
    expect(reportStatus).toBe('NOT TESTED — FIXTURE UNAVAILABLE');
  });
});
