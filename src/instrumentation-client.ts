import { startClientErrorReporting } from '@/lib/client-error-reporting';

// Runs in the browser before the app. Uncaught errors and rejected promises are reported (Sentry loads after
// the page, see client-error-reporting.ts); the error boundaries (app/error.tsx, app/global-error.tsx,
// EditorErrorBoundary) report what they catch.
startClientErrorReporting();
