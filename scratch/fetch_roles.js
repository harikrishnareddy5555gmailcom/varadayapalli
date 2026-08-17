import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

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

const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY);

async function run() {
  console.log("Fetching all user roles...");
  // Select from user_roles as anon (might fail if RLS requires auth.uid() IS NOT NULL)
  // Let's sign in as our test user first to make it authenticated!
  const mobile = "9999999999";
  const password = "Password123";
  const email = `${mobile}@villageconnect.app`;
  
  await supabase.auth.signInWithPassword({ email, password });
  
  const { data, error } = await supabase.from('user_roles').select('*');
  if (error) {
    console.error("Error:", error);
  } else {
    console.log("User Roles:", data);
  }
}

run();
