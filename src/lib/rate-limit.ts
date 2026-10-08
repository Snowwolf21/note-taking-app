import { createHash, randomUUID } from 'node:crypto';
import { createClient } from 'redis';

interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

const checkRateLimitScript = `
  local key = KEYS[1]
  local now = tonumber(ARGV[1])
  local windowMs = tonumber(ARGV[2])
  local member = ARGV[3]
  local limit = tonumber(ARGV[4])

  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - windowMs)
  local count = redis.call('ZCARD', key)

  if count >= limit then
    return 0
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

redisClient?.on('error', (error) => {
  console.error('Redis rate limiter error:', error);
});

async function getRedisClient() {
  if (!redisClient) {
    throw new Error('REDIS_URL is required to use the Redis rate limiter.');
  }

  if (!redisClient.isOpen) {
    if (!redisConnection) {
      redisConnection = redisClient.connect()
        .then(() => undefined)
        .catch((error: unknown) => {
          redisConnection = undefined;
          throw error;
        });
    }
    await redisConnection;
  }

  return redisClient;
}

/**
 * Returns true if the request is allowed, false if rate limited.
 */
export async function checkRateLimit(key: string, opts: RateLimitOptions): Promise<boolean> {
  if (!Number.isSafeInteger(opts.limit) || opts.limit < 1) {
    throw new RangeError('Rate limit must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(opts.windowMs) || opts.windowMs < 1) {
    throw new RangeError('Rate limit window must be a positive safe integer.');
  }

  const client = await getRedisClient();
  const redisKey = `rate-limit:${createHash('sha256').update(key).digest('hex')}`;
  const allowed = await client.eval(checkRateLimitScript, {
    keys: [redisKey],
    arguments: [
      String(Date.now()),
      String(opts.windowMs),
      randomUUID(),
      String(opts.limit),
    ],
  });

  return allowed === 1;
}

/**
 * Extract client IP securely.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0].trim();
    if (firstIp && firstIp !== '::1' && firstIp !== '127.0.0.1') {
      return firstIp;
    }
  }
  return req.headers.get('x-real-ip') ?? '127.0.0.1';
}
