import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

function extractCloudNameFromUrl(url: string): string | null {
  const match = url.match(/res\.cloudinary\.com\/([^/]+)\//);
  return match ? match[1] : null;
}

function extractPublicId(url: string): string | null {
  try {
    const match = url.match(/\/(?:image|video|raw)\/upload\/(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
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
  const msgBuffer = new TextEncoder().encode(signString);
  const hashBuffer = await crypto.subtle.digest("SHA-1", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const signature = hashArray.map((byte) => byte.toString(16).padStart(2, "0")).join("");

  const body = new URLSearchParams({ public_id: publicId, timestamp, api_key: apiKey, signature });
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`, {
    method: "POST",
    body,
  });
  const json = await response.json();
  return json.result ?? "unknown";
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace("Bearer ", "");

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${serviceRoleKey}` } },
    });

    const {
      data: { user },
      error: authError,
    } = await adminClient.auth.getUser(token);

    if (authError || !user) {
      return new Response(JSON.stringify({ error: authError?.message ?? "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { memoryId } = await req.json();
    if (!memoryId) {
      return new Response(JSON.stringify({ error: "memoryId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: memory, error: memoryError } = await adminClient
      .from("game_memories")
      .select("id, game_id, user_id, image_url")
      .eq("id", memoryId)
      .maybeSingle();

    if (memoryError) throw new Error(memoryError.message);
    if (!memory) {
      return new Response(JSON.stringify({ error: "Game memory not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: roles, error: rolesError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);

    if (rolesError) throw new Error(rolesError.message);

    const isAdminLevel = (roles ?? []).some((entry) => entry.role === "super_admin" || entry.role === "admin");
    let allowed = isAdminLevel || memory.user_id === user.id;

    if (!allowed) {
      const { data: permission, error: permissionError } = await adminClient
        .from("game_permissions")
        .select("can_manage_game, can_upload_memories")
        .eq("game_id", memory.game_id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (permissionError) throw new Error(permissionError.message);
      allowed = !!permission?.can_manage_game || !!permission?.can_upload_memories;
    }

    if (!allowed) {
      return new Response(JSON.stringify({ error: "You do not have permission to delete this game memory" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const cloudinaryResults: Record<string, string> = {};
    const url = memory.image_url;

    if (url) {
      const publicId = extractPublicId(url);
      const cloudName = extractCloudNameFromUrl(url);
      const account = getCloudinaryAccounts().find((entry) => entry.cloudName === cloudName);

      if (!publicId) {
        cloudinaryResults[url] = "skipped - no public_id";
      } else if (!account) {
        cloudinaryResults[publicId] = `skipped - no account configured for cloud "${cloudName}"`;
      } else {
        const resourceType = url.includes("/video/") ? "video" : "image";
        cloudinaryResults[publicId] = await deleteFromCloudinary(
          publicId,
          resourceType,
          account.cloudName!,
          account.apiKey!,
          account.apiSecret!,
        );
      }
    }

    const { error: deleteError } = await adminClient.from("game_memories").delete().eq("id", memoryId);
    if (deleteError) throw new Error(deleteError.message);

    return new Response(JSON.stringify({ success: true, memoryId, cloudinaryResults }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
