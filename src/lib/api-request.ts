import type { NextResponse } from 'next/server';
import { createErrorResponse } from '@/lib/api-response';

export type JsonBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: NextResponse };

/** Reads a JSON object body. Anything else is the client's mistake, so it gets a 400 rather than a 500. */
export async function readJsonObject(req: Request, requestId?: string): Promise<JsonBodyResult> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, response: createErrorResponse('Request body must be valid JSON.', 400, requestId) };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, response: createErrorResponse('Request body must be a JSON object.', 400, requestId) };
  }
  return { ok: true, body: body as Record<string, unknown> };
}
