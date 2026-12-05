import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const complete = {
  JWT_SECRET: 'j'.repeat(48), API_SIGNING_SECRET: 's'.repeat(48), DATABASE_AUTH_TOKEN: 'token',
  APP_URL: 'https://notes.example.com', RESEND_API_KEY: 're_key', TRUSTED_PROXY_HOPS: '1', REDIS_URL: 'rediss://default:pw@cache.example.com:6379',
  // Nothing listens here, so any attempt to reach the database fails fast.
  DATABASE_URL: 'http://127.0.0.1:9',
};

/** Runs the step `npm run build` runs first, as Vercel would, without the developer's own settings. */
function prebuild(env: Record<string, string>) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !(name in complete) && !name.startsWith('VERCEL')));
  const result = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/prebuild.mts'], {
    cwd: ROOT, env: { ...clean, DEPLOY_CHECK: '', ...env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('the step before every build', () => {
  it('does nothing for a local or CI build', () => {
    expect(prebuild({})).toEqual({ status: 0, output: '' });
  });

  it('stops a Vercel build that is missing settings, and names them', () => {
    const { status, output } = prebuild({ VERCEL_ENV: 'preview' });
    expect(status).toBe(1);
    for (const name of ['JWT_SECRET', 'DATABASE_URL', 'APP_URL', 'TRUSTED_PROXY_HOPS']) expect(output).toContain(name);
  });

  it('lets a complete preview build through without touching the database', () => {
    const { status, output } = prebuild({ VERCEL_ENV: 'preview', ...complete });
    expect(output).toContain('Deploy settings are complete');
    expect(status).toBe(0);
  });

  it('stops a Vercel build that signs sessions with a secret published in this repo, before touching the database', () => {
    // The placeholder CI builds with: public, so anyone could forge sign-ins on a deploy that used it.
    const published = /JWT_SECRET: (\S+)/.exec(readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'))![1];
    const { status, output } = prebuild({ VERCEL_ENV: 'production', ...complete, JWT_SECRET: published });
    expect(status).toBe(1);
    expect(output).toContain('JWT_SECRET is a value published in this repository');
    expect(output).not.toContain(published);
  });

  it('stops a production build when the database cannot be brought up to date', () => {
    const { status, output } = prebuild({ VERCEL_ENV: 'production', ...complete });
    expect(status).toBe(1);
    expect(output).toContain('✗');
    // The settings were complete: it is the database that stopped it.
    expect(output).not.toMatch(/is not set|must be/);
  });
});

describe('installing dependencies', () => {
  it('works with a strict, clean install, as Vercel and CI do it', { timeout: 120_000 }, () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'inkwell-install-'));
    try {
      for (const file of ['package.json', 'package-lock.json']) cpSync(path.join(ROOT, file), path.join(dir, file));
      for (const command of [['ci'], ['install']]) {
        const result = spawnSync('npm', [...command, '--dry-run', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8' });
        // ERESOLVE: a peer dependency conflict. EUSAGE: package-lock.json is out of date.
        expect(`${result.stdout}${result.stderr}`).not.toMatch(/ERESOLVE|EUSAGE/);
        expect(result.status).toBe(0);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
