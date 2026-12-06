import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { checkRateLimitStore, type RateLimitStoreHealth } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * What the app needs to work, checked for real on every call:
 *  - the database (a query): without it nothing works, so the answer is 503 "degraded";
 *  - the shared rate-limit store (Redis, a PING): without it the site still serves, but every instance counts
 *    limits on its own, so the answer is 200 "impaired", which an uptime monitor expecting "ok" still alerts on.
 * Email and publishing providers are not called: each call costs money, and their outages do not take the app down.
 *
 * Memory and environment details are only for monitoring that presents HEALTH_CHECK_TOKEN.
 */
function canSeeDetails(request: Request): boolean {
  const expected = process.env.HEALTH_CHECK_TOKEN;
  const given = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!expected || !given) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export async function GET(request: Request) {
  const startTime = Date.now();
  const requestId = request.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'health', requestId });

  const healthData: {
    status: 'ok' | 'impaired' | 'degraded';
    timestamp: string;
    uptimeSeconds: number;
    environment: string;
    services: {
      database: 'healthy' | 'unhealthy';
      rateLimitStore: RateLimitStoreHealth;
    };
    system: {
      memoryUsageMb: {
        rss: number;
        heapTotal: number;
        heapUsed: number;
      };
      responseTimeMs: number;
    };
  } = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV || 'development',
    services: {
      database: 'healthy',
      rateLimitStore: 'not_configured',
    },
    system: {
      memoryUsageMb: {
        rss: 0,
        heapTotal: 0,
        heapUsed: 0,
      },
      responseTimeMs: 0,
    },
  };

  // Populate memory metrics
  if (typeof process.memoryUsage === 'function') {
    const mem = process.memoryUsage();
    healthData.system.memoryUsageMb = {
      rss: Math.round(mem.rss / (1024 * 1024)),
      heapTotal: Math.round(mem.heapTotal / (1024 * 1024)),
      heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
    };
  }

  // Both at once, so a slow dependency does not add to the other's time.
  const [database, rateLimitStore] = await Promise.all([
    db.$queryRawUnsafe('SELECT 1').then(
      () => 'healthy' as const,
      (error: unknown) => {
        log.error('Database health check failed', error);
        return 'unhealthy' as const;
      },
    ),
    checkRateLimitStore(),
  ]);
  healthData.services = { database, rateLimitStore };

  // Production must have the shared store (the deploy settings check requires it); previews and local runs need not.
  const storeMissing = rateLimitStore === 'unhealthy' || (rateLimitStore === 'not_configured' && process.env.VERCEL_ENV === 'production');
  if (database === 'unhealthy') {
    healthData.status = 'degraded';
  } else if (storeMissing) {
    healthData.status = 'impaired';
    log.warn('Rate-limit store unavailable: limits are counted per instance', { rateLimitStore });
  }

  const durationMs = Date.now() - startTime;
  healthData.system.responseTimeMs = durationMs;

  const httpStatus = healthData.status === 'degraded' ? 503 : 200;

  const response = NextResponse.json(canSeeDetails(request) ? healthData : { status: healthData.status }, {
    status: httpStatus,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    },
  });

  if (requestId) {
    response.headers.set('x-request-id', requestId);
  }

  return response;
}
