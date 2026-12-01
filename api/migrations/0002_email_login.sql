-- Pending email sign-ins. The address itself is never stored: only HMAC(email:<address>),
-- the same hash a finished sign-in uses for users.provider_sub_hash.
CREATE TABLE email_logins (
  id TEXT PRIMARY KEY,
  sub_hash TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX email_logins_sub ON email_logins(sub_hash, created_at);
CREATE INDEX email_logins_created ON email_logins(created_at);
