import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { UploadProvider } from "@/contexts/UploadContext";

// Safe Console Privacy Sanitizer: removes database keys, JWTs, tokens, secrets, and connection URLs from browser console
(function sanitizeConsole() {
  const sensitiveEnvValues: string[] = [];
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    for (const [k, v] of Object.entries(import.meta.env)) {
      if (typeof v === 'string' && v.length >= 6) {
        if (/key|secret|token|pass|url|project_id/i.test(k) || /eyJ[a-zA-Z0-9_-]+/i.test(v)) {
          sensitiveEnvValues.push(v);
        }
      }
    }
  }

  const SENSITIVE_PATTERNS: RegExp[] = [
    /eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/g, // All JWTs (Supabase anon key / user tokens)
    /sb_publishable_[a-zA-Z0-9_-]+/gi,
    /sb_secret_[a-zA-Z0-9_-]+/gi,
    /apikey=[^&\s'"]+/gi,
    /key=[^&\s'"]+/gi,
    /secret[^:\s]*\s*[:=]\s*['"]?[^'"\s,]+/gi,
    /password[^:\s]*\s*[:=]\s*['"]?[^'"\s,]+/gi,
    /bearer\s+eyJ[a-zA-Z0-9_.-]+/gi,
    /https:\/\/[a-z0-9-]+\.supabase\.co/gi,
  ];

  function scrub(val: any, depth = 0): any {
    if (depth > 6) return '[OBJECT]';
    if (val === null || val === undefined) return val;

    if (typeof val === 'string') {
      let clean = val;
      for (const envVal of sensitiveEnvValues) {
        clean = clean.split(envVal).join('[REDACTED_DB_KEY]');
      }
      for (const pattern of SENSITIVE_PATTERNS) {
        clean = clean.replace(pattern, '[REDACTED]');
      }
      return clean;
    }

    if (val instanceof Error) {
      try {
        val.message = scrub(val.message, depth + 1);
        if (val.stack) val.stack = scrub(val.stack, depth + 1);
        for (const k of Object.keys(val)) {
          if (/key|secret|token|password|auth|jwt|apikey|authorization|url/i.test(k)) {
            (val as any)[k] = '[REDACTED]';
          } else {
            (val as any)[k] = scrub((val as any)[k], depth + 1);
          }
        }
      } catch {}
      return val;
    }

    if (typeof val === 'object') {
      try {
        const isArr = Array.isArray(val);
        const copy: any = isArr ? [] : {};
        for (const k of Object.keys(val)) {
          if (/key|secret|token|password|auth|jwt|apikey|authorization/i.test(k)) {
            copy[k] = '[REDACTED]';
          } else {
            copy[k] = scrub(val[k], depth + 1);
          }
        }
        return copy;
      } catch {
        return '[PROTECTED]';
      }
    }

    return val;
  }

  const origLog = console.log;
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;
  const origDebug = console.debug;

  const shouldSuppress = (args: any[]) => {
    const msg = args.map(a => typeof a === 'string' ? a : (a?.message || a?.stack || JSON.stringify(a || ''))).join(' ');
    return /comment_likes.*403|comment_likes.*404|event_rsvps.*404|create_village_notifications|PGRST301|PGRST116|42P01|startTime.*undefined|reportAllChanges/i.test(msg);
  };

  console.log = (...args: any[]) => {
    if (import.meta.env.PROD) return;
    if (shouldSuppress(args)) return;
    origLog.apply(console, args.map(a => scrub(a)));
  };

  console.info = (...args: any[]) => {
    if (import.meta.env.PROD) return;
    if (shouldSuppress(args)) return;
    origInfo.apply(console, args.map(a => scrub(a)));
  };

  console.warn = (...args: any[]) => {
    if (shouldSuppress(args)) return;
    origWarn.apply(console, args.map(a => scrub(a)));
  };

  console.error = (...args: any[]) => {
    if (shouldSuppress(args)) return;
    origError.apply(console, args.map(a => scrub(a)));
  };

  if (origDebug) {
    console.debug = (...args: any[]) => {
      if (import.meta.env.PROD) return;
      if (shouldSuppress(args)) return;
      origDebug.apply(console, args.map(a => scrub(a)));
    };
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('error', (event) => {
      const msg = `${event.message || ''} ${event.filename || ''} ${event.error?.stack || ''}`;
      if (/startTime|reportAllChanges|comment_likes|event_rsvps|create_village_notifications/i.test(msg)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);

    window.onerror = function (msg, url, lineNo, columnNo, error) {
      const errorStr = `${msg} ${url} ${error?.stack || error?.message || ''}`;
      if (/comment_likes|event_rsvps|create_village_notifications|startTime|reportAllChanges/i.test(errorStr)) {
        return true;
      }
      const containsSensitive = sensitiveEnvValues.some(val => errorStr.includes(val)) || SENSITIVE_PATTERNS.some(p => p.test(errorStr));
      if (containsSensitive) {
        origError.call(console, '[Scrubbed Error]:', scrub(msg), scrub(error));
        return true;
      }
      return false;
    };

    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      const reasonStr = typeof reason === 'string' ? reason : (reason?.message || reason?.stack || JSON.stringify(reason || ''));
      if (/comment_likes|event_rsvps|create_village_notifications|startTime|reportAllChanges/i.test(reasonStr)) {
        event.preventDefault();
        return;
      }
      const containsSensitive = sensitiveEnvValues.some(val => reasonStr.includes(val)) || SENSITIVE_PATTERNS.some(p => p.test(reasonStr));
      if (containsSensitive) {
        event.preventDefault();
        origError.call(console, '[Scrubbed Unhandled Rejection]:', scrub(reason));
      }
    });
  }
})();

createRoot(document.getElementById("root")!).render(
  <UploadProvider>
    <App />
  </UploadProvider>
);
