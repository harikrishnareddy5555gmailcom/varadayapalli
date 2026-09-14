import { describe, expect, it, vi } from 'vitest';
import { BrowserCapabilityDetector } from './index.js';

describe('VME Capability Detector', () => {
  it('1. detects capabilities in default / Node environment safely without throwing', async () => {
    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    expect(caps).toBeDefined();
    expect(typeof caps.hasWebCodecs).toBe('boolean');
    expect(typeof caps.hasWebWorkers).toBe('boolean');
    expect(typeof caps.hasOffscreenCanvas).toBe('boolean');
    expect(typeof caps.hasWasm).toBe('boolean');
    expect(Array.isArray(caps.supportedEncoders)).toBe(true);
    expect(Array.isArray(caps.supportedDecoders)).toBe(true);
  });

  it('2. detects Web Worker availability when Worker exists on globalThis', async () => {
    vi.stubGlobal('Worker', class MockWorker {});

    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    expect(caps.hasWebWorkers).toBe(true);
    vi.unstubAllGlobals();
  });

  it('3. detects WebCodecs availability when VideoDecoder & VideoEncoder exist', async () => {
    vi.stubGlobal('VideoDecoder', class {});
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('AudioDecoder', class {});
    vi.stubGlobal('AudioEncoder', class {});

    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    expect(caps.hasWebCodecs).toBe(true);
    expect(caps.supportedEncoders.length).toBeGreaterThan(0);

    vi.unstubAllGlobals();
  });

  it('4. detects OffscreenCanvas availability', async () => {
    vi.stubGlobal('OffscreenCanvas', class {});

    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    expect(caps.hasOffscreenCanvas).toBe(true);
    vi.unstubAllGlobals();
  });

  it('5. handles Network Information API unavailable case gracefully', async () => {
    vi.stubGlobal('navigator', {});

    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    expect(caps.networkType).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('6. handles Battery API unavailable case gracefully', async () => {
    vi.stubGlobal('navigator', { getBattery: undefined });

    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    expect(caps.batteryLevel).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('7. verifies Battery API detection when supported', async () => {
    vi.stubGlobal('navigator', {
      getBattery: vi.fn().mockResolvedValue({ level: 0.85 }),
    });

    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    expect(caps.batteryLevel).toBe(0.85);
    vi.unstubAllGlobals();
  });

  it('8. verifies 100% JSON capability profile serialization', async () => {
    const detector = new BrowserCapabilityDetector();
    const caps = await detector.detect();

    const jsonStr = JSON.stringify(caps);
    const parsed = JSON.parse(jsonStr);

    expect(parsed.hasWebCodecs).toBe(caps.hasWebCodecs);
    expect(parsed.hardwareAcceleration).toBe(caps.hardwareAcceleration);
  });
});
