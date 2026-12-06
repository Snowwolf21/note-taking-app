import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import { db } from '@/lib/db';
import { checkRateLimitStore } from '@/lib/rate-limit';

vi.mock('@/lib/db', () => ({
  db: {
    $queryRawUnsafe: vi.fn(),
  },
}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimitStore: vi.fn() }));

describe('Health Check API Route (/api/health)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('HEALTH_CHECK_TOKEN', 'monitor-token');
    vi.mocked(checkRateLimitStore).mockResolvedValue('healthy');
  });
  afterEach(() => vi.unstubAllEnvs());

  const withToken = (token = 'monitor-token') => ({ authorization: `Bearer ${token}` });

  it('tells the public only whether the service is up', async () => {
    vi.mocked(db.$queryRawUnsafe).mockResolvedValueOnce([{ 1: 1 }]);
    const response = await GET(new Request('http://localhost:3000/api/health'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });

    vi.mocked(db.$queryRawUnsafe).mockRejectedValueOnce(new Error('Connection refused'));
    const down = await GET(new Request('http://localhost:3000/api/health', { headers: withToken('wrong-token') }));
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: 'degraded' });
  });

  it('shows no details when no monitoring token is configured', async () => {
    vi.stubEnv('HEALTH_CHECK_TOKEN', '');
    vi.mocked(db.$queryRawUnsafe).mockResolvedValueOnce([{ 1: 1 }]);
    const response = await GET(new Request('http://localhost:3000/api/health', { headers: withToken('') }));
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('returns HTTP 200 and healthy status when database responds', async () => {
    vi.mocked(db.$queryRawUnsafe).mockResolvedValueOnce([{ 1: 1 }]);

    const request = new Request('http://localhost:3000/api/health', {
      headers: {
        'x-request-id': 'req-test-health-123',
        ...withToken(),
      },
    });

    const response = await GET(request);
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.status).toBe('ok');
    expect(body.services.database).toBe('healthy');
    expect(body.system.responseTimeMs).toBeGreaterThanOrEqual(0);
    expect(response.headers.get('x-request-id')).toBe('req-test-health-123');
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('returns HTTP 503 and degraded status when database fails', async () => {
    vi.mocked(db.$queryRawUnsafe).mockRejectedValueOnce(new Error('Connection refused'));

    const request = new Request('http://localhost:3000/api/health', { headers: withToken() });
    const response = await GET(request);

    expect(response.status).toBe(503);

    const body = await response.json();
    expect(body.status).toBe('degraded');
    expect(body.services.database).toBe('unhealthy');
  });

  describe('the shared rate-limit store', () => {
    const check = async () => {
      const response = await GET(new Request('http://localhost:3000/api/health', { headers: withToken() }));
      return { code: response.status, body: await response.json() };
    };

    it('reports it alongside the database', async () => {
      vi.mocked(db.$queryRawUnsafe).mockResolvedValueOnce([{ 1: 1 }]);
      expect(await check()).toMatchObject({ code: 200, body: { status: 'ok', services: { database: 'healthy', rateLimitStore: 'healthy' } } });
    });

    it('unreachable: the site still serves (200) but is "impaired", so a monitor expecting "ok" alerts', async () => {
      vi.mocked(db.$queryRawUnsafe).mockResolvedValueOnce([{ 1: 1 }]);
      vi.mocked(checkRateLimitStore).mockResolvedValueOnce('unhealthy');
      expect(await check()).toMatchObject({ code: 200, body: { status: 'impaired', services: { rateLimitStore: 'unhealthy' } } });

      vi.mocked(db.$queryRawUnsafe).mockResolvedValueOnce([{ 1: 1 }]);
      vi.mocked(checkRateLimitStore).mockResolvedValueOnce('unhealthy');
      const publicAnswer = await GET(new Request('http://localhost:3000/api/health'));
      expect(await publicAnswer.json()).toEqual({ status: 'impaired' });
    });

    it('missing is fine for previews and local runs, not for production', async () => {
      vi.mocked(checkRateLimitStore).mockResolvedValue('not_configured');
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([{ 1: 1 }]);
      vi.stubEnv('VERCEL_ENV', 'preview');
      expect((await check()).body.status).toBe('ok');
      vi.stubEnv('VERCEL_ENV', 'production');
      expect((await check()).body.status).toBe('impaired');
    });

    it('a database outage outranks it: 503 "degraded"', async () => {
      vi.mocked(db.$queryRawUnsafe).mockRejectedValueOnce(new Error('down'));
      vi.mocked(checkRateLimitStore).mockResolvedValueOnce('unhealthy');
      expect(await check()).toMatchObject({ code: 503, body: { status: 'degraded' } });
    });
  });
});
