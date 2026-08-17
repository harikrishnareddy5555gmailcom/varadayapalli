import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

// Simple manual .env parser
const envContent = fs.readFileSync('.env', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return;
  const eqIdx = trimmed.indexOf('=');
  if (eqIdx > 0) {
    const key = trimmed.substring(0, eqIdx).trim();
    const value = trimmed.substring(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    env[key] = value;
  }
});

const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  const mobile = "9999999999";
  const password = "Password123";
  const email = `${mobile}@villageconnect.app`;
  const villageId = "6d40d7db-8e04-46cf-8121-9aa39e600e63";

  // First check if user already exists
  console.log("Checking if user exists...");
  const { data: signInDataCheck, error: signInErrorCheck } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  let userId = '';
  let activeSession = null;

  if (signInErrorCheck) {
    console.log("User does not exist or wrong password. Registering...");
    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: "Test User",
          mobile_number: mobile,
          gender: "Male",
          real_email: email, // Required by profiles check constraint
          village_id: villageId
        }
      }
    });

    if (signUpError) {
      console.error("SignUp Error:", signUpError);
      return;
    }
    userId = signUpData.user?.id;
    console.log("SignUp Success. User ID:", userId);

    console.log("Signing in...");
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (signInError) {
      console.error("SignIn Error:", signInError);
      return;
    }
    activeSession = signInData.session;
  } else {
    userId = signInDataCheck.user?.id;
    activeSession = signInDataCheck.session;
    console.log("Logged in successfully. User ID:", userId);
  }

  // Update profile status to active
  const authenticatedClient = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
  await authenticatedClient.auth.setSession(activeSession);

  console.log("Updating profile status to active...");
  const { data: updateData, error: updateError } = await authenticatedClient
    .from('profiles')
    .update({ status: 'active' })
    .eq('user_id', userId)
    .select();

  if (updateError) {
    console.error("Update profile status error:", updateError);
  } else {
    console.log("Update profile status success:", updateData);
  }
}

run();
