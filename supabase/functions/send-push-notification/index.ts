// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type PushBody = {
  villageId?: string | null;
  userId?: string | null;
  title?: string;
  message?: string;
  type?: string;
  actionUrl?: string | null;
  referenceId?: string | null;
  excludeUserId?: string | null;
  audience?: "registration_admins" | "event_admins";
};

type CategoryPreference = {
  inApp?: boolean;
  push?: boolean;
};

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id?: string;
};

class FcmSendError extends Error {
  disableToken: boolean;

  constructor(message: string, disableToken: boolean) {
    super(message);
    this.name = "FcmSendError";
    this.disableToken = disableToken;
  }
}

const roleRank: Record<string, number> = {
  super_admin: 1,
  admin: 2,
  moderator: 3,
  user: 4,
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new Error("Missing Supabase environment variables");
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) {
      return json({ error: "Unauthorized" }, 401);
    }

    const body = (await req.json()) as PushBody;
    const title = (body.title ?? "").trim();
    const message = (body.message ?? "").trim();
    if (!title || !message) {
      return json({ error: "Missing title or message" }, 400);
    }

    if (!body.villageId && !body.userId) {
      return json({ error: "Missing villageId or userId" }, 400);
    }

    const isRegistrationAdminAlert = body.type === "new_registration" && body.audience === "registration_admins";
    const isEventAdminAlert = body.type === "event" && body.audience === "event_admins";

    if (isRegistrationAdminAlert) {
      const allowed = await canSendRegistrationAlert(adminClient, authData.user.id, body.villageId, body.referenceId);
      if (!allowed) return json({ error: "Forbidden" }, 403);
    } else if (isEventAdminAlert) {
      const allowed = await canSendForVillage(adminClient, authData.user.id, body.villageId ?? "");
      if (!allowed) return json({ error: "Forbidden" }, 403);
    } else if (body.villageId) {
      const allowed = await canSendForVillage(adminClient, authData.user.id, body.villageId);
      if (!allowed) return json({ error: "Forbidden" }, 403);
    } else if (body.userId !== authData.user.id) {
      return json({ error: "Forbidden" }, 403);
    }

    let tokenQuery = adminClient
      .from("user_push_tokens")
      .select("token, user_id")
      .eq("enabled", true);

    if (isRegistrationAdminAlert) {
      const recipientIds = await getRegistrationAlertRecipientIds(adminClient, body.villageId);
      if (recipientIds.length === 0) return json({ sent: 0, failed: 0 });
      tokenQuery = tokenQuery.in("user_id", recipientIds);
    } else if (isEventAdminAlert) {
      const recipientIds = await getEventAlertRecipientIds(adminClient, body.villageId);
      if (recipientIds.length === 0) return json({ sent: 0, failed: 0 });
      tokenQuery = tokenQuery.in("user_id", recipientIds);
    } else if (body.userId) {
      tokenQuery = tokenQuery.eq("user_id", body.userId);
    } else {
      tokenQuery = tokenQuery.eq("village_id", body.villageId);
    }

    if (body.excludeUserId) {
      tokenQuery = tokenQuery.neq("user_id", body.excludeUserId);
    }

    const { data: tokenRows, error: tokenError } = await tokenQuery;
    if (tokenError) throw tokenError;

    const allowedTokenRows = await filterPushRecipients(adminClient, body, tokenRows ?? []);
    const tokens = [...new Set(allowedTokenRows.map((row: { token: string }) => row.token).filter(Boolean))];
    if (tokens.length === 0) {
      console.log("No push tokens found", {
        villageId: body.villageId ?? null,
        userId: body.userId ?? null,
        type: body.type ?? "general",
        audience: body.audience ?? null,
      });
      return json({ sent: 0, failed: 0 });
    }

    const accessToken = await getFcmAccessToken();
    const serviceAccount = getServiceAccount();
    const projectId = Deno.env.get("FCM_PROJECT_ID") || serviceAccount.project_id;
    if (!projectId) throw new Error("Missing FCM_PROJECT_ID");

    const results = await Promise.allSettled(
      tokens.map((token) =>
        sendFcmMessage({
          accessToken,
          projectId,
          token,
          title,
          message,
          data: {
            title,
            body: message,
            type: body.type ?? "general",
            action_url: body.actionUrl ?? "",
            reference_id: body.referenceId ?? "",
            notification_id: body.referenceId ?? "",
            village_id: body.villageId ?? "",
          },
        }),
      ),
    );

    const failedTokens = results
      .map((result, index) => ({ result, token: tokens[index] }))
      .filter(({ result }) => {
        if (result.status !== "rejected") return false;
        return result.reason instanceof FcmSendError && result.reason.disableToken;
      })
      .map(({ token }) => token);

    if (failedTokens.length > 0) {
      await adminClient.from("user_push_tokens").update({ enabled: false }).in("token", failedTokens);
    }

    console.log("Push notification result", {
      requested: tokens.length,
      sent: tokens.length - failedTokens.length,
      failed: failedTokens.length,
      type: body.type ?? "general",
    });

    return json({ sent: tokens.length - failedTokens.length, failed: failedTokens.length });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Push notification failed" }, 500);
  }
});

async function filterPushRecipients(
  adminClient: ReturnType<typeof createClient>,
  body: PushBody,
  tokenRows: Array<{ token: string; user_id: string }>,
) {
  if (tokenRows.length === 0) return tokenRows;

  const category = notificationCategory(body);
  const villageId = body.villageId ?? null;
  const userIds = [...new Set(tokenRows.map((row) => row.user_id).filter(Boolean))];

  let villagePreferences: Record<string, CategoryPreference> = {};
  let villagePushEnabled = true;
  if (villageId) {
    try {
      const { data: settings, error: settingsError } = await adminClient
        .from("village_notification_settings")
        .select("push_notifications_enabled, category_preferences")
        .eq("village_id", villageId)
        .maybeSingle();

      if (!settingsError && settings) {
        villagePushEnabled = settings.push_notifications_enabled !== false;
        villagePreferences = (settings.category_preferences ?? {}) as Record<string, CategoryPreference>;
      }
    } catch (e) {
      console.warn("Could not query village_notification_settings (might be missing):", e);
    }
  }

  if (!villagePushEnabled || preferenceEnabled(villagePreferences, category, "push") === false) {
    return [];
  }

  let userPreferences: any[] = [];
  try {
    let userPreferenceQuery = adminClient
      .from("user_notification_preferences")
      .select("user_id, push_notifications_enabled, category_preferences")
      .in("user_id", userIds);

    if (villageId) {
      userPreferenceQuery = userPreferenceQuery.eq("village_id", villageId);
    }

    const { data, error: userPrefsError } = await userPreferenceQuery;
    if (!userPrefsError && data) {
      userPreferences = data;
    }
  } catch (e) {
    console.warn("Could not query user_notification_preferences (might be missing):", e);
  }

  const byUserId = new Map(
    (userPreferences ?? []).map((row: { user_id: string; push_notifications_enabled?: boolean; category_preferences?: Record<string, CategoryPreference> }) => [
      row.user_id,
      row,
    ]),
  );

  return tokenRows.filter((row) => {
    const prefs = byUserId.get(row.user_id);
    if (prefs?.push_notifications_enabled === false) return false;
    return preferenceEnabled(prefs?.category_preferences ?? {}, category, "push");
  });
}

function notificationCategory(body: PushBody) {
  const actionUrl = body.actionUrl ?? "";
  const type = body.type ?? "";
  const text = `${body.title ?? ""} ${body.message ?? ""}`.toLowerCase();

  if (type === "emergency") return "emergency";
  if (type === "comment") return "comments";
  if (type === "complaint_update" || actionUrl.includes("/complaints")) return "complaints";
  if (type === "project_update" || actionUrl.includes("/projects")) return "projects";
  if (type === "event" || actionUrl.includes("/events")) return "events";
  if (type === "new_registration" || text.includes("registration")) return "registrations";
  if (actionUrl.includes("/polls")) return "polls";
  if (actionUrl.includes("status=")) return "status";
  if (/^https?:\/\//i.test(actionUrl) || actionUrl.endsWith(".apk") || actionUrl.includes("/app-releases/")) return "app_updates";
  if (type === "announcement" || actionUrl.includes("/feed")) return "feed";
  return "general";
}

function preferenceEnabled(preferences: Record<string, CategoryPreference>, category: string, channel: "push" | "inApp") {
  return preferences?.[category]?.[channel] !== false;
}

async function canSendForVillage(adminClient: ReturnType<typeof createClient>, userId: string, villageId: string) {
  const [{ data: profile }, { data: roles }] = await Promise.all([
    adminClient
      .from("profiles")
      .select("user_id")
      .eq("user_id", userId)
      .eq("village_id", villageId)
      .eq("status", "active")
      .maybeSingle(),
    adminClient.from("user_roles").select("role").eq("user_id", userId),
  ]);

  const topRole = (roles ?? [])
    .map((row: { role: string }) => row.role)
    .sort((a: string, b: string) => (roleRank[a] ?? 99) - (roleRank[b] ?? 99))[0];

  return Boolean(profile) || topRole === "super_admin" || topRole === "admin" || topRole === "moderator";
}

async function canSendRegistrationAlert(
  adminClient: ReturnType<typeof createClient>,
  userId: string,
  villageId?: string | null,
  referenceId?: string | null,
) {
  if (!villageId || !referenceId || referenceId !== userId) return false;

  const { data: profile } = await adminClient
    .from("profiles")
    .select("user_id")
    .eq("user_id", userId)
    .eq("village_id", villageId)
    .eq("status", "pending")
    .maybeSingle();

  return Boolean(profile);
}

async function getRegistrationAlertRecipientIds(adminClient: ReturnType<typeof createClient>, villageId?: string | null) {
  const [{ data: superAdmins }, { data: selectedAdmins }] = await Promise.all([
    adminClient.from("user_roles").select("user_id").eq("role", "super_admin"),
    adminClient
      .from("registration_notification_recipients")
      .select("user_id")
      .eq("enabled", true)
      .eq("village_id", villageId),
  ]);

  return [
    ...new Set([
      ...(superAdmins ?? []).map((row: { user_id: string }) => row.user_id),
      ...(selectedAdmins ?? []).map((row: { user_id: string }) => row.user_id),
    ]),
  ];
}

async function getEventAlertRecipientIds(adminClient: ReturnType<typeof createClient>, villageId?: string | null) {
  const [{ data: superAdmins }, { data: villageAdmins }] = await Promise.all([
    adminClient.from("user_roles").select("user_id").eq("role", "super_admin"),
    villageId
      ? adminClient.from("user_roles").select("user_id").eq("role", "admin").eq("village_id", villageId)
      : adminClient.from("user_roles").select("user_id").eq("role", "admin"),
  ]);

  return [
    ...new Set([
      ...(superAdmins ?? []).map((row: { user_id: string }) => row.user_id),
      ...(villageAdmins ?? []).map((row: { user_id: string }) => row.user_id),
    ]),
  ];
}

async function sendFcmMessage({
  accessToken,
  projectId,
  token,
  title,
  message,
  data,
}: {
  accessToken: string;
  projectId: string;
  token: string;
  title: string;
  message: string;
  data: Record<string, string>;
}) {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, body: message },
        data,
        android: {
          priority: "HIGH",
          notification: {
            sound: "default",
            default_sound: true,
            default_vibrate_timings: true,
            notification_priority: "PRIORITY_HIGH",
            visibility: "PUBLIC",
          },
        },
        apns: {
          headers: {
            "apns-push-type": "alert",
            "apns-priority": "10",
          },
          payload: {
            aps: {
              alert: {
                title,
                body: message,
              },
              sound: "default",
            },
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error("FCM send failed", { status: response.status, body: text, token, title, message });
    throw new FcmSendError(`FCM send failed (${response.status}): ${text}`, shouldDisableToken(response.status, text));
  }
}

function shouldDisableToken(status: number, responseText: string) {
  if (status === 404 || status === 410) return true;
  if (status !== 400) return false;

  try {
    const parsed = JSON.parse(responseText);
    const details = Array.isArray(parsed?.error?.details) ? parsed.error.details : [];
    return details.some((detail: { errorCode?: string }) =>
      ["UNREGISTERED", "INVALID_ARGUMENT", "SENDER_ID_MISMATCH"].includes(detail.errorCode ?? ""),
    );
  } catch {
    return responseText.includes("UNREGISTERED") || responseText.includes("SENDER_ID_MISMATCH");
  }
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

async function getFcmAccessToken() {
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAt - 60_000) {
    return cachedAccessToken.token;
  }

  const serviceAccount = getServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const jwt = await signJwt(
    { alg: "RS256", typ: "JWT" },
    {
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    },
    serviceAccount.private_key,
  );

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  const tokenJson = await tokenResponse.json();
  if (!tokenResponse.ok) {
    throw new Error(tokenJson?.error_description ?? "Could not get FCM access token");
  }

  cachedAccessToken = {
    token: tokenJson.access_token,
    expiresAt: Date.now() + Number(tokenJson.expires_in ?? 3600) * 1000,
  };
  return cachedAccessToken.token;
}

function getServiceAccount(): ServiceAccount {
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT_JSON");
  if (raw) {
    return JSON.parse(raw) as ServiceAccount;
  }

  const base64 = Deno.env.get("FCM_SERVICE_ACCOUNT_JSON_BASE64");
  if (!base64) {
    throw new Error("Missing FCM_SERVICE_ACCOUNT_JSON or FCM_SERVICE_ACCOUNT_JSON_BASE64 secret");
  }

  return JSON.parse(atob(base64)) as ServiceAccount;
}

async function signJwt(header: Record<string, unknown>, payload: Record<string, unknown>, privateKeyPem: string) {
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const input = `${encodedHeader}.${encodedPayload}`;
  const key = await importPrivateKey(privateKeyPem);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(input));
  return `${input}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function importPrivateKey(privateKeyPem: string) {
  const pem = privateKeyPem.replace(/\\n/g, "\n");
  const base64 = pem
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s/g, "");
  const binary = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

  return crypto.subtle.importKey(
    "pkcs8",
    binary.buffer,
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );
}

function base64UrlEncode(value: string | Uint8Array) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
