export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  DB: D1Database;
  KV: KVNamespace;
  ASSETS?: Fetcher;
  WRITE_LIMITER?: RateLimiter;
  API_ORIGIN: string;
  DEV_AUTH: string;
  SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  FACEBOOK_APP_ID?: string;
  FACEBOOK_APP_SECRET?: string;
}

export interface UserRow {
  id: string;
  nickname: string | null;
  role: 'user' | 'admin';
  banned: number;
  created_at: number;
}

export interface DeviceRow {
  id: string;
  user_id: string | null;
  banned: number;
}

export interface CommentRow {
  id: string;
  article_id: number;
  user_id: string | null;
  anon_id: string | null;
  type: string;
  body: string;
  up: number;
  down: number;
  score: number;
  reports: number;
  status: 'visible' | 'hidden' | 'deleted';
  created_at: number;
  updated_at: number;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: UserRow | null;
    sessionTokenHash: string | null;
    deviceSecret: string | null;
  };
};
