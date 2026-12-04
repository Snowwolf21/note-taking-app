import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/** Memory and environment details are only for monitoring that presents HEALTH_CHECK_TOKEN. */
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
    status: 'ok' | 'degraded';
    timestamp: string;
    uptimeSeconds: number;
    environment: string;
    services: {
      database: 'healthy' | 'unhealthy';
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

  // Database connectivity check
  try {
    // Quick ping to SQLite/LibSQL database
    await db.$queryRawUnsafe('SELECT 1');
    healthData.services.database = 'healthy';
  } catch (error) {
    healthData.services.database = 'unhealthy';
    healthData.status = 'degraded';
    log.error('Database health check failed', error);
  }

  const durationMs = Date.now() - startTime;
  healthData.system.responseTimeMs = durationMs;

  const httpStatus = healthData.status === 'ok' ? 200 : 503;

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
