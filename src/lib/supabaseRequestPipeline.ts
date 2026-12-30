/**
 * src/lib/supabaseRequestPipeline.ts
 *
 * Production-grade client-side request pipeline for Supabase HTTP calls.
 * Protects both the client and Supabase origin/PostgREST under heavy load
 * (100–1,000+ concurrent users) and during backend restarts/degradations:
 *
 * 1. Concurrency Limiter & Priority Queue (max 6 in-flight per tab; auth prioritized)
 * 2. Per-request Timeout via AbortController (prevents hung sockets leaking forever)
 * 3. Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN) with exponential jittered cooldown
 *    so clients stop hammering a recovering Supabase server on 502/503/504/52x storms.
 * 4. Observable state emitter for diagnostics / tests.
 */

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface PipelineConfig {
  maxConcurrency: number;
  requestTimeoutMs: number;
  failureThreshold: number;
  baseCooldownMs: number;
  maxCooldownMs: number;
  jitterRatio: number;
}

export interface PipelineSnapshot {
  circuitState: CircuitState;
  activeCount: number;
  queuedCount: number;
  consecutiveFailures: number;
  nextProbeAt: number;
  inFlightDedupeCount: number;
  dedupedHits: number;
}

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  maxConcurrency: 3,
  requestTimeoutMs: 15_000,
  failureThreshold: 3,
  baseCooldownMs: 15_000,
  maxCooldownMs: 60_000,
  jitterRatio: 0.25,
};

const OUTAGE_STATUSES = new Set([500, 502, 503, 504, 520, 521, 522, 523, 524, 525]);

type QueueEntry = {
  priority: number; // lower number = higher priority (0 = auth, 1 = standard)
  run: () => void;
};

type StateListener = (snapshot: PipelineSnapshot) => void;

function extractUrlString(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url || '';
}

function isAuthPriorityRequest(input: RequestInfo | URL): boolean {
  const url = extractUrlString(input);
  return url.includes('/auth/v1/token') || url.includes('/auth/v1/user');
}

function isSupabaseRequest(input: RequestInfo | URL): boolean {
  const url = extractUrlString(input);
  return url.includes('.supabase.co/') || url.includes('/rest/v1/') || url.includes('/auth/v1/');
}

function getRequestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return (input.method || 'GET').toUpperCase();
  }
  return 'GET';
}

function getHeaderValue(headers: HeadersInit | undefined, name: string): string {
  if (!headers) return '';
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.get(name) || '';
  }
  if (Array.isArray(headers)) {
    const match = headers.find(([k]) => k.toLowerCase() === name.toLowerCase());
    return match ? match[1] : '';
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return String(v);
  }
  return '';
}

function buildSingleflightKey(input: RequestInfo | URL, init?: RequestInit): string | null {
  const method = getRequestMethod(input, init);
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (init?.body != null) return null;
  if (init?.signal) return null; // caller owns cancellation semantics
  if (isAuthPriorityRequest(input)) return null;

  const url = extractUrlString(input);
  const auth = getHeaderValue(init?.headers, 'authorization');
  const range = getHeaderValue(init?.headers, 'range');
  const accept = getHeaderValue(init?.headers, 'accept');
  // Include tail of auth token so different user sessions never collide
  const authKey = auth ? auth.slice(-16) : '';
  return `${method}:${url}:${authKey}:${range}:${accept}`;
}

function createSyntheticServiceUnavailableResponse(retryAfterSec: number): Response {
  const body = JSON.stringify({
    code: 'PGRST002',
    message: 'Server is temporarily busy or restarting. Retrying automatically shortly.',
    details: 'Client circuit breaker prevented redundant request during outage.',
    hint: `Retry after ${retryAfterSec}s`,
  });

  return new Response(body, {
    status: 503,
    statusText: 'Service Unavailable',
    headers: {
      'Content-Type': 'application/json',
      'Retry-After': String(retryAfterSec),
      'X-Client-Circuit-Breaker': 'OPEN',
    },
  });
}

export class SupabaseRequestPipeline {
  private config: PipelineConfig;
  private activeCount = 0;
  private queue: QueueEntry[] = [];
  private circuitState: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openCycleCount = 0;
  private nextProbeAt = 0;
  private halfOpenProbeInFlight = false;
  private inFlightGets = new Map<string, Promise<Response>>();
  private dedupedHits = 0;
  private listeners = new Set<StateListener>();

  constructor(config: Partial<PipelineConfig> = {}) {
    this.config = { ...DEFAULT_PIPELINE_CONFIG, ...config };
  }

  public getSnapshot(): PipelineSnapshot {
    return {
      circuitState: this.circuitState,
      activeCount: this.activeCount,
      queuedCount: this.queue.length,
      consecutiveFailures: this.consecutiveFailures,
      nextProbeAt: this.nextProbeAt,
      inFlightDedupeCount: this.inFlightGets.size,
      dedupedHits: this.dedupedHits,
    };
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    if (this.listeners.size === 0) return;
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  public updateConfig(partial: Partial<PipelineConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  public reset(): void {
    this.activeCount = 0;
    this.queue = [];
    this.circuitState = 'CLOSED';
    this.consecutiveFailures = 0;
    this.openCycleCount = 0;
    this.nextProbeAt = 0;
    this.halfOpenProbeInFlight = false;
    this.inFlightGets.clear();
    this.dedupedHits = 0;
    this.emit();
  }

  private computeCooldownMs(): number {
    const exp = Math.min(
      this.config.maxCooldownMs,
      this.config.baseCooldownMs * Math.pow(2, Math.max(0, this.openCycleCount - 1))
    );
    const jitter = exp * this.config.jitterRatio * (Math.random() * 2 - 1);
    return Math.max(1000, Math.round(exp + jitter));
  }

  private recordSuccess(): void {
    if (
      this.circuitState !== 'CLOSED' ||
      this.consecutiveFailures > 0 ||
      this.openCycleCount > 0
    ) {
      this.circuitState = 'CLOSED';
      this.consecutiveFailures = 0;
      this.openCycleCount = 0;
      this.nextProbeAt = 0;
      this.halfOpenProbeInFlight = false;
      this.emit();
    }
  }

  private recordOutageFailure(): void {
    this.consecutiveFailures += 1;

    if (
      this.circuitState === 'HALF_OPEN' ||
      this.consecutiveFailures >= this.config.failureThreshold
    ) {
      this.circuitState = 'OPEN';
      this.openCycleCount += 1;
      this.nextProbeAt = Date.now() + this.computeCooldownMs();
      this.halfOpenProbeInFlight = false;
    }

    this.emit();
  }

  private acquireSlot(priority: number): Promise<() => void> {
    if (this.activeCount < this.config.maxConcurrency) {
      this.activeCount += 1;
      this.emit();
      return Promise.resolve(this.createReleaseFn());
    }

    return new Promise<() => void>((resolve) => {
      const entry: QueueEntry = {
        priority,
        run: () => {
          this.activeCount += 1;
          this.emit();
          resolve(this.createReleaseFn());
        },
      };

      // Insert preserving priority order (0 = auth before 1 = normal)
      let insertIdx = this.queue.length;
      for (let i = 0; i < this.queue.length; i++) {
        if (this.queue[i].priority > priority) {
          insertIdx = i;
          break;
        }
      }
      this.queue.splice(insertIdx, 0, entry);
      this.emit();
    });
  }

  private createReleaseFn(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activeCount = Math.max(0, this.activeCount - 1);
      if (this.activeCount < this.config.maxConcurrency && this.queue.length > 0) {
        const next = this.queue.shift();
        next?.run();
      } else {
        this.emit();
      }
    };
  }

  public async execute(
    input: RequestInfo | URL,
    init?: RequestInit,
    fetchImpl: typeof fetch = fetch
  ): Promise<Response> {
    // Non-Supabase URLs bypass the pipeline untouched
    if (!isSupabaseRequest(input)) {
      return fetchImpl(input, init);
    }

    const isAuth = isAuthPriorityRequest(input);
    const now = Date.now();

    // Singleflight: coalesce identical concurrent idempotent GET/HEAD requests
    const dedupeKey = buildSingleflightKey(input, init);
    if (dedupeKey) {
      const existing = this.inFlightGets.get(dedupeKey);
      if (existing) {
        this.dedupedHits += 1;
        this.emit();
        return existing.then((res) => res.clone());
      }
    }

    // Circuit breaker check (non-auth calls fail fast while OPEN)
    let isProbe = false;
    if (!isAuth && this.circuitState === 'OPEN') {
      if (now >= this.nextProbeAt && !this.halfOpenProbeInFlight) {
        this.circuitState = 'HALF_OPEN';
        this.halfOpenProbeInFlight = true;
        isProbe = true;
        this.emit();
      } else {
        const retryAfterSec = Math.max(1, Math.ceil((this.nextProbeAt - now) / 1000));
        return createSyntheticServiceUnavailableResponse(retryAfterSec);
      }
    } else if (!isAuth && this.circuitState === 'HALF_OPEN') {
      if (this.halfOpenProbeInFlight) {
        const retryAfterSec = 3;
        return createSyntheticServiceUnavailableResponse(retryAfterSec);
      }
      this.halfOpenProbeInFlight = true;
      isProbe = true;
    }

    const executeRequest = async (): Promise<Response> => {
      const release = await this.acquireSlot(isAuth ? 0 : 1);

      const controller = new AbortController();
      const externalSignal = init?.signal;
      const onExternalAbort = () => controller.abort(externalSignal?.reason);

      if (externalSignal) {
        if (externalSignal.aborted) {
          release();
          if (isProbe) this.halfOpenProbeInFlight = false;
          throw externalSignal.reason ?? new DOMException('Aborted', 'AbortError');
        }
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }

      const timeoutId = globalThis.setTimeout(() => {
        controller.abort(new DOMException('Request timed out', 'TimeoutError'));
      }, this.config.requestTimeoutMs);

      try {
        const response = await fetchImpl(input, {
          ...init,
          signal: controller.signal,
        });

        if (OUTAGE_STATUSES.has(response.status)) {
          this.recordOutageFailure();
        } else {
          // Any healthy HTTP response (including 2xx/3xx/4xx) means server is reachable
          this.recordSuccess();
        }

        return response;
      } catch (err: unknown) {
        const isTimeout =
          (err as any)?.name === 'TimeoutError' ||
          (controller.signal.aborted && !externalSignal?.aborted);

        // Don't trip circuit breaker when caller intentionally cancelled
        if (isTimeout) {
          this.recordOutageFailure();
        } else if (!externalSignal?.aborted) {
          this.recordOutageFailure();
        } else if (isProbe) {
          this.halfOpenProbeInFlight = false;
        }

        throw err;
      } finally {
        globalThis.clearTimeout(timeoutId);
        if (externalSignal) {
          externalSignal.removeEventListener('abort', onExternalAbort);
        }
        release();
      }
    };

    if (!dedupeKey) {
      return executeRequest();
    }

    const sharedPromise = executeRequest().finally(() => {
      this.inFlightGets.delete(dedupeKey);
      this.emit();
    });
    this.inFlightGets.set(dedupeKey, sharedPromise);
    this.emit();
    return sharedPromise.then((res) => res.clone());
  }
}

export const supabaseRequestPipeline = new SupabaseRequestPipeline();
