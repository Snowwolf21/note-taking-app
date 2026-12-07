/** Which sign-in providers exist, and their settings. Missing settings turn a provider off, never crash. */

export const AUTH_OAUTH_PROVIDERS = ['google', 'linkedin'] as const;
export type AuthOAuthProvider = (typeof AUTH_OAUTH_PROVIDERS)[number];

export function isAuthOAuthProvider(value: string): value is AuthOAuthProvider {
  return AUTH_OAUTH_PROVIDERS.some((provider) => provider === value);
}

export interface OAuthProviderConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userInfoEndpoint: string;
  scopes: string[];
}

export class OAuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OAuthConfigurationError';
  }
}

export function getAppUrl(): URL {
  const value = process.env.APP_URL;
  if (!value) throw new OAuthConfigurationError('Set APP_URL to enable social sign-in.');
  let appUrl: URL;
  try {
    appUrl = new URL(value);
  } catch {
    throw new OAuthConfigurationError('APP_URL must be a valid absolute URL.');
  }
  const notAnOrigin = appUrl.pathname !== '/' || appUrl.search || appUrl.hash || appUrl.username || appUrl.password;
  if (notAnOrigin || (process.env.NODE_ENV === 'production' && appUrl.protocol !== 'https:')) {
    throw new OAuthConfigurationError('APP_URL must be a canonical HTTPS origin in production.');
  }
  return appUrl;
}

const PROVIDERS = {
  google: {
    env: 'GOOGLE',
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    userInfoEndpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
    scopes: ['openid', 'email', 'profile'],
  },
  linkedin: {
    env: 'LINKEDIN',
    authorizationEndpoint: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenEndpoint: 'https://www.linkedin.com/oauth/v2/accessToken',
    userInfoEndpoint: 'https://api.linkedin.com/v2/userinfo',
    scopes: ['openid', 'profile', 'email'],
  },
} as const;

export function getAuthOAuthConfig(provider: AuthOAuthProvider): OAuthProviderConfig {
  const appUrl = getAppUrl();
  const { env, scopes, ...endpoints } = PROVIDERS[provider];
  const config = {
    clientId: process.env[`${env}_CLIENT_ID`] || '',
    clientSecret: process.env[`${env}_CLIENT_SECRET`] || '',
    redirectUri: new URL(`/api/auth/oauth/${provider}/callback`, appUrl).toString(),
    ...endpoints,
    scopes: [...scopes],
  };
  if (!config.clientId || !config.clientSecret) throw new OAuthConfigurationError(`${provider} sign-in is not configured.`);
  return config;
}

export function getConfiguredAuthOAuthProviders(): AuthOAuthProvider[] {
  return AUTH_OAUTH_PROVIDERS.filter((provider) => {
    try {
      getAuthOAuthConfig(provider);
      return true;
    } catch (error) {
      if (error instanceof OAuthConfigurationError) return false;
      throw error;
    }
  });
}
