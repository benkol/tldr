import { AiError } from './errors';

const TIMEOUT_MS = 30_000;
/** "High demand" errors are common and usually pass within seconds. */
const RETRY_AFTER_MS = [1000, 3000];

/** A JSON request to an AI service: POST with a body, GET without. The key goes in `headers`, as addresses end up in logs. */
export async function request<T>(url: string, headers: Record<string, string>, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    let data: unknown;
    try {
      res = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      data = await res.json().catch(() => null);
    } catch (e) {
      throw new AiError((e as Error).name === 'TimeoutError' ? 'busy' : 'offline');
    }
    if (res.ok) return data as T;
    const details = JSON.stringify(data);
    // OpenRouter reports a busy free model as a usage limit, though it isn't the user's.
    const busy = res.status >= 500 || (res.status === 429 && /limited upstream/i.test(details));
    if (busy && attempt < RETRY_AFTER_MS.length) {
      await new Promise((r) => setTimeout(r, RETRY_AFTER_MS[attempt]));
      continue;
    }
    throw busy ? new AiError('busy') : errorFor(res.status, details);
  }
}

function errorFor(status: number, details: string): Error {
  // Claude reports an empty balance as an invalid request; Grok and OpenRouter can report it as a forbidden one.
  if (status === 429 || status === 402 || /credit balance|any credits|available credits|limit exceeded/i.test(details)) return new AiError('limit');
  // Gemini and Grok report a wrong key as an invalid request.
  if (status === 401 || status === 403 || /API_KEY_INVALID|incorrect api key/i.test(details)) return new AiError('bad_key');
  // OpenRouter, when the account's privacy settings rule out the model's host.
  if (status === 404 && /data policy/i.test(details)) return new AiError('data_policy');
  return new Error(`ai_${status}`);
}
