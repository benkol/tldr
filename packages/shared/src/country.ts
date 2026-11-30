/**
 * Maps a news site to the country whose leaderboard it counts toward.
 * Explicit site list first, then a country-code TLD fallback, then "XX" (no country).
 * Every comment also counts toward the global leaderboard ("ALL").
 */

export const GLOBAL_BOARD = 'ALL';
export const NO_COUNTRY = 'XX';

export const SITE_COUNTRIES: Record<string, string> = {
  // Israel
  'ynet.co.il': 'IL', 'ynetnews.com': 'IL', 'mako.co.il': 'IL', 'n12.co.il': 'IL', 'maariv.co.il': 'IL',
  'walla.co.il': 'IL', 'haaretz.co.il': 'IL', 'haaretz.com': 'IL', 'themarker.com': 'IL',
  'calcalist.co.il': 'IL', 'calcalistech.com': 'IL', 'israelhayom.co.il': 'IL', 'israelhayom.com': 'IL',
  'kan.org.il': 'IL', 'srugim.co.il': 'IL', 'inn.co.il': 'IL', '0404.co.il': 'IL', 'bhol.co.il': 'IL',
  'ice.co.il': 'IL', 'one.co.il': 'IL', 'sport5.co.il': 'IL', 'globes.co.il': 'IL', 'now14.co.il': 'IL',
  'c14.co.il': 'IL', 'i24news.tv': 'IL', 'timesofisrael.com': 'IL', 'jpost.com': 'IL', 'davar1.co.il': 'IL',
  'kikar.co.il': 'IL', 'bizportal.co.il': 'IL', 'news1.co.il': 'IL', 'zman.co.il': 'IL', 'hamal.co.il': 'IL',
  // United States
  'cnn.com': 'US', 'nytimes.com': 'US', 'foxnews.com': 'US', 'washingtonpost.com': 'US', 'buzzfeed.com': 'US',
  'nbcnews.com': 'US', 'usatoday.com': 'US', 'huffpost.com': 'US', 'nypost.com': 'US', 'businessinsider.com': 'US',
  // United Kingdom
  'bbc.co.uk': 'GB', 'bbc.com': 'GB', 'theguardian.com': 'GB', 'dailymail.co.uk': 'GB', 'independent.co.uk': 'GB',
  'thesun.co.uk': 'GB', 'mirror.co.uk': 'GB', 'telegraph.co.uk': 'GB',
};

const TLD_COUNTRIES: Record<string, string> = {
  il: 'IL', uk: 'GB', us: 'US', ca: 'CA', au: 'AU', nz: 'NZ', ie: 'IE', de: 'DE', fr: 'FR', es: 'ES',
  it: 'IT', nl: 'NL', be: 'BE', ch: 'CH', at: 'AT', se: 'SE', no: 'NO', dk: 'DK', fi: 'FI', pl: 'PL',
  ru: 'RU', ua: 'UA', in: 'IN', br: 'BR', ar: 'AR', mx: 'MX', jp: 'JP', kr: 'KR', za: 'ZA', gr: 'GR',
  pt: 'PT', tr: 'TR', cz: 'CZ', hu: 'HU', ro: 'RO',
};

export function countryForHost(rawHost: string): string {
  // `.localhost` lets dev fixtures like ynet.co.il.localhost behave like the real site.
  let h = rawHost.toLowerCase().replace(/:\d+$/, '').replace(/\.localhost$/, '');
  const tld = h.slice(h.lastIndexOf('.') + 1);
  while (h.includes('.')) {
    const c = SITE_COUNTRIES[h];
    if (c) return c;
    h = h.slice(h.indexOf('.') + 1);
  }
  return TLD_COUNTRIES[tld] ?? NO_COUNTRY;
}
