import { Hono } from 'hono';
import type { Me, UserComment } from '@tldr/shared';
import type { AppEnv } from '../env';
import { deleteCookie } from 'hono/cookie';
import { SESSION_COOKIE, getDevice, requireUser } from '../identity';
import {
  COMMENT_SELECT,
  invalidateBucket,
  leaderboardStatements,
  markFilterDirty,
  toPublic,
  voteCountStatement,
  type CommentJoinRow,
} from '../services';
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
    `SELECT ${COMMENT_SELECT}, c.status, a.normalized_url, a.title, a.domain, a.country, c.clicked_title
       FROM comments c JOIN articles a ON a.id = c.article_id
       LEFT JOIN users u ON u.id = c.user_id
      WHERE c.user_id = ? AND c.status != 'deleted'
      ORDER BY c.created_at DESC LIMIT 500`,
  )
    .bind(user.id)
    .all<CommentJoinRow & { status: UserComment['status']; clicked_title: string | null; normalized_url: string; title: string | null; domain: string; country: string }>();
  c.header('Cache-Control', 'no-store');
  return c.json({
    comments: results.map<UserComment>((r) => ({
      ...toPublic(r),
      mine: true,
      status: r.status,
      clickedTitle: r.clicked_title,
      article: { url: r.normalized_url, title: r.title, domain: r.domain, country: r.country },
    })),
  });
});

/**
 * Delete the signed-in account and everything tied to it: comments (including anonymous ones
 * moved to the account), votes, reports, leaderboard rows, sessions and linked devices.
 * Votes the user cast are removed and the affected comments re-counted.
 * A banned account keeps only its hashed provider id, so deleting can't be used to undo a ban.
 */
meRoutes.delete('/me', async (c) => {
  const user = requireUser(c, { allowBanned: true });
  const DB = c.env.DB;
  const uid = user.id;

  const voted = (
    await DB.prepare(
      `SELECT v.comment_id AS id, c.user_id AS author FROM votes v JOIN comments c ON c.id = v.comment_id WHERE v.user_id = ?`,
    )
      .bind(uid)
      .all<{ id: string; author: string | null }>()
  ).results;
  const reported = (
    await DB.prepare('SELECT comment_id AS id FROM reports WHERE reporter_key = ?').bind(`u:${uid}`).all<{ id: string }>()
  ).results;
  const touched = (
    await DB.prepare(
      `SELECT DISTINCT a.url_hash FROM articles a JOIN comments c ON c.article_id = a.id
        WHERE c.user_id = ?1 OR c.id IN (SELECT comment_id FROM votes WHERE user_id = ?1)`,
    )
      .bind(uid)
      .all<{ url_hash: string }>()
  ).results;

  const own = `SELECT id FROM comments WHERE user_id = ?1`;
  const stmts: D1PreparedStatement[] = [
    DB.prepare('DELETE FROM votes WHERE user_id = ?1').bind(uid),
    DB.prepare(`DELETE FROM votes WHERE comment_id IN (${own})`).bind(uid),
    DB.prepare(`DELETE FROM reports WHERE comment_id IN (${own})`).bind(uid),
    DB.prepare('DELETE FROM reports WHERE reporter_key = ?').bind(`u:${uid}`),
    DB.prepare('DELETE FROM comments WHERE user_id = ?1').bind(uid),
    DB.prepare('DELETE FROM leaderboard WHERE user_id = ?1').bind(uid),
    DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(uid),
    DB.prepare('DELETE FROM email_logins WHERE sub_hash = (SELECT provider_sub_hash FROM users WHERE id = ?1)').bind(uid),
    DB.prepare('UPDATE anon_devices SET user_id = NULL WHERE user_id = ?1 AND banned = 1').bind(uid),
    DB.prepare(
      'DELETE FROM anon_devices WHERE user_id = ?1 AND id NOT IN (SELECT anon_id FROM comments WHERE anon_id IS NOT NULL)',
    ).bind(uid),
    DB.prepare('UPDATE anon_devices SET user_id = NULL WHERE user_id = ?1').bind(uid),
    user.banned
      ? DB.prepare(`UPDATE users SET nickname = NULL, nickname_lower = NULL, role = 'user' WHERE id = ?1`).bind(uid)
      : DB.prepare('DELETE FROM users WHERE id = ?1').bind(uid),
  ];
  for (const v of voted) if (v.author !== uid) stmts.push(voteCountStatement(c.env, v.id));
  for (const r of reported) {
    stmts.push(
      DB.prepare(`UPDATE comments SET reports = (SELECT COUNT(*) FROM reports WHERE comment_id = ?1 AND resolved = 0) WHERE id = ?1`).bind(r.id),
    );
  }
  const authors = new Set(voted.map((v) => v.author).filter((a): a is string => Boolean(a) && a !== uid));
  for (const a of authors) stmts.push(...leaderboardStatements(c.env, a));
  for (const part of chunk(stmts, 90)) await DB.batch(part);

  const origin = new URL(c.req.url).origin;
  await Promise.all([markFilterDirty(c.env), ...touched.map((t) => invalidateBucket(origin, t.url_hash))]);
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  c.header('Cache-Control', 'no-store');
  return c.json({ ok: true });
});
