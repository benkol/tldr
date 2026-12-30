import type { Context } from 'hono';
import { articleLang, BloomFilter, BUCKET_PREFIX_LEN, GLOBAL_BOARD, sortComments, toHex } from '@tldr/shared';
import type { BucketPayload, PublicComment } from '@tldr/shared';
import type { AppEnv, Env } from './env';

// ---------- DTOs ----------

export interface CommentJoinRow {
  id: string;
  type: string;
  body: string;
  up: number;
  down: number;
  score: number;
  created_at: number;
  nickname: string | null;
  ai_generated?: number;
}

export const COMMENT_SELECT = `c.id, c.type, c.body, c.up, c.down, c.score, c.created_at, u.nickname, c.ai_generated`;

export function toPublic(r: CommentJoinRow): PublicComment {
  return {
    id: r.id,
    type: r.type,
    body: r.body,
    up: r.up,
    down: r.down,
    score: r.score,
    createdAt: r.created_at,
    author: r.nickname ?? null,
    ...(r.ai_generated ? { aiGenerated: true } : {}),
  };
}

// ---------- Edge cache ----------

/** Serve from the edge cache, or build and store. Only for responses that are identical for everyone. */
export async function cached(c: Context<AppEnv>, key: Request, ttl: number, build: () => Promise<unknown>) {
  const cache = caches.default;
  const hit = await cache.match(key).catch(() => undefined);
  if (hit) return hit;
  const res = new Response(JSON.stringify(await build()), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${ttl}` },
  });
  c.executionCtx.waitUntil(cache.put(key, res.clone()).catch(() => undefined));
  return res;
}

// ---------- Article language ----------

/** Work out the language of articles saved before it was recorded. */
export async function fillArticleLangs(env: Env): Promise<number> {
  const { results } = await env.DB.prepare('SELECT id, normalized_url, title FROM articles WHERE lang IS NULL LIMIT 500')
    .all<{ id: number; normalized_url: string; title: string | null }>();
  if (!results.length) return 0;
  const update = env.DB.prepare('UPDATE articles SET lang = ? WHERE id = ?');
  await env.DB.batch(results.map((a) => update.bind(articleLang(a.normalized_url, a.title), a.id)));
  return results.length;
}

// ---------- Buckets (k-anonymous, edge-cached lookups) ----------

export const BUCKET_TTL = 60;

export function bucketCacheKey(origin: string, prefix: string): Request {
  return new Request(`${origin}/api/v1/bucket/${prefix}`);
}

export async function buildBucket(env: Env, prefix: string): Promise<BucketPayload> {
  // Hex hashes: every hash in the bucket sorts in [prefix, prefix + 'g').
  const { results } = await env.DB.prepare(
    `SELECT a.url_hash, ${COMMENT_SELECT}
       FROM articles a
       JOIN comments c ON c.article_id = a.id AND c.status = 'visible'
       LEFT JOIN users u ON u.id = c.user_id
      WHERE a.url_hash >= ?1 AND a.url_hash < ?2`,
  )
    .bind(prefix, prefix + 'g')
    .all<CommentJoinRow & { url_hash: string }>();
  const articles: Record<string, PublicComment[]> = {};
  for (const r of results) (articles[r.url_hash] ??= []).push(toPublic(r));
  for (const k of Object.keys(articles)) articles[k] = sortComments(articles[k]);
  return { prefix, generatedAt: Date.now(), articles };
}

/** Drop the edge-cached bucket for an article so the next read rebuilds it. */
export async function invalidateBucket(origin: string, urlHash: string): Promise<void> {
  try {
    await caches.default.delete(bucketCacheKey(origin, urlHash.slice(0, BUCKET_PREFIX_LEN)));
  } catch {
    // Cache API is best-effort; TTL bounds staleness anyway.
  }
}

// ---------- Bloom filter ----------

export const FILTER_KEY = 'filter:v1';

export async function markFilterDirty(env: Env): Promise<D1Result> {
  return env.DB.prepare(`UPDATE meta SET value = '1' WHERE key = 'filter_dirty'`).run();
}

export async function rebuildFilter(env: Env): Promise<{ bytes: Uint8Array; etag: string }> {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT a.url_hash AS h FROM articles a
       JOIN comments c ON c.article_id = a.id AND c.status = 'visible'`,
  ).all<{ h: string }>();
  // Leave head-room so the false-positive rate stays low as entries are added between rebuilds.
  const filter = BloomFilter.create(Math.max(1000, Math.ceil(results.length * 1.5)), 0.01);
  for (const r of results) filter.add(r.h);
  const bytes = filter.serialize();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const etag = `"${toHex(digest.slice(0, 8))}"`;
  await env.KV.put(FILTER_KEY, bytes, { metadata: { etag, n: results.length, builtAt: Date.now() } });
  await env.DB.prepare(`UPDATE meta SET value = '0' WHERE key = 'filter_dirty'`).run();
  return { bytes, etag };
}

export async function rebuildFilterIfDirty(env: Env): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT value FROM meta WHERE key = 'filter_dirty'`).first<{ value: string }>();
  if (row?.value !== '1') return false;
  await rebuildFilter(env);
  return true;
}

// ---------- Leaderboard ----------

/** Statements that recompute one user's leaderboard rows (per country + global). */
export function leaderboardStatements(env: Env, userId: string): D1PreparedStatement[] {
  return [
    env.DB.prepare('DELETE FROM leaderboard WHERE user_id = ?1').bind(userId),
    env.DB.prepare(
      `INSERT INTO leaderboard (country, user_id, score, comments)
       SELECT a.country, c.user_id, SUM(c.score), COUNT(*)
         FROM comments c JOIN articles a ON a.id = c.article_id
        WHERE c.user_id = ?1 AND c.status = 'visible'
        GROUP BY a.country, c.user_id`,
    ).bind(userId),
    env.DB.prepare(
      `INSERT INTO leaderboard (country, user_id, score, comments)
       SELECT ?2, c.user_id, SUM(c.score), COUNT(*)
         FROM comments c
        WHERE c.user_id = ?1 AND c.status = 'visible'
        GROUP BY c.user_id`,
    ).bind(userId, GLOBAL_BOARD),
  ];
}

export async function recomputeLeaderboard(env: Env, userId: string | null): Promise<void> {
  if (userId) await env.DB.batch(leaderboardStatements(env, userId));
}

/** Statement that refreshes a comment's vote counters from the votes table. */
export function voteCountStatement(env: Env, commentId: string): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE comments SET
       up = (SELECT COUNT(*) FROM votes WHERE comment_id = ?1 AND value = 1),
       down = (SELECT COUNT(*) FROM votes WHERE comment_id = ?1 AND value = -1),
       score = (SELECT COALESCE(SUM(value), 0) FROM votes WHERE comment_id = ?1)
     WHERE id = ?1`,
  ).bind(commentId);
}
