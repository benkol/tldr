import { describe, expect, it } from 'vitest';
import { env, exports as workerExports } from 'cloudflare:workers';
const exports = workerExports as unknown as { default: { fetch(req: Request): Promise<Response> } };
import { BloomFilter, hashNormalized, normalizeUrl } from '@tldr/shared';
import type { ArticlePayload, BucketPayload, CommentPage } from '@tldr/shared';
import { fillArticleLangs, rebuildFilterIfDirty } from '../src/services';
import type { Env } from '../src/env';

const E = env as unknown as Env;
const ORIGIN = 'http://localhost:8787';
const ARTICLE = 'https://www.ynet.co.il/news/article/abc123';

interface ReqOpts {
  method?: string;
  body?: unknown;
  token?: string;
  device?: string;
  cookie?: string;
}

async function call(path: string, o: ReqOpts = {}) {
  const headers: Record<string, string> = {};
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (o.token) headers.Authorization = `Bearer ${o.token}`;
  if (o.device) headers['X-TLDR-Device'] = o.device;
  if (o.cookie) headers.Cookie = o.cookie;
  const res = await exports.default.fetch(
    new Request(`${ORIGIN}/api/v1${path}`, {
      method: o.method ?? (o.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
      redirect: 'manual',
    }),
  );
  return res;
}

async function json<T = any>(path: string, o: ReqOpts = {}): Promise<{ status: number; data: T }> {
  const res = await call(path, o);
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

const device = () => 'dev' + crypto.randomUUID().replace(/-/g, '') + 'xxxxxxxx';

async function signIn(name: string, dev?: string, nickname: string | null = name): Promise<string> {
  const res = await call(
    `/auth/dev/start?client=ext&user=${name}&redirect=${encodeURIComponent('https://abcdef.chromiumapp.org/')}`,
  );
  expect(res.status).toBe(302);
  const loc = res.headers.get('Location')!;
  expect(loc.startsWith('https://abcdef.chromiumapp.org/#token=')).toBe(true);
  const token = decodeURIComponent(loc.split('#token=')[1]);
  if (nickname) expect((await json('/auth/nickname', { token, body: { nickname } })).status).toBe(200);
  if (dev) await json('/auth/claim-anon', { token, device: dev, body: {} });
  return token;
}

async function articleHash(url = ARTICLE) {
  return hashNormalized(normalizeUrl(url)!);
}

describe('comments', () => {
  it('lets an anonymous device comment, and finds it via filter + bucket', async () => {
    const d = device();
    expect((await json('/comments', { body: { url: ARTICLE, type: 'clickbait', body: 'He adopted a dog.' } })).status).toBe(401);

    const posted = await json('/comments', {
      device: d,
      body: { url: ARTICLE + '?utm_source=fb&fbclid=xyz', title: 'You won’t believe what he did', type: 'clickbait', body: 'He adopted a dog.' },
    });
    expect(posted.status).toBe(201);
    const hash = await articleHash();
    expect(posted.data.hash).toBe(hash);

    // Filter (rebuilt by cron) contains the article
    expect(await rebuildFilterIfDirty(E)).toBe(true);
    const filterRes = await call('/filter');
    const filter = BloomFilter.deserialize(await filterRes.arrayBuffer());
    expect(filter.has(hash)).toBe(true);
    const etag = filterRes.headers.get('ETag')!;
    expect((await call('/filter', { cookie: '' })).status).toBe(200);
    const notModified = await exports.default.fetch(
      new Request(`${ORIGIN}/api/v1/filter`, { headers: { 'If-None-Match': etag } }),
    );
    expect(notModified.status).toBe(304);

    // Bucket returns the comment without exposing the exact URL being looked up
    const bucket = await json<BucketPayload>(`/bucket/${hash.slice(0, 3)}`);
    expect(bucket.data.articles[hash][0].body).toBe('He adopted a dog.');
    expect(bucket.data.articles[hash][0].author).toBeNull();

    // Same author can't post twice on the same article
    expect((await json('/comments', { device: d, body: { url: ARTICLE, type: 'misleading', body: 'Again' } })).status).toBe(409);

    // Article view marks it as mine for this device only
    const mine = await json<ArticlePayload>(`/article/${hash}`, { device: d });
    expect(mine.data.comments[0].mine).toBe(true);
    expect(mine.data.article?.title).toContain('believe');
    expect(mine.data.article?.country).toBe('IL');
    const other = await json<ArticlePayload>(`/article/${hash}`, { device: device() });
    expect(other.data.comments[0].mine).toBe(false);
  });

  it('keeps the headline each author clicked, until the comment is deleted', async () => {
    const url = `https://www.ynet.co.il/news/article/clicked${Date.now()}`;
    const word = `קליק${Date.now()}`;
    const [a, b] = [device(), device()];
    const first = await json('/comments', { device: a, body: { url, title: 'כותרת הכתבה', clickedTitle: `  ${word}\n בדף הבית `, type: 'clickbait', body: 'AI' } });
    expect(first.status).toBe(201);
    expect((await json('/comments', { device: b, body: { url, title: 'כותרת הכתבה', type: 'clickbait', body: 'AI' } })).status).toBe(201);

    const found = await json<CommentPage>(`/comments?q=${encodeURIComponent(word)}`);
    expect(found.data.comments.map((c) => [c.article.title, c.clickedTitle])).toEqual([['כותרת הכתבה', `${word} בדף הבית`]]);
    const stored = () => E.DB.prepare('SELECT clicked_title FROM comments WHERE article_id = (SELECT id FROM articles WHERE url_hash = ?) ORDER BY clicked_title DESC').bind(first.data.hash).all();
    expect((await stored()).results.map((r) => r.clicked_title)).toEqual([`${word} בדף הבית`, null]);

    expect((await json(`/comments/${first.data.comment.id}`, { method: 'DELETE', device: a })).status).toBe(200);
    expect((await stored()).results.map((r) => r.clicked_title)).toEqual([null, null]);
  });

  it('marks comments that started from an AI answer, and keeps the mark when they are edited', async () => {
    const url = `https://www.ynet.co.il/news/article/ai${Date.now()}`;
    const [a, b] = [device(), device()];
    const withAi = await json('/comments', { device: a, body: { url, type: 'clickbait', body: 'From AI', ai: true } });
    const byHand = await json('/comments', { device: b, body: { url, type: 'clickbait', body: 'By hand', ai: 'yes' } });
    expect([withAi.data.comment.ai, byHand.data.comment.ai]).toEqual([true, false]);
    const marks = async () => {
      const { hash } = withAi.data;
      const { data } = await json<BucketPayload>(`/bucket/${hash.slice(0, 3)}`);
      return Object.fromEntries(data.articles[hash].map((c) => [c.body, c.ai]));
    };
    expect(await marks()).toEqual({ 'From AI': true, 'By hand': false });
    const edit = (id: string, dev: string, body: object) => json(`/comments/${id}`, { method: 'PATCH', device: dev, body });
    expect((await edit(withAi.data.comment.id, a, { body: 'Edited' })).status).toBe(200);
    expect((await edit(byHand.data.comment.id, b, { body: 'Now AI', ai: true })).status).toBe(200);
    expect(await marks()).toEqual({ Edited: true, 'Now AI': true });
  });

  it('validates input', async () => {
    const d = device();
    const bad = [
      { url: 'javascript:alert(1)', type: 'clickbait', body: 'xx' },
      { url: ARTICLE, type: 'nope', body: 'xx' },
      { url: ARTICLE, type: 'clickbait', body: 'x' },
      { url: ARTICLE, type: 'clickbait', body: 'x'.repeat(281) },
    ];
    for (const body of bad) expect((await json('/comments', { device: d, body })).status).toBe(400);
    const notJson = await exports.default.fetch(
      new Request(`${ORIGIN}/api/v1/comments`, { method: 'POST', body: 'url=x', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }),
    );
    expect(notJson.status).toBe(400);
  });

  it('votes: signed-in only, not own, sorted by score then newest', async () => {
    const url = 'https://www.mako.co.il/news/Article-111.htm';
    const hash = await articleHash(url);
    const alice = await signIn('alice');
    const bob = await signIn('bob');
    const carol = await signIn('carol');

    const a = await json('/comments', { token: alice, body: { url, type: 'clickbait', body: 'Alice summary' } });
    const b = await json('/comments', { token: bob, body: { url, type: 'misleading', body: 'Bob summary' } });
    const aId = a.data.comment.id;
    const bId = b.data.comment.id;

    // Newest first while scores tie
    let list = (await json<ArticlePayload>(`/article/${hash}`)).data.comments;
    expect(list.map((x) => x.body)).toEqual(['Bob summary', 'Alice summary']);

    expect((await json(`/comments/${aId}/vote`, { method: 'PUT', device: device(), body: { value: 1 } })).status).toBe(401);
    expect((await json(`/comments/${aId}/vote`, { method: 'PUT', token: alice, body: { value: 1 } })).status).toBe(403);

    const v1 = await json(`/comments/${aId}/vote`, { method: 'PUT', token: bob, body: { value: 1 } });
    expect(v1.data).toMatchObject({ up: 1, down: 0, score: 1, myVote: 1 });
    await json(`/comments/${aId}/vote`, { method: 'PUT', token: carol, body: { value: 1 } });
    await json(`/comments/${bId}/vote`, { method: 'PUT', token: carol, body: { value: -1 } });

    list = (await json<ArticlePayload>(`/article/${hash}`, { token: carol })).data.comments;
    expect(list.map((x) => [x.body, x.score, x.myVote])).toEqual([
      ['Alice summary', 2, 1],
      ['Bob summary', -1, -1],
    ]);

    // Changing and removing a vote keeps counters exact
    const flip = await json(`/comments/${aId}/vote`, { method: 'PUT', token: carol, body: { value: -1 } });
    expect(flip.data).toMatchObject({ up: 1, down: 1, score: 0 });
    const removed = await json(`/comments/${aId}/vote`, { method: 'DELETE', token: carol });
    expect(removed.data).toMatchObject({ up: 1, down: 0, score: 1, myVote: 0 });

    // Viewer state for cached popovers
    const state = await json('/me/state', { token: bob, body: { ids: [aId, bId] } });
    expect(state.data).toEqual({ votes: { [aId]: 1 }, mine: [bId] });

    // Leaderboards: global and the news site's country
    const il = await json(`/leaderboard?country=IL`);
    expect(il.data.rows[0]).toMatchObject({ rank: 1, nickname: 'alice', score: 1 });
    const all = await json(`/leaderboard?country=ALL`);
    expect(all.data.rows.find((r: any) => r.nickname === 'alice').score).toBe(1);
    const us = await json(`/leaderboard?country=US`);
    expect(us.data.rows).toEqual([]);
  });

  it('only the author can edit or delete', async () => {
    const url = 'https://www.maariv.co.il/news/Article-222';
    const alice = await signIn('alice2');
    const bob = await signIn('bob2');
    const { data } = await json('/comments', { token: alice, body: { url, type: 'clickbait', body: 'First' } });
    const id = data.comment.id;
    expect((await json(`/comments/${id}`, { method: 'PATCH', token: bob, body: { body: 'Hacked' } })).status).toBe(403);
    expect((await json(`/comments/${id}`, { method: 'PATCH', token: alice, body: { body: 'Edited', type: 'misleading' } })).status).toBe(200);
    const hash = await articleHash(url);
    expect((await json<ArticlePayload>(`/article/${hash}`)).data.comments[0]).toMatchObject({ body: 'Edited', type: 'misleading' });
    expect((await json(`/comments/${id}`, { method: 'DELETE', token: bob })).status).toBe(403);
    expect((await json(`/comments/${id}`, { method: 'DELETE', token: alice })).status).toBe(200);
    expect((await json<ArticlePayload>(`/article/${hash}`)).data.comments).toEqual([]);
    // After deleting, the author may post again
    expect((await json('/comments', { token: alice, body: { url, type: 'clickbait', body: 'Again' } })).status).toBe(201);
  });

  it('moves anonymous comments to the account on sign-in', async () => {
    const d = device();
    const url = 'https://news.walla.co.il/item/3712345';
    await json('/comments', { device: d, body: { url, type: 'clickbait', body: 'Anon then claimed' } });
    const token = await signIn('dana', d);
    const profile = await json('/users/DANA');
    expect(profile.status).toBe(200);
    expect(profile.data.comments.map((x: any) => x.body)).toEqual(['Anon then claimed']);
    expect(profile.data.comments[0].author).toBe('dana');
    const mine = await json('/me/comments', { token });
    expect(mine.data.comments).toHaveLength(1);
  });

  it('deletes an account with its comments, votes and reports', async () => {
    const url = 'https://www.haaretz.co.il/news/1.999';
    const other = 'https://www.ynet.co.il/news/article/zzz999';
    const hash = await articleHash(url);
    const d = device();
    await json('/comments', { device: d, body: { url: other, type: 'misleading', body: 'Anon, later claimed' } });
    const gone = await signIn('leaver', d);
    const stays = await signIn('stayer');
    const mine = await json('/comments', { token: gone, body: { url, type: 'clickbait', body: 'To be deleted' } });
    const theirs = await json('/comments', { token: stays, body: { url, type: 'clickbait', body: 'Stays here' } });
    await json(`/comments/${mine.data.comment.id}/vote`, { method: 'PUT', token: stays, body: { value: 1 } });
    await json(`/comments/${theirs.data.comment.id}/vote`, { method: 'PUT', token: gone, body: { value: 1 } });
    await json(`/comments/${theirs.data.comment.id}/report`, { token: gone, body: { reason: 'spam' } });

    expect((await json('/me', { method: 'DELETE', device: d })).status).toBe(401);
    expect((await json('/me', { method: 'DELETE', token: gone })).data).toEqual({ ok: true });

    expect((await json('/me', { token: gone })).data.user).toBeNull();
    expect((await json('/users/leaver')).status).toBe(404);
    const list = (await json<ArticlePayload>(`/article/${hash}`)).data.comments;
    expect(list.map((x) => [x.body, x.score])).toEqual([['Stays here', 0]]);
    const otherList = (await json<ArticlePayload>(`/article/${await articleHash(other)}`)).data.comments;
    expect(otherList).toEqual([]);
    const left = await E.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM votes WHERE comment_id = ?1) AS votes, (SELECT reports FROM comments WHERE id = ?1) AS reports`,
    )
      .bind(theirs.data.comment.id)
      .first<{ votes: number; reports: number }>();
    expect(left).toEqual({ votes: 0, reports: 0 });
    const board = await json('/leaderboard?country=ALL');
    expect(board.data.rows.find((r: any) => r.nickname === 'stayer')?.score ?? 0).toBe(0);
    // Signing in again starts a fresh, empty account
    const again = await signIn('leaver', undefined, null);
    expect((await json('/me/comments', { token: again })).data.comments).toEqual([]);
  });

  it('offers only configured sign-in providers', async () => {
    expect((await json('/auth/providers')).data).toEqual({ providers: ['email'] });
    expect((await call('/auth/facebook/start?client=web')).status).toBe(404);
    expect((await call('/auth/google/start?client=web')).status).toBe(404);
  });

  it('signs in with an emailed code or link, storing only a hash of the address', async () => {
    const mail = async (to: string) => JSON.parse((await E.KV.get(`dev-mail:${to}`))!) as { code: string; link: string; lang: string };
    expect((await json('/auth/email/start', { body: { email: 'not-an-email' } })).status).toBe(400);

    const start = await json('/auth/email/start', { body: { email: ' Reader@Example.com ', lang: 'en' } });
    expect(start.status).toBe(200);
    const { code, link, lang } = await mail('reader@example.com');
    expect(code).toMatch(/^\d{6}$/);
    expect(lang).toBe('en');
    expect(link).toBe(`${ORIGIN}/en/account/#login=${start.data.id}.${code}`);

    const wrong = code === '000000' ? '111111' : '000000';
    expect((await json('/auth/email/verify', { body: { id: start.data.id, code: wrong, client: 'ext' } })).data.error).toBe('code_invalid');
    const ok = await json('/auth/email/verify', { body: { id: start.data.id, code, client: 'ext' } });
    expect(ok.status).toBe(200);
    expect((await json('/me', { token: ok.data.token })).data.user).toMatchObject({ nickname: null });
    // Single use
    expect((await json('/auth/email/verify', { body: { id: start.data.id, code, client: 'ext' } })).data.error).toBe('code_expired');

    // Same address (any case) → same account; the web client gets a cookie
    await json('/auth/nickname', { token: ok.data.token, body: { nickname: 'reader' } });
    const again = await json('/auth/email/start', { body: { email: 'reader@example.com' } });
    const res = await call('/auth/email/verify', { body: { id: again.data.id, code: (await mail('reader@example.com')).code } });
    const cookie = res.headers.get('Set-Cookie') ?? '';
    expect(cookie).toContain('HttpOnly');
    expect((await json('/me', { cookie: cookie.split(';')[0] })).data.user.nickname).toBe('reader');

    // Nothing stores the address itself
    const dump = JSON.stringify([
      await E.DB.prepare('SELECT * FROM users').all(),
      await E.DB.prepare('SELECT * FROM email_logins').all(),
    ]);
    expect(dump).not.toContain('reader@example.com');
    expect(dump).not.toContain('example.com');
  });

  it('locks a code after 5 wrong attempts and limits codes per address', async () => {
    const start = await json('/auth/email/start', { body: { email: 'brute@example.com' } });
    const { code } = JSON.parse((await E.KV.get('dev-mail:brute@example.com'))!);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await json('/auth/email/verify', { body: { id: start.data.id, code: wrong } });
    expect((await json('/auth/email/verify', { body: { id: start.data.id, code } })).data.error).toBe('code_expired');
    for (let i = 0; i < 4; i++) expect((await json('/auth/email/start', { body: { email: 'brute@example.com' } })).status).toBe(200);
    expect((await json('/auth/email/start', { body: { email: 'brute@example.com' } })).status).toBe(429);
  });

  it('nicknames are unique (case-insensitive) and validated', async () => {
    await signIn('erez', undefined, 'Erez');
    const t = await signIn('other', undefined, null);
    expect((await json('/auth/nickname', { token: t, body: { nickname: 'erez' } })).status).toBe(409);
    expect((await json('/auth/nickname', { token: t, body: { nickname: 'a' } })).status).toBe(400);
    expect((await json('/auth/nickname', { token: t, body: { nickname: 'יוני_כהן' } })).status).toBe(200);
  });

  it('auto-hides after 5 reports; admins can restore and ban', async () => {
    const url = 'https://www.ynet.co.il/news/article/spam1';
    const hash = await articleHash(url);
    const spammer = await signIn('spammer');
    const { data } = await json('/comments', { token: spammer, body: { url, type: 'clickbait', body: 'Buy pills' } });
    const id = data.comment.id;
    for (let i = 0; i < 5; i++) {
      expect((await json(`/comments/${id}/report`, { device: device(), body: { reason: 'spam' } })).status).toBe(200);
    }
    expect((await json<ArticlePayload>(`/article/${hash}`)).data.comments).toEqual([]);

    const admin = await signIn('mod');
    expect((await json('/admin/reports', { token: admin })).status).toBe(403);
    await E.DB.prepare(`UPDATE users SET role = 'admin' WHERE nickname = 'mod'`).run();
    const reports = await json('/admin/reports', { token: admin });
    expect(reports.data.reports[0]).toMatchObject({ id, reports: 5, status: 'hidden' });

    await json(`/admin/comments/${id}/status`, { token: admin, body: { status: 'visible' } });
    expect((await json<ArticlePayload>(`/article/${hash}`)).data.comments).toHaveLength(1);

    await json(`/admin/comments/${id}/ban-author`, { token: admin, body: {} });
    expect((await json<ArticlePayload>(`/article/${hash}`)).data.comments).toEqual([]);
    expect((await json('/comments', { token: spammer, body: { url: ARTICLE + '/x', type: 'clickbait', body: 'More' } })).status).toBe(403);
  });

  it('web sign-in sets an HttpOnly session cookie and returns to a local path only', async () => {
    const res = await call('/auth/dev/start?client=web&user=webby&return=/en/account/');
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/en/account/');
    const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().find((c: string) => c.startsWith('tldr_session='))!;
    expect(cookie).toContain('HttpOnly');
    const me = await json('/me', { cookie: cookie.split(';')[0] });
    expect(me.data.user).toMatchObject({ nickname: null, role: 'user' });

    const evil = await call('/auth/dev/start?client=web&user=webby&return=//evil.com');
    expect(evil.headers.get('Location')).toBe('/account/');
    const badExt = await call('/auth/dev/start?client=ext&redirect=https://evil.com/');
    expect(badExt.status).toBe(400);
  });

  it('lists all comments with filters, search, sorting and paging', async () => {
    const tag = 'browsetest';
    const site = 'https://www.globes.co.il/news/';
    const list = async (qs: string) => {
      const res = await json(`/comments?${qs}`);
      expect(res.status).toBe(200);
      return res.data as { total: number | null; next: string | null; comments: any[] };
    };
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) {
      const { data } = await json('/comments', {
        device: device(),
        body: { url: `${site}${i}`, title: `למה מפטרים מתכנתים? ${tag}`, type: i % 2 ? 'misleading' : 'clickbait', body: i === 3 ? '100% AI_x' : 'AI' },
      });
      ids.push(data.comment.id);
      // Known dates and scores, with ties, so the order is checkable.
      await E.DB.prepare('UPDATE comments SET created_at = ?, score = ? WHERE id = ?').bind(1000 + i, i % 5, data.comment.id).run();
    }
    await json('/comments', { device: device(), body: { url: 'https://www.ynetnews.com/x', title: `Why fire programmers ${tag}`, type: 'clickbait', body: 'AI' } });

    // Every sort pages through everything exactly once, in order
    const score = (c: any) => c.score as number;
    const at = (c: any) => c.createdAt as number;
    const order: Record<string, (a: any, b: any) => number> = {
      new: (a, b) => at(b) - at(a),
      old: (a, b) => at(a) - at(b),
      top: (a, b) => score(b) - score(a) || at(b) - at(a),
      low: (a, b) => score(a) - score(b) || at(b) - at(a),
    };
    for (const sort of Object.keys(order)) {
      const one = await list(`site=globes.co.il&sort=${sort}`);
      expect([one.total, one.comments.length]).toEqual([30, 25]);
      const two = await list(`site=globes.co.il&sort=${sort}&cursor=${one.next}`);
      expect([two.total, two.next, two.comments.length]).toEqual([null, null, 5]);
      const got = [...one.comments, ...two.comments];
      expect(new Set(got.map((c) => c.id)).size).toBe(30);
      expect(got).toEqual([...got].sort(order[sort]));
    }

    // Language comes from the article, not the comment ("AI" is on both)
    expect((await list(`q=${tag}&lang=he`)).total).toBe(30);
    expect((await list(`q=${tag}&lang=en`)).comments.map((c) => c.article.domain)).toEqual(['ynetnews.com']);

    expect((await list(`q=${tag}&type=misleading`)).total).toBe(15);
    expect((await list(`site=globes.co.il&from=1010&to=1020`)).total).toBe(10);
    expect((await list(`site=globes.co.il&min=4`)).total).toBe(6);
    // Words match in any order across comment and headline; % and _ are ordinary characters
    expect((await list(`q=${encodeURIComponent('ai_X BROWSETEST מתכנתים')}`)).total).toBe(1);
    expect((await list(`q=${encodeURIComponent(`${tag} %`)}`)).total).toBe(1);

    for (const bad of ['sort=x', 'cursor=1', 'min=abc', 'from=yesterday', 'lang=HE']) expect((await call(`/comments?${bad}`)).status).toBe(400);

    // Hidden and deleted comments never show
    await E.DB.prepare(`UPDATE comments SET status = 'hidden' WHERE id = ?`).bind(ids[0]).run();
    await E.DB.prepare(`UPDATE comments SET status = 'deleted' WHERE id = ?`).bind(ids[1]).run();
    expect((await list(`site=globes.co.il&min=0`)).total).toBe(28);

    const facets = await json('/comments/facets');
    expect(facets.data.sites).toContainEqual({ value: 'globes.co.il', count: 28 });
    expect(facets.data.langs.find((l: any) => l.value === 'he').count).toBeGreaterThanOrEqual(28);
  });

  it('groups subdomains under the main site', async () => {
    for (const host of ['www.themarker.com', 'finance.themarker.com', 'notthemarker.com', 'themarker.com.evil.net']) {
      await json('/comments', { device: device(), body: { url: `https://${host}/a`, type: 'clickbait', body: 'AI' } });
    }
    const domains = async (site: string) =>
      (await json(`/comments?site=${site}`)).data.comments.map((c: any) => c.article.domain).sort();
    expect(await domains('themarker.com')).toEqual(['finance.themarker.com', 'themarker.com']);
    expect(await domains('finance.themarker.com')).toEqual(['finance.themarker.com']);
    await caches.default.delete(new Request(`${ORIGIN}/api/v1/comments/facets`));
    const { sites } = (await json('/comments/facets')).data;
    expect(sites).toContainEqual({ value: 'themarker.com', count: 2 });
    expect(sites.some((s: any) => s.value === 'finance.themarker.com')).toBe(false);
  });

  it('fills in the language of older articles', async () => {
    await E.DB.prepare(
      `INSERT INTO articles (url_hash, normalized_url, domain, country, title, created_at) VALUES ('old1', 'ynet.co.il/old1', 'ynet.co.il', 'IL', NULL, 1)`,
    ).run();
    expect(await fillArticleLangs(E)).toBe(1);
    expect(await E.DB.prepare(`SELECT lang FROM articles WHERE url_hash = 'old1'`).first('lang')).toBe('he');
    expect(await fillArticleLangs(E)).toBe(0);
  });
});
