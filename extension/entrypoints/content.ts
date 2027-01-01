import { browser, defineContentScript } from '#imports';
import {
  DEFAULT_COMMENT_TYPES,
  commentsLabel,
  dirOf,
  expandShortLink,
  normalizeUrl,
  sameSite,
  sortComments,
  t,
  typeLabel,
  type CommentType,
  type Lang,
  type PublicComment,
  type ViewerComment,
} from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import { IS_DEV, SITE_BASE, getSettings, isDisabled, langOf, send } from '../lib/client';
import type { PageInfo, Settings } from '../lib/messages';
import { COMMENT_CSS, TOKENS, TOKENS_DARK, logoSvg } from '../lib/styles';
import { articleText } from '../lib/ai/article-text';
import { clickedHeadline } from '../lib/headline';
import { MarkerLayer } from '../lib/markers';
import { renderList } from '../lib/ui';

const MIN_TEXT = 15;
// Closed in production so pages can't poke at our UI; open in dev builds so tests can inspect it.
const SHADOW_MODE: ShadowRootMode = IS_DEV ? 'open' : 'closed';
const HOST_ATTR = 'data-tldr';

const SHADOW_CSS = `
:host { all: initial; ${TOKENS} }
@media (prefers-color-scheme: dark) { :host { ${TOKENS_DARK} } }
* { box-sizing: border-box; }
.badge { display: block; width: 100%; height: 100%; border-radius: 14%; cursor: pointer; line-height: 0;
  box-shadow: 0 1px 3px rgba(0,0,0,.18); transition: transform .12s, box-shadow .12s; }
.badge svg { display: block; width: 100%; height: 100%; }
.badge:hover { transform: scale(1.15); box-shadow: 0 2px 6px rgba(0,0,0,.25); }
.badge:focus-visible { outline: 2px solid var(--tl-focus); outline-offset: 2px; }
.strip { display: block; margin-top: 4px; padding: 4px 8px; border-inline-start: 3px solid var(--tl-bronze);
  background: var(--tl-surface); color: var(--tl-ink); font: 13px/1.45 var(--tl-font); cursor: pointer; border-radius: 4px; text-align: start; }
.strip.misleading { border-inline-start-color: var(--tl-misleading); }
.strip b { font-weight: 600; }
.strip .more { color: var(--tl-muted); white-space: nowrap; }
.pop { position: fixed; z-index: 2147483647; width: min(360px, calc(100vw - 16px)); max-height: min(420px, 70vh); overflow: auto;
  background: var(--tl-surface); color: var(--tl-ink); border: 1px solid var(--tl-line); border-radius: var(--tl-radius);
  box-shadow: 0 10px 30px rgba(0,0,0,.18); padding: 10px 14px 12px; font-family: var(--tl-font); text-align: start; }
.pop header { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; padding-bottom: 6px; border-bottom: 1px solid var(--tl-line); margin-bottom: 2px; }
.pop header .count { color: var(--tl-muted); font-weight: 400; }
.pop header .x { margin-inline-start: auto; }
${COMMENT_CSS}
`;

interface Ctx {
  settings: Settings;
  lang: Lang;
  types: CommentType[];
  signedIn: boolean;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  async main() {
    // Our own website already shows the notes.
    if (location.origin === new URL(SITE_BASE).origin) return;

    // Popup asks the page which article it is, and for its text when the user wants an AI answer.
    browser.runtime.onMessage.addListener((msg: { type?: string }, _sender, sendResponse: (r: PageInfo | string) => void) => {
      if (msg?.type === 'getPageInfo') {
        sendResponse(pageInfo());
        return true;
      }
      if (msg?.type === 'getArticleText') {
        sendResponse(articleText());
        return true;
      }
      return undefined;
    });

    let settings = await getSettings();
    if (isDisabled(settings, location.hostname)) return;

    const ctx: Ctx = { settings, lang: langOf(settings), types: DEFAULT_COMMENT_TYPES, signedIn: false };
    void send({ type: 'commentTypes' }).then((r) => r.ok && r.data && (ctx.types = r.data));
    void send({ type: 'auth' }).then((r) => r.ok && r.data && (ctx.signedIn = r.data.signedIn));
    void send({ type: 'pageSeen', url: pageInfo().url });

    // Remember the headline of a clicked link, so a note on that article can say which headline it's about.
    if (!browser.extension.inIncognitoContext) {
      const onClick = (e: MouseEvent) => {
        if (!isDisabled(settings, location.hostname)) rememberClick(e);
      };
      window.addEventListener('click', onClick, true);
      window.addEventListener('auxclick', (e) => e.button === 1 && onClick(e), true);
      window.addEventListener('contextmenu', onClick, true); // "Open link in new tab"
    }

    const scanner = new Scanner(ctx);
    scanner.scanAll();

    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.settings) {
        settings = { ...settings, ...(changes.settings.newValue as Settings) };
        ctx.settings = settings;
        ctx.lang = langOf(settings);
        if (isDisabled(settings, location.hostname)) scanner.removeAll();
        else scanner.rerender();
      }
      // New notes may exist (the user posted one, or a newer filter arrived): check the page's links again.
      const etag = (v: unknown) => (v as { etag?: string } | undefined)?.etag;
      const newFilter = changes.filterStore && etag(changes.filterStore.newValue) !== etag(changes.filterStore.oldValue);
      if ((changes.localHits || newFilter) && !isDisabled(settings, location.hostname)) scanner.recheck();
      if (changes.token) ctx.signedIn = Boolean(changes.token.newValue);
    });
  },
});

/** The article this page is: canonical / og:url when it's on the same site, else the location. */
function pageInfo(): PageInfo {
  const candidates = [
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href,
    document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content,
  ];
  let url = location.href;
  for (const c of candidates) {
    if (!c) continue;
    try {
      const u = new URL(c, location.href);
      if (/^https?:$/.test(u.protocol) && sameSite(u.hostname, location.hostname)) {
        url = u.href;
        break;
      }
    } catch {
      /* ignore */
    }
  }
  const title =
    document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content?.trim() || document.title.trim() || null;
  return { url, title };
}

/** Tell the background which headline was clicked; it stays in the browser unless the user posts a note. */
function rememberClick(e: MouseEvent) {
  if (!e.isTrusted) return;
  const path = e.composedPath().filter((n) => n instanceof Element);
  if (path.some((n) => n.hasAttribute(HOST_ATTR))) return; // our own badge
  const a = path.find((n) => n instanceof HTMLAnchorElement);
  if (!a || !/^https?:/.test(a.href)) return;
  const url = linkUrl(a);
  // Links to this same page ("Jump to comments") don't lead anywhere new.
  const target = normalizeUrl(url);
  if (target === normalizeUrl(location.href) || target === normalizeUrl(pageInfo().url)) return;
  const title = clickedHeadline(a);
  if (title) void send({ type: 'clicked', url, title });
}

/** The address a link leads to, as far as the page tells. */
const linkUrl = (a: HTMLAnchorElement) => expandShortLink(a.href, a.getAttribute('title'));

/** The element inside the link that holds the headline text, so the badge sits right after the words. */
function headlineElement(a: HTMLAnchorElement): Element {
  let best: Element = a;
  const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
  let longest = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = n.textContent?.trim().length ?? 0;
    if (len > longest && n.parentElement) {
      longest = len;
      best = n.parentElement;
    }
  }
  return best;
}

class Scanner {
  /** anchor → the address it had when it was checked; sites swap a card's link in place, so a new one is checked again */
  private seen = new WeakMap<HTMLAnchorElement, string>();
  private queue = new Set<HTMLAnchorElement>();
  private flushTimer: number | undefined;
  private mutationTimer: number | undefined;
  /** anchor → its comments and UI host */
  private attached = new Map<HTMLAnchorElement, { comments: PublicComment[]; host: HTMLElement | null; hash: string }>();
  private io: IntersectionObserver;
  private popover: Popover;
  private markers = new MarkerLayer(HOST_ATTR);
  private selfUrl = normalizeUrl(location.href);

  constructor(private ctx: Ctx) {
    this.popover = new Popover(ctx);
    this.io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          this.io.unobserve(e.target);
          this.queue.add(e.target as HTMLAnchorElement);
        }
        this.scheduleFlush();
      },
      { rootMargin: '800px 0px' },
    );
    new MutationObserver(() => {
      clearTimeout(this.mutationTimer);
      this.mutationTimer = window.setTimeout(() => this.scanAll(), 500);
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  }

  scanAll() {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const before = this.seen.get(a);
      const url = linkUrl(a);
      if (before === url) continue;
      this.seen.set(a, url);
      if (before !== undefined) {
        // Only the tracking params or fragment changed: same article, keep what's there.
        if (normalizeUrl(before) === normalizeUrl(url)) continue;
        this.detach(a);
        this.io.unobserve(a); // observing again reports it even if it's already on screen
      }
      if (!this.isCandidate(a)) continue;
      this.io.observe(a);
    }
  }

  /** Look up links without notes again; only the ones near the screen, the rest when they get there. */
  recheck() {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      if (this.attached.has(a) || !this.isCandidate(a)) continue;
      this.seen.set(a, linkUrl(a));
      this.io.unobserve(a);
      this.io.observe(a);
    }
  }

  /** Forget a link's notes and remove its marker. */
  private detach(a: HTMLAnchorElement) {
    const entry = this.attached.get(a);
    if (!entry) return;
    if (entry.host) this.markers.remove(entry.host);
    a.style.removeProperty('text-decoration');
    this.attached.delete(a);
  }

  private isCandidate(a: HTMLAnchorElement): boolean {
    if (a.closest(`[${HOST_ATTR}]`)) return false;
    if (!/^https?:/.test(a.href)) return false;
    const text = (a.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (text.length < MIN_TEXT) return false;
    // Links to the page itself (e.g. on the article page) don't need a badge.
    if (this.selfUrl && normalizeUrl(linkUrl(a)) === this.selfUrl) return false;
    return true;
  }

  private scheduleFlush() {
    if (this.flushTimer) return;
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = undefined;
      void this.flush();
    }, 250);
  }

  private async flush() {
    const anchors = [...this.queue].slice(0, 300);
    anchors.forEach((a) => this.queue.delete(a));
    if (this.queue.size) this.scheduleFlush();
    const urls = [...new Set(anchors.map(linkUrl))];
    if (!urls.length) return;
    const res = await send({ type: 'lookup', urls });
    if (!res.ok || !res.data) return;
    const byUrl = new Map(res.data.map((h) => [urls[h.i], h]));
    for (const a of anchors) {
      const hit = byUrl.get(linkUrl(a));
      if (!hit || !a.isConnected) continue;
      this.attached.set(a, { comments: hit.comments, host: null, hash: hit.hash });
      this.render(a);
    }
  }

  private visible(comments: PublicComment[]): PublicComment[] {
    return sortComments(comments.filter((c) => c.score >= this.ctx.settings.minScore));
  }

  private render(a: HTMLAnchorElement) {
    const entry = this.attached.get(a);
    if (!entry) return;
    if (entry.host) this.markers.remove(entry.host);
    entry.host = null;
    a.style.removeProperty('text-decoration');
    const comments = this.visible(entry.comments);
    if (!comments.length) return;
    const { lang } = this.ctx;
    const mode = this.ctx.settings.mode;
    // The highest-scored note, which the popover lists first, decides the colour.
    const top = comments[0]!;
    const typeNames = [...new Set(comments.map((c) => c.type))].map((code) => typeLabel(lang, code, this.ctx.types));
    const label = `${typeNames.join(', ')} · ${commentsLabel(lang, comments.length)}`;

    if (mode === 'tooltip') {
      a.style.setProperty('text-decoration', `underline dotted ${top.type === 'misleading' ? '#b3261e' : '#8a6a42'}`, 'important');
      if (!a.dataset.tldrHover) {
        a.dataset.tldrHover = '1';
        a.addEventListener('mouseenter', () => {
          const e = this.attached.get(a);
          if (e && this.ctx.settings.mode === 'tooltip') this.popover.hoverOpen(a, this.visible(e.comments), linkUrl(a));
        });
        a.addEventListener('mouseleave', () => this.popover.hoverLeave());
      }
      return;
    }

    const host = el('span', { [HOST_ATTR]: '' });
    const root = host.attachShadow({ mode: SHADOW_MODE });
    root.append(el('style', null, SHADOW_CSS));

    let trigger: HTMLElement;
    if (mode === 'inline') {
      host.style.display = 'block';
      trigger = el(
        'span',
        { class: `strip ${top.type}`, role: 'button', tabindex: '0', dir: dirOf(lang), 'aria-label': label },
        el('b', null, t(lang, 'appName'), ': '),
        el('span', { dir: 'auto' }, top.body),
        comments.length > 1 ? el('span', { class: 'more' }, ' · ', t(lang, 'showMore', { n: comments.length - 1 })) : null,
      );
    } else {
      trigger = el(
        'span',
        { class: 'badge', role: 'button', tabindex: '0', title: label, 'aria-label': `${t(lang, 'appName')}: ${label}` },
      );
      trigger.insertAdjacentHTML('beforeend', logoSvg(18, top.type));
    }
    root.append(trigger);

    // The host lives inside the link: stop the click from navigating or reaching site handlers.
    const stop = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    for (const ev of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart'] as const) {
      host.addEventListener(ev, (e) => e.stopPropagation());
    }
    host.addEventListener('click', (e) => {
      stop(e);
      this.popover.toggle(trigger, this.visible(entry.comments), linkUrl(a));
    });
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        stop(e);
        this.popover.toggle(trigger, this.visible(entry.comments), linkUrl(a));
      }
    });
    host.addEventListener('mouseenter', () => this.popover.hoverOpen(trigger, this.visible(entry.comments), linkUrl(a)));
    host.addEventListener('mouseleave', () => this.popover.hoverLeave());

    if (mode === 'inline') headlineElement(a).append(host);
    else this.markers.add(a, headlineElement(a), host, () => this.attached.delete(a));
    entry.host = host;
  }

  rerender() {
    this.popover.close();
    for (const a of this.attached.keys()) this.render(a);
  }

  removeAll() {
    this.popover.close();
    for (const [a, e] of this.attached) {
      if (e.host) this.markers.remove(e.host);
      a.style.removeProperty('text-decoration');
    }
    this.attached.clear();
  }
}

class Popover {
  private host: HTMLElement | null = null;
  private root: ShadowRoot | null = null;
  private anchor: Element | null = null;
  private pinned = false;
  private openTimer: number | undefined;
  private closeTimer: number | undefined;

  constructor(private ctx: Ctx) {
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
    document.addEventListener('click', (e) => {
      if (this.host && !e.composedPath().includes(this.host)) this.close();
    });
    window.addEventListener('scroll', () => !this.pinned && this.close(), { passive: true });
    window.addEventListener('resize', () => this.close());
  }

  toggle(anchor: Element, comments: PublicComment[], url: string) {
    clearTimeout(this.openTimer);
    if (this.host && this.anchor === anchor && this.pinned) return this.close();
    this.open(anchor, comments, url);
    this.pinned = true;
  }

  hoverOpen(anchor: Element, comments: PublicComment[], url: string) {
    clearTimeout(this.closeTimer);
    if (this.host && this.anchor === anchor) return;
    clearTimeout(this.openTimer);
    this.openTimer = window.setTimeout(() => this.open(anchor, comments, url), 350);
  }

  hoverLeave() {
    clearTimeout(this.openTimer);
    if (this.pinned) return;
    this.closeTimer = window.setTimeout(() => this.close(), 300);
  }

  close() {
    clearTimeout(this.openTimer);
    clearTimeout(this.closeTimer);
    this.host?.remove();
    this.host = this.root = this.anchor = null;
    this.pinned = false;
  }

  private open(anchor: Element, comments: PublicComment[], url: string) {
    this.close();
    const { lang, types } = this.ctx;
    const host = el('div', { [HOST_ATTR]: '' });
    const root = host.attachShadow({ mode: SHADOW_MODE });
    root.append(el('style', null, SHADOW_CSS));
    const listHolder = el('div');
    const pop = el(
      'div',
      { class: 'pop', role: 'dialog', 'aria-label': t(lang, 'appName'), dir: dirOf(lang), lang },
      el(
        'header',
        null,
        el('span', { class: 'logo' }),
        el('span', null, t(lang, 'appName')),
        el('span', { class: 'count' }, commentsLabel(lang, comments.length)),
        el('button', { class: 'tl-link x', type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, '✕'),
      ),
      listHolder,
    );
    pop.querySelector('.logo')!.innerHTML = logoSvg(16);
    root.append(pop);
    host.addEventListener('mouseenter', () => clearTimeout(this.closeTimer));
    host.addEventListener('mouseleave', () => this.hoverLeave());
    host.addEventListener('click', () => (this.pinned = true));

    const draw = (list: ViewerComment[]) => {
      listHolder.replaceChildren(
        renderList(list, {
          lang,
          types,
          signedIn: this.ctx.signedIn,
          url,
          onNeedSignIn: () => {
            const btn = el('button', { class: 'tl-btn', type: 'button', onclick: () => void send({ type: 'openOptions' }) }, t(lang, 'signIn'));
            if (!listHolder.querySelector('.signin')) listHolder.append(el('p', { class: 'tl-note signin' }, btn));
          },
        }),
      );
    };
    draw(comments);
    document.documentElement.append(host);
    this.host = host;
    this.root = root;
    this.anchor = anchor;
    this.position(pop, anchor);

    // Add viewer state (own votes, own comments) — only costs a request when signed in.
    void send({ type: 'state', ids: comments.map((c) => c.id) }).then((r) => {
      if (!r.ok || !r.data || this.root !== root) return;
      const { votes, mine } = r.data;
      if (!Object.keys(votes).length && !mine.length) return;
      draw(comments.map((c) => ({ ...c, myVote: (votes[c.id] ?? 0) as -1 | 0 | 1, mine: mine.includes(c.id) })));
    });
  }

  private position(pop: HTMLElement, anchor: Element) {
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const gap = 6;
    let top = r.bottom + gap;
    if (top + h > innerHeight - 8 && r.top - gap - h > 8) top = r.top - gap - h;
    let left = dirOf(this.ctx.lang) === 'rtl' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, innerWidth - w - 8));
    pop.style.top = `${Math.max(8, top)}px`;
    pop.style.left = `${left}px`;
  }
}
