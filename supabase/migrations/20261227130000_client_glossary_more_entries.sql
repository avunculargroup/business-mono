-- Glossary: ten more entries
--
-- Drafts for Lex review in HQ (/compliance), the same way the first eight
-- arrived in 20261227120000_client_glossary.sql. Each link was opened and read
-- on 27 Dec 2026 and lands as proposed, so a founder approves each one before a
-- client sees it. Every link sits on an approved publisher's site.
--
-- Nothing here touches an entry a founder has already edited: entries insert
-- with ON CONFLICT DO NOTHING, and the two older entries below only gain a
-- related slug when they don't list it yet.

INSERT INTO client_glossary_entries (slug, term, category, summary, body, aliases, metric_keys, related_slugs)
VALUES
(
  'hash-rate', 'Hash rate', 'bitcoin',
  'How many guesses per second all Bitcoin miners make together while searching for the next block.',
  E'Miners compete to add the next block by running the SHA-256 hash function over and over, each time with a slightly different input, until one result falls below a target the network sets. Every attempt is one hash, and the hash rate counts them across the whole network.\n\n## How Minute shows it\n\nMinute shows the average over the last seven days, from mempool.space, in exahashes per second (EH/s). One exahash is a billion billion hashes. A single day can swing with luck, so the seven-day average gives the steadier picture.\n\n## Why it is watched\n\nA higher hash rate means more computing power would be needed to rewrite recent blocks, so it is often read as a measure of how costly the network is to attack. It rises as miners plug in new machines and falls when they switch older ones off.',
  ARRAY['hash rate', 'hashrate', 'hash power', 'hashing power'],
  ARRAY['hash_rate'],
  ARRAY['mining-difficulty', 'halving']
),
(
  'mining-difficulty', 'Mining difficulty', 'bitcoin',
  'How hard it is to find a valid Bitcoin block, reset every 2,016 blocks so blocks keep arriving about every ten minutes.',
  E'Every 2,016 blocks, about two weeks, each node on the network looks at how long those blocks took to find. If they came faster than ten minutes on average, the difficulty goes up. If they came slower, it goes down.\n\n## How Minute shows it\n\nMinute shows the current difficulty and an estimate of the next adjustment as a percentage, both from mempool.space. The estimate is worked out from how quickly blocks have arrived since the last adjustment, so it moves day to day until the adjustment happens.\n\n## Why it matters\n\nThe adjustment is how Bitcoin keeps its issuance on schedule whatever the hash rate does. When more miners join, blocks would come faster, and the next adjustment makes each one harder to find again.',
  ARRAY['mining difficulty', 'difficulty adjustment', 'difficulty adjustments', 'network difficulty'],
  ARRAY['difficulty', 'next_difficulty_adjustment'],
  ARRAY['hash-rate', 'halving']
),
(
  'halving', 'Halving', 'bitcoin',
  'The point, every 210,000 blocks, where the number of new bitcoin paid to miners for each block is cut in half.',
  E'The reward for each new block started at 50 bitcoin in 2009. It fell to 25 in 2012, 12.5 in 2016, 6.25 in 2020 and 3.125 in April 2024. The next halving is expected in 2028. Because the halving is counted in blocks, its exact date depends on how quickly blocks are found.\n\n## Why it matters\n\nThe halving is what caps the supply just under 21 million bitcoin. Each one halves the pace at which new bitcoin enter circulation. Miners also collect transaction fees, which the halving does not change, so their income after a halving depends on fees and on the price.\n\nThe last halving is estimated to fall around 2140, after which miners would earn fees alone.',
  ARRAY['halving', 'halvings', 'halvening', 'block reward', 'block subsidy'],
  ARRAY[]::TEXT[],
  ARRAY['mining-difficulty', '200-week-moving-average']
),
(
  'mvrv-ratio', 'MVRV ratio', 'indicators',
  'Bitcoin''s market value divided by its realised value, the value of each bitcoin at the price it last moved.',
  E'Market value is today''s price times the number of bitcoin in existence. Realised value counts each bitcoin at the price it had when it last moved on the blockchain, which comes close to what holders paid for their bitcoin in total.\n\nA ratio above 1.0 means the market values bitcoin above that total cost, so holders are, on average, in profit. Below 1.0 they are, on average, at a loss.\n\n## How it is worked out\n\n`(BTC/USD price × bitcoin supply) ÷ realised cap`\n\nMinute works it out itself, with realised cap from BGeometrics and supply from Coin Metrics. Dividing both values by the supply leaves the ratio unchanged, so it is also the price divided by the realised price.',
  ARRAY['MVRV', 'MVRV ratio', 'market value to realised value', 'market value to realized value'],
  ARRAY['mvrv'],
  ARRAY['realised-price', 'mayer-multiple']
),
(
  'realised-price', 'Realised price', 'indicators',
  'The average price at which every bitcoin in existence last moved on the blockchain.',
  E'Realised capitalisation values each bitcoin at the price it had when it last moved, then adds them all up. Dividing that total by the number of bitcoin gives the realised price, a rough average cost for all holders together.\n\n## How it is worked out\n\n`realised cap ÷ bitcoin supply`\n\nMinute takes realised cap from BGeometrics and supply from Coin Metrics, and shows both in US dollars.\n\n## Reading it\n\nWhen the market price is above the realised price, holders as a group are in profit on paper. The realised price moves slowly, because only bitcoin that change hands shift it.',
  ARRAY['realised price', 'realized price', 'realised cap', 'realized cap', 'realised capitalisation', 'realized capitalization'],
  ARRAY['realised_price', 'realised_cap'],
  ARRAY['mvrv-ratio']
),
(
  '50-day-moving-average', '50-day moving average', 'indicators',
  'The average of bitcoin''s last 50 daily closing prices, and how it sits against the 200-day average.',
  E'Like the 200-day average, it adds each new close and drops the oldest, but over a shorter window, so it follows the price more closely.\n\n## Crosses\n\nWhen the 50-day average moves above the 200-day average, chart readers call it a golden cross. When it moves below, they call it a death cross. Both describe what prices have already done. Minute shows how far apart the two averages are as a percentage.\n\n## How it is worked out\n\n`sum of the last 50 BTC/USD daily closes ÷ 50`',
  ARRAY['50-day moving average', '50-day average', '50-day MA', '50d MA', 'golden cross', 'death cross'],
  ARRAY['ma_50d', 'ma_cross', 'ma_cross_spread_pct'],
  ARRAY['200-day-moving-average', 'mayer-multiple']
),
(
  'spot-bitcoin-etfs', 'Spot bitcoin ETFs', 'treasury',
  'Exchange-traded funds that hold bitcoin directly and trade on a stock exchange.',
  E'Buying a share of a spot bitcoin ETF gives exposure to bitcoin''s price through an ordinary brokerage account. The fund holds the bitcoin with a custodian, so the shareholder holds no keys of their own.\n\nThe US Securities and Exchange Commission approved the first US spot bitcoin ETFs on 10 January 2024, and they began trading the next day.\n\n## Flows\n\nWhen investors put money in, the fund creates new shares and buys bitcoin. When they take money out, it redeems shares and sells. Net flow is the dollars in minus the dollars out for a day. Minute shows daily net flow, the run of days flowing the same way, and total net assets across the US funds, from SoSoValue.',
  ARRAY['spot bitcoin ETF', 'spot bitcoin ETFs', 'bitcoin ETF', 'bitcoin ETFs', 'spot ETF', 'spot ETFs', 'ETF flows', 'ETF inflows', 'ETF outflows'],
  ARRAY['etf_net_flow', 'etf_flow_streak', 'etf_net_assets'],
  ARRAY[]::TEXT[]
),
(
  'fear-and-greed-index', 'Fear & Greed Index', 'indicators',
  'A daily score from 0 to 100 that sums up the mood of the bitcoin market.',
  E'Zero is extreme fear and 100 is extreme greed. Minute shows the Bitcoin Fear & Greed Index published by Alternative.me, which updates once a day.\n\n## What goes into it\n\nAlternative.me says it combines volatility (25%), market momentum and volume (25%), social media (15%), bitcoin''s share of the whole digital-asset market (10%) and Google search trends (10%). A further 15% from surveys is paused. The index describes the mood of recent trading. It is not a forecast.',
  ARRAY['Fear & Greed', 'Fear and Greed', 'Fear & Greed Index', 'Fear and Greed Index'],
  ARRAY['fear_greed'],
  ARRAY[]::TEXT[]
),
(
  'federal-funds-rate', 'Federal funds rate', 'macro',
  'The interest rate US banks charge each other to borrow overnight, steered by the Federal Reserve.',
  E'The Federal Open Market Committee sets a target range for the rate, a quarter of a percentage point wide, at eight scheduled meetings a year. It keeps the rate inside that range mainly through the interest it pays banks on their reserves.\n\nChanges to the range flow through to other short-term interest rates, and from there to borrowing, spending, jobs and inflation across the US economy.\n\n## How Minute shows it\n\nMinute shows the effective rate, the rate banks actually paid, as a monthly average from the St. Louis Fed''s FRED database.',
  ARRAY['federal funds rate', 'fed funds rate', 'fed funds', 'federal funds', 'FOMC'],
  ARRAY['macro:fed_funds'],
  ARRAY['rba-cash-rate', 'us-dollar-index']
),
(
  'us-dollar-index', 'US dollar index', 'macro',
  'A measure of the US dollar''s value against the currencies of the countries the US trades with most.',
  E'When the index rises, a US dollar buys more of those currencies. When it falls, it buys less.\n\n## Which index Minute uses\n\nMinute shows the Federal Reserve''s Nominal Broad U.S. Dollar Index, read from FRED. It weighs about two dozen currencies by each country''s share of US trade in goods and services, and it was set to 100 in January 2006.\n\nThe index most often called DXY is a different one, run by ICE, that compares the dollar with six major currencies, led by the euro. The two usually move in the same direction, but their levels differ.',
  ARRAY['US dollar index', 'U.S. dollar index', 'dollar index', 'broad dollar index', 'DXY'],
  ARRAY['macro:dxy'],
  ARRAY['federal-funds-rate']
)
ON CONFLICT (slug) DO NOTHING;

-- The older entries point at their new neighbours.
UPDATE client_glossary_entries
SET related_slugs = related_slugs || ARRAY['50-day-moving-average']
WHERE slug = '200-day-moving-average' AND NOT ('50-day-moving-average' = ANY (related_slugs));

UPDATE client_glossary_entries
SET related_slugs = related_slugs || ARRAY['federal-funds-rate']
WHERE slug = 'rba-cash-rate' AND NOT ('federal-funds-rate' = ANY (related_slugs));

INSERT INTO client_glossary_links (entry_id, kind, title, url, source_name, length_note, checked_at, sort_order)
SELECT e.id, l.kind, l.title, l.url, l.source_name, l.length_note, TIMESTAMPTZ '2026-12-27 12:00:00+11', l.sort_order
FROM (VALUES
  ('hash-rate', 'article', 'How SHA256 And Mining Protect The Bitcoin Network',
     'https://bitcoinmagazine.com/technical/how-mining-protects-the-bitcoin-network',
     'Bitcoin Magazine', '17 min read', 0),
  ('mining-difficulty', 'article', 'How SHA256 And Mining Protect The Bitcoin Network',
     'https://bitcoinmagazine.com/technical/how-mining-protects-the-bitcoin-network',
     'Bitcoin Magazine', '17 min read', 0),
  ('mining-difficulty', 'article', 'Bitcoin''s Programmed Security: Part Two',
     'https://www.fidelitydigitalassets.com/research-and-insights/bitcoins-programmed-security-part-two',
     'Fidelity Digital Assets', '20 min read', 1),
  ('halving', 'article', 'Understanding the Bitcoin Halving',
     'https://www.fidelitydigitalassets.com/research-and-insights/understanding-bitcoin-halving',
     'Fidelity Digital Assets', '18 min read', 0),
  ('mvrv-ratio', 'article', 'Using MVRV To Analyze Investor Behavior',
     'https://coinmetrics.substack.com/p/coin-metrics-state-of-the-network-574',
     'Coin Metrics', NULL, 0),
  ('realised-price', 'article', 'The Bitcoin On-chain Indicators Primer',
     'https://coinmetrics.substack.com/p/coin-metrics-state-of-the-network-85f',
     'Coin Metrics', NULL, 0),
  ('50-day-moving-average', 'article', 'Bitcoin''s ''Golden Cross'' Explained',
     'https://www.coindesk.com/business/2023/02/08/crypto-long-short-bitcoins-golden-cross-explained',
     'CoinDesk', '8 min read', 0),
  ('spot-bitcoin-etfs', 'article', 'Statement on the Approval of Spot Bitcoin Exchange-Traded Products',
     'https://www.sec.gov/newsroom/speeches-statements/gensler-statement-spot-bitcoin-011023',
     'US Securities and Exchange Commission', NULL, 0),
  ('federal-funds-rate', 'article', 'Economy at a Glance: Policy Rate',
     'https://www.federalreserve.gov/economy-at-a-glance-policy-rate.htm',
     'Federal Reserve', '1 min read', 0),
  ('federal-funds-rate', 'article', 'How the FOMC Conducts Monetary Policy',
     'https://www.stlouisfed.org/in-plain-english/the-fomc-conducts-monetary-policy',
     'Federal Reserve Bank of St. Louis', NULL, 1),
  ('us-dollar-index', 'paper', 'Revisions to the Federal Reserve Dollar Indexes',
     'https://www.federalreserve.gov/econres/notes/feds-notes/revisions-to-the-federal-reserve-dollar-indexes-20190115.html',
     'Federal Reserve', NULL, 0)
) AS l(slug, kind, title, url, source_name, length_note, sort_order)
JOIN client_glossary_entries e ON e.slug = l.slug
ON CONFLICT (entry_id, url) DO NOTHING;
