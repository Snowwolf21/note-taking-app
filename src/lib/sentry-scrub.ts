import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';
import { redact, redactText } from './redact';

/**
 * Sentry's beforeSend and beforeBreadcrumb, on the server, the Edge runtime and in the browser. Every field of
 * an event that can carry data goes through the same scrubbing as the logs (redact.ts); cookies are dropped
 * outright, and the user is reduced to their id. sendDefaultPii stays off as well, so Sentry itself adds no IP
 * address or headers on top.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.message) event.message = redactText(event.message);

  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = redactText(exception.value);
    for (const frame of exception.stacktrace?.frames ?? []) {
      if (frame.vars) frame.vars = redact(frame.vars);
    }
  }

  if (event.request) {
    const { request } = event;
    delete request.cookies;
    if (request.url) request.url = redactText(request.url);
    if (typeof request.query_string === 'string') request.query_string = redactText(request.query_string);
    else if (request.query_string) request.query_string = redact(request.query_string);
    if (request.headers) request.headers = redact(request.headers);
    if (request.data !== undefined) request.data = redact(request.data);
    if (request.env) request.env = redact(request.env);
  }

  if (event.extra) event.extra = redact(event.extra);
  if (event.contexts) event.contexts = redact(event.contexts);
  if (event.tags) event.tags = redact(event.tags);
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb).filter((crumb): crumb is Breadcrumb => crumb !== null);
  }
  return event;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  // Console output in the browser can hold anything a component printed: keep that it happened, not what.
  if (breadcrumb.category === 'console') return { ...breadcrumb, message: '[console output omitted]', data: undefined };
  return {
    ...breadcrumb,
    ...(breadcrumb.message ? { message: redactText(breadcrumb.message) } : {}),
    ...(breadcrumb.data ? { data: redact(breadcrumb.data) } : {}),
  };
}
