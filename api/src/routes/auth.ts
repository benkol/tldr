import { Hono } from 'hono';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { NICKNAME_RE } from '@tldr/shared';
import type { AppEnv, UserRow } from '../env';
import { SESSION_COOKIE, SESSION_TTL_MS, getDevice, requireUser } from '../identity';
import { invalidateBucket, recomputeLeaderboard } from '../services';
import { ApiError, b64urlDecode, b64urlEncode, hmacHex, newId, now, randomToken, readJson, safeEqual, sessionSecret, sha256Hex } from '../util';

export const authRoutes = new Hono<AppEnv>();

type Provider = 'google' | 'facebook' | 'dev';
type Client = 'ext' | 'web';

interface OAuthState {
  p: Provider;
  client: Client;
  /** Extension redirect URL (identity.getRedirectURL()). */
  redirect?: string;
  /** Website path to return to. */
  ret?: string;
  nonce: string;
  ts: number;
}

const OAUTH_COOKIE = 'tldr_oauth';
const STATE_TTL_MS = 10 * 60 * 1000;
const FB_API = 'https://graph.facebook.com/v21.0';

function providerOf(c: Context<AppEnv>): Provider {
  const p = c.req.param('provider');
  if (p === 'google' || p === 'facebook') return p;
  if (p === 'dev' && c.env.DEV_AUTH === '1') return p;
  throw new ApiError(404, 'unknown_provider');
}

/** Only browser-extension identity redirect URLs are accepted (Chrome/Edge and Firefox). */
export function isExtensionRedirect(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname.endsWith('.chromiumapp.org') || u.hostname.endsWith('.extensions.allizom.org'));
  } catch {
    return false;
  }
}

function safeReturnPath(ret: string | undefined): string {
  return ret && ret.startsWith('/') && !ret.startsWith('//') && !ret.includes('\\') ? ret : '/account/';
}

async function signState(c: Context<AppEnv>, s: OAuthState): Promise<string> {
  const payload = b64urlEncode(new TextEncoder().encode(JSON.stringify(s)));
  return `${payload}.${await hmacHex(sessionSecret(c.env), 'state:' + payload)}`;
}

async function verifyState(c: Context<AppEnv>, raw: string | undefined): Promise<OAuthState> {
  const [payload, sig] = (raw ?? '').split('.');
  if (!payload || !sig || !safeEqual(sig, await hmacHex(sessionSecret(c.env), 'state:' + payload))) {
    throw new ApiError(400, 'invalid_state');
  }
  const s = JSON.parse(new TextDecoder().decode(b64urlDecode(payload))) as OAuthState;
  if (now() - s.ts > STATE_TTL_MS) throw new ApiError(400, 'state_expired');
  if (s.client === 'web' && getCookie(c, OAUTH_COOKIE) !== s.nonce) throw new ApiError(400, 'invalid_state');
  return s;
}

const callbackUrl = (c: Context<AppEnv>, p: Provider) => `${c.env.API_ORIGIN}/api/v1/auth/${p}/callback`;

authRoutes.get('/auth/:provider/start', async (c) => {
  const p = providerOf(c);
  const client: Client = c.req.query('client') === 'ext' ? 'ext' : 'web';
  const redirect = c.req.query('redirect');
  if (client === 'ext' && !isExtensionRedirect(redirect)) throw new ApiError(400, 'invalid_redirect');
  const state: OAuthState = { p, client, redirect, ret: safeReturnPath(c.req.query('return')), nonce: randomToken(16), ts: now() };

  if (client === 'web') {
    setCookie(c, OAUTH_COOKIE, state.nonce, {
      httpOnly: true, secure: c.env.API_ORIGIN.startsWith('https:'), sameSite: 'Lax', path: '/api/v1/auth', maxAge: 600,
    });
  }

  if (p === 'dev') {
    // Development only: sign in as any name without an external provider.
    const user = (c.req.query('user') ?? 'dev-user').slice(0, 40);
    return finishLogin(c, state, `dev:${user}`);
  }

  const signed = await signState(c, state);
  if (p === 'google') {
    if (!c.env.GOOGLE_CLIENT_ID) throw new ApiError(500, 'google_not_configured');
    const q = new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID,
      redirect_uri: callbackUrl(c, p),
      response_type: 'code',
      scope: 'openid',
      state: signed,
      prompt: 'select_account',
    });
    return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
  }
  if (!c.env.FACEBOOK_APP_ID) throw new ApiError(500, 'facebook_not_configured');
  const q = new URLSearchParams({
    client_id: c.env.FACEBOOK_APP_ID,
    redirect_uri: callbackUrl(c, p),
    response_type: 'code',
    scope: 'public_profile',
    state: signed,
  });
  return c.redirect(`https://www.facebook.com/v21.0/dialog/oauth?${q}`);
});

async function googleSubject(c: Context<AppEnv>, code: string): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: c.env.GOOGLE_CLIENT_SECRET ?? '',
      redirect_uri: callbackUrl(c, 'google'),
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) throw new ApiError(401, 'oauth_failed');
  const { id_token } = await res.json<{ id_token?: string }>();
  // The ID token came straight from Google's token endpoint over TLS, so its signature
  // need not be re-verified (OpenID Connect Core §3.1.3.7); we still check iss/aud/exp.
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(id_token?.split('.')[1] ?? ''))) as {
    sub?: string; aud?: string; iss?: string; exp?: number;
  };
  const issOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  if (!claims.sub || claims.aud !== c.env.GOOGLE_CLIENT_ID || !issOk || (claims.exp ?? 0) * 1000 < now()) {
    throw new ApiError(401, 'oauth_failed');
  }
  return claims.sub;
}

async function facebookSubject(c: Context<AppEnv>, code: string): Promise<string> {
  const q = new URLSearchParams({
    client_id: c.env.FACEBOOK_APP_ID ?? '',
    client_secret: c.env.FACEBOOK_APP_SECRET ?? '',
    redirect_uri: callbackUrl(c, 'facebook'),
    code,
  });
  const tokenRes = await fetch(`${FB_API}/oauth/access_token?${q}`);
  if (!tokenRes.ok) throw new ApiError(401, 'oauth_failed');
  const { access_token } = await tokenRes.json<{ access_token?: string }>();
  if (!access_token) throw new ApiError(401, 'oauth_failed');
  const proof = await hmacHex(c.env.FACEBOOK_APP_SECRET ?? '', access_token);
  const meRes = await fetch(`${FB_API}/me?fields=id&access_token=${encodeURIComponent(access_token)}&appsecret_proof=${proof}`);
  if (!meRes.ok) throw new ApiError(401, 'oauth_failed');
  const { id } = await meRes.json<{ id?: string }>();
  if (!id) throw new ApiError(401, 'oauth_failed');
  return id;
}

authRoutes.get('/auth/:provider/callback', async (c) => {
  const p = providerOf(c);
  const state = await verifyState(c, c.req.query('state'));
  if (state.p !== p) throw new ApiError(400, 'invalid_state');
  const code = c.req.query('code');
  if (!code) throw new ApiError(400, 'oauth_cancelled');
  const sub = p === 'google' ? await googleSubject(c, code) : await facebookSubject(c, code);
  return finishLogin(c, state, sub);
});

async function finishLogin(c: Context<AppEnv>, state: OAuthState, subject: string) {
  const subHash = await hmacHex(sessionSecret(c.env), `${state.p}:${subject}`);
  let user = await c.env.DB.prepare('SELECT id, nickname, role, banned, created_at FROM users WHERE provider_sub_hash = ?')
    .bind(subHash)
    .first<UserRow>();
  if (!user) {
    const id = newId();
    await c.env.DB.prepare('INSERT INTO users (id, provider, provider_sub_hash, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, state.p, subHash, now())
      .run();
    user = { id, nickname: null, role: 'user', banned: 0, created_at: now() };
  }

  const token = randomToken(32);
  await c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), user.id, now(), now() + SESSION_TTL_MS)
    .run();

  if (state.client === 'ext') {
    if (!isExtensionRedirect(state.redirect)) throw new ApiError(400, 'invalid_redirect');
    // Token travels in the fragment, which is never sent to any server.
    return c.redirect(`${state.redirect}#token=${encodeURIComponent(token)}`);
  }
  deleteCookie(c, OAUTH_COOKIE, { path: '/api/v1/auth' });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: c.env.API_ORIGIN.startsWith('https:'),
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
  return c.redirect(safeReturnPath(state.ret));
}

authRoutes.post('/auth/nickname', async (c) => {
  const user = requireUser(c);
  const { nickname } = await readJson<{ nickname?: string }>(c);
  const nick = (nickname ?? '').trim().normalize('NFC');
  if (!NICKNAME_RE.test(nick)) throw new ApiError(400, 'nickname_invalid');
  try {
    await c.env.DB.prepare('UPDATE users SET nickname = ?, nickname_lower = ? WHERE id = ?')
      .bind(nick, nick.toLowerCase(), user.id)
      .run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw new ApiError(409, 'nickname_taken');
    throw e;
  }
  return c.json({ nickname: nick });
});

/** Move this device's anonymous comments to the signed-in account. */
authRoutes.post('/auth/claim-anon', async (c) => {
  const user = requireUser(c);
  const device = await getDevice(c, false);
  if (!device) return c.json({ claimed: 0 });

  const { results: affected } = await c.env.DB.prepare(
    `SELECT DISTINCT a.url_hash FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.anon_id = ?`,
  )
    .bind(device.id)
    .all<{ url_hash: string }>();

  const [, moved] = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE anon_devices SET user_id = ? WHERE id = ?').bind(user.id, device.id),
    // Skip articles where the account already has its own comment (one comment per author per article).
    c.env.DB.prepare(
      `UPDATE comments SET user_id = ?1, anon_id = NULL
        WHERE anon_id = ?2 AND NOT EXISTS (
          SELECT 1 FROM comments mine
           WHERE mine.article_id = comments.article_id AND mine.user_id = ?1 AND mine.status != 'deleted')`,
    ).bind(user.id, device.id),
  ]);
  await recomputeLeaderboard(c.env, user.id);
  const origin = new URL(c.req.url).origin;
  await Promise.all(affected.map((a) => invalidateBucket(origin, a.url_hash)));
  return c.json({ claimed: moved.meta.changes ?? 0 });
});

authRoutes.post('/auth/logout', async (c) => {
  const tokenHash = c.get('sessionTokenHash');
  if (tokenHash) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});
