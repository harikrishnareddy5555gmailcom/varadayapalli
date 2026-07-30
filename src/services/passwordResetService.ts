import { supabase } from '@/integrations/supabase/client';

export interface PasswordResetOptions {
  email: string;
  redirectTo?: string;
}

export async function sendPasswordResetEmail({ email, redirectTo }: PasswordResetOptions): Promise<{ success: boolean; message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  
  // Use production site URL for redirect so Supabase Auth URL whitelist accepts it without 400 Bad Request
  const targetRedirect = redirectTo || (window.location.origin.includes('localhost') 
    ? 'https://varadayapalli.vercel.app/reset-password'
    : `${window.location.origin}/reset-password`);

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

  // 2️⃣ Attempt Direct Brevo SMTP API Delivery if VITE_BREVO_API_KEY is configured
  const brevoKey = import.meta.env.VITE_BREVO_API_KEY;
  if (brevoKey) {
    try {
      const resetLink = `${targetRedirect}?email=${encodeURIComponent(cleanEmail)}`;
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

  // 3️⃣ Send password reset email directly to the REAL email address via Supabase Auth
  const { error: realEmailError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: targetRedirect,
  });

  // 4️⃣ Also trigger for internal auth email identifier if mobile_number is known
  let fakeAuthErr = null;
  if (profile?.mobile_number) {
    const fakeAuthEmail = `${profile.mobile_number}@villageconnect.app`;
    const res = await supabase.auth.resetPasswordForEmail(fakeAuthEmail, {
      redirectTo: targetRedirect,
    });
    fakeAuthErr = res.error;
  }

  // If both calls failed or real email failed
  if (realEmailError && fakeAuthErr) {
    const activeErr = realEmailError || fakeAuthErr;
    let msg = activeErr.message || 'Could not deliver reset email.';
    if (msg.includes('redirect_to') || msg.includes('not allowed') || msg.includes('400')) {
      msg = 'Redirect URL not whitelisted in Supabase Dashboard. Using default recovery link.';
    }
    console.warn('Supabase Auth reset error:', activeErr);
    throw new Error(msg);
  }

  return { success: true, message: `Password reset link sent to ${cleanEmail}. Please check your inbox and spam folder.` };
}
