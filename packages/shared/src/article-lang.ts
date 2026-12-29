import { countryForHost } from './country';

/** Language could not be worked out. */
export const UNKNOWN_LANG = 'und';

/** English editions of sites whose country speaks something else. */
const SITE_LANGS: Record<string, string> = {
  'ynetnews.com': 'en', 'haaretz.com': 'en', 'israelhayom.com': 'en', 'calcalistech.com': 'en',
  'i24news.tv': 'en', 'timesofisrael.com': 'en', 'jpost.com': 'en',
};

const COUNTRY_LANGS: Record<string, string> = {
  IL: 'he', US: 'en', GB: 'en', CA: 'en', AU: 'en', NZ: 'en', IE: 'en', IN: 'en', ZA: 'en', DE: 'de', AT: 'de', CH: 'de',
  FR: 'fr', ES: 'es', MX: 'es', AR: 'es', IT: 'it', NL: 'nl', BE: 'nl', SE: 'sv', NO: 'no', DK: 'da', FI: 'fi', PL: 'pl',
  RU: 'ru', UA: 'uk', BR: 'pt', PT: 'pt', JP: 'ja', KR: 'ko', GR: 'el', TR: 'tr', CZ: 'cs', HU: 'hu', RO: 'ro',
};

/** Alphabets that settle the language by themselves. Cyrillic is Russian unless the site is Ukrainian. */
const SCRIPTS: Array<[RegExp, string]> = [
  [/\p{Script=Hebrew}/gu, 'he'],
  [/\p{Script=Arabic}/gu, 'ar'],
  [/\p{Script=Cyrillic}/gu, 'ru'],
  [/\p{Script=Greek}/gu, 'el'],
  [/\p{Script=Hangul}/gu, 'ko'],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/gu, 'ja'],
];

const URL_TAGS = new Set(['en', 'he', 'ar', 'ru', 'fr', 'de', 'es']);

function siteLang(host: string): string | null {
  for (let h = host; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) {
    const lang = SITE_LANGS[h];
    if (lang) return lang;
  }
  return COUNTRY_LANGS[countryForHost(host)] ?? null;
}

/**
 * The language of an article, from the site and never from the comments on it:
 * the headline's alphabet, then a language tag in the address (he.example.org, example.com/en/…), then the site.
 * `normalizedUrl` has no scheme, as stored in articles.normalized_url.
 */
export function articleLang(normalizedUrl: string, title: string | null): string {
  const [rawHost = '', firstSegment = ''] = normalizedUrl.toLowerCase().split(/[/?]/);
  const host = rawHost.replace(/:\d+$/, '').replace(/\.localhost$/, '');
  const site = siteLang(host);

  const letters = title?.match(/\p{L}/gu)?.length ?? 0;
  for (const [re, lang] of SCRIPTS) {
    if (letters && (title!.match(re)?.length ?? 0) / letters >= 0.3) return lang === 'ru' && site === 'uk' ? 'uk' : lang;
  }
  const [subdomain = '', ...domain] = host.split('.');
  if (domain.length > 1 && URL_TAGS.has(subdomain)) return subdomain;
  if (URL_TAGS.has(firstSegment)) return firstSegment;
  return site ?? (letters && /\p{Script=Latin}/u.test(title!) ? 'en' : UNKNOWN_LANG);
}
