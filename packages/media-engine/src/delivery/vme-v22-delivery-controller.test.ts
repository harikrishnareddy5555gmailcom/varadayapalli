import { describe, expect, it } from 'vitest';
import { DeliveryController } from './delivery-controller.js';
import type { DeliveryRequest, DeliveryResponse, DeliverySourceAdapter } from './ports/delivery-source.port.js';
import { VmeError } from '../errors.js';

class MockDeliverySourceAdapter implements DeliverySourceAdapter {
  public requestCount = 0;
  public failAttempts = 0;
  public isDisposed = false;

  async requestRange(request: DeliveryRequest): Promise<DeliveryResponse> {
    this.requestCount++;
    if (this.failAttempts > 0) {
      this.failAttempts--;
      throw new Error('Simulated network connection drop');
    }

    const length = (request.endByte ?? 1023) - (request.startByte ?? 0) + 1;
    const bytes = new Uint8Array(length).fill(42);

    return {
      bytes,
      totalSizeBytes: 10_000_000,
      mimeType: 'video/mp4',
      durationMs: 50,
      status: 206,
    };
  }

  async dispose(): Promise<void> {
    this.isDisposed = true;
  }
}

describe('VME V2.2: DeliveryController Integration & Telemetry Suite', () => {
  it('TEST 1: evaluates buffer health and emits typed buffer events and telemetry', () => {
    const controller = new DeliveryController({
      bufferConfig: { minBufferSeconds: 2.0, criticalThresholdSeconds: 0.5 },
    });

    const events: string[] = [];
    controller.on('bufferlow', (e) => events.push(`low:${e.bufferedAheadSeconds.toFixed(1)}s`));
    controller.on('buffercritical', (e) => events.push(`critical:${e.bufferedAheadSeconds.toFixed(1)}s`));

    // 1. Healthy buffer (5s)
    const healthy = controller.evaluateBuffer({ bufferedAheadSeconds: 5.0, playbackState: 'PLAYING' });
    expect(healthy.decision).toBe('BUFFER_ENOUGH');
    expect(events.length).toBe(0);

    // 2. Low buffer (1.2s)
    const low = controller.evaluateBuffer({ bufferedAheadSeconds: 1.2, playbackState: 'PLAYING' });
    expect(low.decision).toBe('BUFFER_LOW');
    expect(events).toContain('low:1.2s');

    // 3. Critical buffer (0.3s)
    const critical = controller.evaluateBuffer({ bufferedAheadSeconds: 0.3, playbackState: 'PLAYING' });
    expect(critical.decision).toBe('BUFFER_CRITICAL');
    expect(events).toContain('critical:0.3s');

    const telemetry = controller.getTelemetry();
    expect(telemetry.bufferLowEvents).toBe(1);
    expect(telemetry.bufferCriticalEvents).toBe(1);
  });

  it('TEST 2: records transfer samples and updates throughput estimation events', () => {
    const controller = new DeliveryController({
      throughputConfig: { minDurationMs: 10, minBytes: 100 },
    });

    let lastThroughputUpdate = 0;
    controller.on('throughputupdate', (e) => {
      lastThroughputUpdate = e.estimatedBps;
    });

    controller.recordTransferSample(125_000, 100); // 10 Mbps
    expect(lastThroughputUpdate).toBe(10_000_000);

    const snapshot = controller.getNetworkSnapshot();
    expect(snapshot.estimatedThroughputBps).toBe(10_000_000);
    expect(snapshot.confidence).toBe(0.1);
  });

  it('TEST 3: executes range request with bounded retry on transient failure', async () => {
    const adapter = new MockDeliverySourceAdapter();
    adapter.failAttempts = 2; // Fails twice, succeeds on 3rd attempt

    const controller = new DeliveryController({
      sourceAdapter: adapter,
      retryConfig: { maxRetries: 3, initialBackoffMs: 10, maxBackoffMs: 50 },
    });

    const successEvents: string[] = [];
    controller.on('deliverysuccess', (e) => successEvents.push(e.uri));

    const response = await controller.requestRange({
      uri: 'https://cdn.example.com/video.mp4',
      startByte: 0,
      endByte: 2047,
    });

    expect(response.status).toBe(206);
    expect(response.bytes.byteLength).toBe(2048);
    expect(adapter.requestCount).toBe(3); // 2 failures + 1 success
    expect(successEvents).toContain('https://cdn.example.com/video.mp4');

    const telemetry = controller.getTelemetry();
    expect(telemetry.totalRequests).toBe(1);
    expect(telemetry.totalBytesReceived).toBe(2048);
    expect(telemetry.failedRequests).toBe(0);
  });

  it('TEST 4: aborts range request cleanly via AbortSignal without retrying', async () => {
    const adapter = new MockDeliverySourceAdapter();
    adapter.failAttempts = 5;

    const controller = new DeliveryController({
      sourceAdapter: adapter,
      retryConfig: { maxRetries: 3, initialBackoffMs: 100, maxBackoffMs: 200 },
    });

    const controllerAbort = new AbortController();
    controllerAbort.abort(); // Pre-aborted

    await expect(
      controller.requestRange({
        uri: 'https://cdn.example.com/video.mp4',
        signal: controllerAbort.signal,
      }),
    ).rejects.toThrow();
  });

  it('TEST 5: cleanly disposes adapter, policies, and rejects operations after disposal', async () => {
    const adapter = new MockDeliverySourceAdapter();
    const controller = new DeliveryController({ sourceAdapter: adapter });

    await controller.dispose();
    expect(adapter.isDisposed).toBe(true);

    expect(() => {
      controller.evaluateBuffer({ bufferedAheadSeconds: 5.0, playbackState: 'PLAYING' });
    }).toThrow(VmeError);

    await expect(
      controller.requestRange({ uri: 'https://example.com/test.mp4' }),
    ).rejects.toThrow(VmeError);
  });
});
