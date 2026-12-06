/**
 * Checks a deployed copy of the app from the outside, as a visitor's browser would meet it.
 * Each failure is one line naming what is wrong.
 */
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface SmokeOptions {
  /** Sent as x-vercel-protection-bypass, to get past Vercel's login on protected deployments. */
  bypassSecret?: string;
  fetch?: Fetch;
}

const MAX_REDIRECTS = 5;
/** Subresources fetched over plain http, which browsers block or warn about on an https page. */
const MIXED_CONTENT = /<(?:script|img|iframe|audio|video|source|embed)\b[^>]*\s(?:src|srcset)=["']http:\/\/|<link\b[^>]*\shref=["']http:\/\/|<form\b[^>]*\saction=["']http:\/\//gi;

export async function smokeCheck(address: string, options: SmokeOptions = {}): Promise<string[]> {
  const fetchImpl = options.fetch ?? ((url, init) => fetch(url, init));
  const headers: Record<string, string> = options.bypassSecret ? { 'x-vercel-protection-bypass': options.bypassSecret } : {};
  const problems: string[] = [];
  const origin = new URL(address).host;

  /** Follows redirects one at a time, so a loop is reported instead of hanging. */
  const visit = async (start: string) => {
    let url = start;
    const seen: string[] = [];
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (seen.includes(url)) return { error: `redirect loop: ${[...seen, url].join(' → ')}` };
      seen.push(url);
      let response: Response;
      try {
        response = await fetchImpl(url, { redirect: 'manual', headers });
      } catch (error) {
        const cause = (error as { cause?: { code?: string; message?: string } }).cause;
        return { error: `${url} could not be reached: ${cause?.code ?? cause?.message ?? (error as Error).message}` };
      }
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url).toString();
        continue;
      }
      return { response, url, hops: seen.length - 1 };
    }
    return { error: `more than ${MAX_REDIRECTS} redirects from ${start}` };
  };

  const insecure = await visit(`http://${origin}/`);
  if ('error' in insecure) problems.push(insecure.error!);
  else if (!insecure.url!.startsWith('https://')) problems.push(`http://${origin}/ is served without redirecting to https.`);

  const home = await visit(`https://${origin}/`);
  if ('error' in home) {
    problems.push(home.error!);
    return problems;
  }
  const { response } = home;
  if (response!.status !== 200) {
    const vercelError = response!.headers.get('x-vercel-error');
    problems.push(`The home page answers ${response!.status}${vercelError ? ` (${vercelError})` : ''}${home.url !== `https://${origin}/` ? ` at ${home.url}` : ''}.`);
  } else {
    if (!response!.headers.get('strict-transport-security')) problems.push('The home page sends no Strict-Transport-Security header.');
    const html = await response!.text();
    const mixed = [...html.matchAll(MIXED_CONTENT)].map((match) => match[0]);
    if (mixed.length) problems.push(`The home page loads ${mixed.length} resource(s) over plain http, such as ${mixed[0]}…`);
  }

  const health = await visit(`https://${origin}/api/health`);
  if ('error' in health) problems.push(health.error!);
  else if (health.response!.status !== 200) problems.push(`/api/health answers ${health.response!.status}: the app is not running or cannot reach its database.`);
  else {
    const body = await health.response!.json().catch(() => null) as { status?: string } | null;
    if (body?.status !== 'ok') problems.push(`/api/health reports ${JSON.stringify(body?.status ?? body)}.`);
  }
  return problems;
}
