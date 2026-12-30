import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  redactSensitiveText,
  scrubValue,
  sanitizeUserFacingErrorMessage,
  secureSupabaseFetch,
  initConsoleSecurity,
} from "@/lib/securitySanitizer";

describe("Security Sanitizer & Console Leak Prevention Suite", () => {
  describe("1. Text Redaction Engine", () => {
    it("redacts full Supabase URLs with paths and query parameters", () => {
      const raw =
        "Failed request: https://vwuwhqchylhghkcjkyou.supabase.co/rest/v1/posts?select=id,caption&apikey=test-key";
      const result = redactSensitiveText(raw);
      expect(result).not.toContain("https://vwuwhqchylhghkcjkyou.supabase.co");
      expect(result).not.toContain("rest/v1/posts");
      expect(result).toContain("[REDACTED_API_ENDPOINT]");
    });

    it("redacts JWT tokens (anon keys, session bearer tokens)", () => {
      const jwt =
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ3dXdocWNoeWxoZ2hrY2preW91Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MjQyODksImV4cCI6MjA4OTQwMDI4OX0.vSnf2qm77_dMC2k5FTbbfwsH-ha_VNwWOQjWr_rkj5s";
      const raw = `Authorization: Bearer ${jwt}`;
      const result = redactSensitiveText(raw);
      expect(result).not.toContain("vSnf2qm77_dMC2k5FTbbfwsH");
      expect(result).toContain("[REDACTED_AUTH_TOKEN]");
    });

    it("redacts query param apikey and secrets", () => {
      const raw = "https://example.com/api?apikey=sb_publishable_abcdef123456&secret=my_secret_key";
      const result = redactSensitiveText(raw);
      expect(result).not.toContain("sb_publishable_abcdef123456");
      expect(result).not.toContain("my_secret_key");
    });
  });

  describe("2. Recursive Value Scrubbing (scrubValue)", () => {
    it("scrubs string values inside nested objects", () => {
      const payload = {
        meta: {
          url: "https://vwuwhqchylhghkcjkyou.supabase.co/storage/v1/object",
          token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
        },
      };

      const cleaned = scrubValue(payload) as any;
      expect(cleaned.meta.url).toBe("[REDACTED]");
      expect(cleaned.meta.token).toBe("[REDACTED]");
    });

    it("deeply scrubs Error objects including message and stack trace", () => {
      const err = new Error(
        "NetworkError when attempting to fetch https://vwuwhqchylhghkcjkyou.supabase.co/rest/v1/village_statuses"
      );
      err.stack =
        "Error: fetch failed\n  at fetch (https://vwuwhqchylhghkcjkyou.supabase.co/rest/v1/village_statuses)";

      const scrubbed = scrubValue(err) as Error;
      expect(scrubbed.message).not.toContain("https://vwuwhqchylhghkcjkyou.supabase.co");
      expect(scrubbed.message).toContain("[REDACTED_API_ENDPOINT]");
      expect(scrubbed.stack).not.toContain("https://vwuwhqchylhghkcjkyou.supabase.co");
      expect(scrubbed.stack).toContain("[REDACTED_API_ENDPOINT]");
    });
  });

  describe("3. User-Facing Error Message Sanitization", () => {
    it("converts row-level security error into safe permission message", () => {
      const raw = "new row violates row-level security policy for table village_statuses";
      const msg = sanitizeUserFacingErrorMessage(raw);
      expect(msg).toBe("You do not have permission to perform this action.");
    });

    it("converts JWT expired error into session expired message", () => {
      const raw = "JWT expired: token has expired at timestamp 1700000000";
      const msg = sanitizeUserFacingErrorMessage(raw);
      expect(msg).toBe("Your session has expired. Please sign in again.");
    });

    it("masks internal Postgres missing relation errors with fallback", () => {
      const raw = 'relation "public.comment_likes" does not exist (code 42P01)';
      const msg = sanitizeUserFacingErrorMessage(raw);
      expect(msg).toBe("An unexpected error occurred. Please try again.");
    });

    it("preserves safe business error messages", () => {
      const safe = "File size must be under 50 MB.";
      const msg = sanitizeUserFacingErrorMessage(safe);
      expect(msg).toBe(safe);
    });
  });

  describe("4. Secure Supabase Fetch Wrapper", () => {
    it("redacts error messages when network fetch throws", async () => {
      const mockFetch = vi.fn().mockRejectedValue(
        new Error("TypeError: Failed to fetch https://vwuwhqchylhghkcjkyou.supabase.co/rest/v1/users")
      );
      vi.stubGlobal("fetch", mockFetch);

      await expect(
        secureSupabaseFetch("https://vwuwhqchylhghkcjkyou.supabase.co/rest/v1/users")
      ).rejects.toThrow("[REDACTED_API_ENDPOINT]");

      vi.unstubAllGlobals();
    });
  });

  describe("5. Console Interception & Production Mode", () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it("intercepts console.error and scrubs sensitive tokens", () => {
      const rawErrorSpy = vi.spyOn(console, "error");
      initConsoleSecurity();

      const sensitiveLog =
        "Unhandled error at https://vwuwhqchylhghkcjkyou.supabase.co/functions/v1/test";
      console.error(sensitiveLog);

      expect(rawErrorSpy).toHaveBeenCalled();
      const lastCallArg = rawErrorSpy.mock.calls[rawErrorSpy.mock.calls.length - 1][0];
      expect(lastCallArg).not.toContain("https://vwuwhqchylhghkcjkyou.supabase.co");
      expect(lastCallArg).toContain("[REDACTED_API_ENDPOINT]");
    });
  });
});
