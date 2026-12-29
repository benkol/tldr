/** Second-level names that belong to the suffix under a country code: example.co.il, example.org.uk. */
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'edu', 'gov', 'gob', 'gouv', 'go', 'or', 'ne', 'muni', 'k12', 'idf', 'ltd', 'plc', 'nhs']);

/** Hosts where every subdomain is somebody else's site. */
const SHARED_HOSTS = new Set([
  'blogspot.com', 'wordpress.com', 'substack.com', 'medium.com', 'tumblr.com', 'github.io', 'netlify.app', 'vercel.app',
  'pages.dev', 'web.app', 'wixsite.com', 'weebly.com',
]);

/** The main site a host belongs to: fashionforward.mako.co.il → mako.co.il. */
export function mainSite(host: string): string {
  const labels = host.toLowerCase().split('.');
  const tld = labels.at(-1) ?? '';
  if (tld === 'localhost' || /^\d+$/.test(tld)) return host; // dev fixtures, IP addresses
  const wide = (tld.length === 2 && SECOND_LEVEL.has(labels.at(-2) ?? '')) || SHARED_HOSTS.has(labels.slice(-2).join('.'));
  return labels.slice(wide ? -3 : -2).join('.');
}
