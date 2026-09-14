/**
 * Universal Media Engine (VME) - MediaSource Contract
 * Framework-independent descriptor for source media inputs.
 */

export type MediaSourceType =
  'browser_file' | 'blob' | 'url' | 'storage_object' | 'camera_capture' | 'stream' | 'custom';

export interface ByteReadablePayload {
  readRange(start: number, end: number): Promise<Uint8Array>;
}

export type MediaPayloadKind = 'blob' | 'stream' | 'buffer' | 'custom';

export interface MediaPayload extends ByteReadablePayload {
  readonly kind: MediaPayloadKind;
  readonly sizeBytes?: number;
  readonly mimeType?: string;
}

export type OutputPayloadKind = 'blob' | 'stream' | 'buffer' | 'file_handle' | 'custom';

export interface OutputPayload extends ByteReadablePayload {
  readonly kind: OutputPayloadKind;
  readonly sizeBytes: number;
  readonly mimeType: string;
  getStream?(): ReadableStream<Uint8Array>;
  dispose?(): Promise<void> | void;
}

export interface MediaSource {
  readonly sourceType: MediaSourceType;
  readonly uri?: string;
  readonly mimeType?: string;
  readonly sizeBytes?: number;
  readonly filename?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly payload?: MediaPayload;
}
