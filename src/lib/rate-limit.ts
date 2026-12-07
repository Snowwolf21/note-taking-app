import { createHash, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from 'redis';
import { logger } from './logger';
import { checkMemoryRateLimit, clearMemoryStore } from './rate-limit-memory';

interface RateLimitOptions {
  limit: number;
  windowMs: number;
  /** Only report whether an attempt would be allowed, without counting one. */
  peek?: boolean;
}

const checkRateLimitScript = `
  local key = KEYS[1]
  local now = tonumber(ARGV[1])
  local windowMs = tonumber(ARGV[2])
  local member = ARGV[3]
  local limit = tonumber(ARGV[4])
  local peek = ARGV[5] == '1'

  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - windowMs)
  local count = redis.call('ZCARD', key)

  if count >= limit then
    return 0
  end
  if peek then
    return 1
  end

  redis.call('ZADD', key, now, member)
  redis.call('PEXPIRE', key, windowMs)
  return 1
`;

const redisUrl = process.env.REDIS_URL;

const redisClient = redisUrl
  ? createClient({
      url: redisUrl,
      disableOfflineQueue: true,
      socket: { connectTimeout: 5_000 },
    })
  : undefined;

let redisConnection: Promise<void> | undefined;

// The client retries on its own during an outage and reports every attempt; one log line per outage is enough.
let outageLogged = false;
redisClient?.on('error', (error) => {
  if (outageLogged) return;
  outageLogged = true;
  logger.error('Redis rate limiter error', error, { module: 'rate-limit' });
});
redisClient?.on('ready', () => { outageLogged = false; });

/** How long a request waits for Redis, and how long a store that did not answer is then left alone. */
const REDIS_TIMEOUT_MS = 1_000;
const REDIS_RETRY_AFTER_MS = 30_000;
let skipRedisUntil = 0;

let hasLoggedRedisNotice = false;
/** Forgets every in-memory count and the one-time Redis notice. For tests. */
export function clearMemoryRateLimits() {
  clearMemoryStore();
  hasLoggedRedisNotice = false;
  skipRedisUntil = 0;
}

async function getRedisClient() {
  if (!redisClient) {
    return null;
  }

  if (!redisClient.isOpen) {
    if (!redisConnection) {
      redisConnection = redisClient
        .connect()
        .then(() => undefined)
        .catch((error: unknown) => {
          redisConnection = undefined;
          logger.warn('Redis rate-limiter connection failed, falling back to memory store', {
            module: 'rate-limit',
            error: error instanceof Error ? error.message : String(error),
          });
          return undefined;
        });
    }
    await redisConnection;
  }

  return redisClient.isOpen ? redisClient : null;
}

export type RateLimitStoreHealth = 'healthy' | 'unhealthy' | 'not_configured';

function withinTime<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`No answer within ${ms} ms`)), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * For /api/health: whether the shared rate-limit store answers. When it does not, the app keeps working but
 * every instance counts on its own, so the limits on sign-in, email and publishing quietly multiply.
 */
export async function checkRateLimitStore(timeoutMs = 3_000): Promise<RateLimitStoreHealth> {
  if (!redisClient) return 'not_configured';
  try {
    const client = await withinTime(getRedisClient(), timeoutMs);
    if (!client) return 'unhealthy';
    return (await withinTime(client.ping(), timeoutMs)) === 'PONG' ? 'healthy' : 'unhealthy';
  } catch {
    return 'unhealthy';
  }
}

/**
 * Checks if a given request key is within the allowable rate limit.
 * Uses Redis distributed sliding-window if configured, otherwise falls back to in-memory sliding-window.
 *
 * @returns true if the request is permitted, false if rate limited.
 */
export async function checkRateLimit(key: string, opts: RateLimitOptions): Promise<boolean> {
  if (!Number.isSafeInteger(opts.limit) || opts.limit < 1) {
    throw new RangeError('Rate limit must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(opts.windowMs) || opts.windowMs < 1) {
    throw new RangeError('Rate limit window must be a positive safe integer.');
  }

  const shared = await checkInRedis(key, opts);
  if (shared !== null) return shared;

  if (!hasLoggedRedisNotice) {
    hasLoggedRedisNotice = true;
    if (process.env.NODE_ENV === 'production') {
      // Each server instance would count on its own, so every limit is multiplied by the number running.
      logger.error('Rate limits are not shared between instances: Redis is not configured or cannot be reached', undefined, { module: 'rate-limit', redisConfigured: Boolean(redisUrl) });
    } else {
      logger.info('REDIS_URL not set; using in-memory sliding-window limiter', { module: 'rate-limit' });
    }
  }
  return checkMemoryRateLimit(key, opts.limit, opts.windowMs, opts.peek);
}

/**
 * The shared count, or null to count in memory. A stalled connection must not hold up a save: Redis gets
 * REDIS_TIMEOUT_MS, and a store that misses it is skipped for REDIS_RETRY_AFTER_MS.
 */
async function checkInRedis(key: string, opts: RateLimitOptions): Promise<boolean | null> {
  if (!redisClient || Date.now() < skipRedisUntil) return null;
  const redisKey = `rate-limit:${createHash('sha256').update(key).digest('hex')}`;
  const args = [String(Date.now()), String(opts.windowMs), randomUUID(), String(opts.limit), opts.peek ? '1' : '0'];
  try {
    return await withinTime((async () => {
      const client = await getRedisClient();
      return client ? (await client.eval(checkRateLimitScript, { keys: [redisKey], arguments: args })) === 1 : null;
    })(), REDIS_TIMEOUT_MS);
  } catch (error) {
    skipRedisUntil = Date.now() + REDIS_RETRY_AFTER_MS;
    logger.warn('Redis rate limiter did not answer; counting in memory for now', {
      module: 'rate-limit',
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}


/** The key every client shares when its address cannot be trusted. */
export const UNKNOWN_CLIENT = 'unknown-client';
let hasWarnedAboutProxy = false;

/**
 * The client's IP address, for rate limiting.
 *
 * Any client can send `X-Forwarded-For`, and `next start` passes a client's header through unchanged, so the
 * header is only trusted when `TRUSTED_PROXY_HOPS` says how many proxies in front of the app append to it.
 * The client is then the address the outermost of them saw: that many entries from the right. Entries to its
 * left were written by the client and are ignored.
 *
 * Without the setting, every client shares one key. Limits are then stricter, never bypassable.
 */
export function getClientIp(req: Request): string {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  if (!Number.isSafeInteger(hops) || hops < 1) {
    if (!hasWarnedAboutProxy && process.env.NODE_ENV === 'production') {
      hasWarnedAboutProxy = true;
      logger.warn('TRUSTED_PROXY_HOPS is not set, so all clients share one rate limit. Set it to the number of proxies in front of the app.', { module: 'rate-limit' });
    }
    return UNKNOWN_CLIENT;
  }
  const entries = (req.headers.get('x-forwarded-for') ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
  const client = entries[Math.max(0, entries.length - hops)];
  return client && isIP(client) ? client : UNKNOWN_CLIENT;
}
