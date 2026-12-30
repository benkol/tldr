import { t, type Lang, type StringKey } from '@tldr/shared';

const KEYS: Record<string, StringKey> = {
  ai_off: 'aiOff',
  nano_missing: 'aiNanoMissing',
  nano_unavailable: 'aiNanoUnavailable',
  missing_key: 'aiMissingKey',
  bad_key: 'aiBadKey',
  permission_denied: 'aiPermissionDenied',
  paywalled: 'aiPaywalled',
  article_short: 'aiArticleShort',
  fetch_failed: 'aiFetchFailed',
  fetch_timeout: 'aiFetchFailed',
  cannot_answer: 'aiCannotAnswer',
  empty_output: 'aiEmptyOutput',
  unsafe_output: 'aiUnsafeOutput',
  provider_timeout: 'aiProviderTimeout',
  provider_rate_limited: 'rateLimited',
  provider_error: 'aiProviderError',
  bad_url: 'aiFetchFailed',
};

export function aiErrorText(lang: Lang, code: string | undefined): string {
  const key = (code && KEYS[code]) || 'error';
  return t(lang, key);
}
