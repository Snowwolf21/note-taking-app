import { smokeCheck } from '../src/server/deploy/smoke.ts';

/** npm run smoke -- https://your-address — checks a deployed copy of the app from the outside. */
const address = process.argv[2] || process.env.SMOKE_URL;
if (!address) {
  console.error('✗ Give the address to check: npm run smoke -- https://notes.example.com');
  process.exit(1);
}
const problems = await smokeCheck(address, { bypassSecret: process.env.VERCEL_AUTOMATION_BYPASS_SECRET || undefined });
if (problems.length) {
  console.error(`✗ ${address} failed ${problems.length} check(s):\n  - ${problems.join('\n  - ')}`);
  process.exitCode = 1;
} else {
  console.log(`✓ ${address}: https with a valid certificate, http redirects to it, no redirect loops or mixed content, and the app and its database answer.`);
}
