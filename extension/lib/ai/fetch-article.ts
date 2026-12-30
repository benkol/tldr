import { extractFromHtml } from './extract';
import { AiError, type ArticleText } from './types';

const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 12_000;

/** Fetch an article the user asked to summarise. Called only after optional host permission is granted. */
export async function fetchArticle(url: string): Promise<ArticleText> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AiError('bad_url');
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new AiError('bad_url');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(parsed.href, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (res.status === 401 || res.status === 402 || res.status === 403) throw new AiError('paywalled');
    if (!res.ok) throw new AiError('fetch_failed', `http_${res.status}`);
    const ctype = res.headers.get('content-type') ?? '';
    if (ctype && !/html|xml|text\/plain/i.test(ctype)) throw new AiError('fetch_failed', 'not_html');
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) throw new AiError('fetch_failed', 'too_large');
    const html = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    return extractFromHtml(html, parsed.href);
  } catch (e) {
    if (e instanceof AiError) throw e;
    if ((e as { name?: string }).name === 'AbortError') throw new AiError('fetch_timeout');
    throw new AiError('fetch_failed', String((e as Error).message ?? e));
  } finally {
    clearTimeout(timer);
  }
}
