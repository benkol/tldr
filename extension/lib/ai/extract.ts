import { cleanArticleText, looksPaywalled, MIN_ARTICLE_CHARS } from './sanitize';
import type { ArticleText } from './types';

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'NAV', 'FOOTER', 'ASIDE', 'FORM', 'IFRAME']);
const BLOCK = new Set(['P', 'H1', 'H2', 'H3', 'LI', 'BLOCKQUOTE', 'FIGCAPTION']);

function visibleText(root: ParentNode): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (SKIP.has(el.tagName)) return;
      if (el.getAttribute('aria-hidden') === 'true') return;
      const cls = el.getAttribute('class') ?? '';
      const paragraphDiv = el.tagName === 'DIV' && /(?:^|\s)(?:text_editor_paragraph|article-?body|paragraph)(?:\s|$)/i.test(cls);
      if (BLOCK.has(el.tagName) || paragraphDiv) {
        const t = el.textContent?.replace(/\s+/g, ' ').trim();
        if (t) parts.push(t);
        return;
      }
    }
    for (const child of node.childNodes) walk(child);
  };
  walk(root as Node);
  return parts.join('\n');
}

function pickRoot(doc: Document): ParentNode {
  const preferred = [
    '[itemprop="articleBody"]',
    '.article-body',
    '.ArticleBodyComponent',
    '.textEditor_container',
    '[role="article"]',
    'main',
  ];
  for (const sel of preferred) {
    const el = doc.querySelector(sel);
    if (el && (el.textContent?.trim().length ?? 0) >= MIN_ARTICLE_CHARS) return el;
  }
  // Comment widgets are often <article> too; skip those and keep the longest real article.
  const articles = [...doc.querySelectorAll('article')].filter((el) => !/comment/i.test(`${el.id} ${el.className}`));
  articles.sort((a, b) => (b.textContent?.length ?? 0) - (a.textContent?.length ?? 0));
  if (articles[0] && (articles[0].textContent?.trim().length ?? 0) >= MIN_ARTICLE_CHARS) return articles[0];
  const paragraphs = [...doc.querySelectorAll('.text_editor_paragraph, p')];
  if (paragraphs.length) return paragraphs[0]!.parentElement ?? doc.body ?? doc.documentElement;
  return doc.body || doc.documentElement;
}

function pageTitle(doc: Document): string | null {
  return (
    doc.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content?.trim() ||
    doc.querySelector('h1')?.textContent?.trim() ||
    doc.title.trim() ||
    null
  );
}

function renderedText(root: ParentNode): string {
  const el = root as HTMLElement;
  return cleanArticleText(el.innerText || root.textContent || '');
}

/** Read the article the user is currently looking at. */
export function extractFromDocument(doc: Document, url: string, source: ArticleText['source']): ArticleText {
  const title = pageTitle(doc);
  const root = pickRoot(doc);
  const structured = cleanArticleText(visibleText(root));
  // Many news sites (ynet among them) put paragraphs in divs, not <p>. Fall back to rendered text.
  const text = structured.length >= MIN_ARTICLE_CHARS ? structured : renderedText(root) || structured;
  const htmlHint = doc.documentElement?.innerHTML?.slice(0, 8000) ?? '';
  const paywalled = looksPaywalled(text, htmlHint);
  return { url, title, text, paywalled, source };
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
}

function collectHtmlBlocks(html: string): string[] {
  const parts: string[] = [];
  const re =
    /<(p|h1|h2|blockquote)\b[^>]*>([\s\S]*?)<\/\1>|<div\b[^>]*class="[^"]*text_editor_paragraph[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  for (const m of html.matchAll(re)) {
    const raw = m[2] ?? m[3] ?? '';
    const t = stripTags(raw).replace(/\s+/g, ' ').trim();
    if (t) parts.push(t);
  }
  return parts;
}

function titleFromHtml(html: string): string | null {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  if (og?.[1]) return decodeEntities(og[1]).trim();
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1?.[1]) return stripTags(h1[1]).replace(/\s+/g, ' ').trim() || null;
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return title?.[1] ? stripTags(title[1]).replace(/\s+/g, ' ').trim() || null : null;
}

/**
 * Parse fetched HTML without DOMParser. The MV3 service worker has no DOMParser,
 * so the background fetch path cannot use document APIs.
 */
export function extractFromHtml(html: string, url: string): ArticleText {
  const title = titleFromHtml(html);
  const blocks = collectHtmlBlocks(html);
  const structured = cleanArticleText(blocks.join('\n'));
  // Prefer the article body region when the page marks it, so comments and nav stay out.
  const bodyRegion =
    html.match(/<(?:div|section|article)[^>]*(?:article-body|ArticleBodyComponent|itemprop=["']articleBody["'])[^>]*>([\s\S]*?)<\/(?:div|section|article)>/i)?.[1] ??
    '';
  const fromBody = cleanArticleText(stripTags(bodyRegion));
  const text =
    structured.length >= MIN_ARTICLE_CHARS
      ? structured
      : fromBody.length >= MIN_ARTICLE_CHARS
        ? fromBody
        : cleanArticleText(stripTags(html));
  const paywalled = looksPaywalled(text, html.slice(0, 8000));
  return { url, title, text, paywalled, source: 'fetch' };
}
