import { Hono } from 'hono';
import type { AppEnv, Env } from './env';
import { identify } from './identity';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { browseRoutes } from './routes/browse';
import { commentRoutes } from './routes/comments';
import { meRoutes } from './routes/me';
import { publicRoutes } from './routes/public';
import { fillArticleLangs, rebuildFilterIfDirty } from './services';
import { ApiError } from './util';

export const app = new Hono<AppEnv>().basePath('/api/v1');

app.onError((err, c) => {
  if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
  console.error(err);
  return c.json({ error: 'internal' }, 500);
});
app.notFound((c) => c.json({ error: 'not_found' }, 404));

// Cookie-authenticated writes must be JSON: cross-site HTML forms can't send that without a CORS preflight.
app.use('*', async (c, next) => {
  const m = c.req.method;
  if ((m === 'POST' || m === 'PUT' || m === 'PATCH') && !c.req.header('Content-Type')?.includes('application/json')) {
    throw new ApiError(400, 'json_required');
  }
  await next();
});
app.use('*', identify);

app.route('/', publicRoutes);
app.route('/', browseRoutes);
app.route('/', commentRoutes);
app.route('/', meRoutes);
app.route('/', authRoutes);
app.route('/', adminRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return app.fetch(request, env, ctx);
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      Promise.all([
        rebuildFilterIfDirty(env),
        fillArticleLangs(env),
        env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(Date.now()).run(),
        env.DB.prepare('DELETE FROM email_logins WHERE created_at < ?').bind(Date.now() - 24 * 60 * 60 * 1000).run(),
      ]),
    );
  },
} satisfies ExportedHandler<Env>;
