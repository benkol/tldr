import { request } from './http';
import { ANSWER_SCHEMA, type Prompt } from './prompt';

const API = 'https://api.openai.com/v1';
const MODEL = 'gpt-6-luna';
const auth = (key: string) => ({ Authorization: `Bearer ${key}` });

interface OpenAiResponse {
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
}

export async function checkOpenAi(key: string): Promise<void> {
  await request(`${API}/models/${MODEL}`, auth(key));
}

export const askOpenAi = (key: string, prompt: Prompt) => askResponses(API, MODEL, key, prompt);

/** The "Responses" request, which Grok accepts too. */
export async function askResponses(api: string, model: string, key: string, prompt: Prompt): Promise<string> {
  const res = await request<OpenAiResponse>(`${api}/responses`, auth(key), {
    model,
    instructions: prompt.system,
    input: prompt.user,
    reasoning: { effort: 'low' },
    text: { format: { type: 'json_schema', name: 'answer', strict: true, schema: ANSWER_SCHEMA } },
    store: false,
  });
  // The output also lists the model's reasoning.
  const content = (res?.output ?? []).flatMap((item) => (item.type === 'message' ? item.content ?? [] : []));
  return content.map((c) => (c.type === 'output_text' ? c.text ?? '' : '')).join('');
}
