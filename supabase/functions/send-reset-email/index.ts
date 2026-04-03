import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { email, redirectTo } = await req.json();
    console.log('Received request for email:', email);

    if (!email) {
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

    console.log('ENV check - supabaseUrl:', !!supabaseUrl, 'serviceKey:', !!serviceRoleKey, 'resend:', !!resendApiKey);

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Find user by real email in profiles
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('user_id, mobile_number')
      .eq('email', email.toLowerCase().trim())
      .maybeSingle();

    console.log('Profile lookup result:', profile, 'error:', profileError);

    if (profileError || !profile) {
      console.log('No profile found for email:', email);
      // Still return success to avoid email enumeration
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Build the fake auth email used during signup
    const fakeAuthEmail = `${profile.mobile_number}@villageconnect.app`;
    console.log('Generating reset link for auth email:', fakeAuthEmail);

    // Generate password reset link
    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'recovery',
      email: fakeAuthEmail,
      options: {
        redirectTo: redirectTo ?? `${siteUrl}/reset-password`,
      },
    });

    console.log('Link generation - error:', linkError, 'link exists:', !!linkData?.properties?.action_link);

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
    console.log('Resend API response:', JSON.stringify(emailJson));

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

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    console.error('Unhandled error:', err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
