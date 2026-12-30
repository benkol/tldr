import { browser } from '#imports';
import {
  AI_PROVIDERS,
  DEFAULT_AI_SETTINGS,
  type AiKeys,
  type AiProviderId,
  type AiSettings,
} from './types';

const SETTINGS_KEY = 'aiSettings';
const KEYS_KEY = 'aiKeys';

function asProvider(v: unknown): AiProviderId {
  return AI_PROVIDERS.includes(v as AiProviderId) ? (v as AiProviderId) : 'chrome';
}

export async function getAiSettings(): Promise<AiSettings> {
  const stored = (await browser.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY] as Partial<AiSettings> | undefined;
  return {
    ...DEFAULT_AI_SETTINGS,
    ...stored,
    enabled: Boolean(stored?.enabled),
    practiceMode: Boolean(stored?.practiceMode),
    provider: asProvider(stored?.provider),
  };
}

export async function saveAiSettings(patch: Partial<AiSettings>): Promise<AiSettings> {
  const next = { ...(await getAiSettings()), ...patch };
  await browser.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export async function getAiKeys(): Promise<AiKeys> {
  const stored = (await browser.storage.local.get(KEYS_KEY))[KEYS_KEY] as AiKeys | undefined;
  if (!stored || typeof stored !== 'object') return {};
  const keys: AiKeys = {};
  for (const p of ['openai', 'anthropic', 'gemini', 'groq'] as const) {
    const v = stored[p];
    if (typeof v === 'string' && v.trim()) keys[p] = v.trim();
  }
  return keys;
}

/** Persist keys in chrome.storage.local only. Empty string deletes that provider's key. */
export async function saveAiKey(provider: Exclude<AiProviderId, 'chrome'>, key: string): Promise<AiKeys> {
  const keys = await getAiKeys();
  const trimmed = key.trim();
  if (trimmed) keys[provider] = trimmed;
  else delete keys[provider];
  await browser.storage.local.set({ [KEYS_KEY]: keys });
  return keys;
}

export async function clearAiKeys(): Promise<void> {
  await browser.storage.local.remove(KEYS_KEY);
}
