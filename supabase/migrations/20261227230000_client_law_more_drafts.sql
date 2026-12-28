-- ============================================================
-- Law and rulings: seven more drafts
-- ============================================================
-- Data only. Seven draft entries for /law, each with its official
-- source, for a founder to read against the source, record a standing
-- check on /compliance, and send through Lex review. Each source was
-- opened on 27 Dec 2026. Inserts skip a slug or source that already
-- exists. General information about what the law provides or a
-- decision found, never what to do about it.

INSERT INTO client_law_entries (
  slug, kind, title, citation, authority, dated_on, summary, body, still_open,
  standing, standing_note, compilation, in_force_from, history, client_type,
  aliases, related_slugs
)
VALUES
(
  'digital-assets-framework-act-2026', 'legislation',
  'Digital assets framework',
  'Corporations Amendment (Digital Assets Framework) Act 2026 (Cth), No. 38, 2026',
  'Parliament of Australia', DATE '2026-04-08',
  'Brings digital asset platforms and tokenised custody platforms into the financial services regime, so their operators need an Australian financial services licence.',
  E'The Act amends the Corporations Act 2001 and the ASIC Act 2001. It defines digital asset platforms and tokenised custody platforms, and applies to them the rules for financial services: licensing and its obligations, disclosure, design and distribution, product intervention orders and market misconduct.\n\nASIC says the Act commences on 9 April 2027, with an 18-month implementation period. In months 12 to 18, operators can apply for a licence and keep operating under relief while ASIC decides, and full supervision starts at month 18.',
  E'ASIC is still publishing its guidance and the relief that applies during the transition.',
  'not_yet_in_force',
  'Commences on 9 April 2027, ASIC says.',
  NULL, DATE '2027-04-09',
  '[{"on": "2026-04-01", "note": "Passed both Houses"}, {"on": "2026-04-08", "note": "Royal Assent"}]'::jsonb,
  'both',
  ARRAY['Digital Assets Framework', 'digital asset platforms', 'tokenised custody platforms'],
  ARRAY['asic-v-bit-trade-kraken']
),
(
  'digital-currency-not-foreign-currency', 'legislation',
  'Digital currency is not foreign currency for income tax',
  'Treasury Laws Amendment (2022 Measures No. 4) Act 2023 (Cth), No. 29, 2023, sch 2',
  'Parliament of Australia', DATE '2023-06-23',
  'Excludes digital currency, such as bitcoin, from the meaning of foreign currency in the income tax law.',
  E'Schedule 2 amends subsection 995-1(1) of the Income Tax Assessment Act 1997. It adds a definition of digital currency, with the meaning it has in the GST Act, and replaces the definition of foreign currency so that it excludes Australian currency, digital currency and anything the regulations prescribe.\n\nThe income tax change applies to the income year that includes 1 July 2021 and later years. Related GST changes apply to supplies and payments made on or after 1 July 2021.',
  '',
  'in_force',
  NULL,
  NULL, NULL,
  '[{"on": "2023-06-23", "note": "Royal Assent"}]'::jsonb,
  'both',
  ARRAY[]::text[],
  ARRAY['td-2014-26-bitcoin-cgt-asset']
),
(
  'sis-act-s66-related-party-acquisitions', 'legislation',
  'Acquiring assets from related parties',
  'Superannuation Industry (Supervision) Act 1993 (Cth) s 66',
  'Parliament of Australia', DATE '1993-11-30',
  'The trustee of a regulated superannuation fund must not intentionally acquire an asset from a related party of the fund, unless the asset is one the section excepts.',
  E'A related party includes each member of the fund, their relatives and business partners, and companies and trusts they control. The exceptions in the section include listed securities and business real property acquired at market value. Bitcoin is not one of the assets the section names.\n\nThe ATO regulates self-managed super funds, and the section applies to them as to every regulated fund.',
  '',
  'in_force',
  NULL,
  'Compilation No. 129, 30 June 2026', NULL,
  '[]'::jsonb,
  'smsf',
  ARRAY['related party'],
  ARRAY['sis-act-s62-sole-purpose-test']
),
(
  'td-2014-26-bitcoin-cgt-asset', 'ruling',
  'Bitcoin is a CGT asset',
  'TD 2014/26',
  'Australian Taxation Office', DATE '2014-12-17',
  'The Commissioner''s determination that bitcoin is a CGT asset, so disposing of it can make a capital gain or loss.',
  E'TD 2014/26 answers whether bitcoin is a CGT asset under subsection 108-5(1) of the Income Tax Assessment Act 1997, and finds that it is. It was issued with three others on bitcoin: TD 2014/25 on foreign currency, TD 2014/27 on trading stock and TD 2014/28 on fringe benefits.\n\nThe Commissioner told the High Court in May 2026 that the ATO has administered the tax law on the basis that bitcoin is property since these determinations.',
  E'The High Court is deciding in Poulton v Conrad whether bitcoin is property, and of what kind.',
  'current',
  NULL,
  NULL, NULL,
  '[{"on": "2014-12-17", "note": "Issued"}]'::jsonb,
  'both',
  ARRAY['TD 2014/26'],
  ARRAY['poulton-v-conrad-bitcoin-property', 'td-2014-28-bitcoin-fringe-benefit']
),
(
  'td-2014-28-bitcoin-fringe-benefit', 'ruling',
  'Bitcoin given to an employee is a property fringe benefit',
  'TD 2014/28',
  'Australian Taxation Office', DATE '2014-12-17',
  'The Commissioner''s determination that an employer providing bitcoin to an employee in respect of their employment provides a property fringe benefit.',
  E'TD 2014/28 answers whether providing bitcoin to an employee in respect of their employment is a property fringe benefit under subsection 136(1) of the Fringe Benefits Tax Assessment Act 1986, and finds that it is. It is legally binding on the Commissioner.',
  '',
  'current',
  NULL,
  NULL, NULL,
  '[{"on": "2014-12-17", "note": "Issued"}]'::jsonb,
  'corporate',
  ARRAY['TD 2014/28'],
  ARRAY['td-2014-26-bitcoin-cgt-asset']
),
(
  'poulton-v-conrad-bitcoin-property', 'case',
  'Poulton v Conrad: is bitcoin property?',
  '[2025] TASFC 7; on appeal to the High Court, H1/2026',
  'Supreme Court of Tasmania (Full Court)', DATE '2025-09-19',
  'The Full Court of the Supreme Court of Tasmania treated bitcoin as property capable of possession, and the High Court is now deciding whether that is right.',
  E'The claim was in conversion and detinue, for bitcoin. The Full Court''s decision treats exclusive control of a bitcoin wallet through its private key as possession, and bitcoin as a third kind of intangible property that those claims can reach.\n\nThe appeal asks whether bitcoin is tangible or intangible property, whether it can be possessed, and whether conversion and detinue apply to it. The Commissioner of Taxation applied to intervene, arguing that a bitcoin holding is property.',
  E'The High Court''s judgment. Special leave was granted on 5 February 2026, and the appeal was heard in August 2026.',
  'under_appeal',
  'High Court judgment reserved.',
  NULL, NULL,
  '[{"on": "2025-09-19", "note": "Full Court of the Supreme Court of Tasmania decided the appeal"}, {"on": "2026-02-05", "note": "High Court granted special leave to appeal"}]'::jsonb,
  'both',
  ARRAY['Poulton v Conrad'],
  ARRAY['td-2014-26-bitcoin-cgt-asset']
),
(
  'asic-v-bit-trade-kraken', 'case',
  'ASIC v Bit Trade (Kraken)',
  'Australian Securities and Investments Commission v Bit Trade Pty Ltd [2024] FCA 953',
  'Federal Court of Australia', DATE '2024-08-23',
  'A margin product on a crypto exchange repayable in national currency was a credit facility, so offering it without a target market determination breached the design and distribution obligations.',
  E'Bit Trade Pty Ltd operates the Kraken exchange in Australia. From October 2021 it offered a margin extension that customers could use to buy digital assets, repayable in digital assets or in national currencies such as US dollars.\n\nNicholas J found that an obligation to repay in a digital asset such as bitcoin was not an obligation to repay money, so it was not a deferred debt. An obligation to repay in national currency was, which made the product a credit facility that needed a target market determination. Bit Trade contravened s 994B of the Corporations Act each time it made the product available without one.',
  '',
  'current',
  'The court ordered an $8 million penalty on 12 December 2024.',
  NULL, NULL,
  '[{"on": "2024-08-23", "note": "Federal Court found the design and distribution breach"}, {"on": "2024-12-12", "note": "Federal Court ordered an $8 million penalty"}]'::jsonb,
  'both',
  ARRAY['Kraken', 'Bit Trade'],
  ARRAY['digital-assets-framework-act-2026']
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO client_law_sources (entry_id, title, url, source_name, is_primary, sort_order)
SELECT e.id, s.title, s.url, s.source_name, s.is_primary, s.sort_order
FROM (VALUES
  ('digital-assets-framework-act-2026',
     'Corporations Amendment (Digital Assets Framework) Act 2026',
     'https://www.legislation.gov.au/C2026A00038/asmade',
     'Federal Register of Legislation', TRUE, 0),
  ('digital-assets-framework-act-2026',
     'ASIC''s roadmap for digital assets law reform implementation',
     'https://www.asic.gov.au/about-asic/news-centre/news-items/asics-roadmap-for-digital-assets-law-reform-implementation',
     'ASIC', FALSE, 1),
  ('digital-currency-not-foreign-currency',
     'Treasury Laws Amendment (2022 Measures No. 4) Act 2023',
     'https://legislation.gov.au/C2023A00029/asmade',
     'Federal Register of Legislation', TRUE, 0),
  ('sis-act-s66-related-party-acquisitions',
     'Superannuation Industry (Supervision) Act 1993, Compilation No. 129',
     'https://www.legislation.gov.au/C2004A04633/2026-06-30/2026-06-30/text/original/pdf/1',
     'Federal Register of Legislation', TRUE, 0),
  ('td-2014-26-bitcoin-cgt-asset',
     'Commonwealth Gazette C2014G02079: rulings issued 17 December 2014',
     'https://legislation.gov.au/C2014G02079/asmade/2014-12-17/text/original/pdf',
     'Federal Register of Legislation', TRUE, 0),
  ('td-2014-26-bitcoin-cgt-asset',
     'Poulton v Conrad: the Commissioner''s submissions on leave to intervene',
     'https://www.hcourt.gov.au/sites/default/files/2026-05/Poulton-Conrad_propIntFCT.pdf',
     'High Court of Australia', FALSE, 1),
  ('td-2014-28-bitcoin-fringe-benefit',
     'TD 2014/28',
     'https://www.ato.gov.au/law/view/pdf/pbr/td2014-028.pdf',
     'Australian Taxation Office', TRUE, 0),
  ('poulton-v-conrad-bitcoin-property',
     'Poulton v Conrad, case H1/2026',
     'https://www.hcourt.gov.au/cases-and-judgments/cases/current/case-no-h12026',
     'High Court of Australia', TRUE, 0),
  ('poulton-v-conrad-bitcoin-property',
     'Poulton v Conrad [2026] HCADisp 9',
     'https://www.hcourt.gov.au/sites/default/files/eresources/2026-02-05/HCA/Poulton%20v%20Conrad%20%28H5-2025%29%20%5B2026%5D%20HCADisp%209.pdf',
     'High Court of Australia', FALSE, 1),
  ('asic-v-bit-trade-kraken',
     'Australian Securities and Investments Commission v Bit Trade Pty Ltd [2024] FCA 953',
     'https://download.asic.gov.au/media/ikmfvobk/24-186mr-asic-v-bit-trade-pty-ltd-judgment-23-august-2024.pdf',
     'Federal Court of Australia, published by ASIC', TRUE, 0),
  ('asic-v-bit-trade-kraken',
     '24-274MR Kraken crypto exchange operator to pay $8 million following ASIC enforcement action',
     'https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2024-releases/24-274mr-kraken-crypto-exchange-operator-to-pay-8-million-following-asic-enforcement-action',
     'ASIC', FALSE, 1)
) AS s(slug, title, url, source_name, is_primary, sort_order)
JOIN client_law_entries e ON e.slug = s.slug
ON CONFLICT (entry_id, url) DO NOTHING;
