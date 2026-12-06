import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware, config } from '@/middleware';
import nextConfig from '../../next.config';
import { createNonce, errorReportOrigin, pageContentSecurityPolicy, STATIC_SECURITY_HEADERS } from './security-headers';

const directive = (policy: string, name: string) => policy.split('; ').find(d => d.startsWith(`${name} `)) ?? '';

describe('the page Content-Security-Policy', () => {
  const production = pageContentSecurityPolicy({ nonce: 'abc123', dev: false });

  it('lets scripts run only with the response\'s nonce in production', () => {
    const scripts = directive(production, 'script-src');
    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it('allows no plain-text connections, plugins, framing or foreign form targets in production', () => {
    expect(directive(production, 'connect-src')).toBe("connect-src 'self'");
    expect(production).toContain("object-src 'none'");
    expect(production).toContain("frame-ancestors 'none'");
    expect(production).toContain("form-action 'self'");
    expect(production).toContain("base-uri 'self'");
    expect(production).toContain('upgrade-insecure-requests');
  });

  it('adds only what hot reloading needs in development', () => {
    const dev = pageContentSecurityPolicy({ nonce: 'abc123', dev: true });
    expect(directive(dev, 'script-src')).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-eval'");
    expect(directive(dev, 'connect-src')).toBe("connect-src 'self' ws:");
    expect(dev).not.toContain('upgrade-insecure-requests');
  });

  it('lets pages send error reports to Sentry\'s ingest address only when error tracking is on', () => {
    const dsn = 'https://publickey@o123.ingest.us.sentry.io/456';
    const withSentry = pageContentSecurityPolicy({ nonce: 'abc123', dev: false, errorReportOrigin: errorReportOrigin(dsn) });
    expect(directive(withSentry, 'connect-src')).toBe("connect-src 'self' https://o123.ingest.us.sentry.io");
    expect(errorReportOrigin(undefined)).toBeUndefined();
    expect(errorReportOrigin('not a url')).toBeUndefined();
    expect(errorReportOrigin('http://k@insecure.example.com/1')).toBeUndefined();
  });

  it('uses a fresh 128-bit nonce each time', () => {
    const nonces = new Set(Array.from({ length: 100 }, createNonce));
    expect(nonces.size).toBe(100);
    for (const nonce of nonces) expect(atob(nonce)).toHaveLength(16);
  });
});

describe('the middleware', () => {
  const page = (url: string) => middleware(new NextRequest(`http://localhost${url}`));

  it('gives each page its own policy, and hands the nonce to the page renderer', async () => {
    const first = await page('/notes');
    const second = await page('/notes');
    const policy = first.headers.get('content-security-policy')!;
    const nonce = /'nonce-([^']+)'/.exec(policy)![1];
    expect(second.headers.get('content-security-policy')).not.toBe(policy);
    // Next.js passes these on to the page as request headers.
    expect(first.headers.get('x-middleware-request-x-nonce')).toBe(nonce);
    expect(first.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
  });

  it('leaves API responses to the fixed API policy', async () => {
    const response = await page('/api/auth/oauth/providers');
    expect(response.headers.get('content-security-policy')).toBeNull();
  });

  it.each(['/', '/notes', '/notes/abc', '/trash', '/drafts/x'])('runs for the page %s', path => {
    expect(config.matcher.some(m => new RegExp(`^${m.replace('/:path*', '/.*')}$`).test(path))).toBe(true);
  });

  it.each(['/_next/static/chunks/app.js', '/_next/image', '/favicon.ico', '/logo.svg'])('skips the built file %s', path => {
    expect(config.matcher.some(m => new RegExp(`^${m.replace('/:path*', '/.*')}$`).test(path))).toBe(false);
  });
});

describe('the fixed headers', () => {
  const header = (name: string) => STATIC_SECURITY_HEADERS.find(h => h.key === name)?.value;

  it('tell browsers to use https only, for two years', () => {
    expect(header('Strict-Transport-Security')).toBe('max-age=63072000; includeSubDomains');
  });

  it('forbid framing and sniffing, and switch off the outdated XSS auditor', () => {
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('X-XSS-Protection')).toBe('0');
  });

  it('go on every response, and pages get no second, fixed CSP that would clash with the nonce', async () => {
    const rules = await nextConfig.headers!();
    const everywhere = rules.find((r: { source: string }) => r.source === '/(.*)')!;
    expect(everywhere.headers).toEqual(STATIC_SECURITY_HEADERS);
    const pageCsp = rules.filter((r: { source: string }) => r.source !== "/api/:path*").flatMap((r: { headers: { key: string }[] }) => r.headers).filter((h: { key: string }) => h.key.toLowerCase() === "content-security-policy");
    expect(pageCsp).toEqual([]);
  });
});
