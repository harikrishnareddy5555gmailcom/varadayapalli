import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, x-cron-secret, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

async function sendViaBrevo(params: {
  apiKey: string;
  fromEmail: string;
  toEmails: string[];
  subject: string;
  html: string;
}) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': params.apiKey,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({
      sender: {
        email: params.fromEmail,
        name: 'Varadayapalli Weekly Digest',
      },
      to: params.toEmails.map((email) => ({ email })),
      subject: params.subject,
      htmlContent: params.html,
    }),
  });

  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const brevoApiKey = Deno.env.get('BREVO_API_KEY');
    const fromEmail = Deno.env.get('FROM_EMAIL');
    const cronSecret = Deno.env.get('WEEKLY_DIGEST_SECRET');
    const fallbackSuperadminEmail = Deno.env.get('SUPERADMIN_EMAIL');
    const siteUrl = Deno.env.get('SITE_URL') ?? 'https://varadayapalli.vercel.app';

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Missing Supabase server configuration' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Require either x-cron-secret (when configured) or service role Bearer token
    const providedSecret = req.headers.get('x-cron-secret') ?? '';
    const authHeader = req.headers.get('authorization') ?? '';
    const isAuthorizedBySecret = Boolean(cronSecret && providedSecret === cronSecret);
    const isAuthorizedByServiceRole = authHeader === `Bearer ${serviceRoleKey}`;

    if (cronSecret ? (!isAuthorizedBySecret && !isAuthorizedByServiceRole) : !isAuthorizedByServiceRole) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!brevoApiKey || !fromEmail) {
      return new Response(JSON.stringify({ error: 'Missing BREVO_API_KEY or FROM_EMAIL secret' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    // Run lightweight aggregate counts in parallel (keeps DB active without overloading Nano CPU)
    const [
      newUsersRes,
      pendingUsersRes,
      totalUsersRes,
      newPostsRes,
      newMemoriesRes,
      newEventsRes,
      openComplaintsRes,
      superAdminRolesRes,
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('full_name, mobile_number, status, created_at')
        .gte('created_at', sevenDaysAgo)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending'),
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true }),
      supabase
        .from('posts')
        .select('id', { count: 'exact', head: true })
        .eq('is_deleted', false)
        .gte('created_at', sevenDaysAgo),
      supabase
        .from('memories')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', sevenDaysAgo),
      supabase
        .from('events')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', sevenDaysAgo),
      supabase
        .from('complaints')
        .select('id', { count: 'exact', head: true })
        .in('status', ['open', 'pending', 'in_progress']),
      supabase
        .from('user_roles')
        .select('user_id')
        .eq('role', 'super_admin'),
    ]);

    const superAdminIds = (superAdminRolesRes.data ?? []).map((r: { user_id: string }) => r.user_id);
    const recipientSet = new Set<string>();

    if (superAdminIds.length > 0) {
      const { data: adminProfiles } = await supabase
        .from('profiles')
        .select('email')
        .in('user_id', superAdminIds);

      for (const p of adminProfiles ?? []) {
        if (p?.email && typeof p.email === 'string' && p.email.includes('@')) {
          recipientSet.add(p.email.trim().toLowerCase());
        }
      }
    }

    if (fallbackSuperadminEmail && fallbackSuperadminEmail.includes('@')) {
      for (const em of fallbackSuperadminEmail.split(',')) {
        const clean = em.trim().toLowerCase();
        if (clean) recipientSet.add(clean);
      }
    }

    const recipients = Array.from(recipientSet);
    if (recipients.length === 0) {
      return new Response(JSON.stringify({
        error: 'No super_admin email found. Add SUPERADMIN_EMAIL secret or set email on a super_admin profile.',
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const newUsers = newUsersRes.data ?? [];
    const pendingCount = pendingUsersRes.count ?? 0;
    const totalUsers = totalUsersRes.count ?? 0;
    const newPosts = newPostsRes.count ?? 0;
    const newMemories = newMemoriesRes.count ?? 0;
    const newEvents = newEventsRes.count ?? 0;
    const openComplaints = openComplaintsRes.count ?? 0;

    const newUsersRows = newUsers.length > 0
      ? newUsers.map((u: any) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #eee;">${String(u.full_name || 'Unnamed').replace(/</g, '&lt;')}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #eee;">${String(u.mobile_number || '-').replace(/</g, '&lt;')}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #eee;">${String(u.status || 'pending').replace(/</g, '&lt;')}</td>
          </tr>
        `).join('')
      : `<tr><td colspan="3" style="padding:10px;color:#666;">No new users registered this week.</td></tr>`;

    const dateLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });

    const subject = `Varadayapalli Weekly Update — ${newUsers.length} new user(s), ${pendingCount} pending (${dateLabel})`;
    const html = `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111;">
        <h2 style="margin:0 0 8px;color:#0f766e;">Varadayapalli Weekly Digest</h2>
        <p style="margin:0 0 20px;color:#555;font-size:13px;">Weekly summary for the last 7 days (${dateLabel})</p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;background:#f8fafc;border-radius:8px;">
          <tr>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;"><strong>Total Users</strong></td>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;">${totalUsers}</td>
          </tr>
          <tr>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;"><strong>New Users (7d)</strong></td>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;">${newUsers.length}</td>
          </tr>
          <tr>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;"><strong>Pending Approval</strong></td>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;color:${pendingCount > 0 ? '#b45309' : '#0f766e'};font-weight:bold;">${pendingCount}</td>
          </tr>
          <tr>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;"><strong>New Posts (7d)</strong></td>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;">${newPosts}</td>
          </tr>
          <tr>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;"><strong>New Memories (7d)</strong></td>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;">${newMemories}</td>
          </tr>
          <tr>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;"><strong>New Events (7d)</strong></td>
            <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;">${newEvents}</td>
          </tr>
          <tr>
            <td style="padding:12px;"><strong>Open Complaints</strong></td>
            <td style="padding:12px;text-align:right;">${openComplaints}</td>
          </tr>
        </table>

        <h3 style="margin:0 0 8px;font-size:15px;">Recent Registrations</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:8px 10px;">Name</th>
              <th style="padding:8px 10px;">Mobile</th>
              <th style="padding:8px 10px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${newUsersRows}
          </tbody>
        </table>

        <a href="${siteUrl}/admin/users" style="display:inline-block;background:#0f766e;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:14px;font-weight:600;">
          Open Admin Dashboard
        </a>

        <p style="margin-top:24px;color:#888;font-size:12px;">
          Automated weekly health &amp; activity digest (keeps Supabase database &amp; Brevo API key active).
        </p>
      </div>
    `;

    const mailResult = await sendViaBrevo({
      apiKey: brevoApiKey,
      fromEmail,
      toEmails: recipients,
      subject,
      html,
    });

    if (!mailResult.ok) {
      console.error('Weekly digest Brevo send failed:', mailResult.data);
      return new Response(JSON.stringify({
        error: 'Failed to send weekly digest via Brevo',
        details: mailResult.data,
      }), {
        status: mailResult.status || 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      recipients,
      stats: {
        totalUsers,
        newUsers: newUsers.length,
        pendingCount,
        newPosts,
        newMemories,
        newEvents,
        openComplaints,
      },
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
