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

/** The Vercel region in the same AWS region as each Turso one. */
const VERCEL_REGION_FOR_AWS: Record<string, string> = {
  'us-east-1': 'iad1', 'us-east-2': 'cle1', 'us-west-1': 'sfo1', 'us-west-2': 'pdx1', 'ca-central-1': 'yul1',
  'sa-east-1': 'gru1', 'eu-west-1': 'dub1', 'eu-west-2': 'lhr1', 'eu-west-3': 'cdg1', 'eu-central-1': 'fra1',
  'eu-north-1': 'arn1', 'ap-south-1': 'bom1', 'ap-northeast-1': 'hnd1', 'ap-northeast-2': 'icn1',
  'ap-southeast-1': 'sin1', 'ap-southeast-2': 'syd1',
};

/**
 * Every signed-in request reads its session from the database, so the functions must run beside it: a query
 * that crosses a continent costs tens of milliseconds, several times a request. Turso's AWS hostnames name
 * their region (db-org.aws-us-east-1.turso.io); older ones do not, and are not checked.
 */
function regionProblem(databaseUrl: string, functionRegions: string[] | undefined): string | undefined {
  const awsRegion = /\.aws-([a-z]+-[a-z]+-\d)\.turso\.io(?::\d+)?(?:[/?]|$)/.exec(databaseUrl)?.[1];
  const wanted = awsRegion && VERCEL_REGION_FOR_AWS[awsRegion];
  if (!wanted || !functionRegions) return undefined;
  if (functionRegions.length === 1 && functionRegions[0] === wanted) return undefined;
  return `DATABASE_URL is a database in aws-${awsRegion}, but vercel.json runs the functions in ${functionRegions.join(', ') || 'no region'}: set "regions": ["${wanted}"], or every query crosses the distance between them.`;
}

/** `functionRegions` is vercel.json's `regions`, where the app's functions run. */
export function deployEnvProblems(env: Env, functionRegions?: string[]): string[] {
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
  const misplaced = regionProblem(databaseUrl, functionRegions);
  if (misplaced) problems.push(misplaced);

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
