import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Logger, sanitizeLogData } from './logger';

describe('Logger', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('sanitizeLogData', () => {
    it('redacts sensitive fields like passwords, tokens, and pins', () => {
      const sensitive = {
        userId: 'user_123',
        password: 'supersecretpassword',
        token: 'jwt.token.here',
        pin: '123456',
        nested: {
          auth_token: 'secret_nested',
          publicInfo: 'ok',
        },
      };

      const sanitized = sanitizeLogData(sensitive);
      expect(sanitized).toEqual({
        userId: 'user_123',
        password: '[REDACTED]',
        token: '[REDACTED]',
        pin: '[REDACTED]',
        nested: {
          auth_token: '[REDACTED]',
          publicInfo: 'ok',
        },
      });
    });

    it('handles arrays and primitives safely', () => {
      expect(sanitizeLogData('simple string')).toBe('simple string');
      expect(sanitizeLogData(null)).toBe(null);
      expect(sanitizeLogData([1, { token: 'secret' }])).toEqual([1, { token: '[REDACTED]' }]);
    });
  });

  describe('Structured Logging Output', () => {
    it('emits structured JSON in production mode', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      process.env.LOG_LEVEL = 'info';

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = new Logger({ module: 'test-runner' });

      logger.info('System initialized', { requestId: 'req_abc' });

      expect(consoleSpy).toHaveBeenCalledOnce();
      const output = JSON.parse(consoleSpy.mock.calls[0][0]);

      expect(output.level).toBe('info');
      expect(output.message).toBe('System initialized');
      expect(output.context.module).toBe('test-runner');
      expect(output.context.requestId).toBe('req_abc');
      expect(output.timestamp).toBeDefined();
    });

    it('emits errors with stack trace in production', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = new Logger();

      const testError = new Error('Database connection failed');
      logger.error('Failed query', testError, { database: 'sqlite' });

      expect(consoleErrorSpy).toHaveBeenCalledOnce();
      const output = JSON.parse(consoleErrorSpy.mock.calls[0][0]);

      expect(output.level).toBe('error');
      expect(output.message).toBe('Failed query');
      expect(output.error.message).toBe('Database connection failed');
      expect(output.error.name).toBe('Error');
      expect(output.context.database).toBe('sqlite');
    });

    it('filters out logs below the configured LOG_LEVEL threshold', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      process.env.LOG_LEVEL = 'warn';

      const consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const logger = new Logger();
      logger.info('Should be ignored');
      logger.warn('Should be logged');

      expect(consoleLogSpy).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledOnce();
    });

    it('inherits base context through child loggers', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const parent = new Logger({ service: 'inkwell' });
      const child = parent.child({ requestId: 'req_123', userId: 'user_456' });

      child.info('Request processed');

      expect(consoleSpy).toHaveBeenCalledOnce();
      const output = JSON.parse(consoleSpy.mock.calls[0][0]);

      expect(output.context).toEqual({
        service: 'inkwell',
        requestId: 'req_123',
        userId: 'user_456',
      });
    });
  });
});
