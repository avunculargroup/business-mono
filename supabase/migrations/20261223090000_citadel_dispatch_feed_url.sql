-- Citadel Dispatch was added with its show page on Podhome as the feed URL,
-- so every podcast ingest since June 2026 parsed an HTML page and failed
-- ("Attribute without value"). Point it at the show's RSS feed, the address
-- the show page lists under "Show RSS Feed". A no-op in any database without
-- this row.
UPDATE news_sources
SET feed_url = 'https://serve.podhome.fm/rss/c90e609a-df1e-596a-bd5e-57bcc8aad6cc'
WHERE id = 'c2977ac6-c30a-4e54-8f45-a36bb2149b90'
  AND feed_url = 'https://serve.podhome.fm/CitadelDispatch';
