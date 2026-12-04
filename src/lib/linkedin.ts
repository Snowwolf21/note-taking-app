import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { NextResponse } from 'next/server';

/**
 * LinkedIn is the one provider with its own callback URL: it is the redirect URL registered in the LinkedIn app,
 * so it cannot move to /api/social/linkedin/callback without changing that registration.
 */
export const LINKEDIN_CALLBACK_PATH = '/api/integrations/linkedin/callback';
export const LINKEDIN_STATE_COOKIE = 'linkedin_oauth_state';

export class LinkedInConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkedInConfigurationError';
  }
}

interface LinkedInConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  appUrl: URL;
}

export function getLinkedInConfig(): LinkedInConfig {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
  const redirectUri = process.env.LINKEDIN_REDIRECT_URI;
  const appUrlValue = process.env.APP_URL;

  if (!clientId || !clientSecret || !redirectUri || !appUrlValue) {
    throw new LinkedInConfigurationError(
      'LinkedIn OAuth is not configured. Set LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, LINKEDIN_REDIRECT_URI, and APP_URL.'
    );
  }

  let appUrl: URL;
  let callbackUrl: URL;
  try {
    appUrl = new URL(appUrlValue);
    callbackUrl = new URL(redirectUri);
  } catch {
    throw new LinkedInConfigurationError('APP_URL or LINKEDIN_REDIRECT_URI is not a valid URL.');
  }

  if (
    appUrl.username ||
    appUrl.password ||
    appUrl.pathname !== '/' ||
    appUrl.search ||
    appUrl.hash ||
    callbackUrl.username ||
    callbackUrl.password ||
    callbackUrl.origin !== appUrl.origin ||
    callbackUrl.pathname !== LINKEDIN_CALLBACK_PATH ||
    callbackUrl.search ||
    callbackUrl.hash
  ) {
    throw new LinkedInConfigurationError(
      'APP_URL and LINKEDIN_REDIRECT_URI must use the exact LinkedIn callback URL configured for this app.'
    );
  }

  if (
    process.env.NODE_ENV === 'production' &&
    (appUrl.protocol !== 'https:' || callbackUrl.protocol !== 'https:')
  ) {
    throw new LinkedInConfigurationError('LinkedIn OAuth requires HTTPS in production.');
  }

  return { clientId, clientSecret, redirectUri, appUrl };
}

export function getLinkedInApiVersion(): string {
  const version = process.env.LINKEDIN_VERSION;
  if (!version || !/^\d{6}$/.test(version)) {
    throw new LinkedInConfigurationError(
      'Set LINKEDIN_VERSION to an active six-digit LinkedIn REST API version.'
    );
  }
  return version;
}

export function assertTokenEncryptionConfigured(): void {
  getTokenEncryptionKey();
}

function getTokenEncryptionKey(): Buffer {
  const value = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY;
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new LinkedInConfigurationError(
      'Set SOCIAL_TOKEN_ENCRYPTION_KEY to a 32-byte hexadecimal key before connecting LinkedIn.'
    );
  }
  return Buffer.from(value, 'hex');
}

export function encryptAccessToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getTokenEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptAccessToken(encrypted: string): string {
  const [version, ivValue, tagValue, ciphertextValue, ...extra] = encrypted.split(':');
  if (version !== 'v1' || !ivValue || !tagValue || !ciphertextValue || extra.length) {
    throw new Error('Stored LinkedIn token has an unsupported encrypted format.');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    getTokenEncryptionKey(),
    Buffer.from(ivValue, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

/** Sends the user to LinkedIn to connect their profile, remembering who asked in a short-lived cookie. */
export function startLinkedInAuthorization(userId: string): NextResponse {
  const config = getLinkedInConfig();
  assertTokenEncryptionConfigured();
  const state = randomBytes(32).toString('base64url');
  const authorizeUrl = new URL('https://www.linkedin.com/oauth/v2/authorization');
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('client_id', config.clientId);
  authorizeUrl.searchParams.set('redirect_uri', config.redirectUri);
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('scope', 'openid profile w_member_social');

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(LINKEDIN_STATE_COOKIE, `${state}:${userId}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: LINKEDIN_CALLBACK_PATH,
    maxAge: 10 * 60,
  });
  return response;
}
