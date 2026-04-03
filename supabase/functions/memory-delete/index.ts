// import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// const corsHeaders = {
//   "Access-Control-Allow-Origin": "*",
//   "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
//   "Access-Control-Allow-Methods": "POST, OPTIONS",
// };

// function json(body: unknown, status = 200) {
//   return new Response(JSON.stringify(body), {
//     status,
//     headers: { ...corsHeaders, "Content-Type": "application/json" },
//   });
// }

// function inferResourceType(url: URL) {
//   const parts = url.pathname.split("/").filter(Boolean);
//   return parts[1] === "video" || parts[1] === "raw" ? parts[1] : "image";
// }

// function extractPublicId(rawUrl: string) {
//   const url = new URL(rawUrl);

//   if (!url.hostname.includes("cloudinary.com")) {
//     return null;
//   }

//   const parts = url.pathname.split("/").filter(Boolean);
//   const uploadIndex = parts.findIndex((part) => part === "upload");

//   if (uploadIndex === -1 || uploadIndex === parts.length - 1) {
//     return null;
//   }

//   const resourceType = inferResourceType(url);
//   const publicIdParts = parts
//     .slice(uploadIndex + 1)
//     .filter((part, index) => !(index === 0 && /^v\d+$/.test(part)));

//   if (publicIdParts.length === 0) {
//     return null;
//   }

//   const last = publicIdParts[publicIdParts.length - 1];
//   publicIdParts[publicIdParts.length - 1] = last.replace(/\.[^.]+$/, "");

//   return {
//     publicId: publicIdParts.join("/"),
//     resourceType,
//   };
// }

// async function sha1(input: string) {
//   const data = new TextEncoder().encode(input);
//   const digest = await crypto.subtle.digest("SHA-1", data);
//   return Array.from(new Uint8Array(digest))
//     .map((byte) => byte.toString(16).padStart(2, "0"))
//     .join("");
// }

// async function destroyCloudinaryAsset(args: {
//   cloudName: string;
//   apiKey: string;
//   apiSecret: string;
//   publicId: string;
//   resourceType: string;
// }) {
//   const timestamp = Math.floor(Date.now() / 1000);
//   const signature = await sha1(
//     `invalidate=true&public_id=${args.publicId}&timestamp=${timestamp}${args.apiSecret}`,
//   );

//   const formData = new FormData();
//   formData.append("public_id", args.publicId);
//   formData.append("invalidate", "true");
//   formData.append("api_key", args.apiKey);
//   formData.append("timestamp", String(timestamp));
//   formData.append("signature", signature);

//   const response = await fetch(
//     `https://api.cloudinary.com/v1_1/${args.cloudName}/${args.resourceType}/destroy`,
//     {
//       method: "POST",
//       body: formData,
//     },
//   );

//   if (!response.ok) {
//     throw new Error(`Cloudinary delete failed with status ${response.status}`);
//   }

//   const result = await response.json();
//   if (result.result !== "ok" && result.result !== "not found") {
//     throw new Error(result.result ?? "Cloudinary delete failed");
//   }

//   return result;
// }

// Deno.serve(async (req) => {
//   if (req.method === "OPTIONS") {
//     return new Response("ok", { headers: corsHeaders });
//   }

//   try {
//     const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
//     const supabaseUrl = Deno.env.get("SUPABASE_URL");
//     const cloudName = Deno.env.get("CLOUDINARY_CLOUD_NAME");
//     const apiKey = Deno.env.get("CLOUDINARY_API_KEY");
//     const apiSecret = Deno.env.get("CLOUDINARY_API_SECRET");

//     if (!serviceRoleKey || !supabaseUrl) {
//       return json({ error: "Supabase server environment is missing" }, 500);
//     }

//     if (!cloudName || !apiKey || !apiSecret) {
//       return json({ error: "Cloudinary server environment is missing" }, 500);
//     }

//     const authHeader = req.headers.get("Authorization");
//     if (!authHeader?.startsWith("Bearer ")) {
//       return json({ error: "Missing authorization token" }, 401);
//     }

//     const token = authHeader.replace("Bearer ", "");
//     const supabase = createClient(supabaseUrl, serviceRoleKey, {
//       auth: { autoRefreshToken: false, persistSession: false },
//     });

//     const {
//       data: { user },
//       error: authError,
//     } = await supabase.auth.getUser(token);

//     if (authError || !user) {
//       return json({ error: authError?.message ?? "Unauthorized" }, 401);
//     }

//     const { data: roleRow, error: roleError } = await supabase
//       .from("user_roles")
//       .select("role")
//       .eq("user_id", user.id)
//       .eq("role", "super_admin")
//       .maybeSingle();

//     if (roleError) {
//       return json({ error: roleError.message }, 400);
//     }

//     if (!roleRow) {
//       return json({ error: "Only super admins can permanently delete memories" }, 403);
//     }

//     const { memoryId } = await req.json();
//     if (!memoryId) {
//       return json({ error: "memoryId is required" }, 400);
//     }

//     const { data: memory, error: memoryError } = await supabase
//       .from("memories")
//       .select("id, image_urls")
//       .eq("id", memoryId)
//       .maybeSingle();

//     if (memoryError) {
//       return json({ error: memoryError.message }, 400);
//     }

//     if (!memory) {
//       return json({ error: "Memory not found" }, 404);
//     }

//     for (const rawUrl of memory.image_urls ?? []) {
//       const asset = extractPublicId(rawUrl);
//       if (!asset) continue;

//       await destroyCloudinaryAsset({
//         cloudName,
//         apiKey,
//         apiSecret,
//         publicId: asset.publicId,
//         resourceType: asset.resourceType,
//       });
//     }

//     const { error: deleteError } = await supabase
//       .from("memories")
//       .delete()
//       .eq("id", memoryId);

//     if (deleteError) {
//       return json({ error: deleteError.message }, 400);
//     }

//     return json({ success: true });
//   } catch (error) {
//     return json(
//       { error: error instanceof Error ? error.message : "Unexpected error" },
//       500,
//     );
//   }
// });
// supabase/functions/memory-delete/index.ts
// Deploy: supabase functions deploy memory-delete --no-verify-jwt

// supabase/functions/memory-delete/index.ts
// Deploy: supabase functions deploy memory-delete --no-verify-jwt

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ── All Cloudinary accounts ────────────────────────────────────────────────────
// Matches your .env / Supabase secrets exactly.
// Add more accounts here when needed — just add secrets in Supabase dashboard
// and add another entry to this array.
function getCloudinaryAccounts() {
  return [
    {
      label:     "Cloudinary-0",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME"),   // VITE_CLOUDINARY_NAME
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET"),
    },
    {
      label:     "Cloudinary-1",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_1"), // add this secret in dashboard
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY1"),     // matches your existing secret name
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET1"),  // matches your existing secret name
    },
    {
      label:     "Cloudinary-2",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_2"), // add this secret in dashboard
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY2"),     // matches your existing secret name
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET2"),  // matches your existing secret name
    },
    {
      label:     "Cloudinary-3",
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_3"), // add this secret in dashboard
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY3"),     // matches your existing secret name
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET3"),  // matches your existing secret name
    },
    // Add Cloudinary-4 here when needed:
    // {
    //   label:     "Cloudinary-4",
    //   cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_4"),
    //   apiKey:    Deno.env.get("CLOUDINARY_API_KEY_4"),
    //   apiSecret: Deno.env.get("CLOUDINARY_API_SECRET_4"),
    // },
  ].filter((a) => a.cloudName && a.apiKey && a.apiSecret); // only include configured accounts
}

// ── Extract cloud name from a Cloudinary URL ──────────────────────────────────
// URL format: https://res.cloudinary.com/CLOUD_NAME/image/upload/...
function extractCloudNameFromUrl(url: string): string | null {
  const match = url.match(/res\.cloudinary\.com\/([^/]+)\//);
  return match ? match[1] : null;
}

// ── Extract public_id from a Cloudinary URL ───────────────────────────────────
// e.g. https://res.cloudinary.com/abc/image/upload/v123/folder/file.jpg
//   → folder/file
function extractPublicId(url: string): string | null {
  try {
    const match = url.match(/\/(?:image|video|raw)\/upload\/(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

// ── Delete one asset from Cloudinary using signed API ─────────────────────────
async function deleteFromCloudinary(
  publicId: string,
  resourceType: "image" | "video" | "raw",
  cloudName: string,
  apiKey: string,
  apiSecret: string,
): Promise<string> {
  const timestamp  = Math.floor(Date.now() / 1000).toString();
  const signString = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const msgBuffer  = new TextEncoder().encode(signString);
  const hashBuffer = await crypto.subtle.digest("SHA-1", msgBuffer);
  const hashArray  = Array.from(new Uint8Array(hashBuffer));
  const signature  = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");

  const body = new URLSearchParams({ public_id: publicId, timestamp, api_key: apiKey, signature });
  const res  = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
    { method: "POST", body },
  );
  const json = await res.json();
  console.log(`  Cloudinary destroy [${cloudName}/${publicId}]: ${json.result}`);
  return json.result ?? "unknown";
}

// ── Main handler ──────────────────────────────────────────────────────────────
serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl        = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${supabaseServiceKey}` } },
    });

    const { memoryId } = await req.json();
    console.log("Permanent delete requested for memoryId:", memoryId);

    if (!memoryId) {
      return new Response(JSON.stringify({ error: "memoryId is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch the memory row (works even if soft-deleted)
    const { data: memory, error: fetchErr } = await adminClient
      .from("memories")
      .select("id, image_urls")
      .eq("id", memoryId)
      .maybeSingle();

    if (fetchErr) throw new Error(`DB fetch error: ${fetchErr.message}`);
    if (!memory) {
      return new Response(JSON.stringify({ error: "Memory not found", memoryId }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const urls: string[] = memory.image_urls ?? [];
    console.log(`Found ${urls.length} media URLs to delete`);

    // Load all configured Cloudinary accounts
    const accounts = getCloudinaryAccounts();
    console.log(`Loaded ${accounts.length} Cloudinary accounts:`, accounts.map((a) => a.label));

    // Build a map of cloudName → account credentials for fast lookup
    const accountMap = new Map(accounts.map((a) => [a.cloudName, a]));

    const cloudinaryResults: Record<string, string> = {};

    for (const url of urls) {
      const publicId = extractPublicId(url);
      if (!publicId) {
        console.warn("  Could not extract public_id from:", url);
        cloudinaryResults[url] = "skipped - no public_id";
        continue;
      }

      // Detect which Cloudinary account this URL belongs to
      const urlCloudName = extractCloudNameFromUrl(url);
      console.log(`  URL cloud name: ${urlCloudName}, public_id: ${publicId}`);

      const account = urlCloudName ? accountMap.get(urlCloudName) : null;

      if (!account) {
        // Log which cloud names we have vs what we found in the URL
        const knownCloudNames = accounts.map((a) => a.cloudName).join(", ");
        console.warn(
          `  No matching account found for cloud name "${urlCloudName}". Known: ${knownCloudNames}`
        );
        cloudinaryResults[publicId] = `skipped - no account configured for cloud "${urlCloudName}"`;
        continue;
      }

      const resourceType = url.includes("/video/") ? "video" : "image";
      try {
        cloudinaryResults[publicId] = await deleteFromCloudinary(
          publicId,
          resourceType,
          account.cloudName!,
          account.apiKey!,
          account.apiSecret!,
        );
      } catch (e: any) {
        console.error(`  Delete failed for ${publicId}:`, e.message);
        cloudinaryResults[publicId] = `error: ${e.message}`;
      }
    }

    // Delete related rows (comments, likes)
    await adminClient.from("memory_comments").delete().eq("memory_id", memoryId);
    await adminClient.from("memory_likes").delete().eq("memory_id", memoryId);

    // Hard delete the memory row
    const { error: delErr } = await adminClient
      .from("memories")
      .delete()
      .eq("id", memoryId);

    if (delErr) throw new Error(`DB delete error: ${delErr.message}`);

    console.log("✅ Memory permanently deleted:", memoryId);
    console.log("Cloudinary results:", cloudinaryResults);

    return new Response(
      JSON.stringify({ success: true, memoryId, cloudinaryResults }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (err: any) {
    console.error("Fatal error:", err.message);
    return new Response(
      JSON.stringify({ error: err.message ?? "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});