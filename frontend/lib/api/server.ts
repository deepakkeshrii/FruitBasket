import 'server-only';

/**
 * Server-side fetch for public catalogue data during rendering (no user cookies involved).
 * Calls the Express API directly; never exposed to the browser.
 */
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:4000';

export class ServerApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function serverGet<T>(path: string, query?: Record<string, string | number | boolean | undefined>): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== '') qs.set(k, String(v));
  const url = `${BACKEND_URL}/api/v1${path}${qs.size ? `?${qs}` : ''}`;
  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
  } catch {
    throw new ServerApiError(503, 'The FruitBasket API is not reachable. Is the backend running?');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ServerApiError(res.status, body?.error?.message ?? 'Request failed');
  return body as T;
}
