import { t, type Lang, type StringKey } from '@tldr/shared';

const TEXT = {
  bad_key: 'aiBadKey',
  limit: 'aiLimit',
  busy: 'aiBusy',
  offline: 'aiOffline',
  not_signed_in: 'aiNotSignedIn',
  data_policy: 'aiDataPolicy',
  no_page: 'aiNoPage',
  no_article: 'aiNoArticle',
  no_answer: 'aiNoAnswer',
} as const satisfies Record<string, StringKey>;

export class AiError extends Error {
  constructor(readonly code: keyof typeof TEXT) {
    super(code);
  }
}

export function aiErrorText(lang: Lang, e: unknown): string {
  return t(lang, e instanceof AiError ? TEXT[e.code] : 'error');
}
