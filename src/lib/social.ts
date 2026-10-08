import {
  decryptAccessToken,
  encryptAccessToken,
  getLinkedInApiVersion,
  LinkedInConfigurationError,
} from '@/lib/linkedin';

export const SOCIAL_PROVIDERS = ['facebook', 'x', 'linkedin', 'threads'] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

export interface SocialProviderConfig {
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  scopes: string[];
}

export function parseSocialProvider(value: string): SocialProvider | null {
  return SOCIAL_PROVIDERS.includes(value as SocialProvider)
    ? value as SocialProvider
    : null;
}

export function getSocialProviderConfig(provider: SocialProvider): SocialProviderConfig {
  const appUrl = process.env.APP_URL;
  if (!appUrl) {
    throw new LinkedInConfigurationError('Set APP_URL before configuring social publishing.');
  }
  let base: URL;
  try {
    base = new URL(appUrl);
  } catch {
    throw new LinkedInConfigurationError('APP_URL must be a valid absolute URL.');
  }
  if (base.pathname !== '/' || base.search || base.hash || base.username || base.password) {
    throw new LinkedInConfigurationError('APP_URL must contain only the canonical origin.');
  }
  if (process.env.NODE_ENV === 'production' && base.protocol !== 'https:') {
    throw new LinkedInConfigurationError('Social authorization requires HTTPS in production.');
  }

  const callback = new URL(`/api/social/${provider}/callback`, base).toString();
  const facebookVersion = process.env.FACEBOOK_GRAPH_VERSION || '';
  const threadsVersion = process.env.THREADS_GRAPH_VERSION || '';
  const configs: Record<SocialProvider, SocialProviderConfig> = {
    facebook: {
      clientId: process.env.FACEBOOK_APP_ID || '',
      clientSecret: process.env.FACEBOOK_APP_SECRET,
      redirectUri: callback,
      authorizationEndpoint: `https://www.facebook.com/${facebookVersion}/dialog/oauth`,
      tokenEndpoint: `https://graph.facebook.com/${facebookVersion}/oauth/access_token`,
      scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
    },
    x: {
      clientId: process.env.X_CLIENT_ID || '',
      clientSecret: process.env.X_CLIENT_SECRET,
      redirectUri: callback,
      authorizationEndpoint: 'https://twitter.com/i/oauth2/authorize',
      tokenEndpoint: 'https://api.x.com/2/oauth2/token',
      scopes: ['tweet.read', 'users.read', 'tweet.write', 'offline.access'],
    },
    linkedin: {
      clientId: process.env.LINKEDIN_CLIENT_ID || '',
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
      redirectUri: process.env.LINKEDIN_REDIRECT_URI || '',
      authorizationEndpoint: 'https://www.linkedin.com/oauth/v2/authorization',
      tokenEndpoint: 'https://www.linkedin.com/oauth/v2/accessToken',
      scopes: ['openid', 'profile', 'w_member_social'],
    },
    threads: {
      clientId: process.env.THREADS_APP_ID || '',
      clientSecret: process.env.THREADS_APP_SECRET,
      redirectUri: callback,
      authorizationEndpoint: `https://threads.net/oauth/authorize`,
      tokenEndpoint: 'https://graph.threads.net/oauth/access_token',
      scopes: ['threads_basic', 'threads_content_publish'],
    },
  };

  const config = configs[provider];
  if (
    !config.clientId ||
    (provider !== 'x' && !config.clientSecret) ||
    !config.redirectUri
  ) {
    throw new LinkedInConfigurationError(`${provider} publishing credentials are not configured.`);
  }
  if (provider === 'linkedin') {
    if (new URL(config.redirectUri).origin !== base.origin) {
      throw new LinkedInConfigurationError('LINKEDIN_REDIRECT_URI must use APP_URL origin.');
    }
    getLinkedInApiVersion();
  }
  if (provider === 'facebook' && !/^\d+\.\d+$/.test(process.env.FACEBOOK_GRAPH_VERSION || '')) {
    throw new LinkedInConfigurationError('Set FACEBOOK_GRAPH_VERSION to a supported Graph API version.');
  }
  if (provider === 'threads' && !/^\d+\.\d+$/.test(process.env.THREADS_GRAPH_VERSION || '')) {
    throw new LinkedInConfigurationError('Set THREADS_GRAPH_VERSION to a supported Threads API version.');
  }
  return config;
}

export function getConfiguredSocialProviders(): Partial<Record<SocialProvider, boolean>> {
  return Object.fromEntries(SOCIAL_PROVIDERS.map((provider) => {
    try {
      getSocialProviderConfig(provider);
      return [provider, true];
    } catch {
      return [provider, false];
    }
  }));
}

export { decryptAccessToken, encryptAccessToken, LinkedInConfigurationError };

export function isSameOriginSocialRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  const appUrl = process.env.APP_URL;
  if (!origin || !appUrl) return false;
  try {
    return new URL(origin).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}

export async function readProviderJson<T>(response: Response, label: string): Promise<T> {
  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error(`${label} returned invalid JSON.`, { cause: error });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${label} returned an invalid response.`);
  }
  return data as T;
}

export function getGraphVersion(provider: 'facebook' | 'threads'): string {
  return provider === 'facebook'
    ? process.env.FACEBOOK_GRAPH_VERSION!
    : process.env.THREADS_GRAPH_VERSION!;
}
