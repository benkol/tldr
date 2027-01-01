import { request } from './http';
import { ANSWER_SCHEMA, type Prompt } from './prompt';

const MODEL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite';
const auth = (key: string) => ({ 'x-goog-api-key': key });

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
}

export async function checkGemini(key: string): Promise<void> {
  await request(MODEL, auth(key));
}

export async function askGemini(key: string, prompt: Prompt): Promise<string> {
  const res = await request<GeminiResponse>(`${MODEL}:generateContent`, auth(key), {
    systemInstruction: { parts: [{ text: prompt.system }] },
    contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: ANSWER_SCHEMA },
  });
  const parts = res?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => (p.thought ? '' : p.text ?? '')).join('');
}
