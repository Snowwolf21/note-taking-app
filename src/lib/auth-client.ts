const UNREACHABLE = 'We couldn’t reach Inkwell. Check your connection and try again.';
const UNEXPECTED = 'Something went wrong on our side. Please try again.';

/** Posts an auth action. Every error it throws has a message that can be shown to the user. */
export async function postAuth<T = unknown>(action: string, fields: Record<string, string>): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...fields }),
    });
  } catch {
    throw new Error(UNREACHABLE);
  }
  // A crashed server or proxy answers with HTML.
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || UNEXPECTED);
  return data as T;
}
