import { supabase } from '@/integrations/supabase/client';

export interface PasswordResetOptions {
  email: string;
  redirectTo?: string;
}

export async function sendPasswordResetEmail({ email, redirectTo }: PasswordResetOptions): Promise<{ success: boolean; message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const targetRedirect = redirectTo || `${window.location.origin}/reset-password`;

  // 1️⃣ Lookup profile to get mobile number & user ID
  const { data: profile } = await (supabase as any)
    .from('profiles')
    .select('user_id, mobile_number')
    .eq('email', cleanEmail)
    .maybeSingle();

  // 2️⃣ Attempt Edge Function invoke first
  try {
    const { data, error } = await supabase.functions.invoke('send-reset-email', {
      body: {
        email: cleanEmail,
        redirectTo: targetRedirect,
      },
    });

    if (!error && (data?.success || data?.ok)) {
      return { success: true, message: `Password reset link sent to ${cleanEmail}` };
    }
  } catch (e) {
    console.warn('send-reset-email Edge Function invoke failed, trying fallback delivery:', e);
  }

  // 3️⃣ Attempt Direct Brevo API if client key exists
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
          htmlContent: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;">
            <h2 style="color:#7c3aed;">Password Reset Request</h2>
            <p>Click below to reset your Varadayapalli password:</p>
            <a href="${resetLink}" style="background:#7c3aed;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;display:inline-block;">Reset Password</a>
          </div>`,
        }),
      });

      if (res.ok) {
        return { success: true, message: `Password reset link sent to ${cleanEmail}` };
      }
    } catch (brevoErr) {
      console.warn('Direct Brevo delivery failed:', brevoErr);
    }
  }

  // 4️⃣ Native Supabase Auth Password Reset
  const targetAuthEmail = profile?.mobile_number
    ? `${profile.mobile_number}@villageconnect.app`
    : cleanEmail;

  const { error: nativeError } = await supabase.auth.resetPasswordForEmail(targetAuthEmail, {
    redirectTo: targetRedirect,
  });

  if (nativeError) {
    const { error: cleanNativeErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: targetRedirect,
    });

    if (cleanNativeErr) {
      throw new Error(cleanNativeErr.message || nativeError.message || 'Could not send reset email. Please try Mobile OTP reset option.');
    }
  }

  return { success: true, message: `If ${cleanEmail} is registered, a reset link has been sent.` };
}
