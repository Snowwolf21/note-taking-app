/**
 * Production-ready zero-dependency structured logger for Inkwell.
 *
 * In production: Emits machine-readable single-line JSON log events.
 * In development / testing: Emits clean, readable formatted console logs.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const SENSITIVE_KEY_REGEX = /^(password|token|secret|authorization|cookie|pin|code|credit_card|auth_token)$/i;

/**
 * Recursively redacts sensitive keys from log context.
 */
export function sanitizeLogData<T>(data: T): T {
  if (data === null || data === undefined) return data;

  if (typeof data !== 'object') return data;

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeLogData(item)) as unknown as T;
  }

  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (SENSITIVE_KEY_REGEX.test(key)) {
      cleaned[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      cleaned[key] = sanitizeLogData(value);
    } else {
      cleaned[key] = value;
    }
  }

  return cleaned as T;
}

export interface LogContext {
  requestId?: string;
  userId?: string;
  module?: string;
  path?: string;
  durationMs?: number;
  [key: string]: unknown;
}

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: LogContext;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

export class Logger {
  private baseContext: LogContext;

  constructor(baseContext: LogContext = {}) {
    this.baseContext = baseContext;
  }

  private getCurrentLevel(): LogLevel {
    const envLevel = (process.env.LOG_LEVEL || '').toLowerCase() as LogLevel;
    if (envLevel in LOG_LEVEL_PRIORITY) {
      return envLevel;
    }
    return process.env.NODE_ENV === 'production' ? 'info' : 'debug';
  }

  private shouldLog(level: LogLevel): boolean {
    const currentPriority = LOG_LEVEL_PRIORITY[this.getCurrentLevel()];
    const targetPriority = LOG_LEVEL_PRIORITY[level];
    return targetPriority >= currentPriority;
  }

  private formatError(error: unknown) {
    if (error instanceof Error) {
      return {
        name: error.name,
        message: error.message,
        stack: error.stack,
      };
    }
    if (error && typeof error === 'object') {
      return {
        name: 'Error',
        message: String((error as { message?: unknown }).message || JSON.stringify(error)),
      };
    }
    if (typeof error === 'string') {
      return {
        name: 'Error',
        message: error,
      };
    }
    return undefined;
  }

  private write(level: LogLevel, message: string, context?: LogContext, error?: unknown) {
    if (!this.shouldLog(level)) return;

    const mergedContext = {
      ...this.baseContext,
      ...(context || {}),
    };

    const sanitizedContext = sanitizeLogData(mergedContext);
    const formattedError = error ? this.formatError(error) : undefined;
    const isProduction = process.env.NODE_ENV === 'production';

    if (isProduction) {
      const entry: StructuredLogEntry = {
        timestamp: new Date().toISOString(),
        level,
        message,
        ...(Object.keys(sanitizedContext).length > 0 ? { context: sanitizedContext } : {}),
        ...(formattedError ? { error: formattedError } : {}),
      };

      const jsonStr = JSON.stringify(entry);
      if (level === 'error') {
        console.error(jsonStr);
      } else if (level === 'warn') {
        console.warn(jsonStr);
      } else {
        console.log(jsonStr);
      }
    } else {
      const prefix = `[${level.toUpperCase()}]`;
      const contextStr = Object.keys(sanitizedContext).length > 0 ? ` ${JSON.stringify(sanitizedContext)}` : '';
      const formattedMsg = `${prefix} ${message}${contextStr}`;

      if (level === 'error') {
        console.error(formattedMsg, formattedError || '');
      } else if (level === 'warn') {
        console.warn(formattedMsg);
      } else if (level === 'info') {
        console.info(formattedMsg);
      } else {
        console.debug(formattedMsg);
      }
    }
  }

  debug(message: string, context?: LogContext) {
    this.write('debug', message, context);
  }

  info(message: string, context?: LogContext) {
    this.write('info', message, context);
  }

  warn(message: string, context?: LogContext) {
    this.write('warn', message, context);
  }

  error(message: string, error?: unknown, context?: LogContext) {
    this.write('error', message, context, error);
  }

  child(additionalContext: LogContext): Logger {
    return new Logger({
      ...this.baseContext,
      ...additionalContext,
    });
  }
}

export const logger = new Logger();
