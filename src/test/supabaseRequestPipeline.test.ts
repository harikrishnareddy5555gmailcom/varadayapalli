import { describe, expect, it, vi } from 'vitest';
import { SupabaseRequestPipeline } from '@/lib/supabaseRequestPipeline';

const SUPABASE_REST_URL = 'https://example.supabase.co/rest/v1/posts?select=*';
const SUPABASE_AUTH_URL = 'https://example.supabase.co/auth/v1/user';

function makeOkResponse(body = '[]'): Response {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function makeStatusResponse(status: number, body = '{}'): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
}

describe('SupabaseRequestPipeline', () => {
  it('enforces maxConcurrency and drains queued requests without dropping any', async () => {
    const pipeline = new SupabaseRequestPipeline({ maxConcurrency: 2, failureThreshold: 5 });

    let active = 0;
    let peakActive = 0;
    const resolvers: Array<() => void> = [];

    const mockFetch = vi.fn(async () => {
      active += 1;
      peakActive = Math.max(peakActive, active);
      await new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      active -= 1;
      return makeOkResponse();
    });

    const promises = Array.from({ length: 6 }, (_, idx) =>
      pipeline.execute(`${SUPABASE_REST_URL}&req=${idx}`, undefined, mockFetch as unknown as typeof fetch)
    );

    // Wait a microtask tick so the first 2 start and the remaining 4 queue
    await Promise.resolve();
    expect(peakActive).toBe(2);
    expect(pipeline.getSnapshot().queuedCount).toBe(4);

    // Drain queue wave by wave
    while (resolvers.length > 0) {
      const next = resolvers.shift();
      next?.();
      await new Promise((r) => setTimeout(r, 5));
    }

    const results = await Promise.all(promises);
    expect(results).toHaveLength(6);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(peakActive).toBe(2);
    expect(pipeline.getSnapshot().activeCount).toBe(0);
    expect(pipeline.getSnapshot().queuedCount).toBe(0);
  });

  it('prioritizes auth requests ahead of queued REST requests', async () => {
    const pipeline = new SupabaseRequestPipeline({ maxConcurrency: 1 });
    const executionOrder: string[] = [];
    let releaseFirst!: () => void;

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('first=1')) {
        executionOrder.push('first');
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      } else if (url.includes('/auth/v1/user')) {
        executionOrder.push('auth');
      } else {
        executionOrder.push('rest');
      }
      return makeOkResponse();
    });

    const p1 = pipeline.execute('https://example.supabase.co/rest/v1/posts?first=1', undefined, mockFetch as unknown as typeof fetch);
    const p2 = pipeline.execute('https://example.supabase.co/rest/v1/memories', undefined, mockFetch as unknown as typeof fetch);
    const p3 = pipeline.execute(SUPABASE_AUTH_URL, undefined, mockFetch as unknown as typeof fetch);

    await Promise.resolve();
    releaseFirst();
    await Promise.all([p1, p2, p3]);

    expect(executionOrder).toEqual(['first', 'auth', 'rest']);
  });

  it('opens circuit breaker after threshold outage failures and fails fast with synthetic 503', async () => {
    const pipeline = new SupabaseRequestPipeline({
      failureThreshold: 3,
      baseCooldownMs: 5000,
      jitterRatio: 0,
    });

    const mockFetch = vi.fn(async () => makeStatusResponse(503, '{"code":"PGRST002"}'));

    for (let i = 0; i < 3; i++) {
      const res = await pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);
      expect(res.status).toBe(503);
    }

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(pipeline.getSnapshot().circuitState).toBe('OPEN');

    // While OPEN, non-auth requests fail fast without calling fetch
    const fastFail = await pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);
    expect(fastFail.status).toBe(503);
    expect(fastFail.headers.get('X-Client-Circuit-Breaker')).toBe('OPEN');
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('recovers from OPEN -> HALF_OPEN -> CLOSED when probe succeeds after cooldown', async () => {
    vi.useFakeTimers();
    try {
      const pipeline = new SupabaseRequestPipeline({
        failureThreshold: 2,
        baseCooldownMs: 2000,
        jitterRatio: 0,
      });

      const failingFetch = vi.fn(async () => makeStatusResponse(504));
      await pipeline.execute(SUPABASE_REST_URL, undefined, failingFetch as unknown as typeof fetch);
      await pipeline.execute(SUPABASE_REST_URL, undefined, failingFetch as unknown as typeof fetch);
      expect(pipeline.getSnapshot().circuitState).toBe('OPEN');

      // Advance past cooldown
      vi.advanceTimersByTime(2500);

      const healthyFetch = vi.fn(async () => makeOkResponse('[{"id":1}]'));
      const probeRes = await pipeline.execute(SUPABASE_REST_URL, undefined, healthyFetch as unknown as typeof fetch);
      expect(probeRes.status).toBe(200);
      expect(healthyFetch).toHaveBeenCalledTimes(1);
      expect(pipeline.getSnapshot().circuitState).toBe('CLOSED');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not trip circuit breaker on 4xx client errors', async () => {
    const pipeline = new SupabaseRequestPipeline({ failureThreshold: 2 });
    const mockFetch = vi.fn(async () => makeStatusResponse(404));

    await pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);
    await pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);
    await pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);

    expect(pipeline.getSnapshot().circuitState).toBe('CLOSED');
    expect(pipeline.getSnapshot().consecutiveFailures).toBe(0);
  });

  it('aborts hung requests after requestTimeoutMs', async () => {
    vi.useFakeTimers();
    try {
      const pipeline = new SupabaseRequestPipeline({
        requestTimeoutMs: 500,
        failureThreshold: 3,
      });

      const hangingFetch = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
            });
          })
      );

      const promise = pipeline.execute(SUPABASE_REST_URL, undefined, hangingFetch as unknown as typeof fetch);
      const assertion = expect(promise).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(600);
      await assertion;
      expect(pipeline.getSnapshot().consecutiveFailures).toBe(1);
      expect(pipeline.getSnapshot().activeCount).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('bypasses pipeline for non-Supabase URLs', async () => {
    const pipeline = new SupabaseRequestPipeline({ failureThreshold: 1 });
    const mockFetch = vi.fn(async () => makeOkResponse('ok'));

    const res = await pipeline.execute('https://api.cloudinary.com/v1_1/demo/upload', undefined, mockFetch as unknown as typeof fetch);
    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('deduplicates identical concurrent GET requests via Singleflight and returns cloned bodies', async () => {
    const pipeline = new SupabaseRequestPipeline({ maxConcurrency: 3 });
    let resolveFetch!: () => void;
    const mockFetch = vi.fn(async () => {
      await new Promise<void>((r) => {
        resolveFetch = r;
      });
      return makeOkResponse('[{"id":"v1"}]');
    });

    const p1 = pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);
    const p2 = pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);
    const p3 = pipeline.execute(SUPABASE_REST_URL, undefined, mockFetch as unknown as typeof fetch);

    await Promise.resolve();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(pipeline.getSnapshot().dedupedHits).toBe(2);

    resolveFetch();
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(await r1.json()).toEqual([{ id: 'v1' }]);
    expect(await r2.json()).toEqual([{ id: 'v1' }]);
    expect(await r3.json()).toEqual([{ id: 'v1' }]);
    expect(pipeline.getSnapshot().inFlightDedupeCount).toBe(0);
  });

  it('does not deduplicate POST mutations or GET requests with different auth tokens', async () => {
    const pipeline = new SupabaseRequestPipeline({ maxConcurrency: 4 });
    const mockFetch = vi.fn(async () => makeOkResponse('{"ok":true}'));

    await Promise.all([
      pipeline.execute(SUPABASE_REST_URL, { method: 'POST', body: '{"a":1}' }, mockFetch as unknown as typeof fetch),
      pipeline.execute(SUPABASE_REST_URL, { method: 'POST', body: '{"a":1}' }, mockFetch as unknown as typeof fetch),
      pipeline.execute(SUPABASE_REST_URL, { headers: { Authorization: 'Bearer token-user-aaaa1111' } }, mockFetch as unknown as typeof fetch),
      pipeline.execute(SUPABASE_REST_URL, { headers: { Authorization: 'Bearer token-user-bbbb2222' } }, mockFetch as unknown as typeof fetch),
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(pipeline.getSnapshot().dedupedHits).toBe(0);
  });
});
