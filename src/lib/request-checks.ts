import type { NextRequest } from 'next/server';

/** Checks the middleware makes on incoming requests. Edge runtime: Web Crypto only, no Node modules. */

/** Whether `signature` (hex) is the HMAC SHA-256 of `body` with `secret`. */
export async function verifyHmacSignature(body: string, signature: string, secret: string): Promise<boolean> {
  if (!signature || !secret) return false;
  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const sigBytes = new Uint8Array(signature.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []);
    return await crypto.subtle.verify('HMAC', key, sigBytes, encoder.encode(body));
  } catch (error) {
    console.error('HMAC verification error in middleware:', error);
    return false;
  }
}

/** Whether a request comes from this site: by its Origin, else its Referer, else Sec-Fetch-Site. */
export function isSameOriginRequest(request: NextRequest): boolean {
  const expectedOrigin = request.nextUrl.origin;
  const originHeader = request.headers.get('origin');
  if (originHeader) {
    try {
      const origin = new URL(originHeader);
      return origin.origin === expectedOrigin && origin.username === '' && origin.password === '';
    } catch {
      return false;
    }
  }
  const refererHeader = request.headers.get('referer');
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return request.headers.get('sec-fetch-site') === 'same-origin';
}
