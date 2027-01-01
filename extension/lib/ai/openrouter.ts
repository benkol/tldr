/** OpenRouter gives access to many models with one account, and signs users in without copying a key. */
import { browser } from '#imports';
import { AiError } from './errors';
import { request } from './http';
import { ANSWER_SCHEMA, type Prompt } from './prompt';

const SITE = 'https://openrouter.ai';
const API = `${SITE}/api/v1`;
/** For accounts that never bought credit: the second is for when the first is busy, which is often.
 * Not OpenRouter's own pick (openrouter/free): some of those models write broken Hebrew. */
const FREE_MODELS = ['z-ai/glm-5.3:free', 'prime-intellect/intellect-4:free'];
/** For accounts with credit: about a tenth of a cent per answer. */
const PAID_MODELS = ['google/gemini-3.5-flash-lite'];
/** Suggested on OpenRouter's page as the most this key may ever spend, in dollars. */
const SPEND_LIMIT = '1';
const auth = (key: string) => ({ Authorization: `Bearer ${key}` });

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Opens OpenRouter's sign-in window; resolves to a key made for this extension. */
export async function signInToOpenRouter(): Promise<string> {
  const verifier = random();
  const state = random();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const q = new URLSearchParams({
    callback_url: browser.identity.getRedirectURL(),
    code_challenge: base64url(new Uint8Array(hash)),
    code_challenge_method: 'S256',
    state,
    key_label: 'TL;DR',
    limit: SPEND_LIMIT,
  });
  // Rejects when the user closes the window.
  const result = await browser.identity.launchWebAuthFlow({ url: `${SITE}/auth?${q}`, interactive: true }).catch(() => undefined);
  const back = result ? new URL(result).searchParams : null;
  const code = back?.get('code');
  if (!code || back?.get('state') !== state) throw new AiError('not_signed_in');
  const res = await request<{ key?: string }>(`${API}/auth/keys`, {}, { code, code_verifier: verifier, code_challenge_method: 'S256' });
  if (!res?.key) throw new AiError('not_signed_in');
  return res.key;
}

interface KeyInfo {
  data?: { is_free_tier?: boolean };
}
const keyInfo = (key: string) => request<KeyInfo>(`${API}/key`, auth(key));

export async function checkOpenRouter(key: string): Promise<void> {
  await keyInfo(key);
}

interface ChatResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
}

export async function askOpenRouter(key: string, prompt: Prompt): Promise<string> {
  const paid = (await keyInfo(key))?.data?.is_free_tier === false;
  const res = await request<ChatResponse>(`${API}/chat/completions`, auth(key), {
    models: paid ? PAID_MODELS : FREE_MODELS,
    messages: [
      { role: 'system', content: paid ? prompt.system : prompt.system + AS_LINES },
      { role: 'user', content: prompt.user },
    ],
    ...(paid
      ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: ANSWER_SCHEMA } } }
      : { reasoning: { effort: 'low' } }),
  });
  const text = res?.choices?.[0]?.message?.content ?? '';
  return paid ? text : linesToJson(text);
}

/** In JSON, the free model ends its answer at the quote mark of Hebrew abbreviations (ק"מ). */
const AS_LINES = `

Do not write JSON. Reply with exactly three lines of plain text:
fact: ...
verdict: ...
short: ...`;

function linesToJson(text: string): string {
  const lines = [...text.matchAll(/^[\s*]*(fact|verdict|short)[\s*]*:[\s*]*(.*)$/gim)];
  return JSON.stringify(Object.fromEntries(lines.map(([, name, value]) => [name!.toLowerCase(), value!.trim()])));
}
