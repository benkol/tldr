import { UNKNOWN_LANG, commentsLabel, t, typeLabel, type CommentFacets, type CommentPage, type CommentType, type UserComment } from '@tldr/shared';
import { el, icon } from '@tldr/shared/dom';
import { api, articleLink, commentMeta, commentTypes, href, lang, message } from './common';

const L = lang();
const byId = (id: string) => document.getElementById(id)!;
const form = byId('filters') as HTMLFormElement;
const more = byId('more') as HTMLDetailsElement;
const out = byId('results');
const count = byId('count');
const clearBtn = byId('clear');
const copyBtn = byId('copy');
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;

/** Filters as they appear in the page address. A value equal to its default is left out. */
const DEFAULTS: Record<string, string> = { q: '', sort: 'new', type: '', site: '', lang: '', min: '', dates: 'all', from: '', to: '' };
const IN_MORE = ['lang', 'min', 'dates', 'from', 'to'];

function pageParams(): URLSearchParams {
  const p = new URLSearchParams();
  for (const [name, fallback] of Object.entries(DEFAULTS)) {
    if ((name === 'from' || name === 'to') && field('dates').value !== 'custom') continue;
    const v = field(name).value.trim();
    if (v !== fallback) p.set(name, v);
  }
  return p;
}

function setSelect(select: HTMLSelectElement, value: string) {
  // A shared link may name a site or language that isn't in the menu (yet): keep it rather than drop the filter.
  if (![...select.options].some((o) => o.value === value)) select.append(new Option(value, value));
  select.value = value;
}

function readAddress() {
  const p = new URLSearchParams(location.search);
  for (const [name, fallback] of Object.entries(DEFAULTS)) {
    const f = field(name);
    const v = p.get(name) ?? fallback;
    if (f instanceof HTMLSelectElement) {
      if (name === 'sort' || name === 'dates') {
        f.value = v;
        if (f.selectedIndex < 0) f.value = fallback;
      } else setSelect(f, v);
    } else f.value = v;
  }
  if (IN_MORE.some((name) => p.has(name))) more.open = true;
}

/** Local midnight, `days` after the given date (or today). */
function midnight(days: number, date?: string): number {
  const d = date ? new Date(`${date}T00:00`) : new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

function apiParams(page: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams();
  for (const name of ['q', 'sort', 'type', 'site', 'lang', 'min']) if (page.has(name)) p.set(name, page.get(name)!);
  const dates = page.get('dates');
  if (dates === 'custom') {
    const from = page.get('from');
    const to = page.get('to');
    if (from) p.set('from', String(midnight(0, from)));
    if (to) p.set('to', String(midnight(1, to))); // the last day is included
  } else if (dates) p.set('from', String(midnight(1 - Number(dates))));
  return p;
}

function row(c: UserComment, types: CommentType[]): HTMLElement {
  const author = c.author
    ? el('a', { href: href(`/user/?n=${encodeURIComponent(c.author)}`) }, el('bdi', null, c.author))
    : el('span', null, t(L, 'anonymous'));
  return el('div', { class: 'comment' }, articleLink(c), el('p', { class: 'body', dir: 'auto' }, c.body), commentMeta(c, types, ['·', author]));
}

let request = 0;

async function load() {
  const mine = ++request;
  const page = pageParams();
  const query = page.toString();
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
  clearBtn.hidden = !query;
  for (const f of form.querySelectorAll<HTMLElement>('[data-custom]')) f.hidden = field('dates').value !== 'custom';

  const params = apiParams(page);
  out.setAttribute('aria-busy', 'true');
  try {
    const [first, types] = await Promise.all([api<CommentPage>(`/comments?${params}`), commentTypes()]);
    if (mine !== request) return;
    count.textContent = commentsLabel(L, first.total ?? first.comments.length);
    if (!first.comments.length) {
      out.replaceChildren(message(t(L, query ? 'noMatches' : 'emptyBoard')));
      return;
    }
    const seen = new Set<string>();
    const list = el('div', { class: 'card' });
    const add = (comments: UserComment[]) => {
      // Votes can move a comment between pages while someone reads; never show it twice.
      const fresh = comments.filter((c) => !seen.has(c.id));
      for (const c of fresh) seen.add(c.id);
      const rows = fresh.map((c) => row(c, types));
      list.append(...rows);
      return rows;
    };
    add(first.comments);
    let next = first.next;
    const button = el('button', { class: 'btn btn-secondary', type: 'button' }, t(L, 'loadMore'));
    const footer = el('div', { class: 'load-more' }, button);
    footer.hidden = !next;
    button.addEventListener('click', async () => {
      button.disabled = true;
      params.set('cursor', next!);
      try {
        const res = await api<CommentPage>(`/comments?${params}`);
        if (mine !== request) return;
        const rows = add(res.comments);
        next = res.next;
        footer.hidden = !next;
        // Keep keyboard users in place: move on to the first new comment.
        rows[0]?.querySelector('a')?.focus({ preventScroll: true });
        button.textContent = t(L, 'loadMore');
      } catch {
        button.textContent = t(L, 'error');
      } finally {
        button.disabled = false;
      }
    });
    out.replaceChildren(list, footer);
  } catch {
    if (mine !== request) return;
    count.textContent = '';
    out.replaceChildren(message(t(L, 'error'), 'error'));
  } finally {
    if (mine === request) out.removeAttribute('aria-busy');
  }
}

function langName(code: string): string {
  if (code === UNKNOWN_LANG) return t(L, 'otherLanguage');
  return new Intl.DisplayNames([L], { type: 'language' }).of(code) ?? code;
}

async function fillMenus() {
  const [types, facets] = await Promise.all([
    commentTypes(),
    api<CommentFacets>('/comments/facets').catch((): CommentFacets => ({ sites: [], langs: [] })),
  ]);
  const fill = (name: string, options: Array<[value: string, label: string]>) => {
    const select = field(name) as HTMLSelectElement;
    const chosen = select.value;
    select.replaceChildren(select.options[0], ...options.map(([value, label]) => new Option(label, value)));
    setSelect(select, chosen);
  };
  fill('type', types.map((x) => [x.code, typeLabel(L, x.code, types)]));
  fill('site', facets.sites.map((s) => [s.value, `${s.value} (${s.count})`]));
  fill('lang', facets.langs.map((x) => [x.value, `${langName(x.value)} (${x.count})`]));
}

byId('search').prepend(icon('search'));
readAddress();
void load();
void fillMenus();

let typing: ReturnType<typeof setTimeout> | undefined;
form.addEventListener('input', (e) => {
  clearTimeout(typing);
  typing = setTimeout(load, (e.target as HTMLElement).tagName === 'SELECT' ? 0 : 300);
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(typing);
  void load();
});
clearBtn.addEventListener('click', () => {
  history.replaceState(null, '', location.pathname);
  readAddress();
  void load();
  field('q').focus();
});
copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    copyBtn.textContent = t(L, 'linkCopied');
    setTimeout(() => (copyBtn.textContent = t(L, 'copyLink')), 2000);
  } catch {
    prompt(t(L, 'copyLink'), location.href);
  }
});
