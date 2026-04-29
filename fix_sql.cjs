const fs = require('fs');

let sql = fs.readFileSync('supabase/games_setup.sql', 'utf8');

// Also drop policies before creating them
const regex = /CREATE POLICY\s+(["'][^"']+["'])\s+ON\s+([a-zA-Z0-9_.]+)/gi;

sql = sql.replace(regex, (match, p1, p2) => {
  return 'DROP POLICY IF EXISTS ' + p1 + ' ON ' + p2 + ';\n' + match;
});

fs.writeFileSync('supabase/games_setup.sql', sql, 'utf8');
console.log('Fixed policies');
