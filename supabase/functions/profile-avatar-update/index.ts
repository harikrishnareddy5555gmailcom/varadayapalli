import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type CloudinaryResourceType = "image" | "video" | "raw";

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

function extractCloudinaryAsset(rawUrl: string): {
  cloudName: string;
  publicId: string;
  resourceType: CloudinaryResourceType;
} | null {
  try {
    const url = new URL(rawUrl);
    if (!url.hostname.includes("cloudinary.com")) return null;

    const cloudName = url.pathname.split("/").filter(Boolean)[0];
    const parts = url.pathname.split("/").filter(Boolean);
    const resourceType = parts[1] === "video" || parts[1] === "raw" ? parts[1] : "image";
    const uploadIndex = parts.findIndex((part) => part === "upload");
    if (!cloudName || uploadIndex === -1 || uploadIndex === parts.length - 1) return null;

    let publicIdParts = parts.slice(uploadIndex + 1);
    const versionIndex = publicIdParts.findIndex((part) => /^v\d+$/.test(part));
    if (versionIndex >= 0) publicIdParts = publicIdParts.slice(versionIndex + 1);
    if (publicIdParts.length === 0) return null;

    const last = publicIdParts[publicIdParts.length - 1];
    publicIdParts[publicIdParts.length - 1] = last.replace(/\.[^.]+$/, "");

    return {
      cloudName,
      publicId: decodeURIComponent(publicIdParts.join("/")),
      resourceType,
    };
  } catch {
    return null;
  }
}

function extractSupabaseAvatarPath(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const marker = "/storage/v1/object/public/avatars/";
    const index = url.pathname.indexOf(marker);
    if (index === -1) return null;
    return decodeURIComponent(url.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

async function sha1Hex(value: string) {
  const hashBuffer = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function deleteFromCloudinary(
  publicId: string,
  resourceType: CloudinaryResourceType,
  cloudName: string,
  apiKey: string,
  apiSecret: string,
) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = await sha1Hex(`invalidate=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`);
  const body = new URLSearchParams({ public_id: publicId, invalidate: "true", timestamp, api_key: apiKey, signature });
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`, {
    method: "POST",
    body,
  });
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result?.error?.message ?? `Cloudinary delete failed (${response.status})`);
  }

  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error(result.result ?? "Cloudinary delete failed");
  }

  return result.result as string;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: "Supabase server environment is missing" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Missing authorization token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${serviceRoleKey}` } },
    });

    const { data: userData, error: authError } = await adminClient.auth.getUser(token);
    if (authError || !userData.user) {
      return new Response(JSON.stringify({ error: authError?.message ?? "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { avatarUrl } = await req.json();
    if (avatarUrl !== null && typeof avatarUrl !== "string") {
      return new Response(JSON.stringify({ error: "avatarUrl must be a string or null" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("user_id, avatar_url")
      .eq("user_id", userData.user.id)
      .maybeSingle();

    if (profileError) {
      return new Response(JSON.stringify({ error: profileError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!profile) {
      return new Response(JSON.stringify({ error: "Profile not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const previousAvatarUrl = profile.avatar_url as string | null;
    const { error: updateError } = await adminClient
      .from("profiles")
      .update({ avatar_url: avatarUrl })
      .eq("user_id", userData.user.id);

    if (updateError) {
      return new Response(JSON.stringify({ error: updateError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const cleanupResults: Record<string, string> = {};
    if (previousAvatarUrl && previousAvatarUrl !== avatarUrl) {
      const cloudinaryAsset = extractCloudinaryAsset(previousAvatarUrl);
      const supabasePath = extractSupabaseAvatarPath(previousAvatarUrl);

      if (cloudinaryAsset) {
        const account = getCloudinaryAccounts().find((item) => item.cloudName === cloudinaryAsset.cloudName);
        if (!account?.cloudName || !account.apiKey || !account.apiSecret) {
          cleanupResults[previousAvatarUrl] = `skipped - no account configured for cloud "${cloudinaryAsset.cloudName}"`;
        } else {
          cleanupResults[previousAvatarUrl] = await deleteFromCloudinary(
            cloudinaryAsset.publicId,
            cloudinaryAsset.resourceType,
            account.cloudName,
            account.apiKey,
            account.apiSecret,
          );
        }
      } else if (supabasePath) {
        const { error: removeError } = await adminClient.storage.from("avatars").remove([supabasePath]);
        cleanupResults[previousAvatarUrl] = removeError ? `error: ${removeError.message}` : "ok";
      } else {
        cleanupResults[previousAvatarUrl] = "skipped - unsupported avatar URL";
      }
    }

    return new Response(JSON.stringify({
      success: true,
      avatarUrl,
      previousAvatarUrl,
      cleanupResults,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Unexpected error",
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
