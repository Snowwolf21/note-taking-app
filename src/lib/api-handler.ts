import { createErrorResponse, unexpectedErrorResponse } from '@/lib/api-response';
import { readJsonObject } from '@/lib/api-request';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger, type Logger } from '@/lib/logger';
import { runWithRequestContext } from '@/lib/request-context';

export interface ApiContext {
  req: Request;
  requestId?: string;
  log: Logger;
  /** The JSON body, when the route reads one. */
  body: Record<string, unknown>;
}

interface ApiRouteOptions {
  /** Names the route in logs and in its rate-limit key. */
  name: string;
  readBody?: boolean;
  /** Requests allowed per client IP per minute. */
  rateLimitPerMinute?: number;
  /** Requests allowed per client IP per day, counted together for every route naming the same bucket. */
  dailyLimit?: { bucket: string; limit: number };
}

/** Gives a route handler the same rate limiting, body parsing and error responses as every other route. */
export function apiRoute(options: ApiRouteOptions, run: (context: ApiContext) => Promise<Response>) {
  return (req: Request): Promise<Response> => {
    const requestId = req.headers.get('x-request-id') || undefined;
    // Every line logged while this request runs, from any module, carries its id, route and (once the session
    // is checked) user.
    return runWithRequestContext({ requestId, route: new URL(req.url).pathname, method: req.method }, () =>
      handle(req, requestId));
  };

  async function handle(req: Request, requestId: string | undefined): Promise<Response> {
    const log = logger.child({ module: `api/${options.name}` });
    try {
      if (options.rateLimitPerMinute) {
        const allowed = await checkRateLimit(`${getClientIp(req)}:${options.name}`, {
          limit: options.rateLimitPerMinute,
          windowMs: 60_000,
        });
        if (!allowed) {
          log.warn('Rate limit triggered');
          const response = createErrorResponse('Too many requests. Please wait a moment and try again.', 429, requestId);
          response.headers.set('Retry-After', '60');
          return response;
        }
      }
      if (options.dailyLimit) {
        const allowed = await checkRateLimit(`${getClientIp(req)}:daily:${options.dailyLimit.bucket}`, {
          limit: options.dailyLimit.limit,
          windowMs: 24 * 60 * 60_000,
        });
        if (!allowed) {
          log.warn('Daily limit triggered', { bucket: options.dailyLimit.bucket });
          const response = createErrorResponse('Too many requests from this network today. Please try again tomorrow.', 429, requestId);
          response.headers.set('Retry-After', String(24 * 60 * 60));
          return response;
        }
      }

      let body: Record<string, unknown> = {};
      if (options.readBody) {
        const read = await readJsonObject(req, requestId);
        if (!read.ok) return read.response;
        body = read.body;
      }
      return await run({ req, requestId, log, body });
    } catch (error) {
      log.error('Unexpected API error', error);
      return unexpectedErrorResponse(error, 'Internal server error', requestId);
    }
  }
}
