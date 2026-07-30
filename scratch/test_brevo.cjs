const fs = require('fs');
const path = require('path');

// Load environment variables from .env if present
let envApiKey = '';
let envFromEmail = '';
try {
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    const brevoLine = envContent.split('\n').find(l => l.startsWith('VITE_BREVO_API_KEY') || l.startsWith('BREVO_API_KEY'));
    const fromEmailLine = envContent.split('\n').find(l => l.startsWith('FROM_EMAIL') || l.startsWith('VITE_FROM_EMAIL'));
    if (brevoLine) {
      envApiKey = brevoLine.split('=')[1].trim().replace(/['"]/g, '');
    }
    if (fromEmailLine) {
      envFromEmail = fromEmailLine.split('=')[1].trim().replace(/['"]/g, '');
    }
  }
} catch (e) {
  // Ignore env loading errors
}

// Get from arguments if provided
const args = process.argv.slice(2);
const apiKey = args[0] || envApiKey;
const fromEmail = args[1] || envFromEmail || 'noreply@varadayapalli.app';
const testToEmail = args[2] || 'test@gmail.com';

if (!apiKey) {
  console.error('\n❌ Error: No Brevo API key found.');
  console.log('\nUsage:');
  console.log('  node scratch/test_brevo.cjs <YOUR_BREVO_API_KEY> [FROM_EMAIL] [TEST_RECIPIENT_EMAIL]');
  console.log('\nAlternatively, put VITE_BREVO_API_KEY in your .env file in the root folder.\n');
  process.exit(1);
}

console.log('Testing Brevo API key...');
console.log(`- API Key (first 6 chars): ${apiKey.substring(0, 6)}...`);
console.log(`- From Email: ${fromEmail}`);
console.log(`- Recipient: ${testToEmail}\n`);

async function runTest() {
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        sender: { email: fromEmail, name: 'Varadayapalli Test' },
        to: [{ email: testToEmail }],
        subject: 'Varadayapalli Brevo API Key Test',
        htmlContent: '<p>This is a test email to verify your Brevo API key integration.</p>',
      }),
    });

    const responseText = await response.text();
    let responseJson = {};
    try {
      responseJson = JSON.parse(responseText);
    } catch (e) {}

    console.log(`Response Status: ${response.status} ${response.statusText}`);
    console.log('Response Payload:', JSON.stringify(responseJson, null, 2));

    if (response.ok) {
      console.log('\n✨ SUCCESS! Your Brevo API key is working and active! ✨');
    } else {
      console.log('\n❌ FAILED. Look at the "Response Payload" above for the exact reason.');
      if (responseJson.message && responseJson.message.toLowerCase().includes('not enabled')) {
        console.log('\n👉 Cause: Your Brevo SMTP/API access is not enabled. Go to your Brevo settings to enable it or contact Brevo support.');
      } else if (response.status === 401) {
        console.log('\n👉 Cause: The API Key is invalid or has been revoked.');
      } else if (responseJson.message && responseJson.message.toLowerCase().includes('sender')) {
        console.log(`\n👉 Cause: The sender email "${fromEmail}" is not verified in your Brevo account. Go to "Senders & Domains" in Brevo to verify it.`);
      }
    }
  } catch (err) {
    console.error('\n💥 Network Error:', err.message);
  }
}

runTest();
