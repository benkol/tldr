-- Optional flag: the author submitted a note that started as an AI draft.
-- Community votes still decide whether it stays visible. Default 0 keeps old rows unchanged.
ALTER TABLE comments ADD COLUMN ai_generated INTEGER NOT NULL DEFAULT 0;
