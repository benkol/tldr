-- The headline the author clicked to reach the article, if the extension saw the click and they kept it.
-- Per comment, not per article: sites show different headlines for one article, and change them.
ALTER TABLE comments ADD COLUMN clicked_title TEXT;
