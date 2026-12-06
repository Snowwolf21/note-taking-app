import { sentryOptions } from './sentry-options';

/**
 * Error reporting in the browser, without putting Sentry's ~70 kB (gzipped) in front of the first paint: the
 * SDK is downloaded only when a DSN is configured, once the page has loaded. Errors before that are held and
 * sent when it arrives, so a crash during start-up is still reported.
 */
type Sentry = typeof import('@sentry/nextjs');
type CaptureContext = Parameters<Sentry['captureException']>[1];

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sentry: Promise<Sentry> | undefined;

export function loadSentry(): Promise<Sentry> | undefined {
  if (!dsn) return undefined;
  sentry ??= import('@sentry/nextjs').then((module) => {
    module.init(sentryOptions(dsn));
    return module;
  });
  return sentry;
}

/** For the error boundaries: what React caught never reaches the window's own error handlers. */
export function reportClientError(error: unknown, context?: CaptureContext): void {
  loadSentry()?.then((module) => module.captureException(error, context)).catch(() => undefined);
}

/** Holds uncaught errors from start-up until Sentry, which then catches the rest itself, has loaded. */
export function startClientErrorReporting(): void {
  if (!dsn || typeof window === 'undefined') return;
  const early: unknown[] = [];
  const onError = (event: ErrorEvent) => early.push(event.error ?? event.message);
  const onRejection = (event: PromiseRejectionEvent) => early.push(event.reason);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  const load = () =>
    loadSentry()
      ?.then((module) => {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
        for (const error of early.splice(0)) module.captureException(error);
      })
      .catch(() => undefined);
  if (document.readyState === 'complete') load();
  else window.addEventListener('load', load, { once: true });
}
