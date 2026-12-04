import { NextResponse } from 'next/server';
import { AuthUnavailableError } from '@/lib/auth-errors';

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
 * The response for an unexpected error. A session that could not be checked is a temporary outage (503),
 * so the client can retry instead of treating the user as signed out.
 */
export function unexpectedErrorResponse(error: unknown, message: string, requestId?: string): NextResponse {
  if (error instanceof AuthUnavailableError) {
    const response = createErrorResponse('Could not check your session. Please try again.', 503, requestId);
    response.headers.set('Retry-After', '5');
    return response;
  }
  return createErrorResponse(message, 500, requestId);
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
