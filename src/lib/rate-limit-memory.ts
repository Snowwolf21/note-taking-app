/** The sliding-window counts kept in this server's memory, used when Redis is not configured or not reachable. */

interface MemoryRateLimitBucket {
  timestamps: number[];
  lastCleanup: number;
}

const memoryStore = new Map<string, MemoryRateLimitBucket>();

export function clearMemoryStore() {
  memoryStore.clear();
}

export function checkMemoryRateLimit(key: string, limit: number, windowMs: number, peek = false): boolean {
  const now = Date.now();
  const bucket = memoryStore.get(key) ?? { timestamps: [], lastCleanup: now };

  // Evict timestamps older than the sliding window
  const validTimestamps = bucket.timestamps.filter((t) => now - t < windowMs);

  if (validTimestamps.length >= limit) {
    bucket.timestamps = validTimestamps;
    memoryStore.set(key, bucket);
    return false;
  }
  if (peek) return true;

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
