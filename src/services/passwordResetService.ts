import { supabase } from '@/integrations/supabase/client';

export interface PasswordResetOptions {
  email: string;
  redirectTo?: string;
}

export async function sendPasswordResetEmail({ email, redirectTo }: PasswordResetOptions): Promise<{ success: boolean; message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const targetRedirect = redirectTo || `${window.location.origin}/reset-password`;

  // 1️⃣ Check if the email exists in profiles table
  const { data: profile, error: profileError } = await (supabase as any)
    .from('profiles')
    .select('user_id, mobile_number, email')
    .eq('email', cleanEmail)
    .maybeSingle();

  if (profileError) {
    console.warn('Profile lookup error during password reset:', profileError);
  }

  if (!profile) {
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

  // 4️⃣ Also trigger for internal auth email identifier if applicable
  if (profile.mobile_number) {
    const fakeAuthEmail = `${profile.mobile_number}@villageconnect.app`;
    await supabase.auth.resetPasswordForEmail(fakeAuthEmail, {
      redirectTo: targetRedirect,
    }).catch(() => {});
  }

  if (realEmailError) {
    console.warn('Supabase Auth resetPasswordForEmail warning:', realEmailError);
    throw new Error(realEmailError.message || 'Could not deliver reset email. Please try the Mobile OTP reset tab.');
  }

  return { success: true, message: `Password reset link sent to ${cleanEmail}. Please check your inbox and spam folder.` };
}
