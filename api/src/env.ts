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
  /** Comma-separated providers to hide even when configured, e.g. "facebook". */
  HIDDEN_PROVIDERS?: string;
  /** Resend API key for email sign-in links (secret). */
  RESEND_API_KEY?: string;
  /** Sender, e.g. "אמ;לק TL;DR <login@benkol.com>". */
  EMAIL_FROM?: string;
  /** Stop sending sign-in emails after this many in 24 hours (Resend free plan: 100/day). */
  EMAIL_DAILY_CAP?: string;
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
  clicked_title: string | null;
  ai: number;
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
