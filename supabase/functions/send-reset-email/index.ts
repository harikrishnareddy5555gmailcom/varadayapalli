import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, x-api-key, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

async function sendViaBrevo(params: {
  apiKey: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  html: string;
  requestId: string;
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
        name: 'Varadayapalli',
      },
      to: [{ email: params.toEmail }],
      subject: params.subject,
      htmlContent: params.html,
    }),
  });

  const responseJson = await response.json();
  return { response, responseJson };
}

async function sendViaResend(params: {
  apiKey: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  html: string;
  requestId: string;
}) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.fromEmail,
      to: params.toEmail,
      subject: params.subject,
      html: params.html,
    }),
  });

  const responseJson = await response.json();
  return { response, responseJson };
}

Deno.serve(async (req) => {
  const requestId = crypto.randomUUID();

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));

    const { email, redirectTo } = body;

    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return new Response(JSON.stringify({ error: 'Valid email address is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const brevoApiKey = Deno.env.get('BREVO_API_KEY');
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const fromEmail = Deno.env.get('FROM_EMAIL') ?? 'onboarding@resend.dev';
    const siteUrl = Deno.env.get('SITE_URL') ?? 'https://varadayapalli.vercel.app';

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Supabase server environment is missing' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!brevoApiKey && !resendApiKey) {
      return new Response(JSON.stringify({ error: 'Email delivery service is not configured (missing BREVO_API_KEY or RESEND_API_KEY)' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const emailProvider = brevoApiKey ? 'brevo' : 'resend';

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Find user by real email in profiles
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('user_id, mobile_number')
      .eq('email', email.toLowerCase().trim())
      .maybeSingle();

    if (profileError) {
      return new Response(JSON.stringify({
        error: 'Profile lookup failed',
        details: profileError,
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!profile) {
      // Still return success to avoid email enumeration
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Build the fake auth email used during signup
    const fakeAuthEmail = profile.mobile_number 
      ? `${profile.mobile_number}@villageconnect.app` 
      : email.toLowerCase().trim();

    // Generate password reset link
    let { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'recovery',
      email: fakeAuthEmail,
      options: {
        redirectTo: redirectTo ?? `${siteUrl}/reset-password`,
      },
    });

    // Fallback to real email if fake auth email generation fails and real email is different
    const cleanRealEmail = email.toLowerCase().trim();
    if ((linkError || !linkData?.properties?.action_link) && fakeAuthEmail !== cleanRealEmail) {
      console.log(`Failed to generate link for fake email ${fakeAuthEmail}, retrying with real email ${cleanRealEmail}`);
      const { data: emailLinkData, error: emailLinkError } = await supabase.auth.admin.generateLink({
        type: 'recovery',
        email: cleanRealEmail,
        options: {
          redirectTo: redirectTo ?? `${siteUrl}/reset-password`,
        },
      });
      if (!emailLinkError && emailLinkData?.properties?.action_link) {
        linkData = emailLinkData;
        linkError = null;
      } else {
        linkError = emailLinkError || new Error('Failed to generate reset link for both formats');
      }
    }

    if (linkError || !linkData?.properties?.action_link) {
      return new Response(JSON.stringify({ 
        error: 'Failed to generate reset link', 
        details: linkError ? (linkError.message || linkError) : 'No action link generated' 
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const tokenHash = linkData.properties.hashed_token;
    const baseRedirectUrl = redirectTo ?? `${siteUrl}/reset-password`;
    const resetLink = baseRedirectUrl.includes('?') 
      ? `${baseRedirectUrl}&token_hash=${tokenHash}`
      : `${baseRedirectUrl}?token_hash=${tokenHash}`;
    const subject = 'Reset your Varadayapalli password';
    const html = `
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
    `;

    let emailResult;
    let finalUsedProvider = emailProvider;

    if (emailProvider === 'brevo') {
      console.log('Attempting delivery via Brevo...');
      emailResult = await sendViaBrevo({
        apiKey: brevoApiKey!,
        fromEmail,
        toEmail: email,
        subject,
        html,
        requestId,
      });

      if (!emailResult.response.ok && resendApiKey) {
        console.warn('Brevo delivery failed, attempting fallback to Resend. Error details:', emailResult.responseJson);
        finalUsedProvider = 'resend';
        emailResult = await sendViaResend({
          apiKey: resendApiKey,
          fromEmail: Deno.env.get('FROM_EMAIL') ?? 'onboarding@resend.dev',
          toEmail: email,
          subject,
          html,
          requestId,
        });
      }
    } else {
      console.log('Attempting delivery via Resend...');
      emailResult = await sendViaResend({
        apiKey: resendApiKey!,
        fromEmail,
        toEmail: email,
        subject,
        html,
        requestId,
      });

      if (!emailResult.response.ok && brevoApiKey) {
        console.warn('Resend delivery failed, attempting fallback to Brevo. Error details:', emailResult.responseJson);
        finalUsedProvider = 'brevo';
        emailResult = await sendViaBrevo({
          apiKey: brevoApiKey,
          fromEmail,
          toEmail: email,
          subject,
          html,
          requestId,
        });
      }
    }

    if (!emailResult.response.ok) {
      console.error(`Email delivery failed on final provider (${finalUsedProvider}):`, emailResult.responseJson);
      return new Response(JSON.stringify({
        error: typeof emailResult.responseJson?.message === 'string'
          ? emailResult.responseJson.message
          : `Failed to send reset email via ${finalUsedProvider}`,
        details: emailResult.responseJson,
      }), {
        status: emailResult.response.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
