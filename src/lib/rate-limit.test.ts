import { describe, it, expect } from 'vitest';
import { checkRateLimit, getClientIp } from './rate-limit';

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

  describe('Client IP Extraction', () => {
    it('prioritizes cf-connecting-ip when present', () => {
      const req = new Request('http://localhost:3000/api/auth', {
        headers: {
          'cf-connecting-ip': '198.51.100.1',
          'x-real-ip': '198.51.100.2',
          'x-forwarded-for': '203.0.113.195, 70.41.3.18',
        },
      });
      expect(getClientIp(req)).toBe('198.51.100.1');
    });

    it('prioritizes x-real-ip over x-forwarded-for', () => {
      const req = new Request('http://localhost:3000/api/auth', {
        headers: {
          'x-real-ip': '198.51.100.42',
          'x-forwarded-for': '203.0.113.195, 70.41.3.18',
        },
      });
      expect(getClientIp(req)).toBe('198.51.100.42');
    });

    it('extracts rightmost valid IP from multi-hop x-forwarded-for to prevent spoofing', () => {
      // Leftmost is client-spoofed (e.g. 1.2.3.4), rightmost is proxy-appended
      const req = new Request('http://localhost:3000/api/auth', {
        headers: { 'x-forwarded-for': '1.2.3.4, 70.41.3.18' },
      });
      expect(getClientIp(req)).toBe('70.41.3.18');
    });

    it('extracts valid single-hop IP from x-forwarded-for', () => {
      const req = new Request('http://localhost:3000/api/auth', {
        headers: { 'x-forwarded-for': '203.0.113.195' },
      });
      expect(getClientIp(req)).toBe('203.0.113.195');
    });

    it('ignores invalid or malformed IP headers', () => {
      const req = new Request('http://localhost:3000/api/auth', {
        headers: {
          'cf-connecting-ip': 'invalid-not-an-ip',
          'x-real-ip': '999.999.999.999',
          'x-forwarded-for': 'malicious; injection',
        },
      });
      expect(getClientIp(req)).toBe('127.0.0.1');
    });

    it('falls back to 127.0.0.1 when no IP headers are present', () => {
      const req = new Request('http://localhost:3000/api/auth');
      expect(getClientIp(req)).toBe('127.0.0.1');
    });
  });
});
