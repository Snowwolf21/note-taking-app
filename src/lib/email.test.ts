import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sendPasswordResetEmail } from './email';

describe('Email Service', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('logs code to console and succeeds in non-production environments', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    const result = await sendPasswordResetEmail('user@example.com', '123456');

    expect(result.success).toBe(true);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('123456')
    );
  });

  it('warns and returns failure in production when RESEND_API_KEY is missing', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.RESEND_API_KEY;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await sendPasswordResetEmail('user@example.com', '123456');

    expect(result.success).toBe(false);
    expect(result.error).toContain('not configured');
    expect(warnSpy).toHaveBeenCalled();
  });

  it('dispatches email via Resend API in production when configured', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.RESEND_API_KEY = 're_test_key_123';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'email_id_123' }), { status: 200 })
    );

    const result = await sendPasswordResetEmail('user@example.com', '123456');

    expect(result.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer re_test_key_123',
        }),
      })
    );
  });
});
