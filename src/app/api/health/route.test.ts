import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import { db } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  db: {
    $queryRawUnsafe: vi.fn(),
  },
}));

describe('Health Check API Route (/api/health)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('HEALTH_CHECK_TOKEN', 'monitor-token');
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
});
