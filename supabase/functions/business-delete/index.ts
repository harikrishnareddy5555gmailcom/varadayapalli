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
  const messageBuffer = new TextEncoder().encode(signString);
  const hashBuffer = await crypto.subtle.digest("SHA-1", messageBuffer);
  const signature = Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const body = new URLSearchParams({ public_id: publicId, timestamp, api_key: apiKey, signature });
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
    { method: "POST", body },
  );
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
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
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
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: {
        headers: {
          Authorization: authHeader,
          apikey: anonKey,
        },
      },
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

    const { businessId } = await req.json();
    if (!businessId) {
      return new Response(JSON.stringify({ error: "businessId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: business, error: businessError } = await userClient
      .from("businesses")
      .select("id, owner_id, image_urls, name")
      .eq("id", businessId)
      .maybeSingle();

    if (businessError) {
      return new Response(JSON.stringify({ error: businessError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!business) {
      return new Response(JSON.stringify({ error: "Business not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: roleRows, error: roleError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .in("role", ["super_admin", "admin"]);

    if (roleError) {
      return new Response(JSON.stringify({ error: roleError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isAdmin = (roleRows?.length ?? 0) > 0;
    if (business.owner_id !== user.id && !isAdmin) {
      return new Response(JSON.stringify({ error: "You do not have permission to delete this business" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const accounts = getCloudinaryAccounts();
    const accountMap = new Map(accounts.map((account) => [account.cloudName, account]));
    const imageUrls: string[] = business.image_urls ?? [];
    const cloudinaryResults: Record<string, string> = {};

    for (const imageUrl of imageUrls) {
      const publicId = extractPublicId(imageUrl);
      if (!publicId) {
        cloudinaryResults[imageUrl] = "skipped - no public_id";
        continue;
      }

      const cloudName = extractCloudNameFromUrl(imageUrl);
      const account = cloudName ? accountMap.get(cloudName) : null;
      if (!account?.cloudName || !account.apiKey || !account.apiSecret) {
        cloudinaryResults[publicId] = `skipped - no account configured for cloud "${cloudName}"`;
        continue;
      }

      const resourceType = imageUrl.includes("/video/") ? "video" : "image";
      cloudinaryResults[publicId] = await deleteFromCloudinary(
        publicId,
        resourceType,
        account.cloudName,
        account.apiKey,
        account.apiSecret,
      );
    }

    const { data: deletedRows, error: deleteError } = await userClient
      .from("businesses")
      .delete()
      .eq("id", businessId)
      .select("id");

    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!deletedRows?.length) {
      return new Response(JSON.stringify({ error: "Delete was not permitted for this business" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      businessId,
      businessName: business.name,
      cloudinaryResults,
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
