import { browser } from '#imports';
import { hashNormalized, normalizeUrl, type PublicComment } from '@tldr/shared';

const KEY = 'practiceComments';

type Store = Record<string, PublicComment[]>;

async function load(): Promise<Store> {
  const stored = (await browser.storage.local.get(KEY))[KEY] as Store | undefined;
  return stored && typeof stored === 'object' ? stored : {};
}

export async function practiceHash(url: string): Promise<string | null> {
  const n = normalizeUrl(url);
  return n ? hashNormalized(n) : null;
}

export async function listPractice(url: string): Promise<PublicComment[]> {
  const hash = await practiceHash(url);
  if (!hash) return [];
  return (await load())[hash] ?? [];
}

export async function addPractice(url: string, comment: PublicComment): Promise<string> {
  const hash = await practiceHash(url);
  if (!hash) throw new Error('invalid_url');
  const store = await load();
  store[hash] = [...(store[hash] ?? []).filter((c) => c.id !== comment.id), comment];
  await browser.storage.local.set({ [KEY]: store });
  return hash;
}

export async function mergePractice(url: string, comments: PublicComment[]): Promise<PublicComment[]> {
  const extra = await listPractice(url);
  if (!extra.length) return comments;
  const ids = new Set(comments.map((c) => c.id));
  return [...comments, ...extra.filter((c) => !ids.has(c.id))];
}
