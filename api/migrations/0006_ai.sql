-- 1 when the author started from an answer suggested by AI; shown next to the comment.
ALTER TABLE comments ADD COLUMN ai INTEGER NOT NULL DEFAULT 0;
