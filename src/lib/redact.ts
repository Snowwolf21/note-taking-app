/**
 * Removes secrets and personal data from anything about to leave the app as a log line or an error report.
 * The logger runs every entry through it, and Sentry runs every event and breadcrumb through it on the server
 * and in the browser (instrumentation-client.ts), so a value that slips into a message, an error or a context
 * object is caught wherever it went.
 *
 * Two independent checks, so either one is enough:
 *  - by name: any field whose name contains a word below has its value replaced, whatever the value looks like;
 *  - by shape: any text, under any name, has tokens, credentials in URLs, card numbers and email addresses
 *    replaced. This is what catches a secret inside an error message or a stack trace.
 *
 * Runs in Node, the Edge runtime and the browser: no Node-only modules.
 */

export const REDACTED = '[REDACTED]';

/** A field name containing any of these, compared without case, `_` or `-`, holds a secret. */
const SENSITIVE_NAME_PARTS = [
  'password', 'passwd', 'passphrase', 'secret', 'token', 'authorization', 'cookie', 'apikey', 'privatekey',
  'credential', 'signature', 'verifier', 'dsn', 'otp', 'cvv', 'cvc', 'cardnumber', 'creditcard', 'iban', 'ssn',
];
/** Too short to look for inside other names (`statusCode`, `spinner`), so only matched whole. */
const SENSITIVE_NAMES = new Set(['code', 'pin', 'auth', 'key', 'state', 'pan']);

export function isSensitiveName(name: string): boolean {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return SENSITIVE_NAMES.has(normalized) || SENSITIVE_NAME_PARTS.some((part) => normalized.includes(part));
}

/** Luhn check, so order numbers and timestamps of card length are left alone. */
function isCardNumber(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

const TEXT_RULES: [RegExp, string | ((match: string, ...groups: string[]) => string)][] = [
  // JSON Web Tokens: the app's own session cookies, and most providers' access tokens.
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]'],
  // Authorization header values, wherever they were copied. A credential has a digit somewhere, which keeps
  // prose such as "basic authentication" readable.
  [/\b(Bearer|Basic)\s+(?=[A-Za-z0-9._~+/=-]*\d)[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${REDACTED}`],
  // Credentials inside a URL: rediss://default:password@host, libsql://user:token@host.
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, `$1${REDACTED}@`],
  // Secrets in query strings and form bodies: ?access_token=…, &code=…, &client_secret=…, &state=….
  [
    /((?:^|[?&#;\s"'])(?:[a-z0-9_.-]*(?:token|secret|password|signature|verifier|apikey|api_key)[a-z0-9_.-]*|code|state|key|pin|auth)=)[^&\s#"';]+/gi,
    `$1${REDACTED}`,
  ],
  // Provider keys with a known prefix: Resend, Stripe, GitHub, Slack, AWS, Google.
  [/\b(?:re|sk|rk|pk)_(?:live_|test_)?[A-Za-z0-9]{16,}\b/g, REDACTED],
  [/\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}\b/g, REDACTED],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g, REDACTED],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, REDACTED],
  [/\bAIza[A-Za-z0-9_-]{35}\b/g, REDACTED],
  // Card numbers: 13 to 19 digits, optionally grouped by spaces or dashes, that pass the Luhn check.
  [
    /\b\d(?:[ -]?\d){12,18}\b/g,
    (match) => (isCardNumber(match.replace(/[ -]/g, '')) ? '[REDACTED_CARD]' : match),
  ],
  // Email addresses: the domain stays, for telling providers apart; the person does not.
  [/\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g, '[EMAIL]@$1'],
];

export function redactText(text: string): string {
  let result = text;
  for (const [pattern, replacement] of TEXT_RULES) {
    result = result.replace(pattern, replacement as string);
  }
  return result;
}

const MAX_DEPTH = 8;

/**
 * A copy of `value` that is safe to log or send: sensitive fields replaced, every string scrubbed, Errors turned
 * into plain {name, message, stack}, cycles and very deep nesting cut short. The original is never changed.
 */
export function redact<T>(value: T): T {
  return redactValue(value, new WeakSet(), 0) as T;
}

function redactValue(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (typeof value === 'string') return redactText(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_DEPTH) return '[Truncated]';
  seen.add(value);

  if (value instanceof Error) {
    const { name, message, stack } = value;
    return {
      name,
      message: redactText(message),
      ...(stack ? { stack: redactText(stack) } : {}),
      ...(value.cause !== undefined ? { cause: redactValue(value.cause, seen, depth + 1) } : {}),
    };
  }
  if (Array.isArray(value)) return value.map((item) => redactValue(item, seen, depth + 1));

  const cleaned: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    cleaned[key] = isSensitiveName(key) && item !== null && item !== undefined && item !== ''
      ? REDACTED
      : redactValue(item, seen, depth + 1);
  }
  return cleaned;
}
