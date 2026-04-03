// supabase/functions/send-reset-email/index.ts
// Deploy: supabase functions deploy send-reset-email
//
// This Edge Function:
// 1. Accepts a real email address from the user
// 2. Looks up the profile to find the matching auth user
// 3. Generates a password reset link via Supabase Admin API
// 4. Sends it to the REAL email via your own mail provider (Resend/SendGrid etc.)

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { email, redirectTo } = await req.json();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return new Response(
        JSON.stringify({ error: 'Invalid email' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Admin client — uses SERVICE_ROLE_KEY (set in Supabase dashboard secrets)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Step 1: Find user's profile by their real email
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, mobile_number, email')
      .eq('email', email.toLowerCase().trim())
      .maybeSingle();

    // Always return success — don't reveal if email exists (security)
    if (profileError || !profile) {
      console.log('Profile not found for email:', email);
      return new Response(
        JSON.stringify({ success: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Step 2: Generate reset link using the auth user's ID
    // The auth user was created with fake email (mobile@villageconnect.app)
    // generateLink works by user ID so this is fine
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'recovery',
      email: `${profile.mobile_number}@villageconnect.app`, // the fake auth email
      options: {
        redirectTo: redirectTo || `${Deno.env.get('SITE_URL')}/reset-password`,
      },
    });

    if (linkError || !linkData?.properties?.action_link) {
      console.error('Generate link error:', linkError);
      return new Response(
        JSON.stringify({ success: true }), // still return success for security
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const resetLink = linkData.properties.action_link;

    // Step 3: Send email via YOUR mail provider
    // ── Option A: Resend (https://resend.com) ──────────────────────────────────
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    
    if (RESEND_API_KEY) {
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: Deno.env.get('FROM_EMAIL') || 'noreply@varadayapalli.app',
          to: [email],
          subject: 'Reset your Varadayapalli password',
          html: `
            <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;">
              <h2 style="color:#1a1a1a;margin-bottom:8px;">Password Reset</h2>
              <p style="color:#555;margin-bottom:24px;">
                Hi ${profile.full_name || 'there'},<br/>
                Click the button below to reset your password. This link expires in 1 hour.
              </p>
              <a href="${resetLink}" 
                 style="display:inline-block;background:#7c3aed;color:white;padding:12px 28px;
                        border-radius:8px;text-decoration:none;font-weight:600;font-size:15px;">
                Reset Password
              </a>
              <p style="color:#999;font-size:12px;margin-top:24px;">
                If you didn't request this, ignore this email. Your password won't change.
              </p>
            </div>
          `,
        }),
      });

      if (!emailRes.ok) {
        const errBody = await emailRes.text();
        console.error('Resend error:', errBody);
      }
    }

    // ── Option B: SendGrid ────────────────────────────────────────────────────
    // const SENDGRID_API_KEY = Deno.env.get('SENDGRID_API_KEY');
    // if (SENDGRID_API_KEY) {
    //   await fetch('https://api.sendgrid.com/v3/mail/send', {
    //     method: 'POST',
    //     headers: { 'Authorization': `Bearer ${SENDGRID_API_KEY}`, 'Content-Type': 'application/json' },
    //     body: JSON.stringify({
    //       personalizations: [{ to: [{ email }], subject: 'Reset your password' }],
    //       from: { email: 'noreply@yourdomain.com' },
    //       content: [{ type: 'text/html', value: `<a href="${resetLink}">Reset Password</a>` }]
    //     })
    //   });
    // }

    return new Response(
      JSON.stringify({ success: true }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err) {
    console.error('Edge function error:', err);
    return new Response(
      JSON.stringify({ success: true }), // always return success for security
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});