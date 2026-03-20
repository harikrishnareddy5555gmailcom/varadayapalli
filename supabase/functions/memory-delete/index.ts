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

function inferResourceType(url: URL) {
  const parts = url.pathname.split("/").filter(Boolean);
  return parts[1] === "video" || parts[1] === "raw" ? parts[1] : "image";
}

function extractPublicId(rawUrl: string) {
  const url = new URL(rawUrl);

  if (!url.hostname.includes("cloudinary.com")) {
    return null;
  }

  const parts = url.pathname.split("/").filter(Boolean);
  const uploadIndex = parts.findIndex((part) => part === "upload");

  if (uploadIndex === -1 || uploadIndex === parts.length - 1) {
    return null;
  }

  const resourceType = inferResourceType(url);
  const publicIdParts = parts
    .slice(uploadIndex + 1)
    .filter((part, index) => !(index === 0 && /^v\d+$/.test(part)));

  if (publicIdParts.length === 0) {
    return null;
  }

  const last = publicIdParts[publicIdParts.length - 1];
  publicIdParts[publicIdParts.length - 1] = last.replace(/\.[^.]+$/, "");

  return {
    publicId: publicIdParts.join("/"),
    resourceType,
  };
}

async function sha1(input: string) {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function destroyCloudinaryAsset(args: {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  publicId: string;
  resourceType: string;
}) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await sha1(
    `invalidate=true&public_id=${args.publicId}&timestamp=${timestamp}${args.apiSecret}`,
  );

  const formData = new FormData();
  formData.append("public_id", args.publicId);
  formData.append("invalidate", "true");
  formData.append("api_key", args.apiKey);
  formData.append("timestamp", String(timestamp));
  formData.append("signature", signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${args.cloudName}/${args.resourceType}/destroy`,
    {
      method: "POST",
      body: formData,
    },
  );

  if (!response.ok) {
    throw new Error(`Cloudinary delete failed with status ${response.status}`);
  }

  const result = await response.json();
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error(result.result ?? "Cloudinary delete failed");
  }

  return result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const cloudName = Deno.env.get("CLOUDINARY_CLOUD_NAME");
    const apiKey = Deno.env.get("CLOUDINARY_API_KEY");
    const apiSecret = Deno.env.get("CLOUDINARY_API_SECRET");

    if (!serviceRoleKey || !supabaseUrl) {
      return json({ error: "Supabase server environment is missing" }, 500);
    }

    if (!cloudName || !apiKey || !apiSecret) {
      return json({ error: "Cloudinary server environment is missing" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "Missing authorization token" }, 401);
    }

    const token = authHeader.replace("Bearer ", "");
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return json({ error: authError?.message ?? "Unauthorized" }, 401);
    }

    const { data: roleRow, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "super_admin")
      .maybeSingle();

    if (roleError) {
      return json({ error: roleError.message }, 400);
    }

    if (!roleRow) {
      return json({ error: "Only super admins can permanently delete memories" }, 403);
    }

    const { memoryId } = await req.json();
    if (!memoryId) {
      return json({ error: "memoryId is required" }, 400);
    }

    const { data: memory, error: memoryError } = await supabase
      .from("memories")
      .select("id, image_urls")
      .eq("id", memoryId)
      .maybeSingle();

    if (memoryError) {
      return json({ error: memoryError.message }, 400);
    }

    if (!memory) {
      return json({ error: "Memory not found" }, 404);
    }

    for (const rawUrl of memory.image_urls ?? []) {
      const asset = extractPublicId(rawUrl);
      if (!asset) continue;

      await destroyCloudinaryAsset({
        cloudName,
        apiKey,
        apiSecret,
        publicId: asset.publicId,
        resourceType: asset.resourceType,
      });
    }

    const { error: deleteError } = await supabase
      .from("memories")
      .delete()
      .eq("id", memoryId);

    if (deleteError) {
      return json({ error: deleteError.message }, 400);
    }

    return json({ success: true });
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "Unexpected error" },
      500,
    );
  }
});
