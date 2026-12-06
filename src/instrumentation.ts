import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/sentry-options';

/**
 * Runs once when a server instance starts. Sentry receives every error the server does not handle itself
 * (onRequestError, below), and every error the app logs with logger.error, which is how routes that answer
 * with a 500 of their own still get reported.
 */
export async function register() {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
  Sentry.init(sentryOptions(dsn));

  if (process.env.NEXT_RUNTIME === 'nodejs' && dsn) {
    const { setErrorReporter } = await import('@/lib/logger');
    setErrorReporter((error, { message, context }) => {
      Sentry.withScope((scope) => {
        scope.setExtras({ logMessage: message, ...context });
        if (typeof context.userId === 'string') scope.setUser({ id: context.userId });
        if (typeof context.module === 'string') scope.setTag('module', context.module);
        if (typeof context.requestId === 'string') scope.setTag('request_id', context.requestId);
        Sentry.captureException(error);
      });
    });
  }
}

export const onRequestError = Sentry.captureRequestError;
