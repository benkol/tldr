import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv, CommentRow } from '../env';
import { requireAdmin } from '../identity';
import { invalidateBucket, markFilterDirty, recomputeLeaderboard } from '../services';
import { ApiError, readJson } from '../util';

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use('/admin/*', async (c, next) => {
  requireAdmin(c);
  c.header('Cache-Control', 'no-store');
  await next();
});

adminRoutes.get('/admin/reports', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.type, c.body, c.status, c.score, c.reports, c.created_at, c.user_id, c.anon_id,
            c.clicked_title, c.ai, u.nickname, a.normalized_url, a.title,
            (SELECT group_concat(r.reason) FROM reports r WHERE r.comment_id = c.id AND r.resolved = 0) AS reasons
       FROM comments c
       JOIN articles a ON a.id = c.article_id
       LEFT JOIN users u ON u.id = c.user_id
      WHERE c.reports > 0 AND c.status != 'deleted'
      ORDER BY c.reports DESC, c.created_at DESC
      LIMIT 200`,
  ).all();
  return c.json({ reports: results });
});

async function load(c: Context<AppEnv>, id: string) {
  const row = await c.env.DB.prepare(
    'SELECT c.*, a.url_hash FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.id = ?',
  )
    .bind(id)
    .first<CommentRow & { url_hash: string }>();
  if (!row) throw new ApiError(404, 'comment_not_found');
  return row;
}

adminRoutes.post('/admin/comments/:id/status', async (c) => {
  const { status } = await readJson<{ status?: string }>(c);
  if (status !== 'visible' && status !== 'hidden') throw new ApiError(400, 'invalid_status');
  const row = await load(c, c.req.param('id'));
  if (row.status === 'deleted') throw new ApiError(400, 'deleted');
  await c.env.DB.prepare('UPDATE comments SET status = ? WHERE id = ?').bind(status, row.id).run();
  await Promise.all([
    markFilterDirty(c.env),
    invalidateBucket(new URL(c.req.url).origin, row.url_hash),
    recomputeLeaderboard(c.env, row.user_id),
  ]);
  return c.json({ ok: true });
});

adminRoutes.post('/admin/comments/:id/dismiss', async (c) => {
  const row = await load(c, c.req.param('id'));
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE reports SET resolved = 1 WHERE comment_id = ?').bind(row.id),
    c.env.DB.prepare('UPDATE comments SET reports = 0 WHERE id = ?').bind(row.id),
  ]);
  return c.json({ ok: true });
});

/** Ban whoever wrote this comment (account or anonymous device) and hide all their comments. */
adminRoutes.post('/admin/comments/:id/ban-author', async (c) => {
  const row = await load(c, c.req.param('id'));
  const { results: affected } = await c.env.DB.prepare(
    `SELECT DISTINCT a.url_hash FROM comments c JOIN articles a ON a.id = c.article_id
      WHERE (c.user_id = ?1 AND ?1 IS NOT NULL) OR (c.anon_id = ?2 AND ?2 IS NOT NULL)`,
  )
    .bind(row.user_id, row.anon_id)
    .all<{ url_hash: string }>();
  const stmts: D1PreparedStatement[] = [];
  if (row.user_id) {
    stmts.push(
      c.env.DB.prepare('UPDATE users SET banned = 1 WHERE id = ?').bind(row.user_id),
      c.env.DB.prepare(`UPDATE comments SET status = 'hidden' WHERE user_id = ? AND status = 'visible'`).bind(row.user_id),
      c.env.DB.prepare('DELETE FROM leaderboard WHERE user_id = ?').bind(row.user_id),
    );
  }
  if (row.anon_id) {
    stmts.push(
      c.env.DB.prepare('UPDATE anon_devices SET banned = 1 WHERE id = ?').bind(row.anon_id),
      c.env.DB.prepare(`UPDATE comments SET status = 'hidden' WHERE anon_id = ? AND status = 'visible'`).bind(row.anon_id),
    );
  }
  if (stmts.length) await c.env.DB.batch(stmts);
  const origin = new URL(c.req.url).origin;
  await Promise.all([markFilterDirty(c.env), ...affected.map((a) => invalidateBucket(origin, a.url_hash))]);
  return c.json({ ok: true });
});
