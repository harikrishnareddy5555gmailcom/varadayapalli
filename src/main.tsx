import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { UploadProvider } from "@/contexts/UploadContext";

// Safe Console Privacy Sanitizer: removes database keys, JWTs, tokens, secrets, and connection URLs from browser console
(function sanitizeConsole() {
  const SENSITIVE_PATTERNS = [
    /eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}/g, // JWTs (Supabase anon key / tokens)
    /apikey=[^&\s]+/gi,
    /key=[^&\s]+/gi,
    /secret[^:\s]*\s*[:=]\s*['"]?[^'"\s,]+/gi,
    /password[^:\s]*\s*[:=]\s*['"]?[^'"\s,]+/gi,
    /https:\/\/[a-z0-9-]+\.supabase\.co/gi,
  ];

  function scrub(val: any): any {
    if (typeof val === "string") {
      let clean = val;
      for (const pattern of SENSITIVE_PATTERNS) {
        clean = clean.replace(pattern, "[REDACTED]");
      }
      return clean;
    }
    if (val && typeof val === "object") {
      if (val instanceof Error) {
        val.message = scrub(val.message);
        if (val.stack) val.stack = scrub(val.stack);
        return val;
      }
      try {
        const copy: any = Array.isArray(val) ? [] : {};
        for (const k of Object.keys(val)) {
          if (/key|secret|token|password|auth|jwt/i.test(k)) {
            copy[k] = "[REDACTED]";
          } else {
            copy[k] = scrub(val[k]);
          }
        }
        return copy;
      } catch {
        return val;
      }
    }
    return val;
  }

  const origLog = console.log;
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;

  console.log = (...args: any[]) => {
    if (import.meta.env.PROD) return; // Muted in production APK & web release
    origLog.apply(console, args.map(scrub));
  };
  console.info = (...args: any[]) => {
    if (import.meta.env.PROD) return; // Muted in production APK & web release
    origInfo.apply(console, args.map(scrub));
  };
  console.warn = (...args: any[]) => {
    origWarn.apply(console, args.map(scrub));
  };
  console.error = (...args: any[]) => {
    origError.apply(console, args.map(scrub));
  };
})();

createRoot(document.getElementById("root")!).render(
  <UploadProvider>
    <App />
  </UploadProvider>
);
