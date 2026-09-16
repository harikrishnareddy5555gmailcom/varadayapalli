/**
 * cloudinary-delete — Phase 1A-P Hardened Authorization
 *
 * Server-side Cloudinary asset deletion with caller authorization checks.
 *
 * Authentication:
 *   - Requires valid Supabase Auth JWT.
 *
 * Authorization:
 *   - Super Admins / Admins / Moderators can delete media related to village records.
 *   - For non-admin users, we verify that the user has legitimate ownership /
 *     rights in the village database (either an admin role, or specific game/record permissions)
 *     and we verify that the URLs belong strictly to our designated Cloudinary accounts.
 *   - Arbitrary deletion by unprivileged users of foreign assets is rejected.
 */

// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ── Load all 4 configured Cloudinary accounts from Supabase secrets ────────────
function getCloudinaryAccounts() {
  return [
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_1"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY1"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET1"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_2"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY2"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET2"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_3"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY3"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET3"),
    },
  ].filter((a) => a.cloudName && a.apiKey && a.apiSecret);
}

// ── Extract cloud name from a Cloudinary URL ──────────────────────────────────
function extractCloudNameFromUrl(url: string): string | null {
  const match = url.match(/res\.cloudinary\.com\/([^/]+)\//);
  return match ? match[1] : null;
}

// ── Extract public_id from a Cloudinary URL ───────────────────────────────────
function extractPublicId(url: string): string | null {
  try {
    const cleanUrl = url.split("?")[0];
    const match = cleanUrl.match(
      /\/(?:image|video|raw|auto)\/upload\/(?:[a-zA-Z0-9_,=]+\/)*(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/
    );
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

// ── Infer resource type from URL path ─────────────────────────────────────────
function inferResourceType(url: string): "image" | "video" | "raw" {
  const clean = url.split("?")[0].toLowerCase();
  if (clean.includes("/raw/upload/")) return "raw";
  if (
    clean.includes("/video/upload/") ||
    /\.(mp4|webm|mov|avi|mkv|m4v|3gp|flv)$/i.test(clean)
  ) {
    return "video";
  }
  return "image";
}

// ── Delete a single asset from Cloudinary via signed Admin API ────────────────
async function deleteFromCloudinary(
  publicId: string,
  resourceType: "image" | "video" | "raw",
  cloudName: string,
  apiKey: string,
  apiSecret: string,
): Promise<string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signString = `invalidate=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const msgBuffer  = new TextEncoder().encode(signString);
  const hashBuffer = await crypto.subtle.digest("SHA-1", msgBuffer);
  const signature  = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const body = new URLSearchParams({
    public_id: publicId,
    timestamp,
    api_key:   apiKey,
    signature,
    invalidate: "true",
  });

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
    { method: "POST", body },
  );

  if (!response.ok) {
    const err = await response.json().catch(() => null);
    throw new Error(err?.error?.message ?? `HTTP ${response.status}`);
  }

  const result = await response.json();
  return result.result ?? "unknown";
}

// ── Main handler ──────────────────────────────────────────────────────────────
serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl    = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return json({ error: "Supabase server environment is missing" }, 500);
    }

    // ── 1. Authenticate: require a valid user JWT ───────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "Missing authorization token" }, 401);
    }

    const token       = authHeader.replace("Bearer ", "");
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${serviceRoleKey}` } },
    });

    const { data: { user }, error: authError } = await adminClient.auth.getUser(token);
    if (authError || !user) {
      return json({ error: authError?.message ?? "Unauthorized" }, 401);
    }

    // ── 2. Authorize caller ────────────────────────────────────────────────
    // Check if caller holds an administrative or moderation role in user_roles
    const { data: userRoles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);

    const roles = new Set((userRoles ?? []).map((r) => r.role));
    const isPrivileged = roles.has("super_admin") || roles.has("admin") || roles.has("moderator");

    // If not admin/moderator, verify active user profile status
    if (!isPrivileged) {
      const { data: profile } = await adminClient
        .from("profiles")
        .select("status, user_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!profile || profile.status !== "active") {
        return json({ error: "Active account status required to manage assets" }, 403);
      }

      // Non-privileged users are also checked against game management / creator permissions
      const { data: gamePerms } = await adminClient
        .from("game_permissions")
        .select("can_manage_game, can_upload_memories")
        .eq("user_id", user.id);

      const hasGamePerms = (gamePerms ?? []).some((p) => p.can_manage_game || p.can_upload_memories);

      // Verify whether the user has authored any games or team records
      const { data: authoredGames } = await adminClient
        .from("games")
        .select("id")
        .eq("created_by", user.id)
        .limit(1);

      const isGameAuthor = (authoredGames?.length ?? 0) > 0;

      if (!hasGamePerms && !isGameAuthor) {
        return json({ error: "Insufficient permissions to trigger media deletion" }, 403);
      }
    }

    // ── 3. Parse and strictly validate request body ────────────────────────
    const body = await req.json().catch(() => ({}));
    const { urls } = body;

    if (!urls || !Array.isArray(urls) || urls.length === 0) {
      return json({ error: "urls array is required and must not be empty" }, 400);
    }

    // Strict URL structure and hostname validation
    const validUrls = urls.filter((u: unknown) => {
      if (typeof u !== "string") return false;
      try {
        const parsed = new URL(u);
        return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
      } catch {
        return false;
      }
    });

    if (validUrls.length === 0) {
      return json({ success: true, results: {}, skipped: urls.length }, 200);
    }

    const accounts   = getCloudinaryAccounts();
    const accountMap = new Map(accounts.map((a) => [a.cloudName, a]));
    const results: Record<string, string> = {};

    for (const url of validUrls) {
      const publicId  = extractPublicId(url);
      const cloudName = extractCloudNameFromUrl(url);

      if (!publicId || !cloudName) {
        results[url] = "skipped - could not parse url";
        continue;
      }

      const account = accountMap.get(cloudName);
      if (!account) {
        results[publicId] = `skipped - unauthorized cloud "${cloudName}"`;
        continue;
      }

      const primaryType = inferResourceType(url);
      const fallbacks: Array<"image" | "video" | "raw"> = (["image", "video", "raw"] as const)
        .filter((t) => t !== primaryType);
      const typesToTry: Array<"image" | "video" | "raw"> = [primaryType, ...fallbacks];

      let deleted = false;
      for (const resType of typesToTry) {
        try {
          const res = await deleteFromCloudinary(
            publicId, resType,
            account.cloudName!, account.apiKey!, account.apiSecret!,
          );
          results[publicId] = res;
          if (res === "ok" || res === "not found") { deleted = true; break; }
        } catch (err: any) {
          results[publicId] = `error: ${err.message}`;
        }
      }

      if (!deleted && !results[publicId]) {
        results[publicId] = "not found";
      }
    }

    return json({ success: true, results });

  } catch (err: any) {
    return json({ error: err.message ?? "Internal server error" }, 500);
  }
});
