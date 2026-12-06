import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createNonce, errorReportOrigin, pageContentSecurityPolicy } from '@/lib/security-headers';

// API endpoints, for correlation and security, and every page, for its Content-Security-Policy nonce.
// Built files (_next/static, images) carry no scripts of their own and are left alone.
export const config = {
  matcher: [
    '/api/:path*',
    '/((?!api/|_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpe?g|gif|svg|webp|ico|txt|xml)$).*)',
  ],
};

/**
 * A page gets its own nonce. Next.js reads it from the request's Content-Security-Policy and puts it on every
 * script it renders; the layout reads x-nonce for the theme script. Anything else is refused by the browser.
 */
function pageWithNonce(request: NextRequest) {
  const nonce = createNonce();
  const policy = pageContentSecurityPolicy({
    nonce,
    dev: process.env.NODE_ENV === 'development',
    errorReportOrigin: errorReportOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN),
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('content-security-policy', policy);
  return response;
}

// Custom helper to compute HMAC SHA-256 signature in the Edge runtime
async function verifyHmacSignature(body: string, signature: string, secret: string): Promise<boolean> {
  if (!signature || !secret) return false;
  try {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(secret);
    const bodyData = encoder.encode(body);

    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    // Convert hex signature back to ArrayBuffer
    const sigBytes = new Uint8Array(
      signature.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []
    );

    return await crypto.subtle.verify(
      'HMAC',
      cryptoKey,
      sigBytes,
      bodyData
    );
  } catch (error) {
    console.error('HMAC verification error in middleware:', error);
    return false;
  }
}

function isSameOriginRequest(request: NextRequest): boolean {
  const expectedOrigin = request.nextUrl.origin;

  // 1. Check Origin header (standard for all mutating fetch/XHR requests)
  const originHeader = request.headers.get('origin');
  if (originHeader) {
    try {
      const origin = new URL(originHeader);
      return (
        origin.origin === expectedOrigin &&
        origin.username === '' &&
        origin.password === ''
      );
    } catch {
      return false;
    }
  }

  // 2. Fallback to Referer header
  const refererHeader = request.headers.get('referer');
  if (refererHeader) {
    try {
      const referer = new URL(refererHeader);
      return referer.origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  // 3. Sec-Fetch-Site header must be explicitly 'same-origin'
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite === 'same-origin') {
    return true;
  }

  return false;
}

export async function middleware(request: NextRequest) {
  const secret = process.env.API_SIGNING_SECRET;
  const path = request.nextUrl.pathname;
  if (path !== '/api' && !path.startsWith('/api/')) return pageWithNonce(request);
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);

  // v1 reached its announced end of life on 2026-08-24.
  const acceptHeader = request.headers.get('accept') || '';
  const wantsV1 = request.headers.get('accept-version') === '1' || acceptHeader.includes('version=1');
  if (path === '/api/v1' || path.startsWith('/api/v1/') || ((path === '/api/notes' || path.startsWith('/api/notes/')) && wantsV1)) {
    const res = NextResponse.json(
      { error: 'API v1 was removed on 2026-08-24. Use /api/notes, which serves v2.' },
      { status: 410 },
    );
    res.headers.set('x-request-id', requestId);
    return res;
  }

  const isNoteRoute =
    path === '/api/notes' ||
    path.startsWith('/api/notes/') ||
    path.startsWith('/api/v2/notes');

  const method = request.method;
  const mutatingMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
  const isBrowserSameOrigin = isSameOriginRequest(request);

  // 1. Another site's page must not be able to use this browser's cookies to change anything.
  // Browsers send Origin with every POST, PUT, PATCH and DELETE, so a foreign one is a cross-site request.
  if (mutatingMethods.includes(method)) {
    const origin = request.headers.get('origin');
    const secFetchSite = request.headers.get('sec-fetch-site');
    if (secFetchSite === 'cross-site' || (origin && !isBrowserSameOrigin)) {
      const res = NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 });
      res.headers.set('x-request-id', requestId);
      return res;
    }
  }

  // 2. Signature validation (mutating requests on note endpoints only)
  if (isNoteRoute && mutatingMethods.includes(method)) {
    const hasSessionCookie =
      request.cookies.has('auth_token') ||
      request.cookies.has('refresh_token') ||
      request.cookies.has('guest_token');

    // Only genuine same-origin browser sessions bypass HMAC; other clients must sign the request.
    const bypassHmac = hasSessionCookie && isBrowserSameOrigin;
    if (!bypassHmac) {
      const signature = request.headers.get('x-signature');
      if (!signature) {
        const res = NextResponse.json({ error: 'Missing x-signature header' }, { status: 401 });
        res.headers.set('x-request-id', requestId);
        return res;
      }
      if (!secret) {
        const res = NextResponse.json({ error: 'Server signing key is not configured' }, { status: 500 });
        res.headers.set('x-request-id', requestId);
        return res;
      }

      // Read body text by cloning the request stream (keeps stream open for downstream handlers)
      const bodyText = await request.clone().text();
      const isValid = await verifyHmacSignature(bodyText, signature, secret);

      if (!isValid) {
        const res = NextResponse.json({ error: 'Invalid request signature' }, { status: 401 });
        res.headers.set('x-request-id', requestId);
        return res;
      }
    }
  }

  // 3. The unversioned notes API serves v2.
  if (path === '/api/notes' || path.startsWith('/api/notes/')) {
    const rewrittenUrl = new URL(request.nextUrl);
    rewrittenUrl.pathname = path.replace('/api/notes', '/api/v2/notes');

    const response = NextResponse.rewrite(rewrittenUrl, {
      request: {
        headers: requestHeaders,
      },
    });
    response.headers.set('x-request-id', requestId);
    return response;
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set('x-request-id', requestId);
  return response;
}
