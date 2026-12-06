import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deployEnvProblems } from './env-check';

const complete = {
  JWT_SECRET: 'j'.repeat(64),
  API_SIGNING_SECRET: 's'.repeat(64),
  DATABASE_URL: 'libsql://inkwell-example.turso.io',
  DATABASE_AUTH_TOKEN: 'token',
  APP_URL: 'https://notes.example.com',
  RESEND_API_KEY: 're_key',
  TRUSTED_PROXY_HOPS: '1',
};

describe('rate limits in production', () => {
  const production = { ...complete, VERCEL_ENV: 'production' };

  it('need a shared Redis, or every server instance counts on its own', () => {
    expect(deployEnvProblems(production)).toEqual([expect.stringContaining('REDIS_URL is not set')]);
  });

  it('need an encrypted connection to it', () => {
    expect(deployEnvProblems({ ...production, REDIS_URL: 'redis://default:pw@cache.example.com:6379' })).toEqual([expect.stringContaining('rediss://')]);
    expect(deployEnvProblems({ ...production, REDIS_URL: 'rediss://default:pw@cache.example.com:6379' })).toEqual([]);
  });

  it('are not required of previews', () => {
    expect(deployEnvProblems({ ...complete, VERCEL_ENV: 'preview' })).toEqual([]);
  });
});

describe('the functions and the database', () => {
  const inRegion = (region: string) => ({ ...complete, DATABASE_URL: `libsql://inkwell-example.aws-${region}.turso.io` });

  it('must be in the same region', () => {
    expect(deployEnvProblems(inRegion('us-east-1'), ['iad1'])).toEqual([]);
    expect(deployEnvProblems(inRegion('eu-west-1'), ['iad1'])).toEqual([expect.stringContaining('"regions": ["dub1"]')]);
  });

  it('are refused when vercel.json leaves the region to the dashboard, or spreads the functions out', () => {
    expect(deployEnvProblems(inRegion('us-east-1'), [])).toEqual([expect.stringContaining('"regions": ["iad1"]')]);
    expect(deployEnvProblems(inRegion('us-east-1'), ['iad1', 'fra1'])).toHaveLength(1);
  });

  it('are not checked when the hostname does not name its region', () => {
    expect(deployEnvProblems(complete, [])).toEqual([]);
  });

  it('match in what is committed: vercel.json pins one region', () => {
    expect(JSON.parse(readFileSync('vercel.json', 'utf8')).regions).toEqual(['iad1']);
  });
});

describe('the deploy environment check', () => {
  it('accepts a complete production setup', () => {
    expect(deployEnvProblems(complete)).toEqual([]);
  });

  it('names every missing setting, as an empty Vercel project would have', () => {
    const problems = deployEnvProblems({}).join('\n');
    for (const name of ['JWT_SECRET', 'API_SIGNING_SECRET', 'DATABASE_URL', 'APP_URL', 'RESEND_API_KEY', 'TRUSTED_PROXY_HOPS']) {
      expect(problems).toContain(name);
    }
  });

  it.each([
    ['a local file database', { DATABASE_URL: 'file:./prisma/dev.db' }, 'DATABASE_URL'],
    ['a hosted database without its token', { DATABASE_AUTH_TOKEN: '' }, 'DATABASE_AUTH_TOKEN'],
    ['a short secret', { JWT_SECRET: 'short' }, 'JWT_SECRET is shorter'],
    ['a plain http address', { APP_URL: 'http://notes.example.com' }, 'APP_URL'],
    ['an address with a path', { APP_URL: 'https://notes.example.com/notes' }, 'APP_URL'],
    ['no trusted proxy', { TRUSTED_PROXY_HOPS: '0' }, 'TRUSTED_PROXY_HOPS'],
    ['half a sign-in provider', { GOOGLE_CLIENT_ID: 'id' }, 'GOOGLE_CLIENT_SECRET'],
    ['publishing without an encryption key', { LINKEDIN_CLIENT_ID: 'id', LINKEDIN_CLIENT_SECRET: 's' }, 'SOCIAL_TOKEN_ENCRYPTION_KEY'],
  ])('refuses %s', (_name, override, expected) => {
    const problems = deployEnvProblems({ ...complete, ...override });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(expected);
  });

  it('never repeats a value in its report', () => {
    const report = deployEnvProblems({ ...complete, JWT_SECRET: 'tooshortsecret', APP_URL: 'http://private-host' }).join('\n');
    expect(report).not.toContain('tooshortsecret');
    expect(report).not.toContain('private-host');
  });
});

describe('the settings template', () => {
  const ROOT = new URL('../../../', import.meta.url).pathname;
  const template = readFileSync(`${ROOT}.env.example`, 'utf8');
  const ignored = (file: string) => spawnSync('git', ['check-ignore', '-q', file], { cwd: ROOT }).status === 0;

  it('is committed, while real settings files never are', () => {
    expect(ignored('.env.example')).toBe(false);
    for (const file of ['.env', '.env.local', '.env.production']) expect(ignored(file)).toBe(true);
  });

  it('lists every setting a deploy needs, with no values filled in', () => {
    for (const name of deployEnvProblems({}).map((problem) => problem.split(' ')[0])) {
      expect(template).toMatch(new RegExp(`^#? ?${name}=`, 'm'));
    }
    for (const [, name, value] of template.matchAll(/^([A-Z_]+)="([^"]*)"/gm)) {
      if (value) expect(`${name}=${value}`).toMatch(/localhost|^LOG_LEVEL=/);
    }
  });
});
