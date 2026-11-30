import { Hono } from 'hono';
import type { Me, UserComment } from '@tldr/shared';
import type { AppEnv } from '../env';
import { getDevice, requireUser } from '../identity';
import { COMMENT_SELECT, toPublic, type CommentJoinRow } from '../services';
import { ApiError, chunk, isUuid, readJson } from '../util';

export const meRoutes = new Hono<AppEnv>();

meRoutes.get('/me', (c) => {
  const user = c.get('user');
  c.header('Cache-Control', 'no-store');
  const me: Me | null = user ? { id: user.id, nickname: user.nickname, role: user.role } : null;
  return c.json({ user: me, banned: Boolean(user?.banned) });
});

/**
 * Viewer-specific state for comments shown in a popover: own votes and ownership.
 * Public comment data comes from cached buckets; this small call adds what can't be cached.
 */
meRoutes.post('/me/state', async (c) => {
  const { ids } = await readJson<{ ids?: unknown }>(c);
  if (!Array.isArray(ids) || ids.length > 100 || !ids.every((x) => typeof x === 'string' && isUuid(x))) {
    throw new ApiError(400, 'invalid_ids');
  }
  const user = c.get('user');
  const device = await getDevice(c, false);
  const votes: Record<string, number> = {};
  const mine: string[] = [];
  for (const part of chunk(ids as string[], 90)) {
    const marks = part.map(() => '?').join(',');
    if (user) {
      const { results } = await c.env.DB.prepare(
        `SELECT comment_id, value FROM votes WHERE user_id = ? AND comment_id IN (${marks})`,
      )
        .bind(user.id, ...part)
        .all<{ comment_id: string; value: number }>();
      for (const r of results) votes[r.comment_id] = r.value;
    }
    if (user || device) {
      const { results } = await c.env.DB.prepare(
        `SELECT id FROM comments WHERE id IN (${marks}) AND (user_id = ? OR anon_id = ?)`,
      )
        .bind(...part, user?.id ?? '', device?.id ?? '')
        .all<{ id: string }>();
      mine.push(...results.map((r) => r.id));
    }
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ votes, mine });
});

meRoutes.get('/me/comments', async (c) => {
  const user = requireUser(c, { allowBanned: true });
  const { results } = await c.env.DB.prepare(
    `SELECT ${COMMENT_SELECT}, c.status, a.normalized_url, a.title, a.domain, a.country
       FROM comments c JOIN articles a ON a.id = c.article_id
       LEFT JOIN users u ON u.id = c.user_id
      WHERE c.user_id = ? AND c.status != 'deleted'
      ORDER BY c.created_at DESC LIMIT 500`,
  )
    .bind(user.id)
    .all<CommentJoinRow & { status: UserComment['status']; normalized_url: string; title: string | null; domain: string; country: string }>();
  c.header('Cache-Control', 'no-store');
  return c.json({
    comments: results.map<UserComment>((r) => ({
      ...toPublic(r),
      mine: true,
      status: r.status,
      article: { url: r.normalized_url, title: r.title, domain: r.domain, country: r.country },
    })),
  });
});
