const fs = require('fs');

// Combine Games SQL migrations
const files = fs.readdirSync('supabase/migrations').filter(f => f.includes('games') || f.includes('05111715'));
files.sort();
let combined = '';
for (const f of files) {
  combined += '-- =====================\n';
  combined += '-- ' + f + '\n';
  combined += '-- =====================\n\n';
  combined += fs.readFileSync('supabase/migrations/' + f, 'utf8') + '\n\n';
}
fs.writeFileSync('supabase/games_setup.sql', combined, 'utf8');

// Clean GamesPage.tsx
const content = fs.readFileSync('src/pages/GamesPage.tsx', 'utf8');
const searchString = "import React from 'react';";
const splitIdx = content.indexOf(searchString, 100); // skip the first one which is commented out
if (splitIdx > 0) {
  fs.writeFileSync('src/pages/GamesPage.tsx', content.substring(splitIdx), 'utf8');
  console.log('Cleaned top portion of GamesPage.tsx');
}
