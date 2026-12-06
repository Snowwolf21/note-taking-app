import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deployEnvProblems } from './env-check';
import { isPublishedSecret } from './published-secrets';

/**
 * This repository is public, so anything committed, now or ever, is readable by anyone. These tests keep
 * credentials out of it and make sure a value that did get published can never sign a deployment's sessions.
 */
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const hasHistory = spawnSync('git', ['cat-file', '-e', 'bfc5d0c^{commit}']).status === 0;

/** Kinds of credential with a recognisable shape. A match anywhere in history is a leak. */
const CREDENTIAL_SHAPES: [string, RegExp][] = [
  ['an AWS access key', /AKIA[0-9A-Z]{16}/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36}/],
  ['a Resend API key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ['a Stripe key', /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ['a Google OAuth client secret', /GOCSPX-[A-Za-z0-9_-]{20,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a signed token (JWT, Turso auth token)', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['a Slack token', /\bxox[abpr]-[A-Za-z0-9-]{10,}/],
];

/**
 * Every value given to a signing secret in a tracked file: CI placeholders, test settings, fallbacks. Only values
 * of 32 characters or more matter, because the deploy check refuses anything shorter whether published or not.
 */
function signingSecretLiterals(text: string): string[] {
  const assignment = /(?:JWT_SECRET|API_SIGNING_SECRET)\w*\s*(?:\|\||\?\?|=|:)\s*(['"`]?)([^'"`\s,;)]{32,})\1/g;
  return [...text.matchAll(assignment)].map(m => m[2]).filter(v => !/^(process\.|\$|\{|env\.)/.test(v));
}

describe('published secrets', () => {
  it('include the JWT_SECRET fallback from the first commit', () => {
    // The value itself lives only in history: rebuild it from there rather than repeating it here.
    if (!hasHistory) return;
    const fallback = /JWT_SECRET \|\| '([^']+)'/.exec(git('show', 'bfc5d0c:src/lib/auth.ts'))![1];
    expect(isPublishedSecret(fallback)).toBe(true);
  });

  it('include every signing-secret value written in a tracked file', () => {
    const tracked = git('ls-files', '-z').split('\0').filter(Boolean).filter(f => !f.endsWith('package-lock.json'));
    const values = new Set<string>();
    for (const file of tracked) {
      let text: string;
      try { text = readFileSync(file, 'utf8'); } catch { continue; }
      for (const value of signingSecretLiterals(text)) values.add(value);
    }
    expect(values.size).toBeGreaterThan(0);
    const unlisted = [...values].filter(v => !isPublishedSecret(v)).map(v => `${v.slice(0, 4)}…`);
    expect(unlisted, 'add their hashes to published-secrets.ts').toEqual([]);
  });

  it('are refused by the deploy check, for both signing secrets', () => {
    const ciValue = signingSecretLiterals(readFileSync('.github/workflows/ci.yml', 'utf8'))[0];
    for (const name of ['JWT_SECRET', 'API_SIGNING_SECRET']) {
      const problems = deployEnvProblems({ [name]: ciValue });
      expect(problems.find(p => p.startsWith(name))).toContain('published in this repository');
    }
  });

  it('do not include a freshly generated secret', () => {
    expect(isPublishedSecret('a'.repeat(64))).toBe(false);
  });
});

/**
 * Test values that have the shape of a credential but are not one, committed before tests built them from parts.
 * Each is matched exactly, so a real credential of the same shape still fails the scan. Never add a value here
 * without decoding it first: a JWT's three parts are base64url, and none of these is signed by any key.
 */
const KNOWN_FAKES = new Set([
  // redact.test.ts in 15e450b: {"alg":"HS256"} . {"userId":"u1"} . the text "signature-value".
  'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ1MSJ9.c2lnbmF0dXJlLXZhbHVl',
]);

describe('the repository', () => {
  it.each(CREDENTIAL_SHAPES)('has never had %s committed, in any version of any file', (_kind, shape) => {
    // CI checks out the full history for this (fetch-depth: 0). A shallow copy still checks what it has.
    const added = git('log', '--all', '-p', '--no-color', '--format=', '--diff-filter=AM')
      .split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++'));
    const hits = added
      .filter(line => { const found = line.match(shape); return found !== null && !KNOWN_FAKES.has(found[0]); })
      .map(line => `${line.slice(0, 30)}…`);
    expect(hits).toEqual([]);
  });

  it('has no hard-coded fallback for a secret in app code', () => {
    // `process.env.JWT_SECRET || 'something'` is how the first commit published a signing key.
    const files = git('ls-files', '-z', 'src', 'scripts').split('\0').filter(f => /\.(m?[jt]sx?)$/.test(f) && !/\.test\.|\.spec\./.test(f));
    const fallback = /process\.env\.\w*(SECRET|TOKEN|KEY|PASSWORD)\w*\s*(\|\||\?\?)\s*(['"`])[^'"`]+\3/;
    const offenders = files.filter(f => fallback.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it.each(['.env', '.env.local', '.env.production', 'data/notes.json', 'data/users.json', 'backups/inkwell.db', 'prisma/dev.db'])('ignores %s', file => {
    expect(spawnSync('git', ['check-ignore', '-q', file]).status).toBe(0);
  });

  it('runs CI with the full history, so the history scan sees every commit', () => {
    expect(readFileSync('.github/workflows/ci.yml', 'utf8')).toMatch(/fetch-depth: 0/);
  });
});
