import { describe, it, expect, vi } from 'vitest';
import { createErrorResponse, withTiming } from './api-response';

describe('api-response helpers', () => {
  it('creates error response with standard body and status code', async () => {
    const res = createErrorResponse('Not authorized', 401, 'req-abc');
    expect(res.status).toBe(401);
    expect(res.headers.get('x-request-id')).toBe('req-abc');

    const json = await res.json();
    expect(json).toEqual({
      error: 'Not authorized',
      requestId: 'req-abc',
    });
  });

  it('includes optional error details if provided', async () => {
    const res = createErrorResponse('Validation error', 400, 'req-xyz', { field: 'title' });
    const json = await res.json();
    expect(json).toEqual({
      error: 'Validation error',
      requestId: 'req-xyz',
      details: { field: 'title' },
    });
  });

  it('measures execution duration using withTiming', async () => {
    const timingCb = vi.fn();
    const result = await withTiming(
      'database-query',
      async () => {
        return 'success';
      },
      timingCb
    );

    expect(result).toBe('success');
    expect(timingCb).toHaveBeenCalledOnce();
    expect(typeof timingCb.mock.calls[0][0]).toBe('number');
  });
});
