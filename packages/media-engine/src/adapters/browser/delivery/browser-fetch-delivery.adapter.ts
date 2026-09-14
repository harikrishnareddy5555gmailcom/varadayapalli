/**
 * Universal Media Engine (VME) - Browser Fetch Delivery Adapter (V2.2)
 * Concrete DeliverySourceAdapter implementation using standard fetch and HTTP range requests.
 */

import type { DeliveryRequest, DeliveryResponse, DeliverySourceAdapter } from '../../../delivery/ports/delivery-source.port.js';
import { VmeError } from '../../../errors.js';

export class BrowserFetchDeliveryAdapter implements DeliverySourceAdapter {
  private _isDisposed = false;

  async requestRange(request: DeliveryRequest): Promise<DeliveryResponse> {
    if (this._isDisposed) {
      throw new VmeError({
        category: 'NETWORK',
        code: 'ERR_DELIVERY_ADAPTER_DISPOSED',
        message: 'BrowserFetchDeliveryAdapter has been disposed',
        isRetryable: false,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }

    const headers: Record<string, string> = {
      ...(request.headers ?? {}),
    };

    if (request.startByte !== undefined && request.endByte !== undefined) {
      headers['Range'] = `bytes=${request.startByte}-${request.endByte}`;
    } else if (request.startByte !== undefined) {
      headers['Range'] = `bytes=${request.startByte}-`;
    }

    const startTime = Date.now();

    try {
      const fetchInit: RequestInit = request.signal
        ? { headers, signal: request.signal }
        : { headers };
      const response = await fetch(request.uri, fetchInit);

      if (!response.ok && response.status !== 206) {
        throw new VmeError({
          category: 'NETWORK',
          code: 'ERR_HTTP_DELIVERY_FAILED',
          message: `HTTP delivery request failed with status ${response.status}: ${response.statusText}`,
          isRetryable: response.status >= 500 || response.status === 429,
          hasFallback: false,
          timestamp: new Date().toISOString(),
        });
      }

      const arrayBuf = await response.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const durationMs = Math.max(1, Date.now() - startTime);

      let totalSizeBytes: number | undefined;
      const contentRange = response.headers.get('content-range');
      if (contentRange) {
        const match = contentRange.match(/\/(\d+)$/);
        if (match && match[1]) {
          totalSizeBytes = parseInt(match[1], 10);
        }
      }

      return {
        bytes,
        totalSizeBytes,
        mimeType: response.headers.get('content-type') ?? undefined,
        durationMs,
        status: response.status,
      };
    } catch (err) {
      if (err instanceof VmeError) {
        throw err;
      }
      throw new VmeError({
        category: 'NETWORK',
        code: 'ERR_FETCH_DELIVERY_ERROR',
        message: `Fetch delivery request failed: ${err instanceof Error ? err.message : String(err)}`,
        isRetryable: true,
        hasFallback: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  async dispose(): Promise<void> {
    this._isDisposed = true;
  }
}
