/**
 * Universal Media Engine (VME) - Media Storage Port
 * Dependency inversion port interface for media storage and upload adapters.
 */

import type { OutputPayload } from '../source.js';

export interface UploadMetadata {
  readonly filename?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly sizeBytes?: number | undefined;
  readonly [key: string]: unknown;
}

export interface UploadResult {
  readonly status: 'success' | 'failed' | 'cancelled';
  readonly remoteUri?: string | undefined;
  readonly bytesTransferred?: number | undefined;
  readonly totalBytes?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly error?: Error | undefined;
}

export interface MediaStorageAdapter {
  readonly id: string;
  upload(
    payload: OutputPayload,
    metadata: UploadMetadata,
    signal?: AbortSignal,
  ): Promise<UploadResult>;
}
