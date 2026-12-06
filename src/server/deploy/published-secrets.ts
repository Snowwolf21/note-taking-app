import { createHash } from 'node:crypto';

/**
 * Secret values that have appeared in this public repository or its history, stored as SHA-256 hashes so
 * this file does not republish them. Anyone can read them, so a deploy that signs sessions or requests with
 * one of them can have its sign-ins forged. The deploy check refuses them.
 *
 * Add a hash here whenever a secret value is committed, even a placeholder for tests or CI
 * (published-secrets.test.ts fails until you do):  node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" 'the-value'
 */
const PUBLISHED_SECRET_HASHES = new Set([
  // The JWT_SECRET fallback in src/lib/auth.ts from the first commit (bfc5d0c) until it was removed.
  '5b18f16cf486e83355bceab2e0437fbb1eba79de9993afa4192eb00e910a6248',
  // Fallbacks once in src/lib/auth.test.ts.
  'ab9ca3c88793f8f325ff937e71963e7b1459464f643cb258af3da5c47414ebdd',
  'abd22231097fe7a0a1ffda4ee9d171d7877aab028410754712422eb71e702d65',
  // The placeholders CI builds and tests with (.github/workflows/ci.yml).
  '2354d8d03e897013c7d08e2c27a1a0a93569f56eebc86196c44a18a23ff32708',
  '4653f8bfcc5a2287734d7a1ccd618f14d3f5a5e42c6ddcec5218619042299d8a',
]);

export function isPublishedSecret(value: string): boolean {
  return PUBLISHED_SECRET_HASHES.has(createHash('sha256').update(value).digest('hex'));
}
