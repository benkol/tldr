import { Hono } from 'hono';
import type { Context } from 'hono';
import { GLOBAL_BOARD, sortComments } from '@tldr/shared';
import type { ArticlePayload, LeaderboardRow, UserComment, ViewerComment } from '@tldr/shared';
import type { AppEnv } from '../env';
import { getDevice } from '../identity';
import {
  BUCKET_TTL,
  COMMENT_SELECT,
  FILTER_KEY,
  bucketCacheKey,
  buildBucket,
  rebuildFilter,
  toPublic,
  type CommentJoinRow,
} from '../services';
import { ApiError } from '../util';

export const publicRoutes = new Hono<AppEnv>();

/** Serve from the edge cache, or build and store. Only for responses that are identical for everyone. */
async function cached(c: Context<AppEnv>, key: Request, ttl: number, build: () => Promise<unknown>) {
  const cache = caches.default;
  const hit = await cache.match(key).catch(() => undefined);
  if (hit) return hit;
  const res = new Response(JSON.stringify(await build()), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${ttl}` },
  });
  c.executionCtx.waitUntil(cache.put(key, res.clone()).catch(() => undefined));
  return res;
}

publicRoutes.get('/comment-types', (c) =>
  cached(c, new Request(new URL('/api/v1/comment-types', c.req.url)), 3600, async () => {
    const { results } = await c.env.DB.prepare(
      'SELECT code, label_he, label_en, color, sort FROM comment_types WHERE active = 1 ORDER BY sort',
    ).all();
    return { types: results };
  }),
);

publicRoutes.get('/filter', async (c) => {
  const stored = await c.env.KV.getWithMetadata<{ etag: string }>(FILTER_KEY, 'arrayBuffer');
  let bytes: ArrayBuffer | Uint8Array | null = stored.value;
  let etag = stored.metadata?.etag;
  if (!bytes || !etag) ({ bytes, etag } = await rebuildFilter(c.env));
  const headers = {
    ETag: etag,
    'Cache-Control': 'public, max-age=300',
    'Content-Type': 'application/octet-stream',
  };
  if (c.req.header('If-None-Match') === etag) return new Response(null, { status: 304, headers });
  return new Response(bytes, { headers });
});

publicRoutes.get('/bucket/:prefix', (c) => {
  const prefix = c.req.param('prefix');
  if (!/^[0-9a-f]{3}$/.test(prefix)) throw new ApiError(400, 'invalid_prefix');
  return cached(c, bucketCacheKey(new URL(c.req.url).origin, prefix), BUCKET_TTL, () => buildBucket(c.env, prefix));
});

/** Full, uncached view of one article for the popup, including the viewer's own state. */
publicRoutes.get('/article/:hash', async (c) => {
  const hash = c.req.param('hash');
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new ApiError(400, 'invalid_hash');
  const user = c.get('user');
  const device = await getDevice(c, false);
  const article = await c.env.DB.prepare(
    'SELECT id, url_hash, normalized_url, domain, country, title FROM articles WHERE url_hash = ?',
  )
    .bind(hash)
    .first<{ id: number; url_hash: string; normalized_url: string; domain: string; country: string; title: string | null }>();
  c.header('Cache-Control', 'no-store');
  if (!article) return c.json<ArticlePayload>({ article: null, comments: [] });

  const { results } = await c.env.DB.prepare(
    `SELECT ${COMMENT_SELECT}, c.user_id, c.anon_id, v.value AS my_vote
       FROM comments c
       LEFT JOIN users u ON u.id = c.user_id
       LEFT JOIN votes v ON v.comment_id = c.id AND v.user_id = ?2
      WHERE c.article_id = ?1 AND c.status = 'visible'`,
  )
    .bind(article.id, user?.id ?? '')
    .all<CommentJoinRow & { user_id: string | null; anon_id: string | null; my_vote: number | null }>();

  const comments: ViewerComment[] = results.map((r) => ({
    ...toPublic(r),
    mine: Boolean((user && r.user_id === user.id) || (device && r.anon_id === device.id)),
    myVote: (r.my_vote ?? 0) as -1 | 0 | 1,
  }));
  return c.json<ArticlePayload>({
    article: {
      hash: article.url_hash,
      url: article.normalized_url,
      domain: article.domain,
      country: article.country,
      title: article.title,
    },
    comments: sortComments(comments),
  });
});

publicRoutes.get('/leaderboard', (c) => {
  const country = (c.req.query('country') ?? GLOBAL_BOARD).toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(country)) throw new ApiError(400, 'invalid_country');
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit')) || 50));
  const key = new Request(new URL(`/api/v1/leaderboard?country=${country}&limit=${limit}`, c.req.url));
  return cached(c, key, 300, async () => {
    const { results } = await c.env.DB.prepare(
      `SELECT u.nickname, l.score, l.comments
         FROM leaderboard l JOIN users u ON u.id = l.user_id
        WHERE l.country = ? AND u.banned = 0 AND u.nickname IS NOT NULL
        ORDER BY l.score DESC, l.comments DESC, u.created_at ASC
        LIMIT ?`,
    )
      .bind(country, limit)
      .all<Omit<LeaderboardRow, 'rank'>>();
    return { country, rows: results.map((r, i) => ({ rank: i + 1, ...r })) };
  });
});

publicRoutes.get('/leaderboard/countries', (c) =>
  cached(c, new Request(new URL('/api/v1/leaderboard/countries', c.req.url)), 300, async () => {
    const { results } = await c.env.DB.prepare(
      `SELECT country, SUM(comments) AS comments FROM leaderboard
        WHERE country != ? GROUP BY country ORDER BY comments DESC LIMIT 30`,
    )
      .bind(GLOBAL_BOARD)
      .all<{ country: string; comments: number }>();
    return { countries: [GLOBAL_BOARD, ...results.map((r) => r.country)] };
  }),
);

publicRoutes.get('/users/:nickname', async (c) => {
  const nickname = c.req.param('nickname');
  const user = await c.env.DB.prepare(
    'SELECT id, nickname, created_at, banned FROM users WHERE nickname_lower = ?',
  )
    .bind(nickname.toLowerCase())
    .first<{ id: string; nickname: string; created_at: number; banned: number }>();
  if (!user || user.banned) throw new ApiError(404, 'user_not_found');
  const [{ results }, total] = await Promise.all([
    c.env.DB.prepare(
      `SELECT ${COMMENT_SELECT}, c.status, a.normalized_url, a.title, a.domain, a.country
         FROM comments c JOIN articles a ON a.id = c.article_id
         LEFT JOIN users u ON u.id = c.user_id
        WHERE c.user_id = ? AND c.status = 'visible'
        ORDER BY c.created_at DESC LIMIT 200`,
    )
      .bind(user.id)
      .all<CommentJoinRow & { status: UserComment['status']; normalized_url: string; title: string | null; domain: string; country: string }>(),
    c.env.DB.prepare('SELECT score, comments FROM leaderboard WHERE user_id = ? AND country = ?')
      .bind(user.id, GLOBAL_BOARD)
      .first<{ score: number; comments: number }>(),
  ]);
  c.header('Cache-Control', 'public, max-age=60');
  return c.json({
    user: { nickname: user.nickname, createdAt: user.created_at, score: total?.score ?? 0, comments: total?.comments ?? 0 },
    comments: results.map<UserComment>((r) => ({
      ...toPublic(r),
      status: r.status,
      article: { url: r.normalized_url, title: r.title, domain: r.domain, country: r.country },
    })),
  });
});
