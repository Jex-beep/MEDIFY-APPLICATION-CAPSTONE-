// Integration tests against the local Supabase stack (plan Step 8).
// Run with the stack up: MEDIFY_INT=1 npm run test:int
// They skip themselves unless MEDIFY_INT=1 and the Supabase URL / anon key are set. Values not
// exported in the shell are read from .env.local (public values only; never the service key).
const fs = require('fs');
const path = require('path');

const PUBLIC_KEYS = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];

function loadPublicEnv() {
  const file = path.join(__dirname, '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const separator = line.indexOf('=');
    const key = line.slice(0, separator).trim();
    if (separator > 0 && PUBLIC_KEYS.includes(key) && !process.env[key]) {
      process.env[key] = line.slice(separator + 1).trim();
    }
  }
}

loadPublicEnv();

module.exports = {
  preset: 'jest-expo/node',
  testMatch: ['<rootDir>/tests/integration/**/*.int.test.ts'],
  testTimeout: 30000,
};
