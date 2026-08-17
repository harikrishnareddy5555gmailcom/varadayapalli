// @ts-nocheck
/**
 * Edge Function: game-player-delete
 *
 * Securely deletes a game_team_member record AND removes their photo from Cloudinary.
 * Uses server-side credentials — no need to expose API secrets to client.
 *
 * POST body: { memberId: string }
 * Auth: Bearer <user-jwt>
 *
 * Authorization rules:
 *   - Super admin / admin: always allowed
 *   - User with can_manage_game permission for the game: allowed
 *   - The player themselves (linked_user_id === user.id): NOT allowed to self-delete
 */

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ── Cloudinary accounts ────────────────────────────────────────────────────────
function getCloudinaryAccounts() {
  return [
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_1"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY1"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET1"),
    },
    {
      cloudName: Deno.env.get("CLOUDINARY_CLOUD_NAME_2"),
      apiKey:    Deno.env.get("CLOUDINARY_API_KEY2"),
      apiSecret: Deno.env.get("CLOUDINARY_API_SECRET2"),
    },
    {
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

  const result = await response.json();
  return result.result ?? "unknown";
}

// ── Main handler ───────────────────────────────────────────────────────────────
serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace("Bearer ", "");

    if (!token) {
      return new Response(JSON.stringify({ error: "Missing authorization token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Admin client (service role) for privileged DB operations
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Verify the requesting user
    const { data: { user }, error: authError } = await adminClient.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { memberId } = body;

    if (!memberId) {
      return new Response(JSON.stringify({ error: "memberId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch the player record
    const { data: member, error: memberError } = await adminClient
      .from("game_team_members")
      .select("id, game_id, team_id, member_name, photo_url, linked_user_id, created_by")
      .eq("id", memberId)
      .maybeSingle();

    if (memberError) throw new Error(memberError.message);
    if (!member) {
      return new Response(JSON.stringify({ error: "Player not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Authorization check ─────────────────────────────────────────────────
    const { data: roles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);

    const isAdminLevel = (roles ?? []).some(
      (r) => r.role === "super_admin" || r.role === "admin"
    );

    let allowed = isAdminLevel;

    if (!allowed) {
      // Check game-level manage permission
      const { data: perm } = await adminClient
        .from("game_permissions")
        .select("can_manage_game, can_manage_teams")
        .eq("game_id", member.game_id)
        .eq("user_id", user.id)
        .maybeSingle();

      allowed = !!(perm?.can_manage_game || perm?.can_manage_teams);
    }

    if (!allowed && member.created_by === user.id) {
      allowed = true; // The person who added this player can also remove them
    }

    if (!allowed) {
      return new Response(JSON.stringify({ error: "You do not have permission to delete this player" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Delete from DB ──────────────────────────────────────────────────────
    const { error: deleteError } = await adminClient
      .from("game_team_members")
      .delete()
      .eq("id", memberId);

    if (deleteError) throw new Error(deleteError.message);

    // ── Delete photo from Cloudinary ─────────────────────────────────────────
    const cloudinaryResult: Record<string, string> = {};
    if (member.photo_url) {
      const publicId = extractPublicId(member.photo_url);
      const cloudName = extractCloudNameFromUrl(member.photo_url);
      const account = getCloudinaryAccounts().find((a) => a.cloudName === cloudName);

      if (!publicId) {
        cloudinaryResult.status = "skipped - no public_id";
      } else if (!account) {
        cloudinaryResult.status = `skipped - no account for cloud "${cloudName}"`;
      } else {
        const resourceType = member.photo_url.includes("/video/") ? "video" : "image";
        try {
          const result = await deleteFromCloudinary(
            publicId,
            resourceType,
            account.cloudName!,
            account.apiKey!,
            account.apiSecret!,
          );
          cloudinaryResult.status = result;
          cloudinaryResult.publicId = publicId;
        } catch (err: any) {
          cloudinaryResult.status = `error: ${err.message}`;
        }
      }
    } else {
      cloudinaryResult.status = "no_photo";
    }

    return new Response(
      JSON.stringify({
        success: true,
        memberId,
        memberName: member.member_name,
        cloudinary: cloudinaryResult,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message ?? "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
