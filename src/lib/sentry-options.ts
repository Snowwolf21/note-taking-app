import { scrubBreadcrumb, scrubEvent } from './sentry-scrub';

/**
 * What every Sentry client in the app shares (server, Edge runtime, browser). With no DSN it stays switched
 * off, so development, CI and a deploy without Sentry send nothing anywhere.
 */
export function sentryOptions(dsn: string | undefined) {
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.VERCEL_ENV || process.env.NODE_ENV,
    // No IP addresses, cookies or request headers added by Sentry itself.
    sendDefaultPii: false,
    // Errors only: no performance tracing, which would send every request's details and cost per event.
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
