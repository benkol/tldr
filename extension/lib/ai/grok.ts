import { request } from './http';
import { askResponses } from './openai';
import type { Prompt } from './prompt';

const API = 'https://api.grok.com/v1';
const MODEL = 'grok-4.7';
const auth = (key: string) => ({ Authorization: `Bearer ${key}` });

export async function checkGrok(key: string): Promise<void> {
  await request(`${API}/models/${MODEL}`, auth(key));
}

export const askGrok = (key: string, prompt: Prompt) => askResponses(API, MODEL, key, prompt);
