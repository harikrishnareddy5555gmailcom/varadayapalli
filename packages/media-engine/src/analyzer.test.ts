import { describe, expect, it } from 'vitest';
import type { MediaSource } from './index.js';
import {
  BrowserMediaAnalyzer,
  BrowserSourceAdapter,
  VmeError,
  createMediaAssetId,
  createMediaOperationId,
  createOperationContext,
} from './index.js';

describe('VME Media Source Adapter & Media Analyzer', () => {
  const dummyContext = createOperationContext({
    operationId: createMediaOperationId('op_analyze_01'),
    assetId: createMediaAssetId('asset_analyze_01'),
  });

  it('1. converts browser File, Blob, and URL objects cleanly without mutation', () => {
    const mockFile = {
      name: 'sample_video.mp4',
      type: 'video/mp4',
      size: 10485760,
      lastModified: 1700000000000,
    } as unknown as File;

    const sourceFromFile = BrowserSourceAdapter.fromFile(mockFile);
    expect(sourceFromFile.sourceType).toBe('browser_file');
    expect(sourceFromFile.filename).toBe('sample_video.mp4');
    expect(sourceFromFile.mimeType).toBe('video/mp4');
    expect(sourceFromFile.sizeBytes).toBe(10485760);

    const mockBlob = {
      type: 'image/png',
      size: 500000,
    } as unknown as Blob;

    const sourceFromBlob = BrowserSourceAdapter.fromBlob(mockBlob, 'screenshot.png');
    expect(sourceFromBlob.sourceType).toBe('blob');
    expect(sourceFromBlob.mimeType).toBe('image/png');
    expect(sourceFromBlob.sizeBytes).toBe(500000);
    expect(sourceFromBlob.filename).toBe('screenshot.png');

    const sourceFromUrl = BrowserSourceAdapter.fromUrl(
      'https://example.com/stream.m3u8',
      'application/x-mpegURL',
    );
    expect(sourceFromUrl.sourceType).toBe('url');
    expect(sourceFromUrl.uri).toBe('https://example.com/stream.m3u8');
    expect(sourceFromUrl.mimeType).toBe('application/x-mpegURL');
  });

  it('2. analyzes image metadata correctly', async () => {
    const analyzer = new BrowserMediaAnalyzer();
    const source = BrowserSourceAdapter.fromUrl(
      'https://example.com/photo.jpg',
      'image/jpeg',
      204800,
    );

    const analysis = await analyzer.analyze(source, dummyContext);

    expect(analysis.mediaType).toBe('image');
    expect(analysis.mimeType).toBe('image/jpeg');
    expect(analysis.sizeBytes).toBe(204800);
  });

  it('3. analyzes video metadata correctly', async () => {
    const analyzer = new BrowserMediaAnalyzer();
    const source = BrowserSourceAdapter.fromUrl(
      'https://example.com/clip.mp4',
      'video/mp4',
      5000000,
    );

    const analysis = await analyzer.analyze(source, dummyContext);

    expect(analysis.mediaType).toBe('video');
    expect(analysis.mimeType).toBe('video/mp4');
    expect(analysis.sizeBytes).toBe(5000000);
    expect(analysis.framePacing).toBe('unknown');
  });

  it('4. analyzes audio metadata correctly', async () => {
    const analyzer = new BrowserMediaAnalyzer();
    const source = BrowserSourceAdapter.fromUrl(
      'https://example.com/track.mp3',
      'audio/mp3',
      3000000,
    );

    const analysis = await analyzer.analyze(source, dummyContext);

    expect(analysis.mediaType).toBe('audio');
    expect(analysis.mimeType).toBe('audio/mp3');
    expect(analysis.sizeBytes).toBe(3000000);
  });

  it('5. throws structured VmeError on invalid/missing media source', async () => {
    const analyzer = new BrowserMediaAnalyzer();
    const invalidSource = { sourceType: 'custom' } as unknown as MediaSource;

    try {
      await analyzer.analyze(invalidSource, dummyContext);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VmeError);
      const vmeErr = err as VmeError;
      expect(vmeErr.category).toBe('SOURCE');
      expect(vmeErr.code).toBe('ERR_INVALID_MEDIA_SOURCE');
    }
  });

  it('6. respects cancellation abort signal before analysis', async () => {
    const analyzer = new BrowserMediaAnalyzer();
    const source = BrowserSourceAdapter.fromUrl('https://example.com/clip.mp4', 'video/mp4');

    const controller = new AbortController();
    controller.abort();

    const cancelledContext = createOperationContext({
      operationId: createMediaOperationId('op_cancelled'),
      assetId: createMediaAssetId('asset_cancelled'),
      signal: controller.signal,
    });

    await expect(analyzer.analyze(source, cancelledContext)).rejects.toThrow(
      'Operation was cancelled',
    );
  });

  it('7. verifies caller resource ownership is unmutated', async () => {
    const analyzer = new BrowserMediaAnalyzer();
    const source = BrowserSourceAdapter.fromUrl(
      'https://example.com/protected.mp4',
      'video/mp4',
      123456,
    );

    const originalUri = source.uri;
    const originalMime = source.mimeType;

    await analyzer.analyze(source, dummyContext);

    expect(source.uri).toBe(originalUri);
    expect(source.mimeType).toBe(originalMime);
  });
});
