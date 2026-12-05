/**
 * What a deployed copy of the app needs from its environment. Checked before every Vercel build, so a missing
 * setting stops the deploy with a list of what to add instead of failing somewhere inside `next build`, or
 * worse, after it is live. Only names and rules are reported, never values.
 */
import { isPublishedSecret } from './published-secrets.ts';

type Env = Record<string, string | undefined>;

const OPTIONAL_PAIRS: [string, string][] = [
  ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
  ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
  ['THREADS_APP_ID', 'THREADS_APP_SECRET'],
];
const SOCIAL_PROVIDERS = ['LINKEDIN_CLIENT_ID', 'FACEBOOK_APP_ID', 'X_CLIENT_ID', 'THREADS_APP_ID'];

export function deployEnvProblems(env: Env): string[] {
  const problems: string[] = [];
  const has = (name: string) => Boolean(env[name]?.trim());
  const require = (name: string, why: string) => { if (!has(name)) problems.push(`${name} is not set: ${why}`); };

  for (const name of ['JWT_SECRET', 'API_SIGNING_SECRET']) {
    if (!has(name)) problems.push(`${name} is not set: generate one with  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`);
    else if (env[name]!.length < 32) problems.push(`${name} is shorter than 32 characters.`);
    else if (isPublishedSecret(env[name]!)) problems.push(`${name} is a value published in this repository, so anyone could forge sign-ins with it: generate a new one.`);
  }

  const databaseUrl = env.DATABASE_URL?.trim() ?? '';
  if (!databaseUrl || databaseUrl.startsWith('file:')) {
    problems.push('DATABASE_URL must point at a hosted libSQL database (libsql://…): the deployed file system is read-only and lost on every deploy.');
  } else if (/^(libsql|https|wss):\/\//.test(databaseUrl) && !has('DATABASE_AUTH_TOKEN')) {
    problems.push('DATABASE_AUTH_TOKEN is not set: a hosted libSQL database needs it.');
  }

  if (!has('APP_URL')) problems.push('APP_URL is not set: the public https address, used in emails and sign-in redirects.');
  else if (!/^https:\/\/[^/\s]+\/?$/.test(env.APP_URL!.trim())) problems.push('APP_URL must be the https origin only, such as https://notes.example.com.');

  require('RESEND_API_KEY', 'password reset and verification emails cannot be sent without it.');

  // Production runs several instances; without a shared store each counts on its own and every limit multiplies.
  if (env.VERCEL_ENV === 'production') {
    const redis = env.REDIS_URL?.trim() ?? '';
    if (!redis) problems.push('REDIS_URL is not set: rate limits (sign-in, email, notes, publishing) are only shared between server instances through Redis.');
    else if (!redis.startsWith('rediss://')) problems.push('REDIS_URL must be a rediss:// (TLS) address: the connection crosses the internet.');
  }

  const hops = Number(env.TRUSTED_PROXY_HOPS);
  if (!Number.isSafeInteger(hops) || hops < 1) problems.push('TRUSTED_PROXY_HOPS must be 1 or more (1 on Vercel), or every visitor shares one rate limit.');

  for (const [id, secret] of OPTIONAL_PAIRS) {
    if (has(id) && !has(secret)) problems.push(`${secret} is not set, but ${id} is.`);
  }
  if (SOCIAL_PROVIDERS.some(has) && !/^[0-9a-fA-F]{64}$/.test(env.SOCIAL_TOKEN_ENCRYPTION_KEY ?? '')) {
    problems.push('SOCIAL_TOKEN_ENCRYPTION_KEY must be 64 hex characters when a publishing provider is configured.');
  }
  return problems;
}
