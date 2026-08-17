// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function getCloudinaryAccounts() {
  return [
    {
      label:     "Cloudinary-0",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET"),
    },
    {
      label:     "Cloudinary-1",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_1"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY1"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET1"),
    },
    {
      label:     "Cloudinary-2",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_2"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY2"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET2"),
    },
    {
      label:     "Cloudinary-3",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_3"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY3"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET3"),
    },
  ].filter((a) => a.cloudName && a.apiKey && a.apiSecret);
}

function extractCloudNameFromUrl(url: string): string | null {
  const match = url.match(/res\.cloudinary\.com\/([^/]+)\//);
  return match ? match[1] : null;
}

function extractPublicId(url: string): string | null {
  try {
    // Strip query params first
    const cleanUrl = url.split("?")[0];
    const match = cleanUrl.match(/\/(?:image|video|raw|auto)\/upload\/(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/);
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
): Promise<string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signString = `invalidate=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  
  const msgBuffer = new TextEncoder().encode(signString);
  const hashBuffer = await crypto.subtle.digest("SHA-1", msgBuffer);
  const signature = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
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
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.error?.message ?? `HTTP error ${response.status}`);
  }
  
  const result = await response.json();
  return result.result ?? "unknown";
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!serviceRoleKey) {
      return new Response(JSON.stringify({ error: "Supabase service role key is missing" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Missing authorization token" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    
    // Authenticate: Must be the service role key
    const isServiceCall = token === serviceRoleKey;
    if (!isServiceCall) {
      return new Response(JSON.stringify({ error: "Unauthorized. Service role required." }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { urls } = await req.json();
    if (!urls || !Array.isArray(urls)) {
      return new Response(JSON.stringify({ error: "urls array is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const accounts = getCloudinaryAccounts();
    const accountMap = new Map(accounts.map((a) => [a.cloudName, a]));
    const results: Record<string, string> = {};

    for (const url of urls) {
      if (typeof url !== "string" || !url.includes("cloudinary.com")) {
        continue;
      }

      const publicId = extractPublicId(url);
      const cloudName = extractCloudNameFromUrl(url);
      
      if (!publicId || !cloudName) {
        results[url] = "skipped - invalid url or public_id";
        continue;
      }

      const account = accountMap.get(cloudName);
      if (!account) {
        results[publicId] = `skipped - no account configured for cloud "${cloudName}"`;
        continue;
      }

      const resourceType = url.includes("/video/") ? "video" : url.includes("/raw/") ? "raw" : "image";
      
      try {
        const result = await deleteFromCloudinary(
          publicId,
          resourceType,
          account.cloudName!,
          account.apiKey!,
          account.apiSecret!,
        );
        results[publicId] = result;
      } catch (err: any) {
        results[publicId] = `error: ${err.message}`;
      }
    }

    return new Response(
      JSON.stringify({ success: true, results }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message ?? "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
