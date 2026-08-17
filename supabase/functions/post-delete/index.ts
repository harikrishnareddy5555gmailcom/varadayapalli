import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

function extractCloudNameFromUrl(url: string): string | null {
  const match = url.match(/res\.cloudinary\.com\/([^/]+)\//);
  return match ? match[1] : null;
}

function extractCloudinaryAsset(rawUrl: string): { publicId: string; resourceType: "image" | "video" | "raw" } | null {
  try {
    const url = new URL(rawUrl);
    if (!url.hostname.includes("cloudinary.com")) return null;

    const parts = url.pathname.split("/").filter(Boolean);
    const resourceType = parts[1] === "video" || parts[1] === "raw" ? parts[1] : "image";
    const uploadIndex = parts.findIndex((part) => part === "upload");
    if (uploadIndex === -1 || uploadIndex === parts.length - 1) return null;

    let publicIdParts = parts.slice(uploadIndex + 1);
    const versionIndex = publicIdParts.findIndex((part) => /^v\d+$/.test(part));
    if (versionIndex >= 0) {
      publicIdParts = publicIdParts.slice(versionIndex + 1);
    }

    if (publicIdParts.length === 0) return null;

    const last = publicIdParts[publicIdParts.length - 1];
    publicIdParts[publicIdParts.length - 1] = last.replace(/\.[^.]+$/, "");

    return {
      publicId: decodeURIComponent(publicIdParts.join("/")),
      resourceType,
    };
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
  const signString = `invalidate=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const messageBuffer = new TextEncoder().encode(signString);
  const hashBuffer = await crypto.subtle.digest("SHA-1", messageBuffer);
  const signature = Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const body = new URLSearchParams({ public_id: publicId, invalidate: "true", timestamp, api_key: apiKey, signature });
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

    const bodyData = await req.json().catch(() => ({}));
    const { postId, commentId, action = "permanent_delete", cloudinaryAccounts } = bodyData || {};

    // ── SOFT DELETE COMMENT ───────────────────────────────────────────────────
    if (action === "soft_delete_comment") {
      if (!commentId) {
        return new Response(JSON.stringify({ error: "commentId is required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { error: commentErr } = await adminClient
        .from("comments")
        .update({ is_deleted: true })
        .eq("id", commentId);

      if (commentErr) {
        return new Response(JSON.stringify({ error: commentErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true, action, commentId }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!postId) {
      return new Response(JSON.stringify({ error: "postId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify post exists
    const { data: post, error: postError } = await adminClient
      .from("posts")
      .select("id, author_id, media_urls")
      .eq("id", postId)
      .maybeSingle();

    if (postError) {
      return new Response(JSON.stringify({ error: postError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!post) {
      return new Response(JSON.stringify({ error: "Post not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check user role permissions
    const { data: roleRows } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);

    const roles = new Set((roleRows ?? []).map((r: any) => r.role));
    const isSuperAdmin = roles.has("super_admin");
    const isAdmin = roles.has("admin") || isSuperAdmin || roles.has("moderator");
    const isAuthor = post.author_id === user.id;

    if (!isAuthor && !isAdmin) {
      return new Response(JSON.stringify({ error: "Unauthorized to manage this post" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── SOFT DELETE POST ─────────────────────────────────────────────────────
    if (action === "soft_delete") {
      const { error: softErr } = await adminClient
        .from("posts")
        .update({ is_deleted: true })
        .eq("id", postId);

      if (softErr) {
        return new Response(JSON.stringify({ error: softErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true, action, postId }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── RESTORE POST ─────────────────────────────────────────────────────────
    if (action === "restore") {
      const { error: restoreErr } = await adminClient
        .from("posts")
        .update({ is_deleted: false })
        .eq("id", postId);

      if (restoreErr) {
        return new Response(JSON.stringify({ error: restoreErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true, action, postId }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── PERMANENT DELETE POST (CLOUDINARY PURGE + DB REMOVAL) ───────────────
    if (!isSuperAdmin && !isAuthor) {
      return new Response(JSON.stringify({ error: "Only Super Admins can permanently delete posts" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const accounts = getCloudinaryAccounts(cloudinaryAccounts);
    const accountMap = new Map(accounts.map((account) => [account.cloudName, account]));
    const mediaUrls: string[] = post.media_urls ?? [];
    const cloudinaryResults: Record<string, string> = {};

    for (const mediaUrl of mediaUrls) {
      const asset = extractCloudinaryAsset(mediaUrl);
      if (!asset) {
        cloudinaryResults[mediaUrl] = "skipped - no public_id";
        continue;
      }

      const cloudName = extractCloudNameFromUrl(mediaUrl);
      const account = cloudName ? accountMap.get(cloudName) : null;
      if (!account?.cloudName || !account.apiKey || !account.apiSecret) {
        cloudinaryResults[asset.publicId] = `skipped - no account configured for cloud "${cloudName}"`;
        continue;
      }

      try {
        cloudinaryResults[asset.publicId] = await deleteFromCloudinary(
          asset.publicId,
          asset.resourceType,
          account.cloudName,
          account.apiKey,
          account.apiSecret,
        );
      } catch (error) {
        cloudinaryResults[asset.publicId] =
          `error: ${error instanceof Error ? error.message : "Cloudinary delete failed"}`;
      }
    }

    await adminClient
      .from("media_files")
      .delete()
      .eq("reference_type", "post")
      .eq("reference_id", postId);

    if (mediaUrls.length > 0) {
      await adminClient
        .from("media_files")
        .delete()
        .in("file_url", mediaUrls);
    }

    const { error: deleteError } = await adminClient
      .from("posts")
      .delete()
      .eq("id", postId);

    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true, action: "permanent_delete", postId, cloudinaryResults }), {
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
