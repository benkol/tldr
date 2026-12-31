import { Hono } from 'hono';
import { mainSite } from '@tldr/shared';
import type { CommentFacets, CommentPage, CommentSort, UserComment } from '@tldr/shared';
import type { AppEnv } from '../env';
import { COMMENT_SELECT, cached, toPublic, type CommentJoinRow } from '../services';
import { ApiError } from '../util';

/** The website's page of every visible comment: filters, search, sorting and paging. */
export const browseRoutes = new Hono<AppEnv>();

export const PAGE_SIZE = 25;
const TTL = 60;

type Bind = string | number;
interface Cursor { score: number; at: number; id: string }

/** Each sort: its ORDER BY, and the condition for rows that come after a cursor. Ties always end at the unique id. */
const SORTS: Record<CommentSort, { order: string; after: (c: Cursor) => [string, Bind[]] }> = {
  new: {
    order: 'c.created_at DESC, c.id DESC',
    after: (c) => ['(c.created_at, c.id) < (?, ?)', [c.at, c.id]],
  },
  old: {
    order: 'c.created_at ASC, c.id ASC',
    after: (c) => ['(c.created_at, c.id) > (?, ?)', [c.at, c.id]],
  },
  top: {
    order: 'c.score DESC, c.created_at DESC, c.id DESC',
    after: (c) => ['(c.score, c.created_at, c.id) < (?, ?, ?)', [c.score, c.at, c.id]],
  },
  low: {
    order: 'c.score ASC, c.created_at DESC, c.id DESC',
    after: (c) => ['(c.score > ? OR (c.score = ? AND (c.created_at, c.id) < (?, ?)))', [c.score, c.score, c.at, c.id]],
  },
};

function parseCursor(raw: string): Cursor {
  const m = /^(-?\d{1,9})_(\d{1,15})_([0-9a-f-]{36})$/.exec(raw);
  if (!m) throw new ApiError(400, 'invalid_cursor');
  return { score: Number(m[1]), at: Number(m[2]), id: m[3] };
}

browseRoutes.get('/comments', (c) => {
  const where = [`c.status = 'visible'`];
  const binds: Bind[] = [];
  const key = new URL('/api/v1/comments', c.req.url);
  /** Read one filter; an empty value means "not filtered". Only known, valid parameters reach the cache key. */
  const filter = (name: string, valid: RegExp, sql: string, bind: (v: string) => Bind = String) => {
    const v = c.req.query(name);
    if (!v) return;
    if (!valid.test(v)) throw new ApiError(400, `invalid_${name}`);
    where.push(sql);
    binds.push(bind(v));
    key.searchParams.set(name, v);
  };

  filter('type', /^[a-z_-]{1,40}$/, 'c.type = ?');
  // The site itself or any of its subdomains.
  filter('site', /^[^\s/]{1,253}$/, `instr('.' || a.domain || '/', '.' || ? || '/') > 0`, (v) => v.toLowerCase());
  filter('lang', /^[a-z]{2,3}$/, 'a.lang = ?');
  filter('from', /^\d{1,15}$/, 'c.created_at >= ?', Number);
  filter('to', /^\d{1,15}$/, 'c.created_at < ?', Number);
  filter('min', /^-?\d{1,9}$/, 'c.score >= ?', Number);

  // Every word must appear in the comment or a headline (the article's or the clicked one). instr, because D1 caps LIKE patterns at 50 bytes.
  const q = (c.req.query('q') ?? '').trim().replace(/\s+/g, ' ').slice(0, 100);
  if (q) {
    for (const word of q.split(' ').slice(0, 8)) {
      const columns = ['c.body', 'a.title', 'c.clicked_title'];
      where.push(`(${columns.map((col) => `instr(lower(COALESCE(${col}, '')), lower(?)) > 0`).join(' OR ')})`);
      binds.push(...columns.map(() => word));
    }
    key.searchParams.set('q', q);
  }

  const sort = c.req.query('sort') || 'new';
  if (!Object.hasOwn(SORTS, sort)) throw new ApiError(400, 'invalid_sort');
  const { order, after } = SORTS[sort as CommentSort];
  key.searchParams.set('sort', sort);

  const pageWhere = [...where];
  const pageBinds = [...binds];
  const rawCursor = c.req.query('cursor');
  if (rawCursor) {
    const [sql, values] = after(parseCursor(rawCursor));
    pageWhere.push(sql);
    pageBinds.push(...values);
    key.searchParams.set('cursor', rawCursor);
  }

  return cached(c, new Request(key), TTL, async (): Promise<CommentPage> => {
    const from = 'FROM comments c JOIN articles a ON a.id = c.article_id';
    const [{ results }, count] = await Promise.all([
      c.env.DB.prepare(
        `SELECT ${COMMENT_SELECT}, a.normalized_url, a.title, a.domain, a.country, c.clicked_title
           ${from} LEFT JOIN users u ON u.id = c.user_id
          WHERE ${pageWhere.join(' AND ')} ORDER BY ${order} LIMIT ${PAGE_SIZE + 1}`,
      )
        .bind(...pageBinds)
        .all<CommentJoinRow & { clicked_title: string | null; normalized_url: string; title: string | null; domain: string; country: string }>(),
      // The total doesn't change between pages, so only the first one counts.
      rawCursor
        ? null
        : c.env.DB.prepare(`SELECT COUNT(*) AS n ${from} WHERE ${where.join(' AND ')}`).bind(...binds).first<{ n: number }>(),
    ]);
    const page = results.slice(0, PAGE_SIZE);
    const last = page.at(-1);
    return {
      total: count?.n ?? null,
      next: results.length > PAGE_SIZE && last ? `${last.score}_${last.created_at}_${last.id}` : null,
      comments: page.map<UserComment>((r) => ({
        ...toPublic(r),
        status: 'visible',
        clickedTitle: r.clicked_title,
        article: { url: r.normalized_url, title: r.title, domain: r.domain, country: r.country },
      })),
    };
  });
});

/** Sites and languages that have comments, with counts, for the filter menus. */
browseRoutes.get('/comments/facets', (c) =>
  cached(c, new Request(new URL('/api/v1/comments/facets', c.req.url)), TTL, async (): Promise<CommentFacets> => {
    const by = (column: 'domain' | 'lang') =>
      c.env.DB.prepare(
        `SELECT a.${column} AS value, COUNT(*) AS count FROM comments c JOIN articles a ON a.id = c.article_id
          WHERE c.status = 'visible' AND a.${column} IS NOT NULL GROUP BY a.${column} ORDER BY count DESC, value LIMIT 2000`,
      ).all<{ value: string; count: number }>();
    const [sites, langs] = await Promise.all([by('domain'), by('lang')]);
    // Subdomains count toward their main site.
    const totals = new Map<string, number>();
    for (const { value, count } of sites.results) totals.set(mainSite(value), (totals.get(mainSite(value)) ?? 0) + count);
    const grouped = [...totals].map(([value, count]) => ({ value, count }));
    grouped.sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : 1));
    return { sites: grouped.slice(0, 300), langs: langs.results };
  }),
);
