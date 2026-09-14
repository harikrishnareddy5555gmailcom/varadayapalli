/**
 * Universal Media Engine (VME) - Browser Source Adapter
 * Converts browser File, Blob, and URL objects into platform-independent MediaSource contracts.
 * Does not read full files into memory or mutate caller-owned resources.
 */

import { VmeError } from '../errors.js';
import type { MediaPayload, MediaSource } from '../source.js';

export class BrowserBlobPayload implements MediaPayload {
  readonly kind = 'blob' as const;
  readonly sizeBytes: number;
  readonly mimeType?: string;
  readonly blob: Blob;

  constructor(blob: Blob) {
    this.blob = blob;
    this.sizeBytes = blob.size;
    if (blob.type) {
      this.mimeType = blob.type;
    }
  }

  async readRange(start: number, end: number): Promise<Uint8Array> {
    if (start < 0 || end <= start || start >= this.sizeBytes) {
      throw new VmeError({
        category: 'SOURCE',
        code: 'ERR_INVALID_BYTE_RANGE',
        message: `Invalid byte range [${start}, ${end}) for payload size ${this.sizeBytes}`,
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const clampedEnd = Math.min(end, this.sizeBytes);
    const slice = this.blob.slice(start, clampedEnd);
    const buffer = await slice.arrayBuffer();
    return new Uint8Array(buffer);
  }
}

export class BrowserSourceAdapter {
  static fromFile(file: File): MediaSource {
    return {
      sourceType: 'browser_file',
      filename: file.name,
      ...(file.type ? { mimeType: file.type } : {}),
      sizeBytes: file.size,
      metadata: {
        lastModified: file.lastModified,
      },
      payload: new BrowserBlobPayload(file),
    };
  }

  static fromBlob(blob: Blob, filename?: string): MediaSource {
    return {
      sourceType: 'blob',
      ...(filename !== undefined ? { filename } : {}),
      ...(blob.type ? { mimeType: blob.type } : {}),
      sizeBytes: blob.size,
      payload: new BrowserBlobPayload(blob),
    };
  }

  static fromUrl(url: string, mimeType?: string, sizeBytes?: number): MediaSource {
    return {
      sourceType: 'url',
      uri: url,
      ...(mimeType !== undefined ? { mimeType } : {}),
      ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    };
  }

  static extractBlob(payload?: MediaPayload): Blob | undefined {
    if (!payload) return undefined;
    if (payload instanceof BrowserBlobPayload) {
      return payload.blob;
    }
    if ('blob' in payload && (payload as { blob: unknown }).blob instanceof Blob) {
      return (payload as { blob: Blob }).blob;
    }
    return undefined;
  }
}
