/**
 * Article URL normalization.
 *
 * The same article is linked in many shapes: http vs https, www/m. subdomains,
 * tracking params (utm_*, fbclid…), trailing slashes, fragments, Facebook/Google
 * redirect wrappers. Everything here must be deterministic, because the
 * normalized string is what gets hashed and matched across the web.
 *
 * Policy:
 *  - Unknown sites: drop known tracking params, keep everything else (sorted).
 *    Dropping all params on unknown sites could merge different articles that
 *    are addressed by query string (e.g. `article.php?id=5`).
 *  - Known news sites (SITE_RULES): the article is identified by the path, so
 *    all params are dropped, except an explicit keep-list where needed.
 */

export interface SiteRule {
  /** Drop every query param except those in `keepParams`. */
  dropAllQuery?: boolean;
  /** Lowercased param names that identify the article. */
  keepParams?: string[];
}

/** Keys are registrable domains; subdomains match too. */
export const SITE_RULES: Record<string, SiteRule> = {
  // Israel
  'ynet.co.il': { dropAllQuery: true },
  'ynetnews.com': { dropAllQuery: true },
  'mako.co.il': { dropAllQuery: true },
  'n12.co.il': { dropAllQuery: true },
  'maariv.co.il': { dropAllQuery: true },
  'walla.co.il': { dropAllQuery: true },
  'haaretz.co.il': { dropAllQuery: true },
  'haaretz.com': { dropAllQuery: true },
  'themarker.com': { dropAllQuery: true },
  'calcalist.co.il': { dropAllQuery: true },
  'calcalistech.com': { dropAllQuery: true },
  'israelhayom.co.il': { dropAllQuery: true },
  'israelhayom.com': { dropAllQuery: true },
  'kan.org.il': { dropAllQuery: true },
  'srugim.co.il': { dropAllQuery: true },
  'inn.co.il': { dropAllQuery: true },
  'bhol.co.il': { dropAllQuery: true },
  'ice.co.il': { dropAllQuery: true },
  'one.co.il': { dropAllQuery: true },
  'now14.co.il': { dropAllQuery: true },
  'c14.co.il': { dropAllQuery: true },
  'i24news.tv': { dropAllQuery: true },
  'timesofisrael.com': { dropAllQuery: true },
  'jpost.com': { dropAllQuery: true },
  'davar1.co.il': { dropAllQuery: true },
  'globes.co.il': { dropAllQuery: true, keepParams: ['did'] },
  'sport5.co.il': { dropAllQuery: true, keepParams: ['docid', 'folderid'] },
  // International
  'bbc.co.uk': { dropAllQuery: true },
  'bbc.com': { dropAllQuery: true },
  'cnn.com': { dropAllQuery: true },
  'nytimes.com': { dropAllQuery: true },
  'theguardian.com': { dropAllQuery: true },
  'dailymail.co.uk': { dropAllQuery: true },
  'foxnews.com': { dropAllQuery: true },
  'buzzfeed.com': { dropAllQuery: true },
};

const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid', 'twclid', 'ttclid', 'li_fat_id',
  'igshid', 'igsh', 'mc_cid', 'mc_eid', 'mkt_tok', '_ga', '_gl', '_hsenc', '_hsmi', 'hsctatracking',
  'ref', 'ref_src', 'ref_url', 'referrer', 'referer', 'cmpid', 'cmp', 'ocid', 'ncid', 'smid', 'taid',
  'spm', 'scm', 'xtor', 'sh', 'share', 'shared', 'ito', 'guccounter', 'guce_referrer', 'guce_referrer_sig',
  'rss', 'feature', 'fb_action_ids', 'fb_action_types', 'fb_source', 'fb_ref', 'action_object_map',
  'action_type_map', 'action_ref_map', 'vero_id', 'vero_conv', 'oly_anon_id', 'oly_enc_id', 'rb_clickid',
  's_cid', 'wt_mc', 'wt.mc_id', 'partner', 'from', 'source', 'src', 'utm',
]);

const TRACKING_PREFIXES = ['utm_', 'itm_', 'at_', 'ns_', 'pk_', 'mtm_', 'hsa_', 'oly_', 'vero_', 'fb_'];

const STRIP_SUBDOMAINS = ['www.', 'm.', 'mobile.', 'amp.'];

/** Find the rule for a host by walking up its labels: news.walla.co.il → walla.co.il. */
export function siteRuleFor(host: string): SiteRule | undefined {
  let h = host.replace(/\.localhost$/, '');
  while (h.includes('.')) {
    const rule = SITE_RULES[h];
    if (rule) return rule;
    h = h.slice(h.indexOf('.') + 1);
  }
  return undefined;
}

function isTrackingParam(key: string): boolean {
  if (TRACKING_PARAMS.has(key)) return true;
  return TRACKING_PREFIXES.some((p) => key.startsWith(p));
}

/**
 * Redirect wrappers that carry the destination inside their own URL, so it can be read
 * locally without a request. (Shorteners like bit.ly don't, and are deliberately never asked; see expandShortLink.)
 */
const WRAPPERS: Array<{ host: RegExp; path?: RegExp; target: (u: URL) => string | null }> = [
  // Facebook, Messenger
  { host: /^(l|lm)\.facebook\.com$/, path: /^\/l\.php$/, target: (u) => u.searchParams.get('u') },
  { host: /^l\.messenger\.com$/, path: /^\/l\.php$/, target: (u) => u.searchParams.get('u') },
  // Instagram, Threads
  { host: /^l\.instagram\.com$/, target: (u) => u.searchParams.get('u') },
  { host: /^l\.threads\.(net|com)$/, target: (u) => u.searchParams.get('u') },
  // Google search results
  { host: /(^|\.)google\.[a-z.]+$/, path: /^\/url$/, target: (u) => u.searchParams.get('q') ?? u.searchParams.get('url') },
  // YouTube descriptions and comments
  { host: /^(www\.|m\.)?youtube\.com$/, path: /^\/redirect$/, target: (u) => u.searchParams.get('q') },
  // LinkedIn
  { host: /^(www\.)?linkedin\.com$/, path: /^\/redir\/redirect\/?$/, target: (u) => u.searchParams.get('url') },
  // Reddit
  { host: /^out\.reddit\.com$/, target: (u) => u.searchParams.get('url') },
  // Outlook / Microsoft 365 Safe Links
  { host: /\.safelinks\.protection\.outlook\.com$/, target: (u) => u.searchParams.get('url') },
  // VK
  { host: /^(away\.)?vk\.com$/, path: /^\/away\.php$/, target: (u) => u.searchParams.get('to') },
  // href.li puts the whole destination in the query string: https://href.li/?https://…
  { host: /^href\.li$/, target: (u) => (u.search.length > 1 ? decodeURIComponent(u.search.slice(1)) : null) },
];

/** Unwrap redirect wrappers such as l.facebook.com/l.php?u=… and google.com/url?q=… */
function unwrap(url: URL): URL {
  for (let i = 0; i < 3; i++) {
    const host = url.hostname.toLowerCase();
    const wrapper = WRAPPERS.find((w) => w.host.test(host) && (!w.path || w.path.test(url.pathname)));
    let target: string | null = null;
    try {
      target = wrapper ? wrapper.target(url) : null;
    } catch {
      return url;
    }
    if (!target) return url;
    try {
      url = new URL(target);
    } catch {
      return url;
    }
  }
  return url;
}

/**
 * Normalize an article URL. Returns null for anything that isn't an http(s) URL.
 * Output has no scheme: `host[:port]/path[?sorted&query]`.
 */
export function normalizeUrl(raw: string, base?: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim(), base);
  } catch {
    return null;
  }
  url = unwrap(url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  let host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  for (const sub of STRIP_SUBDOMAINS) {
    if (host.startsWith(sub) && host.split('.').length > 2) {
      host = host.slice(sub.length);
      break;
    }
  }
  const port = url.port ? `:${url.port}` : '';

  let path = url.pathname.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '') path = '/';

  const rule = siteRuleFor(host);
  const kept: Array<[string, string]> = [];
  for (const [k, v] of url.searchParams) {
    const key = k.toLowerCase();
    if (rule?.dropAllQuery) {
      if (rule.keepParams?.includes(key)) kept.push([key, v]);
    } else if (!isTrackingParam(key)) {
      kept.push([k, v]);
    }
  }
  kept.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const query = kept.length ? '?' + new URLSearchParams(kept).toString() : '';

  return `${host}${port}${path}${query}`;
}

const SHORTENERS = new Set([
  't.co', 'lnkd.in', 'bit.ly', 'tinyurl.com', 'ow.ly', 'buff.ly', 'dlvr.it', 'trib.al', 'fb.me', 'goo.gl', 'is.gd',
]);

/**
 * Where a shortened link leads, when the page itself says so: X puts the full address in the tooltip of its t.co links.
 * Only known shorteners are expanded, so a tooltip can't redirect other links. Anything else is returned as is.
 */
export function expandShortLink(href: string, tooltip: string | null): string {
  const target = tooltip?.trim();
  // An address cut off with "…" isn't the article's.
  if (!target || !/^https?:\/\/[^\s…]+$/i.test(target) || target.endsWith('...')) return href;
  const normalized = normalizeUrl(href);
  return normalized && SHORTENERS.has(hostOf(normalized)) && normalizeUrl(target) ? target : href;
}

/** Host part (without port) of a normalized URL. */
export function hostOf(normalized: string): string {
  const slash = normalized.indexOf('/');
  const hostPort = slash === -1 ? normalized : normalized.slice(0, slash);
  return hostPort.replace(/:\d+$/, '');
}

/**
 * True when two hosts belong to the same site (one is the other or a subdomain of it).
 * Used to decide whether a page's <link rel=canonical> can be trusted.
 */
export function sameSite(a: string, b: string): boolean {
  const x = hostOf(normalizeUrl('https://' + a) ?? a);
  const y = hostOf(normalizeUrl('https://' + b) ?? b);
  return x === y || x.endsWith('.' + y) || y.endsWith('.' + x);
}

const encoder = new TextEncoder();

/** SHA-256 of the normalized URL, as lowercase hex. */
export async function hashNormalized(normalized: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(normalized));
  return toHex(new Uint8Array(digest));
}

export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

/** Bucket key used for k-anonymous lookups: first 3 hex chars (4096 buckets). */
export const BUCKET_PREFIX_LEN = 3;
export function bucketOf(hash: string): string {
  return hash.slice(0, BUCKET_PREFIX_LEN);
}
