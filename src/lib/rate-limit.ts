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

// In-memory sliding-window bucket store used when REDIS_URL is not configured
interface MemoryRateLimitBucket {
  timestamps: number[];
  lastCleanup: number;
}

const memoryStore = new Map<string, MemoryRateLimitBucket>();
let hasLoggedRedisNotice = false;

function checkMemoryRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = memoryStore.get(key) ?? { timestamps: [], lastCleanup: now };

  // Evict timestamps older than the sliding window
  const validTimestamps = bucket.timestamps.filter((t) => now - t < windowMs);

  if (validTimestamps.length >= limit) {
    bucket.timestamps = validTimestamps;
    memoryStore.set(key, bucket);
    return false;
  }

  validTimestamps.push(now);
  bucket.timestamps = validTimestamps;
  bucket.lastCleanup = now;
  memoryStore.set(key, bucket);

  // Periodic cleanup if store grows beyond 1,000 entries
  if (memoryStore.size > 1000) {
    for (const [entryKey, entryBucket] of memoryStore.entries()) {
      if (now - entryBucket.lastCleanup > windowMs * 2) {
        memoryStore.delete(entryKey);
      }
    }
  }

  return true;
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
          console.warn('Redis rate-limiter connection failed, falling back to memory store:', error);
          return undefined;
        });
    }
    await redisConnection;
  }

  return redisClient.isOpen ? redisClient : null;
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

  const client = await getRedisClient();

  // If Redis is not available, use the robust in-memory sliding-window limiter
  if (!client) {
    if (!hasLoggedRedisNotice && process.env.NODE_ENV !== 'production') {
      console.info('[rate-limit] REDIS_URL not set; using in-memory sliding-window limiter.');
      hasLoggedRedisNotice = true;
    }
    return checkMemoryRateLimit(key, opts.limit, opts.windowMs);
  }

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
