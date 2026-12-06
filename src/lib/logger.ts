import { redact, redactText } from './redact';
import { currentRequestContext } from './request-context';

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

/**
 * Kept for existing callers: the same scrubbing every log line and error report gets (see redact.ts).
 */
export function sanitizeLogData<T>(data: T): T {
  return redact(data);
}

/**
 * Where errors go besides the log: instrumentation.ts points this at Sentry when it is configured. It gets the
 * original error, whose stack Sentry needs to group it, and the scrubbed context; Sentry's beforeSend
 * (sentry-scrub.ts) scrubs the whole event before it leaves the server.
 */
export type ErrorReporter = (error: unknown, details: { message: string; context: LogContext }) => void;
let errorReporter: ErrorReporter | undefined;
export function setErrorReporter(reporter: ErrorReporter | undefined): void {
  errorReporter = reporter;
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

  /** The error as {name, message, stack}, scrubbed: a secret in a message or stack never reaches the log. */
  private formatError(error: unknown): StructuredLogEntry['error'] {
    if (error === undefined || error === null) return undefined;
    if (error instanceof Error) {
      const { name, message, stack } = redact(error) as unknown as { name: string; message: string; stack?: string };
      return { name, message, ...(stack ? { stack } : {}) };
    }
    if (typeof error === 'object') {
      const cleaned = redact(error) as { message?: unknown };
      return { name: 'Error', message: typeof cleaned.message === 'string' ? cleaned.message : JSON.stringify(cleaned) };
    }
    return { name: 'Error', message: redactText(String(error)) };
  }

  private write(level: LogLevel, message: string, context?: LogContext, error?: unknown) {
    if (!this.shouldLog(level)) return;

    // The request's own context first, so a value given here explicitly wins.
    const mergedContext: LogContext = {
      ...withoutUndefined(currentRequestContext()),
      ...this.baseContext,
      ...(context || {}),
    };

    const sanitizedContext = redact(withoutUndefined(mergedContext));
    message = redactText(message);
    const formattedError = this.formatError(error);
    if (level === 'error' && errorReporter) {
      try {
        errorReporter(error ?? new Error(message), { message, context: sanitizedContext });
      } catch {
        // Reporting must never break the request it is reporting on.
      }
    }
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

function withoutUndefined<T extends object>(value: T | undefined): Partial<T> {
  return Object.fromEntries(Object.entries(value ?? {}).filter(([, item]) => item !== undefined)) as Partial<T>;
}

export const logger = new Logger();
