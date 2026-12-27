-- ============================================================
-- SEED: the first Library briefs
-- ============================================================
-- Depends on: 20261228100000_client_library_briefs.sql
--
-- The launch plan wants the Library at about 15 entries before the alpha
-- starts on 19 January 2027, weighted towards trustee concepts. It has 8.
-- These are the next 7: six for trustees and one for both editions, each
-- from the regulator's own pages.
--
-- They are inserted as 'pending', so libraryBriefListener drafts them as
-- soon as the agents server sees them. Each draft lands in the /compliance
-- queue as 'lex_review' and publishes only once a founder records a
-- review. A brief whose title is already in the table is skipped, so this
-- is safe to run twice.
-- ============================================================

INSERT INTO client_library_briefs (section_id, title, scope, source_urls)
SELECT s.id, b.title, b.scope, b.source_urls
FROM (VALUES
  (
    'smsf_rules',
    'Keeping fund bitcoin separate from personal holdings',
    'How the ownership and separation rules apply to bitcoin: whose name the exchange account or wallet is in, what control of the keys means for a fund, why fund bitcoin can never sit in a personal wallet, and what records show the separation.',
    ARRAY[
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-investing/smsf-crypto-requirements',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-investing/ownership-of-smsf-investments',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-newsroom/navigating-smsf-crypto-assets'
    ]
  ),
  (
    'smsf_rules',
    'What the investment strategy has to cover when a fund holds bitcoin',
    'What SIS Regulations reg 4.09 asks trustees to consider (risk and return, diversification, liquidity, the ability to pay benefits and costs, insurance), the risks the ATO names for crypto assets, and how often the strategy is reviewed and documented.',
    ARRAY[
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/setting-up-an-smsf/create-your-smsf-investment-strategy',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-investing/smsf-crypto-requirements'
    ]
  ),
  (
    'smsf_rules',
    'In-house assets, related parties and arm''s length dealings',
    'The investment restrictions in more depth than the existing entry: what an in-house asset is and the 5% limit, the rule against acquiring assets from related parties, lending to members, and the arm''s length rule, each as it applies to a fund holding bitcoin.',
    ARRAY[
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-investing/restrictions-on-smsf-investments/what-are-the-smsf-investment-restrictions',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-investing/smsf-investment-requirements'
    ]
  ),
  (
    'smsf_reporting',
    'The records an SMSF keeps for its bitcoin',
    'Which records the law requires an SMSF to keep and for how long, and the records the ATO lists for crypto assets: wallet addresses, transaction history, exchange statements, valuation evidence, custody evidence and trustee minutes.',
    ARRAY[
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-administration-and-reporting/smsf-record-keeping-requirements',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-investing/smsf-crypto-requirements'
    ]
  ),
  (
    'smsf_reporting',
    'Tax on bitcoin held in an SMSF',
    'How a fund is taxed on bitcoin: when a disposal is a CGT event, valuing a transaction in Australian dollars, how the fund''s tax rate and the CGT discount for funds apply, and why pensions are paid in cash while an in-specie lump sum of bitcoin is a disposal.',
    ARRAY[
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-administration-and-reporting/how-smsfs-are-taxed',
      'https://www.ato.gov.au/individuals-and-families/investments-and-assets/crypto-asset-investments/transactions-acquiring-and-disposing-of-crypto-assets/crypto-asset-transactions',
      'https://www.ato.gov.au/individuals-and-families/investments-and-assets/crypto-asset-investments/how-to-work-out-and-report-cgt-on-crypto',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-investing/smsf-crypto-requirements'
    ]
  ),
  (
    'smsf_reporting',
    'How an SMSF auditor checks bitcoin holdings',
    'What the ATO expects an approved auditor to check for crypto assets beyond the 30 June valuation entry: which evidence of existence and ownership is enough and which is not on its own, the compliance checks that follow, and what happens when evidence is missing.',
    ARRAY[
      'https://www.ato.gov.au/tax-and-super-professionals/for-superannuation-professionals/smsf-auditors/auditing-an-smsf/auditing-smsf-crypto-assets',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-newsroom/auditing-smsfs-with-crypto-assets'
    ]
  ),
  (
    'custody',
    'Checking an exchange''s AUSTRAC registration',
    'What AUSTRAC registration of a virtual asset service provider means and does not mean, where the public register is, and how AUSTRAC records cancelled, suspended and refused registrations.',
    ARRAY[
      'https://www.austrac.gov.au/news-and-media/article/virtual-asset-service-provider-register-goes-public',
      'https://www.austrac.gov.au/about-us/record-our-actions/virtual-asset-registration-actions'
    ]
  )
) AS b(section_key, title, scope, source_urls)
JOIN client_library_sections s ON s.key = b.section_key
WHERE NOT EXISTS (
  SELECT 1 FROM client_library_briefs existing WHERE existing.title = b.title
);
