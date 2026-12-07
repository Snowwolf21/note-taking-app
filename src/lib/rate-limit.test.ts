import { afterEach, describe, it, expect, vi } from 'vitest';
import { checkRateLimit, clearMemoryRateLimits, getClientIp, UNKNOWN_CLIENT } from './rate-limit';

describe('Rate Limiter Utilities', () => {
  describe('In-Memory Sliding Window Fallback', () => {
    it('allows requests within the specified limit', async () => {
      const key = `test-user-${Date.now()}`;
      const opts = { limit: 3, windowMs: 10_000 };

      const res1 = await checkRateLimit(key, opts);
      const res2 = await checkRateLimit(key, opts);
      const res3 = await checkRateLimit(key, opts);

      expect(res1).toBe(true);
      expect(res2).toBe(true);
      expect(res3).toBe(true);
    });

    it('blocks requests that exceed the specified limit', async () => {
      const key = `test-blocked-${Date.now()}`;
      const opts = { limit: 2, windowMs: 10_000 };

      expect(await checkRateLimit(key, opts)).toBe(true);
      expect(await checkRateLimit(key, opts)).toBe(true);
      // 3rd attempt exceeds limit of 2
      expect(await checkRateLimit(key, opts)).toBe(false);
    });

    it('maintains independent rate limits for different keys', async () => {
      const keyA = `user-a-${Date.now()}`;
      const keyB = `user-b-${Date.now()}`;
      const opts = { limit: 1, windowMs: 10_000 };

      expect(await checkRateLimit(keyA, opts)).toBe(true);
      expect(await checkRateLimit(keyA, opts)).toBe(false);

      // Key B should still be allowed
      expect(await checkRateLimit(keyB, opts)).toBe(true);
    });
  });

  describe('peek', () => {
    it('reports whether an attempt is allowed without counting one', async () => {
      const key = `peek-${Date.now()}`;
      const opts = { limit: 1, windowMs: 10_000 };
      expect(await checkRateLimit(key, { ...opts, peek: true })).toBe(true);
      expect(await checkRateLimit(key, { ...opts, peek: true })).toBe(true);
      expect(await checkRateLimit(key, opts)).toBe(true);
      expect(await checkRateLimit(key, { ...opts, peek: true })).toBe(false);
    });
  });

  describe('Client IP Extraction', () => {
    const request = (headers: Record<string, string>) => new Request('http://localhost:3000/api/auth', { headers });
    afterEach(() => { vi.unstubAllEnvs(); });

    it('ignores every forwarding header unless a trusted proxy is configured', () => {
      vi.stubEnv('TRUSTED_PROXY_HOPS', '');
      for (const headers of <Record<string, string>[]>[
        { 'x-forwarded-for': '203.0.113.7' },
        { 'x-real-ip': '198.51.100.42' },
        { 'cf-connecting-ip': '198.51.100.1' },
        {},
      ]) expect(getClientIp(request(headers))).toBe(UNKNOWN_CLIENT);
    });

    it('takes the address the trusted proxy appended, not the ones the client sent', () => {
      vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
      expect(getClientIp(request({ 'x-forwarded-for': '1.2.3.4, 70.41.3.18' }))).toBe('70.41.3.18');
      expect(getClientIp(request({ 'x-forwarded-for': '203.0.113.195' }))).toBe('203.0.113.195');
      // A proxy never sets these, so a client could.
      expect(getClientIp(request({ 'x-real-ip': '198.51.100.42', 'x-forwarded-for': '70.41.3.18' }))).toBe('70.41.3.18');
    });

    it('counts hops from the right when there are several proxies', () => {
      vi.stubEnv('TRUSTED_PROXY_HOPS', '2');
      // client-sent, client (seen by the CDN), CDN (seen by the load balancer)
      expect(getClientIp(request({ 'x-forwarded-for': '1.2.3.4, 203.0.113.9, 10.0.0.2' }))).toBe('203.0.113.9');
    });

    it('treats a malformed or missing address as unknown', () => {
      vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
      expect(getClientIp(request({ 'x-forwarded-for': 'malicious; injection' }))).toBe(UNKNOWN_CLIENT);
      expect(getClientIp(request({}))).toBe(UNKNOWN_CLIENT);
      vi.stubEnv('TRUSTED_PROXY_HOPS', 'two');
      expect(getClientIp(request({ 'x-forwarded-for': '203.0.113.195' }))).toBe(UNKNOWN_CLIENT);
    });
  });
});

describe('without Redis in production', () => {
  it('says once, as an error, that limits are not shared between instances', async () => {
    clearMemoryRateLimits();
    vi.stubEnv('NODE_ENV', 'production');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await checkRateLimit('a', { limit: 5, windowMs: 1000 });
    await checkRateLimit('b', { limit: 5, windowMs: 1000 });
    const logged = error.mock.calls.flat().join(' ');
    expect(logged.match(/not shared between instances/g)).toHaveLength(1);
    error.mockRestore();
    vi.unstubAllEnvs();
  });
});

describe('the rate-limit store health check', () => {
  it('reports "not_configured" without REDIS_URL, without trying to connect', async () => {
    const { checkRateLimitStore } = await import('./rate-limit');
    expect(await checkRateLimitStore()).toBe('not_configured');
  });
});

describe('the rate-limit store health check, with Redis configured but unreachable', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('answers "unhealthy" quickly instead of hanging the health endpoint', async () => {
    vi.resetModules();
    // Port 1 on this machine: nothing listens, so the connection is refused at once.
    vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:1');
    const { checkRateLimitStore } = await import('./rate-limit');
    const started = Date.now();
    expect(await checkRateLimitStore(1_000)).toBe('unhealthy');
    expect(Date.now() - started).toBeLessThan(2_500);
  });
});

describe('the rate limiter, with Redis accepting connections but never answering', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('counts in memory after a short wait, then skips Redis instead of waiting on every request', async () => {
    const { createServer } = await import('node:net');
    const sockets = new Set<import('node:net').Socket>();
    const server = createServer((socket) => { sockets.add(socket); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    vi.resetModules();
    vi.stubEnv('REDIS_URL', `redis://127.0.0.1:${port}`);
    const { checkRateLimit } = await import('./rate-limit');
    try {
      let started = Date.now();
      expect(await checkRateLimit('stalled-redis', { limit: 5, windowMs: 60_000 })).toBe(true);
      expect(Date.now() - started).toBeLessThan(2_000);

      started = Date.now();
      expect(await checkRateLimit('stalled-redis', { limit: 5, windowMs: 60_000 })).toBe(true);
      expect(Date.now() - started).toBeLessThan(100);
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
