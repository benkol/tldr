/** Providers the user can pick. `chrome` is the built-in on-device Prompt API (Gemini Nano). */
export type AiProviderId = 'chrome' | 'openai' | 'anthropic' | 'gemini' | 'groq';

export const AI_PROVIDERS: AiProviderId[] = ['chrome', 'openai', 'anthropic', 'gemini', 'groq'];

export const BYOK_PROVIDERS: Exclude<AiProviderId, 'chrome'>[] = ['openai', 'anthropic', 'gemini', 'groq'];

/** Hosts the extension may call, requested only when that provider is chosen. */
export const PROVIDER_ORIGINS: Record<Exclude<AiProviderId, 'chrome'>, string> = {
  openai: 'https://api.openai.com/*',
  anthropic: 'https://api.anthropic.com/*',
  gemini: 'https://generativelanguage.googleapis.com/*',
  groq: 'https://api.groq.com/*',
};

export interface AiSettings {
  /** Off by default: the rest of the extension is unchanged until the user opts in. */
  enabled: boolean;
  provider: AiProviderId;
  /**
   * When on, Post stores the note only on this device. Nothing is sent to the community API.
   * Used to try the submit flow without publishing.
   */
  practiceMode: boolean;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: false,
  provider: 'chrome',
  practiceMode: false,
};

/** API keys live under their own storage key, never inside `settings` and never in sync storage. */
export type AiKeys = Partial<Record<Exclude<AiProviderId, 'chrome'>, string>>;

export interface ArticleText {
  url: string;
  title: string | null;
  text: string;
  /** True when the page looks like a paywall or login wall and the body is too thin to trust. */
  paywalled: boolean;
  source: 'tab' | 'fetch';
}

export class AiError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}
