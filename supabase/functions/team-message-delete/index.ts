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
  const match = url.match(/\/(?:image|video|raw|auto)\/upload\/(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/);
  return match ? match[1] : null;
}

async function deleteFromCloudinary(
  publicId: string,
  resourceType: "image" | "video" | "raw",
  cloudName: string,
  apiKey: string,
  apiSecret: string,
) {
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
  });

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
    { method: "POST", body },
  );
  const result = await response.json();
  return result.result ?? "unknown";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");

    if (!serviceRoleKey || !supabaseUrl) {
      return json({ error: "Supabase server environment is missing" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "Missing authorization token" }, 401);
    }

    const token = authHeader.replace("Bearer ", "");
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${serviceRoleKey}` } },
    });

    const { data: authData, error: authError } = await adminClient.auth.getUser(token);
    const user = authData.user;

    if (authError || !user) {
      return json({ error: authError?.message ?? "Unauthorized" }, 401);
    }

    const { messageId, mediaId } = await req.json();
    if (!messageId && !mediaId) {
      return json({ error: "messageId or mediaId is required" }, 400);
    }

    const { data: roles, error: rolesError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);

    if (rolesError) return json({ error: rolesError.message }, 400);
    const roleSet = new Set((roles ?? []).map((entry) => entry.role));

    // ── CASE 1: Delete Team Media ───────────────────────────────────────────────
    if (mediaId) {
      const { data: media, error: mediaError } = await adminClient
        .from("team_media")
        .select("id, uploader_id, media_url")
        .eq("id", mediaId)
        .maybeSingle();

      if (mediaError) return json({ error: mediaError.message }, 400);
      if (!media) return json({ error: "Media not found" }, 404);

      const canDelete =
        media.uploader_id === user.id ||
        roleSet.has("super_admin") ||
        roleSet.has("admin") ||
        roleSet.has("moderator");

      if (!canDelete) {
        return json({ error: "You do not have permission to delete this media" }, 403);
      }

      const cloudinaryResults: Record<string, string> = {};
      if (media.media_url) {
        const publicId = extractPublicId(media.media_url);
        const cloudName = extractCloudNameFromUrl(media.media_url);
        const accountMap = new Map(getCloudinaryAccounts().map((account) => [account.cloudName, account]));

        if (publicId && cloudName && accountMap.has(cloudName)) {
          const account = accountMap.get(cloudName)!;
          const resourceType = media.media_url.includes("/video/") ? "video" : "image";
          try {
            cloudinaryResults[publicId] = await deleteFromCloudinary(
              publicId,
              resourceType,
              account.cloudName!,
              account.apiKey!,
              account.apiSecret!,
            );
          } catch (e: any) {
            cloudinaryResults[publicId] = `error: ${e.message}`;
          }
        }
      }

      const { error: deleteError } = await adminClient
        .from("team_media")
        .delete()
        .eq("id", mediaId);

      if (deleteError) return json({ error: deleteError.message }, 400);

      return json({ success: true, mediaId, cloudinaryResults });
    }

    // ── CASE 2: Delete Team Message ─────────────────────────────────────────────
    const { data: message, error: messageError } = await adminClient
      .from("team_messages")
      .select("id, user_id, media_url")
      .eq("id", messageId)
      .maybeSingle();

    if (messageError) return json({ error: messageError.message }, 400);
    if (!message) return json({ error: "Message not found" }, 404);

    const canDelete =
      message.user_id === user.id ||
      roleSet.has("super_admin") ||
      roleSet.has("admin") ||
      roleSet.has("moderator");

    if (!canDelete) {
      return json({ error: "You do not have permission to delete this message" }, 403);
    }

    const cloudinaryResults: Record<string, string> = {};
    if (message.media_url) {
      const publicId = extractPublicId(message.media_url);
      const cloudName = extractCloudNameFromUrl(message.media_url);
      const accountMap = new Map(getCloudinaryAccounts().map((account) => [account.cloudName, account]));

      if (publicId && cloudName && accountMap.has(cloudName)) {
        const account = accountMap.get(cloudName)!;
        const resourceType = message.media_url.includes("/video/") ? "video" : "image";
        try {
          cloudinaryResults[publicId] = await deleteFromCloudinary(
            publicId,
            resourceType,
            account.cloudName!,
            account.apiKey!,
            account.apiSecret!,
          );
        } catch (e: any) {
          cloudinaryResults[publicId] = `error: ${e.message}`;
        }
      }
    }

    const { error: deleteError } = await adminClient
      .from("team_messages")
      .delete()
      .eq("id", messageId);

    if (deleteError) return json({ error: deleteError.message }, 400);

    return json({ success: true, messageId, cloudinaryResults });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});
