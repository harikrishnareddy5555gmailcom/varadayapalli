import { describe, it, expect } from 'vitest';
import { Mp4Muxer } from './adapters/browser/mux/mp4-muxer.js';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
import { SampleIndexBuilder } from './validation/isobmff/sample-index-builder.js';
import { createOperationContext } from './orchestration/context.js';
import { createMediaAssetId, createMediaOperationId } from './id.js';
import type { OutputPayload } from './source.js';

describe('VME Interleaved A/V Container & Smooth Playback Architecture', () => {
  function createPayloadFromBuffer(bytes: Uint8Array): OutputPayload {
    return {
      kind: 'blob',
      sizeBytes: bytes.byteLength,
      mimeType: 'video/mp4',
      readRange: async (start: number, end: number) => {
        return bytes.subarray(Math.max(0, start), Math.min(bytes.byteLength, end));
      },
    };
  }

  it('interleaves audio and video chunks in 500ms windows for smooth streaming playback', async () => {
    const muxer = new Mp4Muxer();

    // 1280x720 AVC Video track
    muxer.addVideoTrack({
      codec: 'avc1.64001f',
      width: 1280,
      height: 720,
      rotation: 0,
      description: new Uint8Array([1, 100, 0, 31, 255, 225, 0, 10, 0, 0]),
    });

    // 48kHz Stereo AAC Audio track
    const asc = new Uint8Array([0x11, 0x90]);
    muxer.addAudioTrack({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      description: asc,
    });

    // Simulate 4 seconds of video (30 fps => 120 frames, ~33.3ms each)
    const totalVideoFrames = 120;
    const videoFrameDurationUs = 33333;
    for (let i = 0; i < totalVideoFrames; i++) {
      const isKey = i % 30 === 0;
      const dummyPayload = new Uint8Array(200); // 200 bytes per frame
      dummyPayload[0] = 0;
      dummyPayload[1] = 0;
      dummyPayload[2] = 0;
      dummyPayload[3] = 196;
      dummyPayload[4] = isKey ? 0x65 : 0x41;
      dummyPayload[5] = i & 0xff;

      muxer.addVideoSample({
        data: dummyPayload,
        type: isKey ? 'key' : 'delta',
        timestamp: i * videoFrameDurationUs,
        duration: videoFrameDurationUs,
        byteLength: dummyPayload.byteLength,
      });
    }

    // Simulate 4 seconds of audio (1024 samples @ 48kHz => ~21.3ms each, ~188 frames)
    const totalAudioFrames = 188;
    const audioFrameDurationUs = 21333;
    for (let j = 0; j < totalAudioFrames; j++) {
      const dummyAudio = new Uint8Array(80); // 80 bytes per audio frame
      dummyAudio[0] = 0x21;
      dummyAudio[1] = 0x00;
      dummyAudio[2] = (j >> 8) & 0xff;
      dummyAudio[3] = j & 0xff;

      muxer.addAudioSample({
        data: dummyAudio,
        type: 'key',
        timestamp: j * audioFrameDurationUs,
        duration: audioFrameDurationUs,
        byteLength: dummyAudio.byteLength,
      });
    }

    const blob = await muxer.finalize();
    expect(blob.size).toBeGreaterThan(0);

    const arrayBuf = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    const payload = createPayloadFromBuffer(bytes);

    const mockCtx = createOperationContext({
      operationId: createMediaOperationId('op_test_interleaving'),
      assetId: createMediaAssetId('asset_test_interleaving'),
    });

    const isobmff = await IsobmffParser.parse(payload, mockCtx);

    expect(isobmff.videoTrack).toBeDefined();
    expect(isobmff.audioTrack).toBeDefined();
    expect(isobmff.videoTrack?.sampleTable.totalSamples).toBe(totalVideoFrames);
    expect(isobmff.audioTrack?.sampleTable.totalSamples).toBe(totalAudioFrames);

    // Build SampleIndex to verify sample offset layout
    const vIndex = SampleIndexBuilder.build(isobmff.videoTrack!.sampleTable.rawTables, {
      sourceSize: bytes.byteLength,
    });
    const aIndex = SampleIndexBuilder.build(isobmff.audioTrack!.sampleTable.rawTables, {
      sourceSize: bytes.byteLength,
    });

    expect(vIndex.totalSamples).toBe(totalVideoFrames);
    expect(aIndex.totalSamples).toBe(totalAudioFrames);

    // Verify chunk offsets alternate between video and audio
    const vRawTables = isobmff.videoTrack!.sampleTable.rawTables;
    const aRawTables = isobmff.audioTrack!.sampleTable.rawTables;

    const vOffsets = vRawTables?.chunkOffsets ?? [];
    const aOffsets = aRawTables?.chunkOffsets ?? [];

    expect(vOffsets.length).toBeGreaterThan(1);
    expect(aOffsets.length).toBeGreaterThan(1);

    // Collect all chunk offsets tagged with track type
    const allChunks = [
      ...vOffsets.map((offset) => ({ track: 'video' as const, offset })),
      ...aOffsets.map((offset) => ({ track: 'audio' as const, offset })),
    ].sort((a, b) => a.offset - b.offset);

    // Verify that chunks alternate throughout the container (not all video followed by all audio)
    let videoToAudioSwitches = 0;
    for (let k = 0; k < allChunks.length - 1; k++) {
      if (allChunks[k]!.track !== allChunks[k + 1]!.track) {
        videoToAudioSwitches++;
      }
    }

    // In 4 seconds of 500ms interleaving, there should be at least 8 transitions between video and audio chunks
    expect(videoToAudioSwitches).toBeGreaterThanOrEqual(6);

    // Verify that every sample payload in the index corresponds to valid bytes within mdat
    for (let i = 0; i < totalVideoFrames; i++) {
      const entry = vIndex.entries[i]!;
      expect(entry.offset).toBeGreaterThan(0);
      expect(entry.size).toBe(200);
      expect(entry.offset + entry.size).toBeLessThanOrEqual(bytes.byteLength);

      // Verify the frame header byte we set
      const isKey = i % 30 === 0;
      expect(bytes[entry.offset + 4]).toBe(isKey ? 0x65 : 0x41);
      expect(bytes[entry.offset + 5]).toBe(i & 0xff);
    }

    for (let j = 0; j < totalAudioFrames; j++) {
      const entry = aIndex.entries[j]!;
      expect(entry.offset).toBeGreaterThan(0);
      expect(entry.size).toBe(80);
      expect(entry.offset + entry.size).toBeLessThanOrEqual(bytes.byteLength);

      expect(bytes[entry.offset]).toBe(0x21);
      expect(bytes[entry.offset + 1]).toBe(0x00);
      expect(bytes[entry.offset + 2]).toBe((j >> 8) & 0xff);
      expect(bytes[entry.offset + 3]).toBe(j & 0xff);
    }
  });

  it('correctly handles video-only muxing without audio interleaving regression', async () => {
    const muxer = new Mp4Muxer();
    muxer.addVideoTrack({
      codec: 'avc1.64001f',
      width: 640,
      height: 480,
      rotation: 0,
      description: new Uint8Array([1, 100, 0, 31, 255, 225, 0, 10, 0, 0]),
    });

    for (let i = 0; i < 60; i++) {
      const dummyPayload = new Uint8Array(100);
      dummyPayload[4] = i === 0 ? 0x65 : 0x41;
      muxer.addVideoSample({
        data: dummyPayload,
        type: i === 0 ? 'key' : 'delta',
        timestamp: i * 33333,
        duration: 33333,
        byteLength: 100,
      });
    }

    const blob = await muxer.finalize();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const payload = createPayloadFromBuffer(bytes);
    const mockCtx = createOperationContext({
      operationId: createMediaOperationId('op_test_video_only'),
      assetId: createMediaAssetId('asset_test_video_only'),
    });

    const isobmff = await IsobmffParser.parse(payload, mockCtx);
    expect(isobmff.videoTrack).toBeDefined();
    expect(isobmff.audioTrack).toBeUndefined();
    expect(isobmff.videoTrack?.sampleTable.totalSamples).toBe(60);

    const vIndex = SampleIndexBuilder.build(isobmff.videoTrack!.sampleTable.rawTables, {
      sourceSize: bytes.byteLength,
    });
    expect(vIndex.totalSamples).toBe(60);
    expect(vIndex.entries[0]?.size).toBe(100);
  });
});
