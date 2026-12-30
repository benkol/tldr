import { AiError, type AiProviderId } from './types';

const TIMEOUT_MS = 25_000;

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      credentials: 'omit',
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        (data as { error?: { message?: string } | string }).error &&
        typeof (data as { error?: { message?: string } }).error === 'object'
          ? (data as { error: { message?: string } }).error.message
          : typeof (data as { error?: string }).error === 'string'
            ? (data as { error: string }).error
            : `http_${res.status}`;
      if (res.status === 401 || res.status === 403) throw new AiError('bad_key', msg);
      if (res.status === 429) throw new AiError('provider_rate_limited', msg);
      throw new AiError('provider_error', msg);
    }
    return data;
  } catch (e) {
    if (e instanceof AiError) throw e;
    if ((e as { name?: string }).name === 'AbortError') throw new AiError('provider_timeout');
    throw new AiError('provider_error', String((e as Error).message ?? e));
  } finally {
    clearTimeout(timer);
  }
}

function textFromOpenAi(data: unknown): string {
  const content = (data as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content;
  if (!content) throw new AiError('empty_output');
  return content;
}

export async function completeRemote(
  provider: Exclude<AiProviderId, 'chrome'>,
  key: string,
  system: string,
  user: string,
): Promise<string> {
  if (!key) throw new AiError('missing_key');

  if (provider === 'openai' || provider === 'groq') {
    const url =
      provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://api.groq.com/openai/v1/chat/completions';
    const model = provider === 'openai' ? 'gpt-4o-mini' : 'llama-3.1-8b-instant';
    const data = await postJson(
      url,
      { Authorization: `Bearer ${key}` },
      {
        model,
        temperature: 0.2,
        max_tokens: 120,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      },
    );
    return textFromOpenAi(data);
  }

  if (provider === 'anthropic') {
    const data = await postJson(
      'https://api.anthropic.com/v1/messages',
      {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        // Required for browser / extension calls straight to Anthropic.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      {
        model: 'claude-3-5-haiku-latest',
        max_tokens: 120,
        temperature: 0.2,
        system,
        messages: [{ role: 'user', content: user }],
      },
    );
    const text = (data as { content?: Array<{ type?: string; text?: string }> }).content?.find((c) => c.type === 'text')?.text;
    if (!text) throw new AiError('empty_output');
    return text;
  }

  // Gemini: key in a header, never in the query string (query strings leak more easily).
  const data = await postJson(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
    { 'x-goog-api-key': key },
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 120 },
    },
  );
  const text = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates?.[0]?.content
    ?.parts?.[0]?.text;
  if (!text) throw new AiError('empty_output');
  return text;
}
