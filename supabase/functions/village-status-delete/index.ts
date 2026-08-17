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

function getCloudinaryAccounts(customAccounts?: any[]) {
  const envAccounts = [
    {
      cloudName: Deno.env.get("VITE_CLOUDINARY_NAME") || Deno.env.get("CLOUDINARY_CLOUD_NAME") || "dhs4naqqu",
      apiKey: Deno.env.get("VITE_CLOUDINARY_API_KEY") || Deno.env.get("CLOUDINARY_API_KEY") || "254431279459143",
      apiSecret: Deno.env.get("VITE_CLOUDINARY_API_SECRET") || Deno.env.get("CLOUDINARY_API_SECRET") || "s4CGJkH_kDTuu9z2QZiPGuOZ6m0",
    },
    {
      cloudName: Deno.env.get("VITE_CLOUDINARY_NAME_1") || Deno.env.get("CLOUDINARY_CLOUD_NAME_1") || "dxhljfshj",
      apiKey: Deno.env.get("VITE_CLOUDINARY_API_KEY1") || Deno.env.get("CLOUDINARY_API_KEY1") || "456675141852768",
      apiSecret: Deno.env.get("VITE_CLOUDINARY_API_SECRET1") || Deno.env.get("CLOUDINARY_API_SECRET1") || "CEWN8SRYGLuJABe24USDVJohrhk",
    },
    {
      cloudName: Deno.env.get("VITE_CLOUDINARY_NAME_2") || Deno.env.get("CLOUDINARY_CLOUD_NAME_2") || "daomm4uqs",
      apiKey: Deno.env.get("VITE_CLOUDINARY_API_KEY2") || Deno.env.get("CLOUDINARY_API_KEY2") || "296961632593181",
      apiSecret: Deno.env.get("VITE_CLOUDINARY_API_SECRET2") || Deno.env.get("CLOUDINARY_API_SECRET2") || "Wq5ACUOhpMEjWJEQyVxriVBdzUc",
    },
    {
      cloudName: Deno.env.get("VITE_CLOUDINARY_NAME_3") || Deno.env.get("CLOUDINARY_CLOUD_NAME_3") || "dhsupqgmo",
      apiKey: Deno.env.get("VITE_CLOUDINARY_API_KEY3") || Deno.env.get("CLOUDINARY_API_KEY3") || "134561167481852",
      apiSecret: Deno.env.get("VITE_CLOUDINARY_API_SECRET3") || Deno.env.get("CLOUDINARY_API_SECRET3") || "MyheVDmmKCNzyYbUpcQyXg44TK4",
    },
  ];

  const merged = [...envAccounts, ...(customAccounts ?? [])];
  return merged.filter((account) => account && account.cloudName && account.apiKey && account.apiSecret);
}

function extractCloudNameFromUrl(url: string) {
  const match = url.match(/res\.cloudinary\.com\/([^/]+)\//);
  return match ? match[1] : null;
}

function extractPublicId(url: string): string | null {
  try {
    const cleanUrl = url.split("?")[0];
    const match = cleanUrl.match(/\/(?:image|video|raw)\/upload\/(?:[a-zA-Z0-9_,=]+\/)*(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function inferResourceType(url: string): "image" | "video" | "raw" {
  const cleanUrl = url.split("?")[0].toLowerCase();
  if (cleanUrl.includes("/raw/upload/")) return "raw";
  if (
    cleanUrl.includes("/video/upload/") ||
    /\.(mp4|webm|mov|avi|mkv|m4v|3gp|flv)$/i.test(cleanUrl)
  ) {
    return "video";
  }
  return "image";
}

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
  return json.result ?? "unknown";
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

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
    if (authError || !user) return json({ error: authError?.message ?? "Unauthorized" }, 401);

    const bodyData = await req.json();
    const { statusId } = bodyData || {};
    if (!statusId) return json({ error: "statusId is required" }, 400);

    const { data: status, error: statusError } = await adminClient
      .from("village_statuses")
      .select("id, author_id, media_url")
      .eq("id", statusId)
      .maybeSingle();
    if (statusError) return json({ error: `Fetch status error: ${statusError.message}` }, 400);
    if (!status) return json({ error: "Status not found" }, 404);

    const { data: requesterRoles, error: reqRolesError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    if (reqRolesError) return json({ error: `Fetch roles error: ${reqRolesError.message}` }, 400);

    const requesterRoleSet = new Set((requesterRoles ?? []).map((entry) => entry.role));
    const isOwner = status.author_id === user.id;
    const isSuperAdmin = requesterRoleSet.has("super_admin");
    const isAdmin = requesterRoleSet.has("admin");

    let canDelete = false;

    if (isOwner || isSuperAdmin) {
      canDelete = true;
    } else if (isAdmin) {
      const { data: authorRoles } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", status.author_id);
      
      const authorRoleSet = new Set((authorRoles ?? []).map((entry) => entry.role));
      const authorIsAdminOrSuper = authorRoleSet.has("admin") || authorRoleSet.has("super_admin");

      if (!authorIsAdminOrSuper) {
        canDelete = true;
      }
    }

    if (!canDelete) {
      return json({ error: "You do not have permission to delete this status" }, 403);
    }

    const cloudinaryResults: Record<string, string> = {};
    if (status.media_url) {
      const publicId = extractPublicId(status.media_url);
      const cloudName = extractCloudNameFromUrl(status.media_url);
      const accounts = getCloudinaryAccounts();

      if (accounts.length === 0) {
        return json({ error: "Cloudinary credentials not configured for Edge Function" }, 400);
      }

      if (publicId) {
        const targetAccounts = accounts.filter((a) => !cloudName || a.cloudName === cloudName);
        const accountsToTry = targetAccounts.length > 0 ? targetAccounts : accounts;

        const primaryResourceType = inferResourceType(status.media_url);
        const secondaryResourceType: "image" | "video" = primaryResourceType === "video" ? "image" : "video";

        for (const account of accountsToTry) {
          const res1 = await deleteFromCloudinary(
            publicId, primaryResourceType,
            account.cloudName!, account.apiKey!, account.apiSecret!,
          );
          cloudinaryResults[`${account.cloudName}:${publicId}:${primaryResourceType}`] = res1;
          if (res1 === "ok") break;

          const res2 = await deleteFromCloudinary(
            publicId, secondaryResourceType,
            account.cloudName!, account.apiKey!, account.apiSecret!,
          );
          cloudinaryResults[`${account.cloudName}:${publicId}:${secondaryResourceType}`] = res2;
          if (res2 === "ok") break;

          // Third fallback: raw (covers audio and misc uploaded files)
          const res3 = await deleteFromCloudinary(
            publicId, "raw",
            account.cloudName!, account.apiKey!, account.apiSecret!,
          );
          cloudinaryResults[`${account.cloudName}:${publicId}:raw`] = res3;
          if (res3 === "ok") break;
        }
      }
    }

    // Cascade delete related rows before the status row (foreign key order)
    await adminClient.from("village_status_views").delete().eq("status_id", statusId);
    await adminClient.from("village_status_reactions").delete().eq("status_id", statusId);
    await adminClient.from("village_status_hidden_users").delete().eq("status_id", statusId);
    try { await adminClient.from("village_status_mentions").delete().eq("status_id", statusId); } catch {}

    const { error: deleteError } = await adminClient
      .from("village_statuses")
      .delete()
      .eq("id", statusId);
    if (deleteError) return json({ error: `Delete DB error: ${deleteError.message}` }, 400);

    return json({ success: true, statusId, cloudinaryResults });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});
