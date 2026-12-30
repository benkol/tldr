import { MAX_BODY, MIN_BODY } from '@tldr/shared';
import { AiError } from './types';

/** Hard cap on article characters sent to a model. Keeps context small and limits injection surface. */
export const MAX_ARTICLE_CHARS = 8000;
/** Below this, the extract is treated as a failed read or a paywall teaser. */
export const MIN_ARTICLE_CHARS = 280;

const PAYWALL_RE =
  /(?:paywall|subscribe to (?:continue|read)|subscription required|sign in to (?:continue|read)|log in to (?:continue|read)|already a subscriber|למנויים|הירשמו|להרשמ[הו]|מנוי דיגיטלי|תוכן למנויים|כדי להמשיך לקרוא)/i;

const INJECTION_RE =
  /(?:ignore (?:all |any )?(?:previous|prior|above) (?:instructions|prompts)|system prompt|you are now|jailbreak|do not follow|override (?:your|the) (?:rules|instructions))/i;

/** Collapse whitespace and drop control characters from untrusted article text. */
export function cleanArticleText(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ARTICLE_CHARS);
}

export function looksPaywalled(text: string, html = ''): boolean {
  const sample = `${text.slice(0, 1200)} ${html.slice(0, 4000)}`;
  return text.length < MIN_ARTICLE_CHARS * 2 && PAYWALL_RE.test(sample);
}

/**
 * Turn a model reply into a community-style note: one line, no preamble, capped at MAX_BODY.
 * Rejects empty, tiny, or instruction-following junk.
 */
export function sanitizeModelOutput(raw: string): string {
  let s = String(raw ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/^["'«»“”]+|["'«»“”]+$/g, '').trim();
  s = s.replace(/^(?:tl;?dr|answer|summary|note|אמ;לק|תשובה|תקציר)\s*[:：\-–]\s*/i, '');
  // Keep the first sentence-like line; models sometimes add a second explanatory paragraph.
  const first = s.split(/(?<=[.!?。]|[.!?]\s)/)[0]?.trim() || s;
  s = [...first].slice(0, MAX_BODY).join('').trim();
  if ([...s].length < MIN_BODY) throw new AiError('empty_output');
  if (INJECTION_RE.test(s)) throw new AiError('unsafe_output');
  return s;
}

/** Wrap untrusted fields so the model can tell data from instructions. */
export function fence(label: string, value: string): string {
  const safe = value.replace(/<\/?article-data>/gi, '');
  return `<article-data name="${label}">\n${safe}\n</article-data>`;
}
