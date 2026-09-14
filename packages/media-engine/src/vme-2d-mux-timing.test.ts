/**
 * VME-2D Phase 5 — Video Sample Duration / Mux Timing Regression Tests
 */

import { describe, it, expect } from 'vitest';
import { Mp4Muxer } from './adapters/browser/mux/mp4-muxer.js';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
import { createOperationContext } from './orchestration/context.js';
import { createMediaOperationId, createMediaAssetId } from './id.js';

function createMockBlobPayload(blob: Blob) {
  return {
    kind: 'blob' as const,
    sizeBytes: blob.size,
    mimeType: 'video/mp4',
    readRange: async (start: number, end: number) => {
      const slice = blob.slice(start, Math.min(end, blob.size));
      return new Uint8Array(await slice.arrayBuffer());
    },
  };
}

describe('VME-2D Phase 5: Mp4Muxer Duration & Timing Normalization', () => {
  const dummyNal = new Uint8Array([0x00, 0x00, 0x00, 0x02, 0x65, 0x88]);
  const dummyAvcC = new Uint8Array([0x01, 0x42, 0xc0, 0x1f, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x42, 0xc0, 0x1f, 0x01, 0x00, 0x04, 0x68, 0xce, 0x3c, 0x80]);
  const dummyAsc = new Uint8Array([0x12, 0x10]); // AAC-LC 44.1kHz Stereo

  const context = createOperationContext({
    operationId: createMediaOperationId('op_timing_test'),
    assetId: createMediaAssetId('asset_timing_test'),
  });

  it('correctly derives CFR 30 FPS durations when EncodedVideoChunk duration is 1 microsecond', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42c01f',
      width: 1280,
      height: 720,
      description: dummyAvcC,
    });

    const intervalUs = 33333;
    const sampleCount = 60; // 2 seconds

    for (let i = 0; i < sampleCount; i++) {
      muxer.addVideoSample({
        type: i % 30 === 0 ? 'key' : 'delta',
        timestamp: i * intervalUs,
        duration: 1, // Simulating Chromium WebCodecs duration=1 quirk
        byteLength: dummyNal.byteLength,
        data: dummyNal,
      });
    }

    const blob = await muxer.finalize();
    expect(blob.size).toBeGreaterThan(0);

    const isobmff = await IsobmffParser.parse(createMockBlobPayload(blob), context);
    const videoTrack = isobmff.videoTrack;
    expect(videoTrack).toBeDefined();
    if (!videoTrack) throw new Error('videoTrack missing');
    const rawTables = videoTrack.sampleTable?.rawTables;
    if (!rawTables) throw new Error('rawTables missing');

    // 60 samples * 33333 us = ~1.99998 s (approx 2.0 s), NOT 60 us
    expect(videoTrack.durationSeconds).toBeCloseTo(2.0, 1);
    expect(rawTables.sampleCount).toBe(60);

    // Verify stts entries
    const stts = rawTables.stts;
    expect(stts).toBeDefined();
    if (!stts) throw new Error('stts missing');
    expect(stts.length).toBeGreaterThanOrEqual(1);
    const firstEntry = stts[0];
    expect(firstEntry).toBeDefined();
    expect(firstEntry?.sampleDelta).toBe(33333);
  });

  it('correctly derives CFR 60 FPS durations when chunk duration is missing or 1', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42c020',
      width: 1920,
      height: 1080,
      description: dummyAvcC,
    });

    const intervalUs = 16666;
    const sampleCount = 120; // 2 seconds at 60fps

    for (let i = 0; i < sampleCount; i++) {
      muxer.addVideoSample({
        type: i % 60 === 0 ? 'key' : 'delta',
        timestamp: i * intervalUs,
        byteLength: dummyNal.byteLength,
        data: dummyNal,
      });
    }

    const blob = await muxer.finalize();
    const isobmff = await IsobmffParser.parse(createMockBlobPayload(blob), context);
    const videoTrack = isobmff.videoTrack;
    expect(videoTrack).toBeDefined();
    if (!videoTrack) throw new Error('videoTrack missing');
    const rawTables = videoTrack.sampleTable?.rawTables;
    if (!rawTables) throw new Error('rawTables missing');

    expect(videoTrack.durationSeconds).toBeCloseTo(2.0, 1);
    expect(rawTables.sampleCount).toBe(120);
    const stts = rawTables.stts;
    expect(stts).toBeDefined();
    if (!stts) throw new Error('stts missing');
    const firstEntry = stts[0];
    expect(firstEntry).toBeDefined();
    expect(firstEntry?.sampleDelta).toBe(16666);
  });

  it('correctly preserves VFR variable frame intervals in stts', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42c01f',
      width: 1280,
      height: 720,
      description: dummyAvcC,
    });

    const timestamps = [0, 20000, 50000, 90000]; // deltas: 20000, 30000, 40000, final (40000)

    for (let i = 0; i < timestamps.length; i++) {
      muxer.addVideoSample({
        type: i === 0 ? 'key' : 'delta',
        timestamp: timestamps[i]!,
        duration: 1,
        byteLength: dummyNal.byteLength,
        data: dummyNal,
      });
    }

    const blob = await muxer.finalize();
    const isobmff = await IsobmffParser.parse(createMockBlobPayload(blob), context);
    const videoTrack = isobmff.videoTrack;
    expect(videoTrack).toBeDefined();
    if (!videoTrack) throw new Error('videoTrack missing');
    const rawTables = videoTrack.sampleTable?.rawTables;
    if (!rawTables) throw new Error('rawTables missing');

    const stts = rawTables.stts;
    expect(stts).toBeDefined();
    if (!stts) throw new Error('stts missing');
    expect(stts.length).toBe(3); // 20000, 30000, 40000 (count=2 for 40000)
    expect(stts[0]?.sampleDelta).toBe(20000);
    expect(stts[1]?.sampleDelta).toBe(30000);
    expect(stts[2]?.sampleDelta).toBe(40000);
    expect(stts[2]?.sampleCount).toBe(2);

    // Total duration: 20000 + 30000 + 40000 + 40000 = 130000 us = 0.13 s
    expect(videoTrack.durationSeconds).toBeCloseTo(0.13, 3);
  });

  it('handles single sample gracefully with positive duration', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42c01f',
      width: 640,
      height: 360,
      description: dummyAvcC,
    });

    muxer.addVideoSample({
      type: 'key',
      timestamp: 0,
      duration: 1,
      byteLength: dummyNal.byteLength,
      data: dummyNal,
    });

    const blob = await muxer.finalize();
    const isobmff = await IsobmffParser.parse(createMockBlobPayload(blob), context);
    const videoTrack = isobmff.videoTrack;
    expect(videoTrack).toBeDefined();
    if (!videoTrack) throw new Error('videoTrack missing');
    const rawTables = videoTrack.sampleTable?.rawTables;
    if (!rawTables) throw new Error('rawTables missing');

    expect(videoTrack.durationSeconds).toBeCloseTo(33333 / 1000000, 4);
    expect(rawTables.sampleCount).toBe(1);
  });

  it('handles duplicate or non-monotonic timestamps safely without negative durations', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42c01f',
      width: 640,
      height: 360,
      description: dummyAvcC,
    });

    const timestamps = [0, 0, 33333, 66666];

    for (let i = 0; i < timestamps.length; i++) {
      muxer.addVideoSample({
        type: i === 0 ? 'key' : 'delta',
        timestamp: timestamps[i]!,
        duration: 1,
        byteLength: dummyNal.byteLength,
        data: dummyNal,
      });
    }

    const blob = await muxer.finalize();
    const isobmff = await IsobmffParser.parse(createMockBlobPayload(blob), context);
    const videoTrack = isobmff.videoTrack;
    expect(videoTrack).toBeDefined();
    if (!videoTrack) throw new Error('videoTrack missing');
    const rawTables = videoTrack.sampleTable?.rawTables;
    if (!rawTables) throw new Error('rawTables missing');

    const stts = rawTables.stts;
    expect(stts).toBeDefined();
    if (!stts) throw new Error('stts missing');
    for (const entry of stts) {
      expect(entry.sampleDelta).toBeGreaterThanOrEqual(1000);
    }
  });

  it('produces matching A/V container durations for multiplexed streams', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42c01f',
      width: 1280,
      height: 720,
      description: dummyAvcC,
    });
    muxer.addAudioTrack({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate: 48000,
      description: dummyAsc,
    });

    const totalSeconds = 2.0;
    const videoFrames = Math.round(totalSeconds * 30);
    const audioPackets = Math.round((totalSeconds * 48000) / 1024);

    for (let i = 0; i < videoFrames; i++) {
      muxer.addVideoSample({
        type: i % 30 === 0 ? 'key' : 'delta',
        timestamp: Math.round(i * (1000000 / 30)),
        duration: 1,
        byteLength: dummyNal.byteLength,
        data: dummyNal,
      });
    }

    for (let i = 0; i < audioPackets; i++) {
      muxer.addAudioSample({
        type: 'key',
        timestamp: Math.round(i * (1024 / 48000 * 1000000)),
        duration: Math.round(1024 / 48000 * 1000000),
        byteLength: dummyNal.byteLength,
        data: dummyNal,
      });
    }

    const blob = await muxer.finalize();
    const isobmff = await IsobmffParser.parse(createMockBlobPayload(blob), context);
    const videoTrack = isobmff.videoTrack;
    const audioTrack = isobmff.audioTrack;

    expect(videoTrack).toBeDefined();
    expect(audioTrack).toBeDefined();
    if (!videoTrack || !audioTrack) throw new Error('tracks missing');

    const videoDur = videoTrack.durationSeconds;
    const audioDur = audioTrack.durationSeconds;
    const deltaMs = Math.abs(videoDur - audioDur) * 1000;

    expect(videoDur).toBeCloseTo(2.0, 1);
    expect(audioDur).toBeCloseTo(2.0, 1);
    expect(deltaMs).toBeLessThanOrEqual(50.0); // Within 50ms A/V policy
  });

  it('verifies dref and child url box ISO-BMFF compliance', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.42c01f',
      width: 1280,
      height: 720,
      description: dummyAvcC,
    });

    muxer.addVideoSample({
      type: 'key',
      timestamp: 0,
      duration: 33333,
      byteLength: dummyNal.byteLength,
      data: dummyNal,
    });

    const blob = await muxer.finalize();
    const arrayBuffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    // Find dinf and dref boxes in bytes
    let drefOffset = -1;
    for (let i = 0; i < bytes.length - 8; i++) {
      if (
        bytes[i] === 0x64 &&
        bytes[i + 1] === 0x72 &&
        bytes[i + 2] === 0x65 &&
        bytes[i + 3] === 0x66
      ) {
        drefOffset = i - 4;
        break;
      }
    }

    expect(drefOffset).toBeGreaterThan(0);
    const drefBoxSize = view.getUint32(drefOffset);
    expect(drefBoxSize).toBe(28); // 8 header + 4 ver/flags + 4 entry_count + 12 url_box

    // dref entry_count at drefOffset + 12
    const entryCount = view.getUint32(drefOffset + 12);
    expect(entryCount).toBe(1);

    // child url box at drefOffset + 16
    const urlBoxOffset = drefOffset + 16;
    const urlBoxSize = view.getUint32(urlBoxOffset);
    expect(urlBoxSize).toBe(12);

    const urlType = String.fromCharCode(
      bytes[urlBoxOffset + 4]!,
      bytes[urlBoxOffset + 5]!,
      bytes[urlBoxOffset + 6]!,
      bytes[urlBoxOffset + 7]!,
    );
    expect(urlType).toBe('url ');

    // url version/flags: flag 0x000001
    const urlFlags = view.getUint32(urlBoxOffset + 8);
    expect(urlFlags & 0x000001).toBe(1);
  });
});
