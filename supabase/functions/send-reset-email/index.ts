import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

console.log('[send-reset-email] Function booted');

Deno.serve(async (req) => {
  const requestId = crypto.randomUUID();
  console.log(`[send-reset-email][${requestId}] Incoming request`, {
    method: req.method,
    url: req.url,
    hasAuthorizationHeader: req.headers.has('authorization'),
    hasApiKeyHeader: req.headers.has('apikey'),
    contentType: req.headers.get('content-type'),
  });

  if (req.method === 'OPTIONS') {
    console.log(`[send-reset-email][${requestId}] OPTIONS preflight handled`);
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    console.log(`[send-reset-email][${requestId}] Parsed request body`, body);

    const { email, redirectTo } = body;
    console.log(`[send-reset-email][${requestId}] Received request for email:`, email);

    if (!email) {
      console.log(`[send-reset-email][${requestId}] Missing email in request body`);
      return new Response(JSON.stringify({ error: 'Email is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const resendApiKey = Deno.env.get('RESEND_API_KEY')!;
    const fromEmail = Deno.env.get('FROM_EMAIL') ?? 'onboarding@resend.dev';
    const siteUrl = Deno.env.get('SITE_URL') ?? 'https://varadayapalli.vercel.app';

    console.log(`[send-reset-email][${requestId}] ENV check`, {
      hasSupabaseUrl: !!supabaseUrl,
      hasServiceRoleKey: !!serviceRoleKey,
      hasResendApiKey: !!resendApiKey,
      fromEmail,
      siteUrl,
    });

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Find user by real email in profiles
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('user_id, mobile_number')
      .eq('email', email.toLowerCase().trim())
      .maybeSingle();

    console.log(`[send-reset-email][${requestId}] Profile lookup result`, {
      profile,
      profileError,
    });

    if (profileError || !profile) {
      console.log(`[send-reset-email][${requestId}] No profile found for email:`, email);
      // Still return success to avoid email enumeration
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Build the fake auth email used during signup
    const fakeAuthEmail = `${profile.mobile_number}@villageconnect.app`;
    console.log(`[send-reset-email][${requestId}] Generating reset link for auth email:`, fakeAuthEmail);

    // Generate password reset link
    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'recovery',
      email: fakeAuthEmail,
      options: {
        redirectTo: redirectTo ?? `${siteUrl}/reset-password`,
      },
    });

    console.log(`[send-reset-email][${requestId}] Link generation result`, {
      linkError,
      hasActionLink: !!linkData?.properties?.action_link,
    });

    if (linkError || !linkData?.properties?.action_link) {
      return new Response(JSON.stringify({ error: 'Failed to generate reset link' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const resetLink = linkData.properties.action_link;

    // Send via Resend
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: email,
        subject: 'Reset your Varadayapalli password',
        html: `
          <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
            <h2 style="color: #7c3aed;">Password Reset Request</h2>
            <p>Click the button below to reset your password. This link expires in 1 hour.</p>
            <a href="${resetLink}" 
               style="display:inline-block;background:#7c3aed;color:#fff;padding:12px 28px;
                      border-radius:8px;text-decoration:none;font-weight:600;margin:16px 0;">
              Reset Password
            </a>
            <p style="color:#888;font-size:12px;margin-top:24px;">
              If you didn't request this, you can safely ignore this email.
            </p>
          </div>
        `,
      }),
    });

    const emailJson = await emailRes.json();
    console.log(`[send-reset-email][${requestId}] Resend API response`, {
      ok: emailRes.ok,
      status: emailRes.status,
      body: emailJson,
    });

    if (!emailRes.ok) {
      return new Response(JSON.stringify({
        error: typeof emailJson?.message === 'string'
          ? emailJson.message
          : 'Failed to send reset email',
        details: emailJson,
      }), {
        status: emailRes.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[send-reset-email][${requestId}] Reset email sent successfully`);
    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    console.error(`[send-reset-email][${requestId}] Unhandled error:`, err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
