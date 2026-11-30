import { STRINGS, t as baseT, type Lang, type StringKey } from '@tldr/shared';

export type { Lang };
export const t = baseT;

/** Path for a page in a language: Hebrew at the root, English under /en. */
export function href(lang: Lang, path: string): string {
  return (lang === 'en' ? '/en' : '') + path;
}

/** Strip a leading /en so the language switch can point to the same page. */
export function basePath(pathname: string): string {
  return pathname.replace(/^\/en(?=\/|$)/, '') || '/';
}

export function langFromParam(param: string | undefined): Lang {
  return param === 'en' ? 'en' : 'he';
}

export const langPaths = [{ params: { lang: undefined } }, { params: { lang: 'en' } }];

export function hasKey(k: string): k is StringKey {
  return k in STRINGS.he;
}
