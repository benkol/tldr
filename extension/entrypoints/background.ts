import { browser, defineBackground } from '#imports';
import {
  BloomFilter,
  DEFAULT_COMMENT_TYPES,
  bucketOf,
  hashNormalized,
  normalizeUrl,
  type ArticlePayload,
  type BucketPayload,
  type CommentType,
  type Me,
} from '@tldr/shared';
import { API_BASE, openAccount } from '../lib/client';
import { fetchArticle } from '../lib/ai/fetch-article';
import { addPractice, mergePractice } from '../lib/ai/practice';
import { getAiSettings } from '../lib/ai/storage';
import { AiError } from '../lib/ai/types';
import type { AuthState, LookupHit, Msg, Provider, Responses, Result } from '../lib/messages';

const API = `${API_BASE}/api/v1`;
const FILTER_REFRESH_MIN = 15;
/** While the user is browsing, a filter older than this is refreshed before links are checked. */
const FILTER_STALE_MS = 3 * 60_000;
/** How long a posted note is remembered locally; by then the filter has long included it. */
const LOCAL_HIT_TTL_MS = 24 * 3600_000;
const BUCKET_TTL_MS = 60_000;
const TYPES_TTL_MS = 24 * 3600_000;

// ---------- identity ----------

async function deviceSecret(): Promise<string> {
  const { deviceSecret } = await browser.storage.local.get('deviceSecret');
  if (typeof deviceSecret === 'string') return deviceSecret;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await browser.storage.local.set({ deviceSecret: secret });
  return secret;
}

async function token(): Promise<string | null> {
  const { token } = await browser.storage.local.get('token');
  return typeof token === 'string' ? token : null;
}

class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-TLDR-Device': await deviceSecret() };
  const t = await token();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + path, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'omit',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && t && data.error === 'sign_in_required') {
    // Session expired or revoked server-side.
    await browser.storage.local.remove(['token', 'me']);
  }
  if (!res.ok) throw new HttpError(res.status, data.error ?? `http_${res.status}`);
  return data as T;
}

// ---------- filter ----------

let filter: BloomFilter | null = null;
let filterLoading: Promise<void> | null = null;
/** Last refresh attempt, successful or not, so an offline spell doesn't retry on every lookup. */
let filterTriedAt = 0;

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

async function refreshFilter(force = false): Promise<void> {
  const { filterStore } = (await browser.storage.local.get('filterStore')) as {
    filterStore?: { data: string; etag: string; fetchedAt: number };
  };
  if (!filter && filterStore) {
    try {
      filter = BloomFilter.deserialize(unb64(filterStore.data));
    } catch {
      filter = null;
    }
  }
  const fresh = filterStore && Date.now() - filterStore.fetchedAt < FILTER_STALE_MS;
  filterTriedAt = fresh && !force ? filterStore.fetchedAt : Date.now();
  if (filter && fresh && !force) return;
  try {
    const res = await fetch(`${API}/filter`, {
      headers: filterStore && filter ? { 'If-None-Match': filterStore.etag } : {},
      credentials: 'omit',
    });
    if (res.status === 304 && filterStore) {
      await browser.storage.local.set({ filterStore: { ...filterStore, fetchedAt: Date.now() } });
      return;
    }
    if (!res.ok) return;
    const bytes = new Uint8Array(await res.arrayBuffer());
    filter = BloomFilter.deserialize(bytes);
    await browser.storage.local.set({
      filterStore: { data: b64(bytes), etag: res.headers.get('ETag') ?? '', fetchedAt: Date.now() },
    });
  } catch {
    // Offline: keep using what we have.
  }
}

function ensureFilter(): Promise<void> {
  if (filter && Date.now() - filterTriedAt < FILTER_STALE_MS) return Promise.resolve();
  filterLoading ??= refreshFilter().finally(() => (filterLoading = null));
  return filterLoading;
}

// Hashes the user just commented on (hash → when); checked alongside the filter until it includes them.
// Kept in storage because the browser stops this worker, and its memory, after ~30s idle.
async function getLocalHits(): Promise<Record<string, number>> {
  const { localHits } = (await browser.storage.local.get('localHits')) as { localHits?: Record<string, number> };
  return localHits ?? {};
}

async function addLocalHit(hash: string): Promise<void> {
  const now = Date.now();
  const kept = Object.entries(await getLocalHits()).filter(([, at]) => now - at < LOCAL_HIT_TTL_MS);
  await browser.storage.local.set({ localHits: { ...Object.fromEntries(kept), [hash]: now } });
}

// ---------- buckets ----------

const bucketInflight = new Map<string, Promise<BucketPayload | null>>();

async function getBucket(prefix: string): Promise<BucketPayload | null> {
  const key = `bucket:${prefix}`;
  const stored = (await browser.storage.session.get(key))[key] as { at: number; payload: BucketPayload } | undefined;
  if (stored && Date.now() - stored.at < BUCKET_TTL_MS) return stored.payload;
  let p = bucketInflight.get(prefix);
  if (!p) {
    p = fetch(`${API}/bucket/${prefix}`, { credentials: 'omit' })
      .then((r) => (r.ok ? (r.json() as Promise<BucketPayload>) : null))
      .then(async (payload) => {
        if (payload) await browser.storage.session.set({ [key]: { at: Date.now(), payload } });
        return payload;
      })
      .catch(() => null)
      .finally(() => bucketInflight.delete(prefix));
    bucketInflight.set(prefix, p);
  }
  return p;
}

async function dropBucket(hash: string) {
  await browser.storage.session.remove(`bucket:${bucketOf(hash)}`);
}

async function lookup(urls: string[]): Promise<LookupHit[]> {
  const [localHits] = await Promise.all([getLocalHits(), ensureFilter()]);
  const candidates: Array<{ i: number; hash: string }> = [];
  await Promise.all(
    urls.slice(0, 300).map(async (u, i) => {
      const n = normalizeUrl(u);
      if (!n) return;
      const hash = await hashNormalized(n);
      if (hash in localHits || filter?.has(hash)) candidates.push({ i, hash });
    }),
  );
  const prefixes = [...new Set(candidates.map((c) => bucketOf(c.hash)))];
  const buckets = new Map(await Promise.all(prefixes.map(async (p) => [p, await getBucket(p)] as const)));
  const hits: LookupHit[] = [];
  for (const c of candidates) {
    const comments = buckets.get(bucketOf(c.hash))?.articles[c.hash];
    if (comments?.length) hits.push({ i: c.i, hash: c.hash, comments });
  }
  // Practice-mode notes never reach the server; still show them on this device.
  const ai = await getAiSettings();
  if (ai.enabled && ai.practiceMode) {
    for (let i = 0; i < urls.length; i++) {
      const extra = await mergePractice(urls[i]!, []);
      if (!extra.length) continue;
      const existing = hits.find((h) => h.i === i);
      if (existing) existing.comments = await mergePractice(urls[i]!, existing.comments);
      else {
        const hash = await hashOf(urls[i]!);
        if (hash) hits.push({ i, hash, comments: extra });
      }
    }
  }
  return hits;
}

async function hashOf(url: string): Promise<string | null> {
  const n = normalizeUrl(url);
  return n ? hashNormalized(n) : null;
}

// ---------- auth ----------

const PROVIDERS_TTL_MS = 60 * 60_000;

/** Which sign-in buttons to show; cached for an hour so the popup opens instantly. */
async function providers(): Promise<Provider[]> {
  const { providersStore } = (await browser.storage.local.get('providersStore')) as {
    providersStore?: { list: Provider[]; at: number };
  };
  if (providersStore && Date.now() - providersStore.at < PROVIDERS_TTL_MS) return providersStore.list;
  try {
    const res = await fetch(`${API}/auth/providers`, { credentials: 'omit' });
    if (!res.ok) throw new Error(String(res.status));
    const { providers: list } = (await res.json()) as { providers: Provider[] };
    await browser.storage.local.set({ providersStore: { list, at: Date.now() } });
    return list;
  } catch {
    return providersStore?.list ?? ['google'];
  }
}

const EMAIL_PENDING_MS = 15 * 60_000;
type PendingEmail = { id: string; email: string; at: number };

async function pendingEmail(): Promise<PendingEmail | null> {
  const { pendingEmail: p } = (await browser.storage.session.get('pendingEmail')) as { pendingEmail?: PendingEmail };
  return p && Date.now() - p.at < EMAIL_PENDING_MS ? p : null;
}

async function signedOut(): Promise<AuthState> {
  return { me: null, signedIn: false, providers: await providers(), pendingEmail: (await pendingEmail())?.email ?? null };
}

async function emailStart(email: string, lang: 'he' | 'en'): Promise<AuthState> {
  const { id } = await api<{ id: string }>('/auth/email/start', { body: { email, lang } });
  await browser.storage.session.set({ pendingEmail: { id, email: email.trim(), at: Date.now() } });
  return signedOut();
}

async function emailVerify(code: string): Promise<AuthState> {
  const p = await pendingEmail();
  if (!p) throw new HttpError(400, 'code_expired');
  const { token: t } = await api<{ token: string }>('/auth/email/verify', { body: { id: p.id, code, client: 'ext' } });
  await browser.storage.session.remove('pendingEmail');
  await browser.storage.local.set({ token: t });
  await api('/auth/claim-anon', { body: {} }).catch(() => undefined);
  return authState(true);
}

async function authState(refresh = false): Promise<AuthState> {
  const t = await token();
  if (!t) return signedOut();
  const { me } = (await browser.storage.local.get('me')) as { me?: Me };
  if (me && !refresh) return { me, signedIn: true };
  try {
    const res = await api<{ user: Me | null }>('/me');
    if (!res.user) {
      await browser.storage.local.remove(['token', 'me']);
      return signedOut();
    }
    await browser.storage.local.set({ me: res.user });
    return { me: res.user, signedIn: true };
  } catch {
    return { me: me ?? null, signedIn: true };
  }
}

async function signIn(provider: Provider, devUser?: string): Promise<AuthState> {
  const redirect = browser.identity.getRedirectURL();
  const q = new URLSearchParams({ client: 'ext', redirect });
  if (provider === 'dev') q.set('user', devUser || 'dev-user');
  const result = await browser.identity.launchWebAuthFlow({
    url: `${API}/auth/${provider}/start?${q}`,
    interactive: true,
  });
  const fragment = new URLSearchParams(new URL(result ?? '').hash.slice(1));
  const t = fragment.get('token');
  if (!t) throw new HttpError(401, 'oauth_failed');
  await browser.storage.local.set({ token: t });
  // Move this device's anonymous comments to the account.
  await api('/auth/claim-anon', { body: {} }).catch(() => undefined);
  return authState(true);
}

async function signOut(): Promise<AuthState> {
  await api('/auth/logout', { body: {} }).catch(() => undefined);
  await browser.storage.local.remove(['token', 'me']);
  return signedOut();
}

// ---------- comment types ----------

async function commentTypes(): Promise<CommentType[]> {
  const { typesStore } = (await browser.storage.local.get('typesStore')) as {
    typesStore?: { at: number; types: CommentType[] };
  };
  if (typesStore && Date.now() - typesStore.at < TYPES_TTL_MS) return typesStore.types;
  try {
    const { types } = await api<{ types: CommentType[] }>('/comment-types');
    await browser.storage.local.set({ typesStore: { at: Date.now(), types } });
    return types;
  } catch {
    return typesStore?.types ?? DEFAULT_COMMENT_TYPES;
  }
}

// ---------- toolbar badge for the current page ----------

async function pageSeen(url: string, tabId?: number) {
  if (tabId === undefined) return null;
  const hits = await lookup([url]);
  const n = hits[0]?.comments.length ?? 0;
  await browser.action.setBadgeText({ tabId, text: n ? String(n) : '' });
  if (n) await browser.action.setBadgeBackgroundColor({ tabId, color: '#7a5a34' });
  return null;
}

// ---------- router ----------

async function handle(msg: Msg, tabId?: number): Promise<unknown> {
  switch (msg.type) {
    case 'lookup':
      return lookup(msg.urls);
    case 'pageSeen':
      return pageSeen(msg.url, tabId);
    case 'commentTypes':
      return commentTypes();
    case 'article': {
      const hash = await hashOf(msg.url);
      if (!hash) return { hash: null, article: null, comments: [] };
      const payload = { ...(await api<ArticlePayload>(`/article/${hash}`)), hash };
      const ai = await getAiSettings();
      if (ai.enabled && ai.practiceMode) {
        payload.comments = (await mergePractice(msg.url, payload.comments)).map((c) =>
          c.id.startsWith('practice-') ? { ...c, mine: true, myVote: 0 as const } : c,
        );
      }
      return payload;
    }
    case 'post': {
      const ai = await getAiSettings();
      if (ai.enabled && ai.practiceMode) {
        const hash = await hashOf(msg.url);
        if (!hash) throw new HttpError(400, 'invalid_url');
        await addPractice(msg.url, {
          id: `practice-${hash.slice(0, 12)}`,
          type: msg.commentType,
          body: msg.body,
          up: 0,
          down: 0,
          score: 0,
          createdAt: Date.now(),
          author: null,
          aiGenerated: Boolean(msg.aiGenerated),
        });
        await addLocalHit(hash);
        return { hash };
      }
      const res = await api<{ hash: string }>('/comments', {
        body: { url: msg.url, title: msg.title, type: msg.commentType, body: msg.body, aiGenerated: Boolean(msg.aiGenerated) },
      });
      // Bucket first: saving the hit makes open pages look the article up again.
      await dropBucket(res.hash);
      await addLocalHit(res.hash);
      return { hash: res.hash };
    }
    case 'fetchArticle':
      return fetchArticle(msg.url);
    case 'edit': {
      if (msg.id.startsWith('practice-')) {
        const hash = await hashOf(msg.url);
        if (!hash) throw new HttpError(400, 'invalid_url');
        const prev = (await mergePractice(msg.url, []))[0];
        await addPractice(msg.url, {
          id: msg.id,
          type: msg.commentType ?? prev?.type ?? 'clickbait',
          body: msg.body ?? prev?.body ?? '',
          up: 0,
          down: 0,
          score: 0,
          createdAt: prev?.createdAt ?? Date.now(),
          author: null,
          aiGenerated: prev?.aiGenerated,
        });
        return null;
      }
      await api(`/comments/${msg.id}`, { method: 'PATCH', body: { type: msg.commentType, body: msg.body } });
      const h = await hashOf(msg.url);
      if (h) await dropBucket(h);
      return null;
    }
    case 'delete': {
      if (msg.id.startsWith('practice-')) {
        const { practiceComments } = (await browser.storage.local.get('practiceComments')) as {
          practiceComments?: Record<string, unknown>;
        };
        const hash = await hashOf(msg.url);
        if (hash && practiceComments) {
          const next = { ...practiceComments };
          delete next[hash];
          await browser.storage.local.set({ practiceComments: next });
        }
        return null;
      }
      await api(`/comments/${msg.id}`, { method: 'DELETE' });
      const h = await hashOf(msg.url);
      if (h) await dropBucket(h);
      return null;
    }
    case 'vote': {
      const res = msg.value === 0
        ? await api<Responses['vote']>(`/comments/${msg.id}/vote`, { method: 'DELETE' })
        : await api<Responses['vote']>(`/comments/${msg.id}/vote`, { method: 'PUT', body: { value: msg.value } });
      if (msg.url) {
        const h = await hashOf(msg.url);
        if (h) await dropBucket(h);
      }
      return res;
    }
    case 'report':
      await api(`/comments/${msg.id}/report`, { body: { reason: msg.reason } });
      return null;
    case 'state':
      // Only signed-in users have per-viewer state worth a request (votes); skip the call otherwise.
      if (!(await token()) || !msg.ids.length) return { votes: {}, mine: [] };
      return api('/me/state', { body: { ids: msg.ids.slice(0, 100) } });
    case 'auth':
      return authState();
    case 'signIn':
      return signIn(msg.provider, msg.devUser);
    case 'signOut':
      return signOut();
    case 'nickname':
      await api('/auth/nickname', { body: { nickname: msg.nickname } });
      return authState(true);
    case 'emailStart':
      return emailStart(msg.email, msg.lang);
    case 'emailVerify':
      return emailVerify(msg.code);
    case 'emailCancel':
      await browser.storage.session.remove('pendingEmail');
      return signedOut();
    case 'openOptions':
      await openAccount();
      return null;
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void deviceSecret();
    void refreshFilter(true);
  });
  browser.alarms.create('filter', { periodInMinutes: FILTER_REFRESH_MIN });
  browser.alarms.onAlarm.addListener((a) => {
    if (a.name === 'filter') void refreshFilter(true);
  });

  // sendResponse + `return true` works in every browser (promise-returning listeners don't in older Chrome).
  browser.runtime.onMessage.addListener((msg: Msg, sender, sendResponse: (r: Result<unknown>) => void) => {
    handle(msg, sender.tab?.id).then(
      (data) => sendResponse({ ok: true, data }),
      (e) =>
        sendResponse({
          ok: false,
          error: e instanceof HttpError || e instanceof AiError ? e.code : String(e?.message ?? e),
        }),
    );
    return true;
  });
});
