const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

// Parse .env manually
const envPath = path.join(__dirname, '..', '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
  if (match) {
    let value = match[2] ? match[2].trim() : '';
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.substring(1, value.length - 1);
    }
    env[match[1]] = value;
  }
});

const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing Supabase configuration in .env");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  console.log("Checking admin_audit_log table...");
  const { data: logs, error: fetchError } = await supabase
    .from('admin_audit_log')
    .select('*')
    .limit(5);

  if (fetchError) {
    console.error("Error fetching logs:", fetchError);
  } else {
    console.log("Fetched logs successfully, count:", logs.length);
    console.log("Sample logs:", logs);

    if (logs.length > 0) {
      const targetId = logs[0].id;
      console.log(`Attempting to delete log entry with ID: ${targetId}...`);
      const { data: deletedData, error: deleteError } = await supabase
        .from('admin_audit_log')
        .delete()
        .eq('id', targetId)
        .select();

      console.log("Delete Response Data:", deletedData);
      console.log("Delete Response Error:", deleteError);
    } else {
      console.log("No log entries found to test deletion.");
    }
  }
}

run();
