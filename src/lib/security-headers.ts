/**
 * The app's security headers in one place. next.config.ts sends the fixed ones with every response; the
 * middleware sends each page its own Content-Security-Policy with a fresh nonce, so the only scripts that run
 * are the app's own: an injected <script>, inline handler or eval() is refused by the browser.
 */

type Header = { key: string; value: string };

/** Sent with every response, pages and API alike. */
export const STATIC_SECURITY_HEADERS: Header[] = [
  // Browsers remember to use https only, for two years, on this host and its subdomains.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // The old XSS auditor caused leaks of its own; current advice is to switch it off and rely on the CSP.
  { key: 'X-XSS-Protection', value: '0' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(), interest-cohort=()' },
];

/** API responses are JSON, never documents: nothing in them may load or run. */
export const API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";

/** A fresh, unguessable value for each page response (runs in the Edge runtime, so Web Crypto only). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * The policy for a page. Scripts run only with this response's nonce ('strict-dynamic' lets those scripts load
 * the app's chunks). Development adds what hot reloading needs: eval and a websocket.
 */
export function pageContentSecurityPolicy({ nonce, dev, errorReportOrigin }: {
  nonce: string;
  dev: boolean;
  /** Sentry's ingest address, when error tracking is on: the only other place a page may send data to. */
  errorReportOrigin?: string;
}): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // React style props and the editor set inline styles; styles cannot run code.
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    `connect-src 'self'${errorReportOrigin ? ` ${errorReportOrigin}` : ''}${dev ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/** The https origin a Sentry DSN reports to (https://key@o1.ingest.us.sentry.io/2 → https://o1.ingest.us.sentry.io). */
export function errorReportOrigin(dsn: string | undefined): string | undefined {
  if (!dsn) return undefined;
  try {
    const url = new URL(dsn);
    return url.protocol === 'https:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}
