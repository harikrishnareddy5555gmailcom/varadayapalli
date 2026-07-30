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

function storagePathFromPublicUrl(rawUrl: string, bucket: string): string | null {
  try {
    const url = new URL(rawUrl);
    const marker = `/storage/v1/object/public/${bucket}/`;
    const index = url.pathname.indexOf(marker);
    if (index === -1) return null;
    return decodeURIComponent(url.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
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

    const { campaignId, donationId, expenseId } = await req.json();
    if (!campaignId && !donationId && !expenseId) {
      return new Response(JSON.stringify({ error: "campaignId, donationId, or expenseId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const accounts = getCloudinaryAccounts();
    const accountMap = new Map(accounts.map((acc) => [acc.cloudName, acc]));
    const cloudinaryResults: Record<string, string> = {};

    const handleCloudinaryCleanup = async (url: string) => {
      const asset = extractCloudinaryAsset(url);
      if (asset) {
        const cloudName = extractCloudNameFromUrl(url);
        const account = cloudName ? accountMap.get(cloudName) : null;
        if (account?.cloudName && account.apiKey && account.apiSecret) {
          try {
            const res = await deleteFromCloudinary(
              asset.publicId,
              asset.resourceType,
              account.cloudName,
              account.apiKey,
              account.apiSecret,
            );
            cloudinaryResults[asset.publicId] = res;
          } catch (e: any) {
            cloudinaryResults[asset.publicId] = `error: ${e.message}`;
          }
        } else {
          cloudinaryResults[asset.publicId] = `skipped - no account credentials configured for ${cloudName}`;
        }
      }
    };

    // ── CASE 1: Delete Donation ──────────────────────────────────────────────────
    if (donationId) {
      const { data: donation, error: donFetchErr } = await adminClient
        .from("donations")
        .select("id, village_id, proof_url")
        .eq("id", donationId)
        .maybeSingle();

      if (donFetchErr) throw donFetchErr;
      if (!donation) {
        return new Response(JSON.stringify({ error: "Donation not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: roleRows, error: roleError } = await adminClient
        .from("user_roles")
        .select("role, village_id")
        .eq("user_id", userData.user.id)
        .in("role", ["super_admin", "admin", "moderator"]);

      if (roleError) throw roleError;
      const isSuperAdmin = (roleRows ?? []).some((r) => r.role === "super_admin");
      const isAdminOrMod = (roleRows ?? []).some(
        (r) => (r.role === "admin" || r.role === "moderator") && (!r.village_id || r.village_id === donation.village_id)
      );
      if (!isSuperAdmin && !isAdminOrMod) {
        return new Response(JSON.stringify({ error: "Unauthorized to delete this donation" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (donation.proof_url) {
        await handleCloudinaryCleanup(donation.proof_url);
        const legPath = storagePathFromPublicUrl(donation.proof_url, "donation-proofs");
        if (legPath) {
          await adminClient.storage.from("donation-proofs").remove([legPath]);
        }
      }

      const { error: delErr } = await adminClient.from("donations").delete().eq("id", donationId);
      if (delErr) throw delErr;

      return new Response(JSON.stringify({ success: true, donationId, cloudinaryResults }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── CASE 2: Delete Expense ───────────────────────────────────────────────────
    if (expenseId) {
      const { data: expense, error: expFetchErr } = await adminClient
        .from("expenses")
        .select("id, village_id, proof_url")
        .eq("id", expenseId)
        .maybeSingle();

      if (expFetchErr) throw expFetchErr;
      if (!expense) {
        return new Response(JSON.stringify({ error: "Expense not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: roleRows, error: roleError } = await adminClient
        .from("user_roles")
        .select("role, village_id")
        .eq("user_id", userData.user.id)
        .in("role", ["super_admin", "admin", "moderator"]);

      if (roleError) throw roleError;
      const isSuperAdmin = (roleRows ?? []).some((r) => r.role === "super_admin");
      const isAdminOrMod = (roleRows ?? []).some(
        (r) => (r.role === "admin" || r.role === "moderator") && (!r.village_id || r.village_id === expense.village_id)
      );
      if (!isSuperAdmin && !isAdminOrMod) {
        return new Response(JSON.stringify({ error: "Unauthorized to delete this expense" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (expense.proof_url) {
        await handleCloudinaryCleanup(expense.proof_url);
        const legPath = storagePathFromPublicUrl(expense.proof_url, "donation-proofs");
        if (legPath) {
          await adminClient.storage.from("donation-proofs").remove([legPath]);
        }
      }

      const { error: delErr } = await adminClient.from("expenses").delete().eq("id", expenseId);
      if (delErr) throw delErr;

      return new Response(JSON.stringify({ success: true, expenseId, cloudinaryResults }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── CASE 3: Delete Campaign ──────────────────────────────────────────────────
    if (campaignId) {
      const { data: campaign, error: campaignError } = await adminClient
        .from("donation_campaigns")
        .select("id, village_id, title, image_urls")
        .eq("id", campaignId)
        .maybeSingle();

      if (campaignError) throw campaignError;
      if (!campaign) {
        return new Response(JSON.stringify({ error: "Campaign not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: roleRows, error: roleError } = await adminClient
        .from("user_roles")
        .select("role, village_id")
        .eq("user_id", userData.user.id)
        .in("role", ["super_admin", "admin"]);

      if (roleError) throw roleError;

      const isSuperAdmin = (roleRows ?? []).some((row) => row.role === "super_admin");
      const isAdmin = (roleRows ?? []).some(
        (row) => row.role === "admin" && (!row.village_id || row.village_id === campaign.village_id)
      );
      let canDelete = isSuperAdmin;

      if (!canDelete && isAdmin) {
        const { data: permission } = await adminClient
          .from("admin_permissions")
          .select("can_delete_campaign")
          .eq("user_id", userData.user.id)
          .eq("village_id", campaign.village_id)
          .maybeSingle();

        canDelete = !!permission?.can_delete_campaign;
      }

      if (!canDelete) {
        return new Response(JSON.stringify({ error: "You do not have permission to delete this campaign" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const [{ data: donations }, { data: expenses }] = await Promise.all([
        adminClient.from("donations").select("id, proof_url").eq("campaign_id", campaignId),
        adminClient.from("expenses").select("id, proof_url").eq("campaign_id", campaignId),
      ]);

      const postMediaPaths = new Set<string>();
      const proofPaths = new Set<string>();

      // Campaign images cleanup
      for (const url of campaign.image_urls ?? []) {
        await handleCloudinaryCleanup(url);
        const path = storagePathFromPublicUrl(url, "post-media");
        if (path) postMediaPaths.add(path);
      }

      // Associated donations & expenses proofs cleanup
      for (const row of [...(donations ?? []), ...(expenses ?? [])]) {
        if (!row.proof_url) continue;
        await handleCloudinaryCleanup(row.proof_url);
        const path = storagePathFromPublicUrl(row.proof_url, "donation-proofs");
        if (path) proofPaths.add(path);
      }

      const cleanupResults: Record<string, string> = { ...cloudinaryResults };

      if (postMediaPaths.size > 0) {
        const { error } = await adminClient.storage.from("post-media").remove([...postMediaPaths]);
        cleanupResults["supabase-post-media"] = error ? `error: ${error.message}` : `removed ${postMediaPaths.size}`;
      }

      if (proofPaths.size > 0) {
        const { error } = await adminClient.storage.from("donation-proofs").remove([...proofPaths]);
        cleanupResults["supabase-donation-proofs"] = error ? `error: ${error.message}` : `removed ${proofPaths.size}`;
      }

      const { error: deleteDonationsError } = await adminClient
        .from("donations")
        .delete()
        .eq("campaign_id", campaignId);
      if (deleteDonationsError) throw deleteDonationsError;

      const { error: deleteExpensesError } = await adminClient
        .from("expenses")
        .delete()
        .eq("campaign_id", campaignId);
      if (deleteExpensesError) throw deleteExpensesError;

      const { error: deleteCampaignError } = await adminClient
        .from("donation_campaigns")
        .delete()
        .eq("id", campaignId);
      if (deleteCampaignError) throw deleteCampaignError;

      return new Response(JSON.stringify({
        success: true,
        campaignId,
        campaignTitle: campaign.title,
        deletedDonations: donations?.length ?? 0,
        deletedExpenses: expenses?.length ?? 0,
        cleanupResults,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Unexpected error",
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

