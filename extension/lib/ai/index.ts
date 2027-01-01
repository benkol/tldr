import { browser } from '#imports';
import type { StringKey } from '@tldr/shared';
import type { AiProvider, Settings } from '../messages';
import { askClaude, checkClaude } from './claude';
import { hasConsent } from './consent';
import { AiError } from './errors';
import { askGemini, checkGemini } from './gemini';
import { askGrok, checkGrok } from './grok';
import { getKey } from './key';
import { askOpenAi, checkOpenAi } from './openai';
import { askOpenRouter, checkOpenRouter, signInToOpenRouter } from './openrouter';
import { buildPrompt, readAnswer, type Prompt } from './prompt';

interface Service {
  name: string;
  /** Where the article's text goes. */
  company: string;
  /** Signs in and returns a key. Without it, the user creates a key and pastes it. */
  signIn?(): Promise<string>;
  /** How to connect it, step by step. */
  steps: StringKey;
  /** What to know before choosing it. */
  note: StringKey;
  /** Asks for the model's details: tells whether the key works without paying or using up daily requests. */
  check(key: string): Promise<void>;
  /** The model's JSON answer, as text. */
  ask(key: string, prompt: Prompt): Promise<string>;
}

export const SERVICES: Record<AiProvider, Service> = {
  gemini: { name: 'Gemini', company: 'Google', steps: 'aiStepsGemini', note: 'aiNoteGemini', check: checkGemini, ask: askGemini },
  openrouter: { name: 'OpenRouter', company: 'OpenRouter', signIn: signInToOpenRouter, steps: 'aiStepsOpenRouter', note: 'aiNoteOpenRouter', check: checkOpenRouter, ask: askOpenRouter },
  openai: { name: 'OpenAI', company: 'OpenAI', steps: 'aiStepsOpenAi', note: 'aiNotePaid', check: checkOpenAi, ask: askOpenAi },
  claude: { name: 'Claude', company: 'Anthropic', steps: 'aiStepsClaude', note: 'aiNotePaid', check: checkClaude, ask: askClaude },
  grok: { name: 'Grok', company: 'xAI', steps: 'aiStepsGrok', note: 'aiNotePaid', check: checkGrok, ask: askGrok },
};

/** The key of a connected service, as long as the user still agrees to send it page content. */
export async function connectedKey(provider: AiProvider): Promise<string | null> {
  return (await hasConsent()) ? getKey(provider) : null;
}

/** Is there an AI the user turned on and connected? */
export async function aiReady(settings: Settings): Promise<boolean> {
  return settings.ai !== null && Boolean(await connectedKey(settings.ai).catch(() => null));
}

/** What the headline doesn't tell, from the article open in the current tab. */
export async function answer(settings: Settings, headline: string): Promise<string> {
  const key = settings.ai && (await connectedKey(settings.ai));
  if (!settings.ai || !key) throw new AiError('bad_key');
  const prompt = buildPrompt(headline, await readTab());
  return readAnswer(await SERVICES[settings.ai].ask(key, prompt));
}

async function readTab(): Promise<string> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  try {
    const text: unknown = await browser.tabs.sendMessage(tab!.id!, { type: 'getArticleText' }, { frameId: 0 });
    if (typeof text === 'string') return text;
  } catch {
    /* the page was open before the extension was installed or updated */
  }
  throw new AiError('no_page');
}
