-- For the website's page of all comments.
-- Language of the article (from its site and headline, never from the comments). NULL = not worked out yet;
-- the cron job fills it in with articleLang().
ALTER TABLE articles ADD COLUMN lang TEXT;
CREATE INDEX articles_lang_missing ON articles(id) WHERE lang IS NULL;
CREATE INDEX comments_newest ON comments(status, created_at, id);
CREATE INDEX comments_score ON comments(status, score, created_at, id);
