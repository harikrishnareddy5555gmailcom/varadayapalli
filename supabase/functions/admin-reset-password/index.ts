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

  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const { data: roles, error: rolesError } = await adminClient
    .from('user_roles')
    .select('role')
    .eq('user_id', authData.user.id)
    .in('role', ['super_admin', 'admin']);

  if (rolesError) {
    return json({ error: rolesError.message }, 400);
  }

  if ((roles?.length ?? 0) === 0) {
    return json({ error: 'Forbidden' }, 403);
  }

  const { userId, password } = await req.json();
  if (!userId || typeof password !== 'string' || password.length < 8) {
    return json({ error: 'Valid userId and password with at least 8 characters are required' }, 400);
  }

  const { data, error } = await adminClient.auth.admin.updateUserById(userId, { password });
  if (error) {
    return json({ error: error.message }, 400);
  }

  return json({ success: true, user: data.user?.email ?? null });
});
