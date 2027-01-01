import { Hono } from 'hono';
import type { Context } from 'hono';
import { MAX_BODY, MAX_TITLE, MIN_BODY, REPORT_REASONS, articleLang, countryForHost, hashNormalized, hostOf, normalizeUrl } from '@tldr/shared';
import type { ReportReason, ViewerComment } from '@tldr/shared';
import type { AppEnv, CommentRow } from '../env';
import { getDevice, isOwner, requireUser } from '../identity';
import {
  invalidateBucket,
  leaderboardStatements,
  markFilterDirty,
  recomputeLeaderboard,
  voteCountStatement,
} from '../services';
import { ApiError, charLength, cleanText, newId, now, rateLimit, readJson } from '../util';

export const commentRoutes = new Hono<AppEnv>();

/** Auto-hide a comment once this many distinct people report it; a moderator can restore it. */
export const AUTO_HIDE_REPORTS = 5;

const origin = (c: Context<AppEnv>) => new URL(c.req.url).origin;

async function loadComment(c: Context<AppEnv>, id: string) {
  const row = await c.env.DB.prepare(
    `SELECT c.*, a.url_hash FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.id = ?`,
  )
    .bind(id)
    .first<CommentRow & { url_hash: string }>();
  if (!row || row.status === 'deleted') throw new ApiError(404, 'comment_not_found');
  return row;
}

async function validType(c: Context<AppEnv>, type: unknown): Promise<string> {
  if (typeof type !== 'string') throw new ApiError(400, 'invalid_type');
  const ok = await c.env.DB.prepare('SELECT 1 FROM comment_types WHERE code = ? AND active = 1').bind(type).first();
  if (!ok) throw new ApiError(400, 'invalid_type');
  return type;
}

function validBody(raw: unknown): string {
  const body = cleanText(raw);
  const len = charLength(body);
  if (len < MIN_BODY || len > MAX_BODY) throw new ApiError(400, 'invalid_body');
  return body;
}

/** Who is acting: a signed-in user, or an anonymous device (registered on first write). */
async function actor(c: Context<AppEnv>) {
  const user = c.get('user');
  if (user) {
    if (user.banned) throw new ApiError(403, 'banned');
    return { user, device: null, key: `u:${user.id}` };
  }
  if (!c.get('deviceSecret')) throw new ApiError(401, 'device_required');
  // Limit device creation per client IP; the IP is only used as a limiter key, never stored.
  let device = await getDevice(c, false);
  if (!device) {
    await rateLimit(c, `ip:${c.req.header('CF-Connecting-IP') ?? 'local'}`);
    device = await getDevice(c, true);
  }
  if (!device) throw new ApiError(401, 'device_required');
  if (device.banned) throw new ApiError(403, 'banned');
  return { user: null, device, key: `d:${device.id}` };
}

commentRoutes.post('/comments', async (c) => {
  const input = await readJson<{ url?: string; title?: string; clickedTitle?: string | null; type?: string; body?: string; ai?: boolean }>(c);
  const who = await actor(c);
  await rateLimit(c, who.key);

  const normalized = typeof input.url === 'string' ? normalizeUrl(input.url) : null;
  if (!normalized) throw new ApiError(400, 'invalid_url');
  const type = await validType(c, input.type);
  const body = validBody(input.body);
  const title = cleanText(input.title).slice(0, MAX_TITLE) || null;
  const ai = input.ai === true;
  const clickedTitle = cleanText(input.clickedTitle).slice(0, MAX_TITLE) || null;
  const hash = await hashNormalized(normalized);
  const domain = hostOf(normalized);
  const t = now();

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO articles (url_hash, normalized_url, domain, country, title, lang, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(hash, normalized, domain, countryForHost(domain), title, articleLang(normalized, title), t),
    // First comment came without a headline: take it, and the language it shows, from this one.
    c.env.DB.prepare('UPDATE articles SET title = ?1, lang = ?2 WHERE url_hash = ?3 AND title IS NULL AND ?1 IS NOT NULL')
      .bind(title, articleLang(normalized, title), hash),
  ]);
  const article = await c.env.DB.prepare('SELECT id FROM articles WHERE url_hash = ?').bind(hash).first<{ id: number }>();
  if (!article) throw new ApiError(500, 'article_insert_failed');

  const id = newId();
  try {
    await c.env.DB.prepare(
      `INSERT INTO comments (id, article_id, user_id, anon_id, type, body, clicked_title, ai, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, article.id, who.user?.id ?? null, who.device?.id ?? null, type, body, clickedTitle, ai ? 1 : 0, t, t)
      .run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw new ApiError(409, 'already_commented');
    throw e;
  }

  await Promise.all([
    markFilterDirty(c.env),
    invalidateBucket(origin(c), hash),
    recomputeLeaderboard(c.env, who.user?.id ?? null),
  ]);

  const comment: ViewerComment = {
    id, type, body, up: 0, down: 0, score: 0, createdAt: t,
    author: who.user?.nickname ?? null, ai, mine: true, myVote: 0,
  };
  return c.json({ hash, comment }, 201);
});

commentRoutes.patch('/comments/:id', async (c) => {
  const input = await readJson<{ type?: string; body?: string; ai?: boolean }>(c);
  const row = await loadComment(c, c.req.param('id'));
  const user = c.get('user');
  const device = await getDevice(c, false);
  if (!isOwner(row, user, device)) throw new ApiError(403, 'not_owner');
  if (user?.banned || device?.banned) throw new ApiError(403, 'banned');
  await rateLimit(c, user ? `u:${user.id}` : `d:${device!.id}`);

  const type = input.type !== undefined ? await validType(c, input.type) : row.type;
  const body = input.body !== undefined ? validBody(input.body) : row.body;
  // Once AI helped with a comment, editing it by hand doesn't take the label off.
  const ai = input.ai === true || row.ai === 1;
  await c.env.DB.prepare('UPDATE comments SET type = ?, body = ?, ai = ?, updated_at = ? WHERE id = ?')
    .bind(type, body, ai ? 1 : 0, now(), row.id)
    .run();
  await invalidateBucket(origin(c), row.url_hash);
  return c.json({ ok: true, type, body });
});

commentRoutes.delete('/comments/:id', async (c) => {
  const row = await loadComment(c, c.req.param('id'));
  const user = c.get('user');
  const device = await getDevice(c, false);
  if (!isOwner(row, user, device) && user?.role !== 'admin') throw new ApiError(403, 'not_owner');
  // Soft delete, but drop the text: deleting means the words are gone.
  await c.env.DB.prepare(`UPDATE comments SET status = 'deleted', body = '', clicked_title = NULL, updated_at = ? WHERE id = ?`)
    .bind(now(), row.id)
    .run();
  await Promise.all([
    markFilterDirty(c.env),
    invalidateBucket(origin(c), row.url_hash),
    recomputeLeaderboard(c.env, row.user_id),
  ]);
  return c.json({ ok: true });
});

async function vote(c: Context<AppEnv>, value: -1 | 0 | 1) {
  const user = requireUser(c);
  const row = await loadComment(c, c.req.param('id') ?? '');
  if (row.status !== 'visible') throw new ApiError(404, 'comment_not_found');
  const device = await getDevice(c, false);
  if (isOwner(row, user, device)) throw new ApiError(403, 'own_comment');
  await rateLimit(c, `u:${user.id}`);

  const stmts: D1PreparedStatement[] = [
    value === 0
      ? c.env.DB.prepare('DELETE FROM votes WHERE comment_id = ? AND user_id = ?').bind(row.id, user.id)
      : c.env.DB.prepare(
          `INSERT INTO votes (comment_id, user_id, value, created_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (comment_id, user_id) DO UPDATE SET value = excluded.value`,
        ).bind(row.id, user.id, value, now()),
    voteCountStatement(c.env, row.id),
  ];
  if (row.user_id) stmts.push(...leaderboardStatements(c.env, row.user_id));
  await c.env.DB.batch(stmts);

  const counts = await c.env.DB.prepare('SELECT up, down, score FROM comments WHERE id = ?')
    .bind(row.id)
    .first<{ up: number; down: number; score: number }>();
  await invalidateBucket(origin(c), row.url_hash);
  return c.json({ ...counts, myVote: value });
}

commentRoutes.put('/comments/:id/vote', async (c) => {
  const { value } = await readJson<{ value?: number }>(c);
  if (value !== 1 && value !== -1) throw new ApiError(400, 'invalid_vote');
  return vote(c, value);
});

commentRoutes.delete('/comments/:id/vote', (c) => vote(c, 0));

commentRoutes.post('/comments/:id/report', async (c) => {
  const { reason } = await readJson<{ reason?: string }>(c);
  if (!REPORT_REASONS.includes(reason as ReportReason)) throw new ApiError(400, 'invalid_reason');
  const row = await loadComment(c, c.req.param('id'));
  const who = await actor(c);
  if (isOwner(row, who.user, who.device)) throw new ApiError(403, 'own_comment');
  await rateLimit(c, who.key);

  await c.env.DB.batch([
    c.env.DB.prepare('INSERT OR IGNORE INTO reports (comment_id, reporter_key, reason, created_at) VALUES (?, ?, ?, ?)').bind(
      row.id,
      who.key,
      reason,
      now(),
    ),
    c.env.DB.prepare(
      `UPDATE comments SET reports = (SELECT COUNT(*) FROM reports WHERE comment_id = ?1 AND resolved = 0) WHERE id = ?1`,
    ).bind(row.id),
    c.env.DB.prepare(`UPDATE comments SET status = 'hidden' WHERE id = ? AND status = 'visible' AND reports >= ?`).bind(
      row.id,
      AUTO_HIDE_REPORTS,
    ),
  ]);
  const after = await c.env.DB.prepare('SELECT status FROM comments WHERE id = ?').bind(row.id).first<{ status: string }>();
  if (after?.status === 'hidden' && row.status === 'visible') {
    await Promise.all([
      markFilterDirty(c.env),
      invalidateBucket(origin(c), row.url_hash),
      recomputeLeaderboard(c.env, row.user_id),
    ]);
  }
  return c.json({ ok: true });
});
