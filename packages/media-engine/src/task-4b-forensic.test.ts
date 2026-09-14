import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { IsobmffParser } from './validation/isobmff/isobmff-parser.js';
import { createOperationContext } from './orchestration/context.js';
import { createMediaAssetId, createMediaOperationId } from './id.js';
import type { OutputPayload, MediaSource } from './source.js';
import { Mp4Muxer } from './adapters/browser/mux/mp4-muxer.js';
import { ProcessingPlanner } from './planning/planner.js';
import { BrowserMediaAnalyzer } from './adapters/browser-media.analyzer.js';

describe('VME Task 4B — Actual Output Media Forensics', () => {
  const fixturePath = path.resolve('fixtures/real/79_79mb_reference.mp4');

  function createPayloadFromBuffer(buf: Buffer): OutputPayload {
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    return {
      kind: 'blob',
      sizeBytes: bytes.byteLength,
      mimeType: 'video/mp4',
      readRange: async (start: number, end: number) => {
        return bytes.subarray(Math.max(0, start), Math.min(bytes.byteLength, end));
      },
    };
  }

  it('1. Traces source container analysis and planner metadata', async () => {
    if (!fs.existsSync(fixturePath)) {
      console.warn('Fixture not found:', fixturePath);
      return;
    }

    const fileBuf = fs.readFileSync(fixturePath);
    const mockCtx = createOperationContext({
      operationId: createMediaOperationId('op_forensic_01'),
      assetId: createMediaAssetId('asset_forensic_01'),
    });

    const payload = createPayloadFromBuffer(fileBuf);
    const analyzer = new BrowserMediaAnalyzer();
    const source: MediaSource = {
      sourceType: 'blob',
      mimeType: 'video/mp4',
      sizeBytes: fileBuf.byteLength,
      payload: payload as any,
    };

    const analysis = await analyzer.analyze(source, mockCtx);
    console.log('\n=== 1. ANALYZER OUTPUT ===');
    console.log('analysis.mediaType:', analysis.mediaType);
    console.log('analysis.resolution:', analysis.resolution);
    console.log('analysis.orientationDegrees:', analysis.orientationDegrees);
    console.log('analysis.audioStreams:', JSON.stringify(analysis.audioStreams));

    const planner = new ProcessingPlanner();
    const plan = await planner.createPlan(
      {
        analysis,
        qualityPolicy: {
          qualityTarget: 'balanced',
          requireAudio: true,
          requireFrameIntegrity: true,
          requireTimestampIntegrity: true,
          requireAvSync: true,
        },
      } as any,
      mockCtx,
    );

    console.log('\n=== 2. PLANNER OUTPUT ===');
    console.log('plan.strategy:', plan.strategy);
    console.log('plan.decisionMetadata.audioPreserved:', plan.decisionMetadata?.audioPreserved);
    console.log('plan.decisionMetadata.reasons:', plan.decisionMetadata?.reasons);
    console.log('plan.targetOutputs[0]:', plan.targetOutputs[0]);

    expect(plan.decisionMetadata?.audioPreserved).toBe(true);
    expect(analysis.orientationDegrees).toBe(90);
  });

  it('2. Traces Mp4Muxer 90-degree matrix writing and parsing', async () => {
    const muxer = new Mp4Muxer();

    // Add video track with 90 deg rotation and matrix
    muxer.addVideoTrack({
      codec: 'avc1.64001f',
      width: 1280,
      height: 720,
      rotation: 90,
      matrix: [0, 65536, 0, -65536, 0, 0, 0, 0, 1073741824],
      description: new Uint8Array([1, 100, 0, 31, 255, 225, 0, 10, 0, 0]),
    });

    // Add 1 fake video sample
    muxer.addVideoSample({
      data: new Uint8Array([0, 0, 0, 5, 0x65, 1, 2, 3, 4]),
      type: 'key',
      timestamp: 0,
      duration: 33333,
      byteLength: 9,
    });

    // Add audio track
    muxer.addAudioTrack({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      description: new Uint8Array([0x11, 0x90]),
    });

    // Add 1 fake audio sample
    muxer.addAudioSample({
      data: new Uint8Array([0x21, 0x00, 0x49, 0x90]),
      type: 'key',
      timestamp: 0,
      duration: 21333,
      byteLength: 4,
    });

    const blob = await muxer.finalize();
    const arrayBuf = await blob.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    const payload = createPayloadFromBuffer(buf);

    const mockCtx = createOperationContext({
      operationId: createMediaOperationId('op_forensic_02'),
      assetId: createMediaAssetId('asset_forensic_02'),
    });

    const isobmff = await IsobmffParser.parse(payload, mockCtx);
    console.log('\n=== 3. MUXER OUTPUT PARSED ===');
    console.log('Video Track:', {
      width: isobmff.videoTrack?.width,
      height: isobmff.videoTrack?.height,
      rotation: isobmff.videoTrack?.rotation,
      matrix: isobmff.videoTrack?.matrix,
    });
    console.log('Audio Track:', {
      codec: isobmff.audioTrack?.sampleTable.codec,
      sampleRate: isobmff.audioTrack?.sampleTable.sampleRateHz,
      channels: isobmff.audioTrack?.sampleTable.channelCount,
      totalSamples: isobmff.audioTrack?.sampleTable.totalSamples,
    });

    expect(isobmff.videoTrack?.rotation).toBe(90);
    expect(isobmff.audioTrack).toBeDefined();
    expect(isobmff.audioTrack?.sampleTable.totalSamples).toBe(1);
  });
});
