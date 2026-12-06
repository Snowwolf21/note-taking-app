export const SESSION_IDLE_TIMEOUT_MINUTES = 15;
export const SESSION_IDLE_TIMEOUT_MS = SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;

export const SESSION_ABSOLUTE_TIMEOUT_DAYS = 7;
export const SESSION_ABSOLUTE_TIMEOUT_MS = SESSION_ABSOLUTE_TIMEOUT_DAYS * 24 * 60 * 60 * 1000;

export const ACCESS_TOKEN_MAX_AGE_SECONDS = 15 * 60; // 15 minutes short-lived access token
export const REFRESH_TOKEN_MAX_AGE_SECONDS = SESSION_ABSOLUTE_TIMEOUT_DAYS * 24 * 60 * 60; // 7 days refresh token

export const TOKEN_COOKIE_NAME = 'auth_token';
export const REFRESH_COOKIE_NAME = 'refresh_token';
export const GUEST_COOKIE_NAME = 'guest_token';
/** Set once and never renewed: a guest's notes are unreachable this long after their first visit. */
export const GUEST_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
