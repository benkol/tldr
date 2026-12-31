/** Works out which headline a clicked link shows. */
import { MAX_TITLE, normalizeUrl } from '@tldr/shared';

/** Shorter link text is more likely "Read more" or a section name than a headline. */
const MIN_HEADLINE = 15;
const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
/** Tags that mark words inside a sentence, such as search terms in a result's title. */
const EMPHASIS = /^(B|EM|I|MARK|STRONG|U)$/;

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const longest = (texts: string[]) => texts.reduce((a, b) => (b.length > a.length ? b : a), '');
/** Link text that is just an address, often cut short: ynet.co.il/news/article/s… */
const ADDRESS = /^(https?:|www\.)|^[^\s/]+\.[^\s/]+\/\S*$/i;
const isHeadline = (s: string) => s.length >= MIN_HEADLINE && !ADDRESS.test(s);

/** The headline of a link, or null when it can't be told. */
export function clickedHeadline(a: HTMLAnchorElement): string | null {
  // A heading is a headline however short it is.
  const heading = a.closest(HEADINGS)
    ? clean(a.textContent)
    : longest([...a.querySelectorAll(HEADINGS)].map((h) => clean(h.textContent)));
  const found =
    heading ||
    [biggestText(a), cardHeading(a), clean(a.getAttribute('aria-label')), longest([...a.querySelectorAll('img')].map((i) => clean(i.alt)))].find(isHeadline);
  return found ? found.slice(0, MAX_TITLE) : null;
}

/** Link previews hold a headline and a longer description: the headline is the one in bigger letters. */
function biggestText(a: HTMLAnchorElement): string {
  let best = { text: '', size: 0 };
  const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    let e = n.parentElement;
    if (!e || !clean(n.textContent)) continue;
    while (e !== a && EMPHASIS.test(e.tagName) && e.parentElement && hasOwnText(e.parentElement)) e = e.parentElement;
    const text = clean(e.textContent);
    if (!isHeadline(text)) continue;
    const size = parseFloat(getComputedStyle(e).fontSize) || 0;
    if (size > best.size || (size === best.size && text.length > best.text.length)) best = { text, size };
  }
  return best.text;
}

const hasOwnText = (e: Element) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && clean(n.textContent));

/** For an image or a "Read more" link: the heading of its card, if the card has just one and it's about the same article. */
function cardHeading(a: HTMLAnchorElement): string {
  const headings = a.closest('article')?.querySelectorAll(HEADINGS);
  if (headings?.length !== 1) return '';
  const link = headings[0]!.closest('a') ?? headings[0]!.querySelector('a');
  return link && normalizeUrl(link.href) !== normalizeUrl(a.href) ? '' : clean(headings[0]!.textContent);
}
