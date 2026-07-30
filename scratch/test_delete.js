const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;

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
    console.log("Sample log IDs:", logs.map(l => l.id));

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
