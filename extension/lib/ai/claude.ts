import { request } from './http';
import { ANSWER_SCHEMA, type Prompt } from './prompt';

const API = 'https://api.anthropic.com/v1';
const MODEL = 'claude-haiku-5-5';
const auth = (key: string) => ({
  'x-api-key': key,
  'anthropic-version': '2026-10-21',
  // Claude refuses calls from a browser without this. It warns against shipping your own key; here it's the user's.
  'anthropic-dangerous-direct-browser-access': 'true',
});

interface ClaudeResponse {
  content?: Array<{ type: string; text?: string }>;
}

export async function checkClaude(key: string): Promise<void> {
  await request(`${API}/models/${MODEL}`, auth(key));
}

export async function askClaude(key: string, prompt: Prompt): Promise<string> {
  const res = await request<ClaudeResponse>(`${API}/messages`, auth(key), {
    model: MODEL,
    max_tokens: 4000, // the model's thinking counts too
    system: prompt.system,
    messages: [{ role: 'user', content: prompt.user }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
  });
  return (res?.content ?? []).map((c) => (c.type === 'text' ? c.text ?? '' : '')).join('');
}
