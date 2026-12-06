const UNREACHABLE = 'We couldn’t reach Inkwell. Check your connection and try again.';
const UNEXPECTED = 'Something went wrong on our side. Please try again.';

/** Where each account form sends its fields. */
const AUTH_ENDPOINTS = {
  login: ['POST', '/api/auth/session'],
  register: ['POST', '/api/account'],
  'change-password': ['PUT', '/api/account/password'],
  'forgot-password': ['POST', '/api/account/password-reset'],
  'reset-password': ['POST', '/api/account/password-reset/confirm'],
  'send-verification': ['POST', '/api/account/email-verification'],
  'verify-email': ['POST', '/api/account/email-verification/confirm'],
} as const;

export type AuthAction = keyof typeof AUTH_ENDPOINTS;

/** Sends an account form. Every error it throws has a message that can be shown to the user. */
export async function postAuth<T = unknown>(action: AuthAction, fields: Record<string, string>): Promise<T> {
  const [method, url] = AUTH_ENDPOINTS[action];
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    });
  } catch {
    throw new Error(UNREACHABLE);
  }
  // A crashed server or proxy answers with HTML.
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || UNEXPECTED);
  return data as T;
}
