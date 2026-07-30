import { supabase } from '@/integrations/supabase/client';

export interface PasswordResetOptions {
  email: string;
  redirectTo?: string;
}

export async function sendPasswordResetEmail({ email, redirectTo }: PasswordResetOptions): Promise<{ success: boolean; message: string }> {
  const cleanEmail = email.trim().toLowerCase();

  // 1️⃣ Lookup profile using RPC first (bypasses RLS for anon users), then fallback to direct query
  let profile: { user_id?: string; mobile_number?: string; real_email?: string } | null = null;

  try {
    const { data: rpcData, error: rpcErr } = await (supabase as any)
      .rpc('get_password_reset_info', { _email: cleanEmail });

    if (!rpcErr && Array.isArray(rpcData) && rpcData.length > 0) {
      profile = rpcData[0];
    } else if (!rpcErr && rpcData && !Array.isArray(rpcData)) {
      profile = rpcData;
    }
  } catch (e) {
    console.warn('get_password_reset_info RPC error:', e);
  }

  // Fallback to direct profiles table query if RPC is unavailable
  if (!profile) {
    const { data: directData } = await (supabase as any)
      .from('profiles')
      .select('user_id, mobile_number, email')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (directData) {
      profile = {
        user_id: directData.user_id,
        mobile_number: directData.mobile_number,
        real_email: directData.email,
      };
    }
  }

  // Fallback to signup_identifier_exists RPC (which is granted to anon) to verify existence
  let emailIsRegistered = !!profile;
  if (!emailIsRegistered) {
    try {
      const { data: existsData } = await (supabase as any)
        .rpc('signup_identifier_exists', { _email: cleanEmail, _mobile_number: '' });

      const exists = Array.isArray(existsData) ? existsData[0] : existsData;
      if (exists?.email_exists) {
        emailIsRegistered = true;
      }
    } catch (e) {
      console.warn('signup_identifier_exists check failed:', e);
      emailIsRegistered = true;
    }
  }

  if (!emailIsRegistered) {
    throw new Error(`The email "${cleanEmail}" is not registered. Please check the email address or sign up.`);
  }

  const targetRedirect = redirectTo || `${window.location.origin}/reset-password`;

  // 2️⃣ Attempt Edge Function invoke first via direct HTTP fetch to prevent SDK from overriding headers
  try {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    if (supabaseUrl && anonKey) {
      const response = await fetch(`${supabaseUrl}/functions/v1/send-reset-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': anonKey,
          'Authorization': `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          email: cleanEmail,
          redirectTo: targetRedirect,
        }),
      });

      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        if (data?.success) {
          return { success: true, message: `Password reset email sent to ${cleanEmail}. Please check your inbox and spam folder.` };
        }
      } else {
        const errData = await response.json().catch(() => ({}));
        console.warn('send-reset-email Edge Function returned error status:', response.status, errData);
      }
    }
  } catch (e) {
    console.warn('send-reset-email Edge Function fetch failed, trying fallback delivery:', e);
  }

  // 3️⃣ Attempt Direct Brevo SMTP API Delivery if VITE_BREVO_API_KEY is configured
  const brevoKey = import.meta.env.VITE_BREVO_API_KEY;
  if (brevoKey) {
    try {
      const resetLink = `${window.location.origin}/reset-password?email=${encodeURIComponent(cleanEmail)}`;
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          sender: { email: 'noreply@varadayapalli.app', name: 'Varadayapalli' },
          to: [{ email: cleanEmail }],
          subject: 'Reset your Varadayapalli password',
          htmlContent: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #eee;border-radius:12px;">
            <h2 style="color:#7c3aed;">Varadayapalli Password Reset</h2>
            <p>You requested a password reset for your account (<strong>${cleanEmail}</strong>).</p>
            <p style="margin:24px 0;">
              <a href="${resetLink}" style="background:#7c3aed;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Reset Password</a>
            </p>
            <p style="color:#666;font-size:13px;">If you did not request this email, you can safely ignore it.</p>
          </div>`,
        }),
      });

      if (res.ok) {
        return { success: true, message: `Password reset email sent to ${cleanEmail}. Please check your inbox and spam folder.` };
      }
    } catch (brevoErr) {
      console.warn('Direct Brevo delivery failed:', brevoErr);
    }
  }

  // 4️⃣ Native Supabase Auth Password Reset Fallback
  const options = redirectTo
    ? { redirectTo }
    : window.location.hostname === 'localhost'
    ? undefined
    : { redirectTo: `${window.location.origin}/reset-password` };

  const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, options);

  // If the user profile has a mobile number, trigger for fake auth email as well
  if (profile?.mobile_number) {
    const fakeAuthEmail = `${profile.mobile_number}@villageconnect.app`;
    await supabase.auth.resetPasswordForEmail(fakeAuthEmail, options).catch(() => {});
  }

  if (resetErr) {
    let msg = resetErr.message || 'Could not send reset email.';
    if (msg.toLowerCase().includes('security') || msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('once every')) {
      msg = 'For security purposes, password reset emails can only be requested once every 60 seconds. Please check your inbox or wait 1 minute before trying again.';
    }
    console.warn('Supabase Auth reset error:', resetErr);
    throw new Error(msg);
  }

  return { success: true, message: `Password reset link sent to ${cleanEmail}. Please check your inbox and spam folder.` };
}
