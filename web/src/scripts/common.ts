import { t, timeAgo, typeLabel, type CommentType, type Lang, type UserComment } from '@tldr/shared';
import { el } from '@tldr/shared/dom';

export const lang = (): Lang => (document.documentElement.lang === 'en' ? 'en' : 'he');
export const href = (path: string) => (lang() === 'en' ? '/en' : '') + path;

export class ApiFail extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiFail(res.status, data.error ?? 'error');
  return data as T;
}

let typesCache: Promise<CommentType[]> | null = null;
export function commentTypes(): Promise<CommentType[]> {
  typesCache ??= api<{ types: CommentType[] }>('/comment-types')
    .then((r) => r.types)
    .catch(() => []);
  return typesCache;
}

/** Links to the article by the headline the author clicked, since that's what the comment answers; the article's own goes below it when different. */
export function articleHeadline(article: { url: string; title: string | null; domain?: string }, clicked: string | null): HTMLElement {
  const { url, title, domain } = article;
  return el(
    'div',
    { class: 'article' },
    el('a', { href: `https://${url}`, rel: 'noopener nofollow ugc', target: '_blank', dir: 'auto' }, clicked || title || url),
    domain ? el('span', { class: 'muted' }, ` · ${domain}`) : null,
    clicked && title && clicked !== title ? el('div', { class: 'muted own-title' }, `${t(lang(), 'headlineInArticle')}: `, el('bdi', null, title)) : null,
  );
}

export const articleLink = (c: UserComment): HTMLElement => articleHeadline(c.article, c.clickedTitle);

/** Marks a comment whose author started from an AI answer. */
export function aiLabel(ai: boolean): HTMLElement | null {
  return ai ? el('span', { class: 'ai-label', title: t(lang(), 'aiLabelHint') }, t(lang(), 'aiLabel')) : null;
}

export function commentMeta(c: UserComment, types: CommentType[], extra: Array<Node | string> = []): HTMLElement {
  const L = lang();
  const color = types.find((x) => x.code === c.type)?.color;
  return el(
    'div',
    { class: 'meta' },
    el('span', { class: `chip ${c.type}`, style: color ? { background: color } : undefined }, typeLabel(L, c.type, types)),
    aiLabel(c.ai),
    el('span', { class: 'score', title: `▲ ${c.up} ▼ ${c.down}` }, `${t(L, 'score')}: ${c.score}`),
    el('span', null, '·'),
    el('time', { datetime: new Date(c.createdAt).toISOString() }, timeAgo(c.createdAt, L)),
    c.status && c.status !== 'visible' ? el('span', { class: 'chip', style: { background: 'var(--muted)' } }, t(L, `status_${c.status}`)) : null,
    ...extra,
  );
}

export function message(text: string, cls = 'muted'): HTMLElement {
  return el('p', { class: cls }, text);
}
