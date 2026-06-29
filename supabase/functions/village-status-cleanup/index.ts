import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cleanup-source",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getCloudinaryAccounts() {
  return [
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME"),
      apiKey: Deno.env.get("CLOUDINARY_API_KEY"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_1"),
      apiKey: Deno.env.get("CLOUDINARY_API_KEY1"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET1"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_2"),
      apiKey: Deno.env.get("CLOUDINARY_API_KEY2"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET2"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_3"),
      apiKey: Deno.env.get("CLOUDINARY_API_KEY3"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET3"),
    },
  ].filter((account) => account.cloudName && account.apiKey && account.apiSecret);
}

function extractCloudNameFromUrl(url: string) {
  const match = url.match(/res\.cloudinary\.com\/([^/]+)\//);
  return match ? match[1] : null;
}

function extractPublicId(url: string) {
  // Strip query params first (e.g. ?trim_start=5&trim_end=30)
  const cleanUrl = url.split("?")[0];
  const match = cleanUrl.match(/\/(?:image|video|raw|auto)\/upload\/(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/);
  return match ? match[1] : null;
}

function inferResourceType(url: string): "image" | "video" | "raw" {
  if (url.includes("/raw/upload/")) return "raw";
  if (url.includes("/video/upload/")) return "video";
  return "image";
}

async function deleteFromCloudinary(
  publicId: string,
  resourceType: "image" | "video" | "raw",
  cloudName: string,
  apiKey: string,
  apiSecret: string,
): Promise<string> {
  try {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signString = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
    const hashBuffer = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(signString));
    const signature = Array.from(new Uint8Array(hashBuffer))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    const body = new URLSearchParams({
      public_id: publicId,
      timestamp,
      api_key: apiKey,
      signature,
      invalidate: "true",
    });

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
      { method: "POST", body },
    );
    const result = await response.json();
    return result.result ?? "unknown";
  } catch (err) {
    return `error: ${err instanceof Error ? err.message : "unknown"}`;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!serviceRoleKey || !supabaseUrl) {
      return json({ error: "Supabase server environment is missing" }, 500);
    }

    // ── Auth check ────────────────────────────────────────────────────────────
    // Accept either:
    //   1. A pg_cron / server-side call with the service role key as Bearer token
    //   2. An authenticated admin user
    const authHeader = req.headers.get("Authorization");
    const cleanupSource = req.headers.get("x-cleanup-source");
    const isServiceCall = cleanupSource === "pg_cron" ||
      authHeader === `Bearer ${serviceRoleKey}`;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${serviceRoleKey}` } },
    });

    if (!isServiceCall) {
      // Require a valid user who is admin/super_admin
      if (!authHeader?.startsWith("Bearer ")) {
        return json({ error: "Missing authorization token" }, 401);
      }
      const token = authHeader.replace("Bearer ", "");
      const { data: authData, error: authError } = await adminClient.auth.getUser(token);
      const user = authData.user;
      if (authError || !user) return json({ error: authError?.message ?? "Unauthorized" }, 401);

      const { data: roles, error: rolesError } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      if (rolesError) return json({ error: rolesError.message }, 400);

      const roleSet = new Set((roles ?? []).map((entry) => entry.role));
      if (!roleSet.has("super_admin") && !roleSet.has("admin")) {
        return json({ error: "Only admins can run status cleanup" }, 403);
      }
    }

    // ── Fetch expired statuses (skip permanently pinned ones) ─────────────────
    const { data: expiredStatuses, error: statusError } = await adminClient
      .from("village_statuses")
      .select("id, media_url")
      .lt("expires_at", new Date().toISOString())
      // Skip pinned statuses that have no pin_until set (pinned indefinitely)
      .or("is_pinned.eq.false,pin_until.lt." + new Date().toISOString())
      .limit(500);

    if (statusError) return json({ error: statusError.message }, 400);

    const accountMap = new Map(getCloudinaryAccounts().map((account) => [account.cloudName, account]));
    const cloudinaryResults: Record<string, string> = {};
    const cloudinaryErrors: string[] = [];

    // ── Delete from Cloudinary (with per-item error isolation) ────────────────
    for (const status of expiredStatuses ?? []) {
      if (!status.media_url) continue;
      const publicId = extractPublicId(status.media_url);
      const cloudName = extractCloudNameFromUrl(status.media_url);
      if (!publicId || !cloudName || !accountMap.has(cloudName)) continue;
      const account = accountMap.get(cloudName)!;
      const result = await deleteFromCloudinary(
        publicId,
        inferResourceType(status.media_url),
        account.cloudName!,
        account.apiKey!,
        account.apiSecret!,
      );
      cloudinaryResults[publicId] = result;
      if (result.startsWith("error:")) {
        cloudinaryErrors.push(`${publicId}: ${result}`);
      }
    }

    // ── Delete from DB ────────────────────────────────────────────────────────
    const ids = (expiredStatuses ?? []).map((status) => status.id);
    if (ids.length > 0) {
      const { error: deleteError } = await adminClient
        .from("village_statuses")
        .delete()
        .in("id", ids);
      if (deleteError) return json({ error: deleteError.message }, 400);
    }

    return json({
      success: true,
      deletedCount: ids.length,
      cloudinaryResults,
      cloudinaryErrors: cloudinaryErrors.length > 0 ? cloudinaryErrors : undefined,
      source: isServiceCall ? "service" : "user",
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});
