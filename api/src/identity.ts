import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv, CommentRow, DeviceRow, UserRow } from './env';
import { ApiError, newId, now, sha256Hex } from './util';

export const SESSION_COOKIE = 'tldr_session';
export const DEVICE_HEADER = 'X-TLDR-Device';
export const SESSION_TTL_MS = 180 * 24 * 3600 * 1000;

/** Resolves the signed-in user (bearer token or cookie) and the anonymous device secret, if any. */
export const identify: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('user', null);
  c.set('sessionTokenHash', null);
  const auth = c.req.header('Authorization');
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : getCookie(c, SESSION_COOKIE);
  if (token && token.length >= 20 && token.length <= 200) {
    const tokenHash = await sha256Hex(token);
    const user = await c.env.DB.prepare(
      `SELECT u.id, u.nickname, u.role, u.banned, u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
      .bind(tokenHash, now())
      .first<UserRow>();
    if (user) {
      c.set('user', user);
      c.set('sessionTokenHash', tokenHash);
    }
  }
  const secret = c.req.header(DEVICE_HEADER);
  c.set('deviceSecret', secret && /^[A-Za-z0-9_-]{32,128}$/.test(secret) ? secret : null);
  await next();
};

export function requireUser(c: Context<AppEnv>, { allowBanned = false } = {}): UserRow {
  const user = c.get('user');
  if (!user) throw new ApiError(401, 'sign_in_required');
  if (user.banned && !allowBanned) throw new ApiError(403, 'banned');
  return user;
}

export function requireAdmin(c: Context<AppEnv>): UserRow {
  const user = requireUser(c);
  if (user.role !== 'admin') throw new ApiError(403, 'admin_only');
  return user;
}

/** Look up (and optionally register) the anonymous device for this request. */
export async function getDevice(c: Context<AppEnv>, create: boolean): Promise<DeviceRow | null> {
  const secret = c.get('deviceSecret');
  if (!secret) return null;
  const secretHash = await sha256Hex('device:' + secret);
  const found = await c.env.DB.prepare('SELECT id, user_id, banned FROM anon_devices WHERE secret_hash = ?')
    .bind(secretHash)
    .first<DeviceRow>();
  if (found || !create) return found;
  const id = newId();
  await c.env.DB.prepare('INSERT OR IGNORE INTO anon_devices (id, secret_hash, created_at) VALUES (?, ?, ?)')
    .bind(id, secretHash, now())
    .run();
  return c.env.DB.prepare('SELECT id, user_id, banned FROM anon_devices WHERE secret_hash = ?')
    .bind(secretHash)
    .first<DeviceRow>();
}

export function isOwner(comment: Pick<CommentRow, 'user_id' | 'anon_id'>, user: UserRow | null, device: DeviceRow | null) {
  return Boolean((user && comment.user_id === user.id) || (device && comment.anon_id && comment.anon_id === device.id));
}
