import { browser } from '#imports';
import { DEFAULT_SETTINGS, type Msg, type Responses, type Result, type Settings } from './messages';
import { detectLang, type Lang } from '@tldr/shared';

export const API_BASE: string = (import.meta.env.WXT_API_BASE ?? 'https://tldr.benkol.com').replace(/\/$/, '');
export const SITE_BASE = API_BASE;
/** Opens the options page at its account section (sign-in lives there, not in the popup). */
export function openAccount(): Promise<unknown> {
  return browser.tabs.create({ url: browser.runtime.getURL('/options.html#account') });
}

export const IS_DEV = /localhost|127\.0\.0\.1/.test(API_BASE);

/** Typed request to the background service worker. */
export async function send<M extends Msg>(msg: M): Promise<Result<Responses[M['type']]>> {
  try {
    const res = (await browser.runtime.sendMessage(msg)) as Result<Responses[M['type']]> | undefined;
    return res ?? { ok: false, error: 'no_response' };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function getSettings(): Promise<Settings> {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await browser.storage.local.set({ settings: next });
  return next;
}

export function langOf(s: Settings): Lang {
  return s.lang ?? detectLang(navigator.language);
}

export function siteUrl(lang: Lang, path: string): string {
  return `${SITE_BASE}${lang === 'en' ? '/en' : ''}${path}`;
}

/** Is `host` (or a parent domain) in the user's disabled list? */
export function isDisabled(s: Settings, host: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, '');
  return s.disabledSites.some((d) => {
    const x = d.trim().toLowerCase().replace(/^www\./, '');
    return x && (h === x || h.endsWith('.' + x));
  });
}
