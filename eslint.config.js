const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Edge Functions are Deno code (npm:/jsr: imports), checked by Deno, not the app's lint.
    ignores: ['dist/*', '.expo/*', 'supabase/functions/*'],
  },
]);
