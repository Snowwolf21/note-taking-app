import { NextResponse } from 'next/server';

/**
 * Standardized API error response helper.
 * Preserves the { error: string } contract expected by existing frontend clients,
 * while automatically attaching correlation ID and optional error details.
 */
export function createErrorResponse(
  message: string,
  status: number = 500,
  requestId?: string,
  details?: Record<string, unknown>
): NextResponse {
  const body: {
    error: string;
    requestId?: string;
    details?: Record<string, unknown>;
  } = {
    error: message,
    ...(requestId ? { requestId } : {}),
    ...(details ? { details } : {}),
  };

  const headers = new Headers();
  if (requestId) {
    headers.set('x-request-id', requestId);
  }

  return NextResponse.json(body, {
    status,
    headers,
  });
}

/**
 * Utility to measure and log execution duration of critical async operations.
 */
export async function withTiming<T>(
  operationName: string,
  fn: () => Promise<T>,
  onComplete?: (durationMs: number) => void
): Promise<T> {
  const start = performance.now();
  try {
    const result = await fn();
    const durationMs = Math.round(performance.now() - start);
    onComplete?.(durationMs);
    return result;
  } catch (error) {
    const durationMs = Math.round(performance.now() - start);
    onComplete?.(durationMs);
    throw error;
  }
}
