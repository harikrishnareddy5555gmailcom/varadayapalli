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

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  console.log("Fetching profiles from Supabase...");
  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, mobile_number, status')
    .limit(10);
  
  if (error) {
    console.error("Error fetching profiles:", error);
  } else {
    console.log("Profiles list:");
    console.log(JSON.stringify(data, null, 2));
  }
}

run();
