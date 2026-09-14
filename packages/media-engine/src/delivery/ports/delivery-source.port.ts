/**
 * Universal Media Engine (VME) - Delivery Source Port (V2.2)
 * Framework-independent port for media delivery and range-based data fetching.
 * Clean of browser DOM, vendor CDN, or streaming protocol specifics.
 */

export interface DeliveryRequest {
  readonly uri: string;
  readonly startByte?: number | undefined;
  readonly endByte?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

export interface DeliveryResponse {
  readonly bytes: Uint8Array;
  readonly totalSizeBytes?: number | undefined;
  readonly mimeType?: string | undefined;
  readonly durationMs: number;
  readonly status: number;
}

export interface DeliverySourceAdapter {
  requestRange(request: DeliveryRequest): Promise<DeliveryResponse>;
  dispose(): Promise<void>;
}
