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
    // RPC fallback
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

  // 2️⃣ Exclusively invoke server-side Supabase Edge Function send-reset-email via official client
  try {
    const { data, error } = await supabase.functions.invoke('send-reset-email', {
      body: {
        email: cleanEmail,
        redirectTo: targetRedirect,
      },
    });

    if (error) {
      let msg = error.message || 'Failed to send password reset email.';
      if (typeof msg === 'string' && (msg.toLowerCase().includes('security') || msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('once every'))) {
        msg = 'For security purposes, password reset emails can only be requested once every 60 seconds. Please check your inbox or wait 1 minute before trying again.';
      }
      throw new Error(msg);
    }

    if (data?.error) {
      let msg = data.error;
      if (typeof msg === 'string' && (msg.toLowerCase().includes('security') || msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('once every'))) {
        msg = 'For security purposes, password reset emails can only be requested once every 60 seconds. Please check your inbox or wait 1 minute before trying again.';
      }
      throw new Error(msg);
    }
  } catch (err: any) {
    if (err.message && !err.message.includes('fetch') && !err.message.includes('Failed to send')) {
      throw err;
    }
    throw new Error('Network error connecting to password reset service. Please check your connection and try again.');
  }

  return {
    success: true,
    message: `Password reset email sent to ${cleanEmail}. Please check your inbox and spam folder.`,
  };
}
