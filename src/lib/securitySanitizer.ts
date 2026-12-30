/**
 * src/lib/securitySanitizer.ts
 *
 * Centralized security sanitizer for Village Connect Hub.
 *
 * Protects against credential and endpoint leaks in the browser console, network errors,
 * unhandled promise rejections, and UI error toasts:
 * 1. Deeply redacts all Supabase URLs (including path and query params).
 * 2. Redacts all JWT tokens (anon keys, user session tokens).
 * 3. Redacts Supabase project references.
 * 4. Redacts Cloudinary API secrets and sensitive headers.
 * 5. Provides safe error sanitization for user-facing toasts and state.
 */

// Regex to match any Supabase URL including domain, path, and query params
const SUPABASE_FULL_URL_REGEX = /https:\/\/[a-z0-9-]+\.supabase\.co[^\s'"\`)\]]*/gi;

// Regex to match any JWT token (header.payload.signature)
const JWT_TOKEN_REGEX = /eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/g;

// Regex to match common sensitive key patterns
const SENSITIVE_PATTERNS: RegExp[] = [
  SUPABASE_FULL_URL_REGEX,
  JWT_TOKEN_REGEX,
  /sb_publishable_[a-zA-Z0-9_-]+/gi,
  /sb_secret_[a-zA-Z0-9_-]+/gi,
  /apikey=[^&\s'"]+/gi,
  /key=[^&\s'"]+/gi,
  /secret[^:\s]*\s*[:=]\s*['"]?[^'"\s,]+/gi,
  /password[^:\s]*\s*[:=]\s*['"]?[^'"\s,]+/gi,
  /bearer\s+eyJ[a-zA-Z0-9_.-]+/gi,
  /bearer\s+[a-zA-Z0-9_.-]{20,}/gi,
];

// Extract known sensitive environment values dynamically at runtime
function getSensitiveEnvValues(): string[] {
  const values: string[] = [];
  try {
    if (typeof import.meta !== "undefined" && import.meta.env) {
      for (const [k, v] of Object.entries(import.meta.env)) {
        if (typeof v === "string" && v.length >= 5) {
          if (
            /key|secret|token|pass|url|project_id/i.test(k) ||
            /eyJ[a-zA-Z0-9_-]+/i.test(v) ||
            /supabase\.co/i.test(v)
          ) {
            values.push(v);
          }
        }
      }
    }
  } catch {
    // Non-fatal if import.meta is unavailable
  }
  return values;
}

const sensitiveEnvValues = getSensitiveEnvValues();

/**
 * Deeply scrubs any string by replacing sensitive URLs, keys, and tokens with safe redactions.
 */
export function redactSensitiveText(text: string): string {
  if (!text || typeof text !== "string") return text;

  let cleaned = text;

  // 1. Scrub full Supabase URLs first (including endpoints, params, and keys)
  cleaned = cleaned.replace(SUPABASE_FULL_URL_REGEX, "[REDACTED_API_ENDPOINT]");

  // 2. Scrub JWT tokens
  cleaned = cleaned.replace(JWT_TOKEN_REGEX, "[REDACTED_AUTH_TOKEN]");

  // 3. Scrub exact known environment values
  for (const envVal of sensitiveEnvValues) {
    if (cleaned.includes(envVal)) {
      cleaned = cleaned.split(envVal).join("[REDACTED_CREDENTIAL]");
    }
  }

  // 4. Scrub remaining sensitive patterns (apikeys, secrets, passwords)
  for (const pattern of SENSITIVE_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[REDACTED]");
  }

  return cleaned;
}

/**
 * Recursively scrubs any object, array, or error to guarantee zero sensitive data exposure.
 */
export function scrubValue(val: unknown, depth = 0): unknown {
  if (depth > 6) return "[OBJECT]";
  if (val === null || val === undefined) return val;

  if (typeof val === "string") {
    return redactSensitiveText(val);
  }

  if (typeof val === "number" || typeof val === "boolean") {
    return val;
  }

  if (val instanceof Error) {
    try {
      const scrubbedErr = new Error(redactSensitiveText(val.message));
      scrubbedErr.name = val.name;
      if (val.stack) {
        scrubbedErr.stack = redactSensitiveText(val.stack);
      }
      for (const k of Object.keys(val)) {
        if (/key|secret|token|password|auth|jwt|apikey|authorization|url/i.test(k)) {
          (scrubbedErr as any)[k] = "[REDACTED]";
        } else {
          (scrubbedErr as any)[k] = scrubValue((val as any)[k], depth + 1);
        }
      }
      return scrubbedErr;
    } catch {
      return new Error("[REDACTED_ERROR]");
    }
  }

  if (Array.isArray(val)) {
    return val.map((item) => scrubValue(item, depth + 1));
  }

  if (typeof val === "object") {
    try {
      const copy: Record<string, unknown> = {};
      for (const k of Object.keys(val as Record<string, unknown>)) {
        if (/key|secret|token|password|auth|jwt|apikey|authorization|url/i.test(k)) {
          copy[k] = "[REDACTED]";
        } else {
          copy[k] = scrubValue((val as Record<string, unknown>)[k], depth + 1);
        }
      }
      return copy;
    } catch {
      return "[PROTECTED_OBJECT]";
    }
  }

  return val;
}

/**
 * Sanitizes any raw database/network error into a safe, friendly user-facing error message.
 * Strips internal Postgres error codes (PGRST*, 42P01), relation names, and backend URLs.
 */
export function sanitizeUserFacingErrorMessage(
  error: unknown,
  fallbackMessage = "An unexpected error occurred. Please try again."
): string {
  if (!error) return fallbackMessage;

  const raw =
    typeof error === "string"
      ? error
      : (error as any)?.message ||
        (error as any)?.error_description ||
        (error as any)?.details ||
        String(error);

  if (!raw || typeof raw !== "string") return fallbackMessage;

  // Check for Postgres/PostgREST internal schemas & codes
  if (
    /relation.*does not exist|violates row-level security|PGRST|42P01|23505|JWT expired|schema.*public/i.test(
      raw
    )
  ) {
    if (/JWT expired|invalid claim/i.test(raw)) {
      return "Your session has expired. Please sign in again.";
    }
    if (/violates row-level security|permission denied/i.test(raw)) {
      return "You do not have permission to perform this action.";
    }
    return fallbackMessage;
  }

  // Scrub any sensitive data before showing to the user
  const clean = redactSensitiveText(raw);
  if (clean.includes("[REDACTED")) {
    return fallbackMessage;
  }

  return clean;
}

import { supabaseRequestPipeline } from './supabaseRequestPipeline';

/**
 * Secure fetch wrapper for Supabase client:
 * Routes all Supabase calls through the concurrency-limited, timeout-guarded,
 * circuit-breaking request pipeline, and redacts sensitive URLs/headers on error.
 */
export async function secureSupabaseFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  // If definitely offline, abort fast to prevent browser-level network error spam
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new TypeError("Failed to fetch: Network is offline");
  }

  try {
    return await supabaseRequestPipeline.execute(input, init, fetch);
  } catch (err: unknown) {
    if (err instanceof Error) {
      err.message = redactSensitiveText(err.message);
      if (err.stack) {
        err.stack = redactSensitiveText(err.stack);
      }
    }
    throw err;
  }
}

/**
 * Known noisy background queries to non-critical auxiliary tables that should be suppressed in console.
 */
function shouldSuppressConsoleNoise(args: unknown[]): boolean {
  const combined = args
    .map((a) =>
      typeof a === "string"
        ? a
        : (a as any)?.message || (a as any)?.stack || JSON.stringify(a || "")
    )
    .join(" ");

  return (
    /comment_likes.*403|comment_likes.*404|event_rsvps.*404|create_village_notifications|PGRST301|PGRST116|42P01|startTime.*undefined|reportAllChanges|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|WebSocket connection to.*failed/i.test(
      combined
    )
  );
}

/**
 * Initializes global console and window error security interceptors.
 * Call this as early as possible in the application bootstrap (main.tsx).
 */
export function initConsoleSecurity(): void {
  if (typeof window === "undefined") return;

  const isProd = Boolean(import.meta.env.PROD);

  const origLog = console.log;
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;
  const origDebug = console.debug;

  // In production, completely silence verbose and diagnostic logging
  console.log = (...args: unknown[]) => {
    if (isProd) return;
    if (shouldSuppressConsoleNoise(args)) return;
    origLog.apply(console, args.map((a) => scrubValue(a)));
  };

  console.info = (...args: unknown[]) => {
    if (isProd) return;
    if (shouldSuppressConsoleNoise(args)) return;
    origInfo.apply(console, args.map((a) => scrubValue(a)));
  };

  console.debug = (...args: unknown[]) => {
    if (isProd) return;
    if (shouldSuppressConsoleNoise(args)) return;
    origDebug.apply(console, args.map((a) => scrubValue(a)));
  };

  console.warn = (...args: unknown[]) => {
    if (shouldSuppressConsoleNoise(args)) return;
    origWarn.apply(console, args.map((a) => scrubValue(a)));
  };

  console.error = (...args: unknown[]) => {
    if (shouldSuppressConsoleNoise(args)) return;
    origError.apply(console, args.map((a) => scrubValue(a)));
  };

  // Intercept window error events
  window.addEventListener(
    "error",
    (event) => {
      const msg = `${event.message || ""} ${event.filename || ""} ${event.error?.stack || ""}`;
      if (shouldSuppressConsoleNoise([msg])) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (
        SUPABASE_FULL_URL_REGEX.test(msg) ||
        JWT_TOKEN_REGEX.test(msg) ||
        sensitiveEnvValues.some((v) => msg.includes(v))
      ) {
        event.preventDefault();
        origError.call(console, "[Protected Error]:", scrubValue(event.error || event.message));
      }
    },
    true
  );

  // Intercept unhandled promise rejections
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const reasonStr =
      typeof reason === "string"
        ? reason
        : (reason as any)?.message || (reason as any)?.stack || JSON.stringify(reason || "");

    if (shouldSuppressConsoleNoise([reasonStr])) {
      event.preventDefault();
      return;
    }

    if (
      SUPABASE_FULL_URL_REGEX.test(reasonStr) ||
      JWT_TOKEN_REGEX.test(reasonStr) ||
      sensitiveEnvValues.some((v) => reasonStr.includes(v))
    ) {
      event.preventDefault();
      origError.call(console, "[Protected Unhandled Rejection]:", scrubValue(reason));
    }
  });
}
