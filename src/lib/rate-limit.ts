import { createHash, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from 'redis';
import { logger } from './logger';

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
  logger.error('Redis rate limiter error', error, { module: 'rate-limit' });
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
      logger.info('REDIS_URL not set; using in-memory sliding-window limiter', { module: 'rate-limit' });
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
 * Defends against client-side X-Forwarded-For spoofing:
 * 1. Checks trusted single-IP platform headers (cf-connecting-ip, x-real-ip).
 * 2. For multi-hop x-forwarded-for, selects the rightmost valid IP added by the upstream reverse proxy.
 * 3. Validates IP syntax to prevent cache-key injection.
 */
export function getClientIp(req: Request): string {
  // 1. Direct platform headers that cannot be spoofed by downstream clients
  const cfConnectingIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfConnectingIp && isIP(cfConnectingIp) && cfConnectingIp !== '::1' && cfConnectingIp !== '127.0.0.1') {
    return cfConnectingIp;
  }

  const xRealIp = req.headers.get('x-real-ip')?.trim();
  if (xRealIp && isIP(xRealIp) && xRealIp !== '::1' && xRealIp !== '127.0.0.1') {
    return xRealIp;
  }

  // 2. X-Forwarded-For: select rightmost valid IP appended by trusted proxy hop
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded.split(',').map((h) => h.trim()).filter((h) => isIP(h));
    // Find the rightmost non-loopback IP in the chain
    for (let i = hops.length - 1; i >= 0; i--) {
      const hop = hops[i];
      if (hop !== '::1' && hop !== '127.0.0.1') {
        return hop;
      }
    }
  }

  return '127.0.0.1';
}
