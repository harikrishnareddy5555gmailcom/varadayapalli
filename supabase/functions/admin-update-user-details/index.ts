import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');

  if (!serviceRoleKey || !anonKey || !supabaseUrl) {
    return json({ error: 'Supabase server environment is missing' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Missing authorization token' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Verify caller's session
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return json({ error: 'Unauthorized' }, 401);
  }

  // Get caller's roles
  const { data: userRoles, error: rolesError } = await adminClient
    .from('user_roles')
    .select('role')
    .eq('user_id', authData.user.id);

  if (rolesError) {
    return json({ error: rolesError.message }, 400);
  }

  const isCallerSuperAdmin = userRoles?.some(r => r.role === 'super_admin') ?? false;
  const isCallerAdmin = userRoles?.some(r => r.role === 'admin') ?? false;

  const body = await req.json().catch(() => ({}));
  const { action, userId, newMobile, newEmail, villageId } = body;

  // Action: check-admin-status
  if (action === 'check-admin-status') {
    let query = adminClient
      .from('registration_notification_recipients')
      .select('enabled')
      .eq('user_id', authData.user.id);

    if (villageId) {
      query = query.eq('village_id', villageId);
    }

    const { data: alertSetting, error: alertError } = await query.maybeSingle();

    return json({
      isSuperAdmin: isCallerSuperAdmin,
      isAdmin: isCallerAdmin,
      isSelectedAdmin: !!alertSetting?.enabled,
      debug: {
        callerId: authData.user.id,
        villageId,
        alertSetting,
        alertError: alertError?.message || null,
        isCallerAdmin,
        isCallerSuperAdmin,
      }
    });
  }

  // Verify caller is super_admin for update-credentials
  if (!isCallerSuperAdmin) {
    return json({ error: 'Forbidden: Only super admins can update mobile number and email' }, 403);
  }

  if (!userId) {
    return json({ error: 'target userId is required' }, 400);
  }

  const normalizedMobile = newMobile ? newMobile.replace(/\D/g, '').slice(0, 10) : '';
  const normalizedEmail = newEmail ? newEmail.trim().toLowerCase() : '';

  if (newMobile && normalizedMobile.length !== 10) {
    return json({ error: 'Invalid 10-digit mobile number' }, 400);
  }

  if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return json({ error: 'Invalid email address' }, 400);
  }

  // Check if mobile number is already used by another user
  if (normalizedMobile) {
    const { data: existingMobile, error: mobileError } = await adminClient
      .from('profiles')
      .select('user_id, full_name')
      .eq('mobile_number', normalizedMobile)
      .neq('user_id', userId)
      .maybeSingle();

    if (mobileError) {
      return json({ error: 'Database error checking mobile number duplication' }, 500);
    }
    if (existingMobile) {
      return json({ error: `Mobile number is already registered to ${existingMobile.full_name || 'another user'}` }, 400);
    }
  }

  // Check if email is already used by another user
  if (normalizedEmail) {
    const { data: existingEmail, error: emailError } = await adminClient
      .from('profiles')
      .select('user_id, full_name')
      .eq('email', normalizedEmail)
      .neq('user_id', userId)
      .maybeSingle();

    if (emailError) {
      return json({ error: 'Database error checking email duplication' }, 500);
    }
    if (existingEmail) {
      return json({ error: `Email is already registered to ${existingEmail.full_name || 'another user'}` }, 400);
    }
  }

  // Fetch the target user's current metadata to preserve other fields (e.g. full_name, gender, etc.)
  const { data: targetUser, error: getTargetUserError } = await adminClient.auth.admin.getUserById(userId);
  if (getTargetUserError || !targetUser?.user) {
    return json({ error: getTargetUserError?.message || 'Target user not found' }, 404);
  }

  const currentMetadata = targetUser.user.user_metadata || {};
  const updatedMetadata = {
    ...currentMetadata,
  };

  const authUpdates: Record<string, any> = {};

  if (normalizedMobile) {
    authUpdates.email = `${normalizedMobile}@villageconnect.app`;
    updatedMetadata.mobile_number = normalizedMobile;
  }

  if (normalizedEmail) {
    updatedMetadata.real_email = normalizedEmail;
  }

  authUpdates.user_metadata = updatedMetadata;

  // 1️⃣ Update auth.users via Supabase Admin API
  const { data: updatedAuthUser, error: updateAuthError } = await adminClient.auth.admin.updateUserById(userId, authUpdates);
  if (updateAuthError) {
    return json({ error: `Auth update failed: ${updateAuthError.message}` }, 400);
  }

  // 2️⃣ Update public.profiles row
  const profileUpdates: Record<string, any> = {};
  if (normalizedMobile) {
    profileUpdates.mobile_number = normalizedMobile;
  }
  if (normalizedEmail) {
    profileUpdates.email = normalizedEmail;
  }

  const { error: profileError } = await adminClient
    .from('profiles')
    .update(profileUpdates)
    .eq('user_id', userId);

  if (profileError) {
    return json({ error: `Profile update failed: ${profileError.message}` }, 400);
  }

  return json({ success: true, user: updatedAuthUser.user?.email || null });
});
