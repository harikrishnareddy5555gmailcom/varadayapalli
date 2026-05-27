import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

    const { campaignId } = await req.json();
    if (!campaignId) {
      return new Response(JSON.stringify({ error: "campaignId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: campaign, error: campaignError } = await adminClient
      .from("donation_campaigns")
      .select("id, village_id, title, image_urls")
      .eq("id", campaignId)
      .maybeSingle();

    if (campaignError) {
      return new Response(JSON.stringify({ error: campaignError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!campaign) {
      return new Response(JSON.stringify({ error: "Campaign not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: roleRows, error: roleError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .eq("village_id", campaign.village_id)
      .in("role", ["super_admin", "admin"]);

    if (roleError) {
      return new Response(JSON.stringify({ error: roleError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isSuperAdmin = (roleRows ?? []).some((row) => row.role === "super_admin");
    const isAdmin = (roleRows ?? []).some((row) => row.role === "admin");
    let canDelete = isSuperAdmin;

    if (!canDelete && isAdmin) {
      const { data: permission, error: permissionError } = await adminClient
        .from("admin_permissions")
        .select("can_delete_campaign")
        .eq("user_id", userData.user.id)
        .eq("village_id", campaign.village_id)
        .maybeSingle();

      if (permissionError) {
        return new Response(JSON.stringify({ error: permissionError.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      canDelete = !!permission?.can_delete_campaign;
    }

    if (!canDelete) {
      return new Response(JSON.stringify({ error: "You do not have permission to delete this campaign" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const [{ data: donations, error: donationsError }, { data: expenses, error: expensesError }] = await Promise.all([
      adminClient.from("donations").select("id, proof_url").eq("campaign_id", campaignId),
      adminClient.from("expenses").select("id, proof_url").eq("campaign_id", campaignId),
    ]);

    if (donationsError || expensesError) {
      return new Response(JSON.stringify({ error: donationsError?.message ?? expensesError?.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const postMediaPaths = new Set<string>();
    const proofPaths = new Set<string>();

    for (const url of campaign.image_urls ?? []) {
      const path = storagePathFromPublicUrl(url, "post-media");
      if (path) postMediaPaths.add(path);
    }

    for (const row of [...(donations ?? []), ...(expenses ?? [])]) {
      if (!row.proof_url) continue;
      const path = storagePathFromPublicUrl(row.proof_url, "donation-proofs");
      if (path) proofPaths.add(path);
    }

    const cleanupResults: Record<string, string> = {};

    if (postMediaPaths.size > 0) {
      const { error } = await adminClient.storage.from("post-media").remove([...postMediaPaths]);
      cleanupResults["post-media"] = error ? `error: ${error.message}` : `removed ${postMediaPaths.size}`;
    }

    if (proofPaths.size > 0) {
      const { error } = await adminClient.storage.from("donation-proofs").remove([...proofPaths]);
      cleanupResults["donation-proofs"] = error ? `error: ${error.message}` : `removed ${proofPaths.size}`;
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
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Unexpected error",
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
