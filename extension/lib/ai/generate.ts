import { browser } from '#imports';
import type { Lang } from '@tldr/shared';
import { send } from '../client';
import { promptNano } from './nano';
import { articleNoteLang, SYSTEM_PROMPT, userPrompt } from './prompt';
import { completeRemote } from './providers';
import { MIN_ARTICLE_CHARS, sanitizeModelOutput } from './sanitize';
import { getAiKeys, getAiSettings } from './storage';
import { AiError, PROVIDER_ORIGINS, type ArticleText } from './types';

async function ensureOrigin(originPattern: string): Promise<void> {
  const have = await browser.permissions.contains({ origins: [originPattern] });
  if (have) return;
  const granted = await browser.permissions.request({ origins: [originPattern] });
  if (!granted) throw new AiError('permission_denied');
}

async function readFromTab(tabId: number | undefined, url: string): Promise<ArticleText | null> {
  if (tabId === undefined || tabId < 0) return null;
  try {
    const fromCs = (await browser.tabs.sendMessage(tabId, { type: 'getArticleText' })) as ArticleText | undefined;
    if (fromCs?.text) return { ...fromCs, url, source: 'tab' };
  } catch {
    /* content script missing or the tab is not a page we inject into */
  }
  return null;
}

/**
 * Prefer the open tab (works with the user's own login / paywall cookies, no extra host permission).
 * If that text is too thin, fetch the article URL after asking for optional host permission for that origin.
 */
export async function readArticle(opts: { tabId?: number; url: string; title: string | null }): Promise<ArticleText> {
  const tab = await readFromTab(opts.tabId, opts.url);
  if (tab && tab.text.length >= MIN_ARTICLE_CHARS && !tab.paywalled) {
    return { ...tab, title: tab.title || opts.title };
  }

  let origin: string;
  try {
    const u = new URL(opts.url);
    if (!/^https?:$/.test(u.protocol)) throw new Error('bad');
    origin = `${u.origin}/*`;
  } catch {
    throw new AiError('bad_url');
  }

  try {
    await ensureOrigin(origin);
    const fetched = await send({ type: 'fetchArticle', url: opts.url });
    if (!fetched.ok || !fetched.data) throw new AiError(fetched.error || 'fetch_failed');
    const article = fetched.data;
    if (article.text.length >= MIN_ARTICLE_CHARS && !article.paywalled) {
      return { ...article, title: article.title || opts.title };
    }
    if (tab && tab.text.length >= MIN_ARTICLE_CHARS) return { ...tab, title: tab.title || opts.title };
    throw new AiError(article.paywalled || tab?.paywalled ? 'paywalled' : 'article_short');
  } catch (e) {
    // The open tab is the better source: keep a usable extract if the network fetch fails.
    if (tab && tab.text.length >= MIN_ARTICLE_CHARS) return { ...tab, title: tab.title || opts.title };
    throw e instanceof AiError ? e : new AiError('fetch_failed', String((e as Error).message ?? e));
  }
}

export async function generateAnswer(opts: {
  tabId?: number;
  url: string;
  title: string | null;
  lang: Lang;
  onProgress?: (loaded: number) => void;
}): Promise<{ body: string; article: ArticleText }> {
  const settings = await getAiSettings();
  if (!settings.enabled) throw new AiError('ai_off');

  const article = await readArticle(opts);
  const noteLang = articleNoteLang(article.url, article.title, article.text, opts.lang);
  const user = userPrompt({ title: article.title, url: article.url, text: article.text, lang: noteLang });

  let raw: string;
  if (settings.provider === 'chrome') {
    raw = await promptNano(SYSTEM_PROMPT, user, opts.onProgress);
  } else {
    await ensureOrigin(PROVIDER_ORIGINS[settings.provider]);
    const keys = await getAiKeys();
    raw = await completeRemote(settings.provider, keys[settings.provider] ?? '', SYSTEM_PROMPT, user);
  }

  if (/^\s*CANNOT_ANSWER\s*$/i.test(raw)) throw new AiError('cannot_answer');
  return { body: sanitizeModelOutput(raw), article };
}
