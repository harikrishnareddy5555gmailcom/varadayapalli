/**
 * Universal Media Engine (VME) - Segment Response (V2.8)
 * Response contract for streaming segment delivery.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

export interface SegmentResponse {
  readonly requestId: string;
  readonly isSuccessful: boolean;
  readonly statusCode: number;
  readonly payload?: ArrayBuffer | Uint8Array | undefined;
  readonly byteLength: number;
  readonly durationMs: number;
  readonly error?: string | undefined;
}
