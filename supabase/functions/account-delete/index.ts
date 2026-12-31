import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://varadayapalli.vercel.app",
  "http://localhost:8080",
  "http://localhost:5173",
  "http://localhost:3000",
  "capacitor://localhost",
  "http://localhost",
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  const isAllowed = ALLOWED_ORIGINS.includes(origin) || origin.endsWith(".vercel.app");
  return {
    "Access-Control-Allow-Origin": isAllowed ? origin : (origin || "https://varadayapalli.vercel.app"),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Credentials": "true",
  };
}

function json(body: unknown, status = 200, req?: Request) {
  const headers = req ? getCorsHeaders(req) : {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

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
  const data = await response.json().catch(() => null);
  return data?.result ?? "unknown";
}

/**
 * Check if a caller has account deletion management permission:
 * Returns true if super_admin OR admin with explicit 'account_deletion_manage' permission.
 */
async function checkCanManageAccountDeletion(adminClient: any, userId: string): Promise<{ allowed: boolean; role: string | null }> {
  const { data: roleData } = await adminClient
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();

  const role = roleData?.role ?? null;
  if (role === "super_admin") {
    return { allowed: true, role };
  }

  if (role === "admin") {
    const { data: permData } = await adminClient
      .from("admin_permissions")
      .select("id")
      .eq("user_id", userId)
      .eq("permission", "account_deletion_manage")
      .maybeSingle();

    return { allowed: !!permData, role };
  }

  return { allowed: false, role };
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405, req);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const cronSecret = Deno.env.get("CRON_SECRET");

    if (!supabaseUrl || !serviceRoleKey) {
      return json({ error: "Supabase server environment configuration is missing" }, 500, req);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const authHeader = req.headers.get("Authorization");
    const body = await req.json().catch(() => ({}));
    const action = body?.action || "request_deletion";

    // Allow cron/service_role calls for execute_scheduled_deletions with secret header
    const cronKey = req.headers.get("x-cron-secret") || req.headers.get("apikey");
    const isServiceOrCron =
      (!!cronKey && cronKey === serviceRoleKey) ||
      (!!cronSecret && !!cronKey && cronKey === cronSecret);

    let callerUser: any = null;
    if (!isServiceOrCron || action !== "execute_scheduled_deletions") {
      if (!authHeader?.startsWith("Bearer ")) {
        return json({ error: "Missing authorization token" }, 401, req);
      }
      const token = authHeader.replace(/^Bearer\s+/i, "");
      const { data: userData, error: authError } = await adminClient.auth.getUser(token);
      if (authError || !userData?.user) {
        return json({ error: authError?.message ?? "Unauthorized" }, 401, req);
      }
      callerUser = userData.user;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ACTION 1: NORMAL USER SUBMITS 30-DAY SCHEDULED DELETION REQUEST
    // ─────────────────────────────────────────────────────────────────────────
    if (action === "request_deletion") {
      const reason = body?.reason ? String(body.reason).trim() : null;

      // Check existing pending request
      const { data: existingRequest, error: checkError } = await adminClient
        .from("account_deletion_requests")
        .select("id, status, requested_at, scheduled_for")
        .eq("user_id", callerUser.id)
        .in("status", ["pending", "under_review"])
        .maybeSingle();

      if (checkError) {
        return json({ error: `Database check error: ${checkError.message}` }, 500, req);
      }

      if (existingRequest) {
        return json({
          success: true,
          status: "already_pending",
          requestId: existingRequest.id,
          requestedAt: existingRequest.requested_at,
          scheduledFor: existingRequest.scheduled_for,
          message: "A deletion request is already scheduled for this account.",
        }, 200, req);
      }

      // Get caller full_name for permanent audit retention
      const { data: callerProfile } = await adminClient
        .from("profiles")
        .select("full_name")
        .eq("user_id", callerUser.id)
        .maybeSingle();

      const userFullName = callerProfile?.full_name?.trim() || "Village Member";

      // Calculate 30-day grace period
      const scheduledFor = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

      // Insert new request
      const { data: newRequest, error: insertError } = await adminClient
        .from("account_deletion_requests")
        .insert({
          user_id: callerUser.id,
          user_full_name: userFullName,
          reason,
          status: "pending",
          deletion_type: "scheduled",
          scheduled_for: scheduledFor,
        })
        .select()
        .single();

      if (insertError) {
        if (
          insertError.code === "23505" ||
          insertError.message?.includes("duplicate") ||
          insertError.message?.includes("unique")
        ) {
          return json({
            success: true,
            status: "already_pending",
            message: "A deletion request is already scheduled for this account.",
          }, 200, req);
        }
        return json({ error: `Failed to create deletion request: ${insertError.message}` }, 500, req);
      }

      return json({
        success: true,
        status: "scheduled",
        requestId: newRequest.id,
        requestedAt: newRequest.requested_at,
        scheduledFor: newRequest.scheduled_for,
        message: "Account deletion scheduled. Permanent deletion will occur after 30 days. You may cancel at any time before then.",
      }, 200, req);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ACTION 2: NORMAL USER CANCELS THEIR PENDING REQUEST
    // ─────────────────────────────────────────────────────────────────────────
    if (action === "cancel_request") {
      const requestId = body?.requestId;
      const cancellationReason = body?.cancellationReason ? String(body.cancellationReason).trim() : null;

      let query = adminClient
        .from("account_deletion_requests")
        .update({
          status: "cancelled",
          cancelled_at: new Date().toISOString(),
          cancellation_reason: cancellationReason,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", callerUser.id)
        .in("status", ["pending", "under_review"]);

      if (requestId) {
        query = query.eq("id", requestId);
      }

      const { data, error: cancelError } = await query.select();

      if (cancelError) {
        return json({ error: `Failed to cancel request: ${cancelError.message}` }, 500, req);
      }

      if (!data || data.length === 0) {
        return json({ error: "No active deletion request found to cancel." }, 404, req);
      }

      return json({
        success: true,
        message: "Account deletion request cancelled successfully. Your account will remain active.",
      }, 200, req);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ACTION 3: SUPER ADMIN OR AUTHORIZED ADMIN REJECTS REQUEST
    // ─────────────────────────────────────────────────────────────────────────
    if (action === "super_admin_reject") {
      const { allowed } = await checkCanManageAccountDeletion(adminClient, callerUser.id);
      if (!allowed) {
        return json({ error: "Forbidden: You do not have permission to manage account deletion requests." }, 403, req);
      }

      const requestId = body?.requestId;
      const rejectionReason = body?.rejectionReason ? String(body.rejectionReason).trim() : "Request rejected by administrator.";

      if (!requestId) {
        return json({ error: "Missing required requestId." }, 400, req);
      }

      const { data: updatedRequest, error: updateError } = await adminClient
        .from("account_deletion_requests")
        .update({
          status: "rejected",
          reviewed_by: callerUser.id,
          reviewed_at: new Date().toISOString(),
          rejection_reason: rejectionReason,
        })
        .eq("id", requestId)
        .select()
        .single();

      if (updateError) {
        return json({ error: `Failed to reject request: ${updateError.message}` }, 500, req);
      }

      return json({
        success: true,
        message: "Account deletion request rejected.",
        request: updatedRequest,
      }, 200, req);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ACTION 4: IMMEDIATE PERMANENT DELETION (SUPER ADMIN OR AUTHORIZED ADMIN)
    // ─────────────────────────────────────────────────────────────────────────
    if (action === "super_admin_execute_delete") {
      const { allowed, role } = await checkCanManageAccountDeletion(adminClient, callerUser.id);
      if (!allowed) {
        return json({ error: "Forbidden: You do not have permission to execute permanent account deletion." }, 403, req);
      }

      let targetUserId: string | null = body?.targetUserId || null;
      const requestId: string | null = body?.requestId || null;

      // Fallback: resolve targetUserId from requestId if omitted or null (e.g. already-deleted/orphaned request)
      if (!targetUserId && requestId) {
        const { data: reqRow, error: reqLookupErr } = await adminClient
          .from("account_deletion_requests")
          .select("id, user_id, user_full_name, status")
          .eq("id", requestId)
          .maybeSingle();

        if (reqLookupErr) {
          return json({ error: `Failed to lookup deletion request: ${reqLookupErr.message}` }, 500, req);
        }

        if (!reqRow) {
          return json({ error: "Deletion request record not found." }, 404, req);
        }

        if (reqRow.user_id) {
          targetUserId = reqRow.user_id;
        } else {
          // User auth row was already removed (user_id set to NULL by ON DELETE SET NULL)
          const nowIso = new Date().toISOString();
          await adminClient
            .from("account_deletion_requests")
            .update({
              status: "completed",
              reviewed_by: callerUser.id,
              reviewed_at: nowIso,
              completed_at: nowIso,
            })
            .eq("id", requestId);

          return json({
            success: true,
            alreadyDeleted: true,
            message: "Orphaned deletion request resolved — user account was already deleted.",
            requestId,
          }, 200, req);
        }
      }

      if (!targetUserId) {
        return json({ error: "Missing required targetUserId or requestId." }, 400, req);
      }

      // Protection safeguard: NEVER allow deleting a super_admin (even by another delegated admin)
      const { data: targetRoleRow } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", targetUserId)
        .eq("role", "super_admin")
        .maybeSingle();

      if (targetRoleRow) {
        return json({
          error: "Protected account: Super Admin accounts cannot be deleted.",
        }, 403, req);
      }

      // Check target user exists
      const { data: targetProfile } = await adminClient
        .from("profiles")
        .select("user_id, full_name, avatar_url")
        .eq("user_id", targetUserId)
        .maybeSingle();

      // Financial safeguard check: Verify target is not an active financial admin
      const [{ count: expensesCount }, { count: donationsCount }] = await Promise.all([
        adminClient
          .from("expenses")
          .select("*", { count: "exact", head: true })
          .eq("responsible_admin", targetUserId),
        adminClient
          .from("donations")
          .select("*", { count: "exact", head: true })
          .eq("added_by", targetUserId),
      ]);

      if ((expensesCount ?? 0) > 0 || (donationsCount ?? 0) > 0) {
        return json({
          error: `Cannot delete account: This user is recorded as responsible administrator for ${expensesCount ?? 0} expense(s) and ${donationsCount ?? 0} donation record(s). Reassign financial responsibilities before deleting.`,
        }, 409, req);
      }

      // Personal Cloudinary Avatar Cleanup (Only personal avatar is destroyed; community media is preserved)
      let cloudinaryResult = "skipped";
      if (targetProfile?.avatar_url) {
        const asset = extractCloudinaryAsset(targetProfile.avatar_url);
        if (asset) {
          const accounts = getCloudinaryAccounts();
          const targetAccount = accounts.find((acc) => acc.cloudName === asset.cloudName) ?? accounts[0];
          if (targetAccount) {
            try {
              cloudinaryResult = await deleteFromCloudinary(
                asset.publicId,
                asset.resourceType,
                targetAccount.cloudName!,
                targetAccount.apiKey!,
                targetAccount.apiSecret!,
              );
            } catch (err) {
              console.warn("Cloudinary avatar cleanup exception:", err);
              cloudinaryResult = "error";
            }
          }
        }
      }

      // Remove user push tokens
      await adminClient.from("user_push_tokens").delete().eq("user_id", targetUserId);

      const targetFullName = targetProfile?.full_name?.trim() || "Village Member";

      // CRITICAL: Decouple community shared content BEFORE Auth deletion so it is preserved as "Village Member"
      const { error: anonError } = await adminClient.rpc("anonymize_user_community_content", { p_user_id: targetUserId });
      if (anonError) {
        console.error("Critical: Content anonymization failed:", anonError);
        return json({ error: `Content anonymization failed: ${anonError.message}` }, 500, req);
      }

      // Snapshot name and review metadata BEFORE Auth deletion so it survives even if response is lost
      if (requestId) {
        try {
          await adminClient
            .from("account_deletion_requests")
            .update({
              user_full_name: targetFullName,
              status: "under_review",
              reviewed_by: callerUser.id,
              reviewed_at: new Date().toISOString(),
            })
            .eq("id", requestId);
        } catch (preErr) {
          console.warn("Notice: Pre-deletion request update warning:", preErr);
        }
      }

      // Delete Supabase Auth user (with safe diagnostic error capturing)
      let deleteAuthError: any = null;
      try {
        const res = await adminClient.auth.admin.deleteUser(targetUserId);
        deleteAuthError = res.error;
      } catch (thrownAuthErr: any) {
        deleteAuthError = thrownAuthErr;
      }

      if (deleteAuthError) {
        const msg = deleteAuthError.message?.toLowerCase() || "";
        const isAlreadyDeleted = msg.includes("not found") || deleteAuthError.status === 404;
        if (!isAlreadyDeleted) {
          const authDiagnostic = {
            name: deleteAuthError.name || "AuthError",
            message: deleteAuthError.message || "Unknown auth error",
            status: deleteAuthError.status ?? null,
            code: deleteAuthError.code ?? null,
            details: (deleteAuthError as any).details ?? null,
            hint: (deleteAuthError as any).hint ?? null,
          };
          console.error("DIAGNOSTIC - auth.admin.deleteUser failed:", JSON.stringify(authDiagnostic));
          const diagnosticStr = `[${authDiagnostic.name} status=${authDiagnostic.status} code=${authDiagnostic.code}] ${authDiagnostic.message}${authDiagnostic.details ? ` Details: ${JSON.stringify(authDiagnostic.details)}` : ""}${authDiagnostic.hint ? ` Hint: ${authDiagnostic.hint}` : ""}`;
          return json({
            error: `Auth deletion failed: ${diagnosticStr}`,
            diagnostic: authDiagnostic,
          }, 500, req);
        }
      }

      // Update deletion request status to completed (querying by stable requestId since user_id is now NULL)
      if (requestId) {
        try {
          await adminClient
            .from("account_deletion_requests")
            .update({
              status: "completed",
              user_full_name: targetFullName,
              reviewed_by: callerUser.id,
              reviewed_at: new Date().toISOString(),
              completed_at: new Date().toISOString(),
            })
            .eq("id", requestId);
        } catch (reqUpdateErr) {
          console.warn("Notice: Deletion request row update:", reqUpdateErr);
        }
      }

      // Write permanent audit log
      try {
        await adminClient.from("admin_audit_log").insert({
          action_type: "account_deleted",
          entity_type: "user",
          entity_id: targetUserId,
          entity_name: targetFullName,
          performed_by: callerUser.id,
          performed_by_name: role === "super_admin" ? "Super Admin" : "Authorized Admin",
          metadata: {
            requestId: requestId ?? null,
            deletionType: "immediate",
            cloudinaryAvatarResult: cloudinaryResult,
          },
        });
      } catch (logErr) {
        console.warn("Audit log insert warning:", logErr);
      }

      return json({
        success: true,
        message: "User account permanently deleted successfully. Community content preserved.",
        userId: targetUserId,
        cloudinaryResult,
      }, 200, req);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ACTION 5: EXECUTE SCHEDULED 30-DAY DELETIONS (AUTOMATED SERVER/CRON)
    // ─────────────────────────────────────────────────────────────────────────
    if (action === "execute_scheduled_deletions") {
      // Must be service_role/CRON_SECRET OR caller with account_deletion_manage permission
      if (!isServiceOrCron) {
        if (!callerUser) {
          return json({ error: "Unauthorized: Missing credentials" }, 401, req);
        }
        const { allowed } = await checkCanManageAccountDeletion(adminClient, callerUser.id);
        if (!allowed) {
          return json({ error: "Forbidden: Not authorized to run scheduled deletions." }, 403, req);
        }
      }

      // Find requests whose scheduled_for <= now and status is pending or under_review
      const nowIso = new Date().toISOString();
      const { data: eligibleRequests, error: fetchErr } = await adminClient
        .from("account_deletion_requests")
        .select("id, user_id, status, scheduled_for, user_full_name")
        .in("status", ["pending", "under_review"])
        .lte("scheduled_for", nowIso)
        .limit(25);

      if (fetchErr) {
        return json({ error: `Failed to query scheduled deletions: ${fetchErr.message}` }, 500, req);
      }

      const results = [];
      for (const reqItem of (eligibleRequests ?? [])) {
        const targetUserId = reqItem.user_id;

        // Financial safeguard check
        const [{ count: expensesCount }, { count: donationsCount }] = await Promise.all([
          adminClient
            .from("expenses")
            .select("*", { count: "exact", head: true })
            .eq("responsible_admin", targetUserId),
          adminClient
            .from("donations")
            .select("*", { count: "exact", head: true })
            .eq("added_by", targetUserId),
        ]);

        if ((expensesCount ?? 0) > 0 || (donationsCount ?? 0) > 0) {
          results.push({ id: reqItem.id, user_id: targetUserId, status: "skipped_financial_conflict" });
          continue;
        }

        // Get avatar and profile
        const { data: targetProfile } = await adminClient
          .from("profiles")
          .select("avatar_url, full_name")
          .eq("user_id", targetUserId)
          .maybeSingle();

        const targetFullName = reqItem.user_full_name?.trim() || targetProfile?.full_name?.trim() || "Village Member";

        // Destroy personal avatar
        if (targetProfile?.avatar_url) {
          const asset = extractCloudinaryAsset(targetProfile.avatar_url);
          if (asset) {
            const accounts = getCloudinaryAccounts();
            const targetAccount = accounts.find((acc) => acc.cloudName === asset.cloudName) ?? accounts[0];
            if (targetAccount) {
              try {
                await deleteFromCloudinary(
                  asset.publicId,
                  asset.resourceType,
                  targetAccount.cloudName!,
                  targetAccount.apiKey!,
                  targetAccount.apiSecret!,
                );
              } catch (_) {}
            }
          }
        }

        // Remove push tokens
        await adminClient.from("user_push_tokens").delete().eq("user_id", targetUserId);

        // Anonymize community content
        const { error: anonError } = await adminClient.rpc("anonymize_user_community_content", { p_user_id: targetUserId });
        if (anonError) {
          console.error(`Scheduled deletion anonymization failed for ${targetUserId}:`, anonError);
          continue;
        }

        // Ensure user_full_name is snapshotted before auth deletion
        try {
          await adminClient
            .from("account_deletion_requests")
            .update({ user_full_name: targetFullName })
            .eq("id", reqItem.id);
        } catch (_) {}

        // Delete Auth user
        const { error: delErr } = await adminClient.auth.admin.deleteUser(targetUserId);
        if (delErr) {
          const msg = delErr.message?.toLowerCase() || "";
          const isAlreadyDeleted = msg.includes("not found") || (delErr as any).status === 404;
          if (!isAlreadyDeleted) {
            results.push({ id: reqItem.id, user_id: targetUserId, status: "auth_delete_failed", error: delErr.message });
            continue;
          }
        }

        // Mark completed by stable requestId
        await adminClient
          .from("account_deletion_requests")
          .update({
            status: "completed",
            user_full_name: targetFullName,
            completed_at: new Date().toISOString(),
          })
          .eq("id", reqItem.id);

        // Audit log
        try {
          await adminClient.from("admin_audit_log").insert({
            action_type: "account_deleted",
            entity_type: "user",
            entity_id: targetUserId,
            entity_name: targetFullName,
            performed_by: callerUser?.id ?? "00000000-0000-0000-0000-000000000000",
            performed_by_name: "Scheduled Deletion Service",
            metadata: {
              requestId: reqItem.id,
              deletionType: "scheduled",
            },
          });
        } catch (_) {}

        results.push({ id: reqItem.id, user_id: targetUserId, status: "deleted" });
      }

      return json({
        success: true,
        processed: results.length,
        results,
      }, 200, req);
    }

    return json({ error: `Unknown action: ${action}` }, 400, req);
  } catch (error: any) {
    return json({ error: error?.message ?? "Internal Server Error" }, 500, req);
  }
});
