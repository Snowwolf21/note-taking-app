import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// We run this middleware on all API endpoints for correlation and security
export const config = {
  matcher: [
    '/api/:path*',
  ],
};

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
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);

  const isNoteRoute =
    path === '/api/notes' ||
    path.startsWith('/api/notes/') ||
    path.startsWith('/api/v1/notes') ||
    path.startsWith('/api/v2/notes');

  // 1. Signature Validation (Mutating requests on note endpoints only)
  const method = request.method;
  const mutatingMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];

  if (isNoteRoute && mutatingMethods.includes(method)) {
    const hasSessionCookie =
      request.cookies.has('auth_token') ||
      request.cookies.has('refresh_token') ||
      request.cookies.has('guest_token');
    const isBrowserSameOrigin = isSameOriginRequest(request);

    // If an Origin or Referer is present from a foreign origin, reject outright
    const origin = request.headers.get('origin');
    const secFetchSite = request.headers.get('sec-fetch-site');
    if (secFetchSite === 'cross-site' || (origin && !isBrowserSameOrigin)) {
      const res = NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 });
      res.headers.set('x-request-id', requestId);
      return res;
    }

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

  // 2. Version negotiation & internal rewrite for the unversioned notes API.
  if (path === '/api/notes' || path.startsWith('/api/notes/')) {
    let version = 'v2';
    const acceptHeader = request.headers.get('accept') || '';
    const acceptVersionHeader = request.headers.get('accept-version');

    if (acceptVersionHeader === '1' || acceptHeader.includes('version=1')) {
      version = 'v1';
    }

    const rewrittenUrl = new URL(request.nextUrl);
    rewrittenUrl.pathname = path.replace('/api/notes', `/api/${version}/notes`);

    const response = NextResponse.rewrite(rewrittenUrl, {
      request: {
        headers: requestHeaders,
      },
    });

    response.headers.set('x-request-id', requestId);

    // 3. Inject Sunset & Deprecation Headers for legacy V1 APIs
    if (version === 'v1') {
      response.headers.set('Deprecation', 'true');
      response.headers.set('Sunset', 'Mon, 24 Aug 2026 18:00:00 GMT');
      response.headers.set('Warning', '299 - "API version v1 is deprecated and will be removed on 2026-08-24. Please upgrade to v2."');
    }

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
