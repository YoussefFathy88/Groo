// CLI for gen-vapid.mjs (kept separate: no fragile "is main module" check on Windows).
import { writeVapidFile } from './gen-vapid.mjs';

const out = process.argv[2];
if (!out) {
  console.error('Usage: node scripts/gen-vapid-cli.mjs <output-file in a private folder outside any git repo>');
  process.exit(1);
}
try {
  const { pair, path } = writeVapidFile(out);
  console.log(`public key: ${pair.publicKey}`);
  console.log(`written to: ${path}`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
