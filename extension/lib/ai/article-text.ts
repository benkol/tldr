/** Reads the article in the open page, for the AI answer. Runs in the page, only when the user asks for an answer. */

/** Sites list the full text for search engines; shorter than this is likely only its opening. */
const MIN_LISTED = 400;
const MIN_PARAGRAPH = 30;
const SKIP = 'nav, footer, aside, form, button, script, style, noscript, template, iframe, figure, [aria-hidden="true"], [data-tldr]:not(body)';
const COMMENTS = /comment|talkback|disqus/i;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

export function articleText(): string {
  const summary = clean(document.querySelector<HTMLMetaElement>('meta[property="og:description"]')?.content ?? '');
  const listed = listedText();
  const body = listed.length >= MIN_LISTED ? listed : shownText();
  // The line under the headline often holds the answer, and is rarely part of the article's body.
  return summary && !body.includes(summary) ? `${summary}\n${body}` : body;
}

/** `articleBody` in the page's structured data. */
function listedText(): string {
  let longest = '';
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const body = (node as { articleBody?: unknown }).articleBody;
    if (typeof body === 'string' && body.length > longest.length) longest = body;
    Object.values(node).forEach(visit);
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.textContent ?? ''));
    } catch {
      /* broken data: ignore */
    }
  }
  // Some sites leave their HTML in it.
  return clean(new DOMParser().parseFromString(longest.replace(/<[^>]+>/g, ' '), 'text/html').body.textContent ?? '');
}

function shownText(): string {
  const paragraphs = findParagraphs();
  const lengthIn = (root: Element) => paragraphs.reduce((n, p) => (root.contains(p.block) ? n + p.text.length : n), 0);
  for (const selector of ['[itemprop="articleBody"]', 'article, [role="article"]', 'main, [role="main"]']) {
    const [best] = [...document.querySelectorAll(selector)]
      .map((root) => ({ root, length: lengthIn(root) }))
      .sort((a, b) => b.length - a.length);
    if (best && best.length >= MIN_LISTED) return textOf(paragraphs.filter((p) => best.root.contains(p.block)));
  }
  return textOf(paragraphs);
}

interface Paragraph {
  block: Element;
  text: string;
}

const textOf = (paragraphs: Paragraph[]) => paragraphs.map((p) => p.text).join('\n');

/**
 * Blocks of running text. Many sites use plain <div>s for paragraphs, so go by how text is laid out, not by tag.
 * Blocks that are mostly links are menus and "read also" lists.
 */
function findParagraphs(): Paragraph[] {
  const blocks = new Map<Element, { text: string; linked: number }>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const inline = new Map<Element, boolean>();
  const isInline = (e: Element) => {
    let known = inline.get(e);
    if (known === undefined) inline.set(e, (known = getComputedStyle(e).display.startsWith('inline')));
    return known;
  };
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    const text = n.textContent ?? '';
    if (!parent || !text.trim() || parent.closest(SKIP)) continue;
    let block = parent;
    while (block !== document.body && block.parentElement && isInline(block)) block = block.parentElement;
    const found = blocks.get(block) ?? { text: '', linked: 0 };
    found.text += text;
    if (parent.closest('a')) found.linked += text.trim().length;
    blocks.set(block, found);
  }
  return [...blocks]
    .map(([block, { text, linked }]) => ({ block, text: clean(text), linked }))
    .filter((p) => p.text.length >= MIN_PARAGRAPH && p.linked < p.text.length / 2 && isShown(p.block) && !inComments(p.block));
}

const isShown = (e: Element) => e.getClientRects().length > 0;

/** An element around the whole page may mention comments in its name too; it holds the page's headline. */
function inComments(block: Element): boolean {
  for (let e: Element | null = block; e && e !== document.body; e = e.parentElement) {
    if (COMMENTS.test(`${e.id} ${e.getAttribute('class') ?? ''}`) && !e.querySelector('h1')) return true;
  }
  return false;
}
