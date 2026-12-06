import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Who and what each log line is about, without passing it down by hand. A route handler runs inside a
 * context (apiRoute does this for its routes, withRequestContext for the rest); the session check records the
 * user once it is known; the logger adds both to every line written while the request runs, from any module.
 */
export interface RequestContext {
  requestId?: string;
  route?: string;
  method?: string;
  userId?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function currentRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

export function runWithRequestContext<T>(context: RequestContext, run: () => T): T {
  return storage.run({ ...context }, run);
}

/** Called once the session has been checked, so later lines in the request say whose it was. */
export function setRequestUser(userId: string | undefined): void {
  const context = storage.getStore();
  if (context) context.userId = userId;
}

/** Runs a route handler inside a request context. apiRoute does this for its own routes. */
export function withRequestContext<Args extends unknown[]>(
  handler: (request: Request, ...rest: Args) => Promise<Response>,
): (request: Request, ...rest: Args) => Promise<Response> {
  return (request, ...rest) =>
    runWithRequestContext(
      {
        requestId: request.headers.get('x-request-id') || undefined,
        route: new URL(request.url).pathname,
        method: request.method,
      },
      () => handler(request, ...rest),
    );
}
