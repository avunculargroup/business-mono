# Schema Changes

Changelog of schema changes and design decisions.

Add an entry here whenever you create a new migration file. Format: date, what changed, why.

---

## 2027-01-01 — Remembering a withheld narration

`20270101090000_ecosystem_narration_withheld.sql` adds `ecosystem_changes.narration_withheld_at`
and narrows `idx_changes_unenriched` to changes without it. Enrichment sweeps every change with no
summary, so a change whose sentence the narration lint withheld was narrated and classified again
every hour for the same answer (nunchuk-desktop 2.9.4, 24 times on 31 Dec 2026). Enrichment now
stamps a withheld change and the sweep skips it; a failed model call is not stamped and is still
retried. The release-notes backfill clears the stamp when it gives a change a fuller payload.

## 2026-12-31 — Publishing a new template version

`20261231013000_publish_template_version.sql` adds `publish_template_version(p_id, p_notes,
p_review_due)`. It records the Lex review on a template version, supersedes the active version with
the same slug and activates this one, as two statements in one transaction, the way
`activate_compliance_document` does for documents. Before it, `idx_prepare_templates_one_active`
refused a review of version 1.1 while 1.0 was live, and HQ had no way to retire 1.0, so a corrected
template could not go live. SECURITY INVOKER: `prepare_templates_team` already limits writes to team
members. HQ's `recordLexReview` calls it for templates; other kinds are unchanged.

## 2026-12-30 — reports storage: team members only

`20261230160000_reports_bucket_team_only.sql` narrows the `reports` bucket's four policies from any
`authenticated` session to `is_team_member()`, as platform-files and papers already are. Minute
subscribers are `authenticated`, so they could list, read, overwrite and delete stored reports.
Report watch uses the service-role key and is unaffected; no app reads the bucket with a user
session. `apps/client/lib/storagePolicies.test.ts` now fails on any storage policy that admits
`authenticated` without naming a team member or a subscriber's account.
## 2026-12-30 — Covers for Minute's reports

`20261230150000_client_report_covers.sql` adds `client_reports.cover_path`, `cover_kind`
(page | share, set exactly when `cover_path` is), `cover_source_url` and `cover_checked_at`, and a
private `report-covers` bucket (WebP, 1 MB cap). At the end of a report watch run, after the
drafts, `addReportCovers` finds a picture for up to 10 rows with none:
- a PDF: page one of the stored copy (unpdf with `@napi-rs/canvas`, then sharp to 480px);
- a web page: the og:image named in the stored copy, fetched from the publisher over https,
  kept only in a link-preview shape. An image already on another report is a site-wide default
  and is used for neither.
A report with no usable picture is marked checked and keeps its drawn cover. Team members can do
anything in the bucket; a subscriber can read a cover only while its report is published, through
a signed link Minute mints with their session.

## 2026-12-30 — Reports in Minute

`20261230120000_client_reports.sql` adds `client_reports`: one row per report a subscriber can read
in Minute, with BTS's summary and key points and a link to the publisher's own page. Minute never
serves BTS's stored copy, so the table has no file column. Rows are drafted at the end of a report
watch run (Charlie writes, Lex checks) and wait as `lex_review` on `/compliance`.
`client_reports_gate` refuses to publish a row unless its report is `quotable` and current, and
stamps `published_at` the first time, which is what the Brief's "latest" and "New" read. Also adds
`reports` to `client_section_visits_section_check` and counts it as a reference day in
`v_client_usage`.

## 2026-12-30 — Run Lex again on Brief headlines

`20261230090000_brief_headline_rerun_requests.sql` adds `brief_headline_rerun_requests`, a
team-only request table. On 30 Dec the OpenRouter credit ran out before the morning run, so Lex
checked none of the titles and every story, top-ups and new-site stories included, landed in
vetting. Chris picked "mark the run": with no credit the run now keeps only the editor's picks,
unchecked, leaves the rest out, and waits. Once credit is back, "Run Lex again" on
`/news/daily` inserts a row here and the agents' `briefHeadlinesRerunListener` redoes the pending
edition. The flag that a run had no credit lives on the team-only reviews (their notes), not on
`brief_headline_editions`, which subscribers can read.

## 2026-12-29 — One query for Minute's access gate

`20261229213000_client_gate_state.sql` adds `client_gate_state()`, which returns the calling
session's seat (account id, status), its account's edition and whether it has acknowledged the
active Service Statement, in one row. The overnight Minute code review found the middleware making
three table reads for this on every navigation and the page repeating them. The function is
SECURITY INVOKER, so it reads under the same RLS policies the separate queries did and grants
nothing new: a team member or a disabled seat gets no row, and no active Service Statement means
`disclosure_current` is false, which fails closed as before. The app starts calling it in a
follow-up change, merged after this migration has applied.

## 2026-12-29 — Minute feedback from taps

`20261229150000_client_feedback.sql` adds `client_feedback`: one row per feedback tap in Minute.
Chris asked for customer service and feedback built into Minute; he picked a quiet "Useful?" line
under one Brief section and one question at the end of the Brief, taking turns, plus a Help and
feedback page on Account. Every value a subscriber controls (`kind`, `topic`, `rating`,
`reasons`) is checked against a closed list in one `client_feedback_shape` CHECK, mirrored by
`CLIENT_FEEDBACK` in `@platform/data` and asserted by `apps/client/lib/feedback.test.ts`. There is
no column for words, so the Service Statement's section 3 stays true. Subscribers insert their own
rows, always as `new`, and read none; team members read all and move `status` through new,
looked_at, fixed and logged in HQ's `/clients/feedback`. How often Minute asks is decided on the
device, so the app needs no read of the table.

## 2026-12-29 — Product logos

`20261229130000_product_logos.sql` sets `products_services.logo_url` for the 29 products in the
register, pointing at files HQ now serves from `apps/web/public/logos`. Chris asked for logos on
every product. Each is the company's own mark: its GitHub organisation picture, its website
header, or for Ledger and Trezor the MIT-licensed `@web3icons/core` icons. No schema change; only
rows with no logo are touched, so a logo set by hand stays.

## 2026-12-29 — Glossary chips from a story's summary

`20261229120000_brief_headline_glossary_slugs.sql` adds `brief_headline_glossary_slugs(edition_id)`,
a SECURITY DEFINER function that returns (headline_id, slug) for each published glossary term a
live headline's `news_items.summary` uses. Chris asked whether stories, not only titles, could link
to the glossary. Matching whole article bodies over-linked in a test on 27 to 29 Dec (eight stories,
most of them stray "quantum" mentions); summaries matched two, both right. `news_items` is
team-only and the summary is internal text, so the match runs in the database and only slugs
leave it. Matching follows `apps/client/lib/glossary.ts`: whole words, exact case for an alias
with no lowercase letter.

## 2026-12-29 — Newsletter stats and subscriber changes

`20261229090000_newsletter_stats.sql` adds `newsletter_issue_stats` (one row per sent issue:
Mailjet's campaign id, the list, sent, delivered, opened, clicked, bounced, blocked, spam and
unsubscribed counts, and the most clicked links) and `newsletter_subscriber_events` (one row per
join or leave on the newsletter's list, with the email and when). The agents read both from
Mailjet and save them: issue figures hourly for a week after the send, then daily for a month, and
subscriber changes every 15 minutes. HQ reads only these tables, so a page view never calls
Mailjet. Both are team-only SELECT; the subscriber table holds email addresses. A contact who
leaves and rejoins keeps every row (unique on list, email, kind and time).

## 2026-12-28 — A feature image for the newsletter

`20261228140000_newsletter_feature_image.sql` adds `feature_image_options` and `feature_image`
(both JSONB) to `newsletter_runs`, and a public `newsletter-images` bucket that only the team can
write to, for JPEG, PNG and GIF up to 5 MB. When an issue reaches review the agents list the
pictures of the news items behind its approved stories; the director picks one in HQ, which copies
it into the bucket so the email doesn't load it from the publisher's server, and keeps the source
for the credit under it. Public because mail apps load pictures without signing in. Issues made
before this have no list, and HQ reads their pictures from the issue's own links instead.

## 2026-12-28 — The Treasury Note becomes The Treasury Block

`20261228120000_rename_treasury_block.sql` renames the newsletter routine and the publication name
on its runs, so the next issue is titled The Treasury Block and still finds the earlier issues when
it checks them for repeats. An issue not yet sent or scheduled is retitled in HQ too, and in its
Mailjet draft once the director presses "Update with the latest design". Data only. The
unsubscribe tokens' signing prefix keeps the old name, so links already sent still work.

## 2026-12-28 — A drafting queue for the Library

`20261228100000_client_library_briefs.sql` adds `client_library_briefs` (team only, in the
`supabase_realtime` publication): a section, a working title, what to cover and one to eight
https sources (`client_library_briefs_https_sources`). `libraryBriefListener` drafts each pending
brief into `client_library_entries` as `lex_review`, which gains `brief_id`, `lex_verdict`,
`copy_flags` and `draft_sources` so the `/compliance` queue reads the checks off the entry. The
briefs table is separate from the entries because a brief can fail and be tried again without an
entry existing, and keeps the record of who asked for what from which sources. Nothing about
publication changed: `published_requires_lex_review` still applies.
`20261228100100_seed_library_briefs.sql` seeds seven pending briefs from ATO and AUSTRAC pages.

## 2026-12-27 — Seven more law and rulings drafts

`20261227230000_client_law_more_drafts.sql` seeds seven draft entries, each with its official
source opened on 27 Dec 2026: the Digital Assets Framework Act 2026 (not yet in force), schedule 2
of the Treasury Laws Amendment (2022 Measures No. 4) Act 2023, SIS Act s 66, TD 2014/26, TD
2014/28, Poulton v Conrad (on appeal to the High Court) and ASIC v Bit Trade. Data only. Inserts
skip a slug or source that already exists. None has a standing check yet, so none can publish
until one is recorded on `/compliance`.

## 2026-12-27 — A quote of the day in the Brief

`20261227220000_brief_quote_of_the_day.sql` adds `brief_quote_candidates` (team only) and
`brief_quotes` (client-safe), on the same pattern as the headlines. The morning run copies every
line in quote marks out of the passed stories' text, Lex judges each (who said it, whether it
stands alone, how it reads) and at most one is `chosen`. `publish_brief_headline_edition` now
copies the chosen line into `brief_quotes` after the headlines, through `insert_brief_quote`;
`brief_quotes_gate` refuses anything that is not that line, word for word, on a live headline of
the same story. `drop_brief_quote` takes it out before or after publishing. A subscriber reads a
quote only while its edition is published and its headline live, so withdrawing the headline takes
the quote with it. A day with no chosen line has no row, and the Brief shows nothing in its place.

## 2026-12-27 — Law and rulings for Minute

`20261227200000_client_law.sql` adds `client_law_entries`, `client_law_sources` and
`client_law_source_hosts`. Each entry is legislation, an ATO ruling or a court decision, read at
`/law/<slug>`. Its standing fits its kind (`client_law_entries_standing_fits_kind`): legislation is
in force, not yet in force or repealed, a ruling or case is current, under appeal, overturned,
withdrawn or superseded. Entries publish through the `/compliance` Lex queue, and publishing also
needs a standing check (the CHECK) and a primary source (`client_law_entries_publish_gate`).
`client_law_sources_gate` refuses a source whose host, or a parent of it, is not in
`client_law_source_hosts`, seeded with the federal and state courts, the tribunal, the ATO and the
other regulators, AustLII and the legislation registers. `history` is a JSON array of
`{on, note}`, appended by HQ when a standing check moves the standing. Clients read published
entries for `both` or their own client type. Seeds two drafts, the High Court's 17 Jun 2026
decision in ASIC v Web3 Ventures and SIS Act s 62, each with its source, for checking before review.
Also adds `law` to `client_section_visits_section_check` and counts it as a reference day in
`v_client_usage`.

## 2026-12-27 — Ten more glossary entries

`20261227130000_client_glossary_more_entries.sql` seeds ten more draft entries (hash rate, mining
difficulty, halving, MVRV ratio, realised price, 50-day moving average, spot bitcoin ETFs, Fear &
Greed Index, federal funds rate, US dollar index) and eleven proposed links, each opened on 27 Dec
2026 and on an approved publisher's host. Data only. Inserts skip a slug or link that already
exists, and two older entries gain a related slug only when they don't list it yet.

## 2026-12-27 — A glossary for Minute's Brief

`20261227120000_client_glossary.sql` adds `client_glossary_entries` and `client_glossary_links`.
Each Brief section ends with chips for the terms it uses, and each chip opens the term's entry at
`/glossary/<slug>`. Entries are authored and Lex-reviewed exactly as library entries are, and publish
through the same `/compliance` queue. Links are vetted one at a time: a subscriber sees only an
approved link, and an approved article must be on an approved publisher's host, which
`client_glossary_links_gate` checks. Videos and papers rely on the per-link approval, since a
platform like YouTube is not a publisher. Which terms a section uses is not stored: findings and
indicators link by metric key, headlines and the Report by an entry's aliases when the page renders.
Seeds eight draft entries and ten proposed links, each opened on 27 Dec 2026. Also adds `glossary` to
`client_section_visits_section_check` and counts it as a reference day in `v_client_usage`.

## 2026-12-27 — Headline titles: HTML entities decoded, trailing " · Publisher" removed

`20261227100000_decode_title_entities.sql` is a data fix, with no schema change. Minute showed
"Anthropic&#39;s Claude Goes From Crypto Threat to Crypto Researcher" (Galaxy — Research). Report
watch reads an HTML article's title from its `<h1>` or `<title>`, stripped the tags and never decoded
entities, and `cleanNewsTitle`, which the headlines run uses, didn't decode them either. Both now use
`decodeHtmlEntities` from `@platform/shared` (numeric and named entities, double-encoded ones too), as
does the report-watch RSS adapter in place of its own partial decoder. The migration decodes the
titles already stored in `news_items` (24 rows, mostly RBA and Galaxy), `brief_headline_reviews` and
`brief_headlines`. It also takes a trailing " · Publisher" off Brief titles ("… on Polymarket ·
TFTC"), which `cleanNewsTitle` now strips for new ones. The two helper functions are `pg_temp` and
are dropped at the end.

## 2026-12-27 — Approving a site no longer times out

`20261227090000_publisher_backfill_batches.sql`. Approving a site in HQ hit the
request's 8 second statement timeout on 26 Dec, so the approval failed and nothing was saved.
`backfill_host_publisher` rewrote every one of the site's items from the last 90 days, twice
(publisher_id, then source_name), and each rewrite also updates the HNSW embedding index. It is now
one update that sets both columns, newest items first, `p_limit` (25) at a time. The approve, map and
ignore functions take the first batch; HQ's actions call `backfill_host_publisher` again until a batch
comes back short, and a failed batch leaves the decision saved. `reinstate_brief_headline` attributes
its own story's item before its gate check, so "Approve site" works however far the backfill got. HQ
now says when a call ran out of time (57014) and names the site when an approval fails.

## 2026-12-26 — Make a missed Mailjet draft from HQ

`20261226110000_newsletter_mailjet_draft_request.sql` adds `mailjet_draft_requested_at` and
`mailjet_handoff_error` to `newsletter_runs`. When a run completes but its Mailjet hand-off made no
draft (the Mailjet settings were missing, or Mailjet refused it), HQ's newsletter review shows the
issue as "Not in Mailjet" with a "Make Mailjet draft" button. The button writes
`mailjet_draft_requested_at`; the agents' newsletter gate listener claims it (a conditional clear, so
it runs once) and runs the same hand-off again. The hand-off now records why it failed in
`mailjet_handoff_error` and clears it once a draft is made, so HQ can say what went wrong. Nothing
here sends: the hand-off still only makes a draft.

## 2026-12-26 — Newsletter issues can be discarded in HQ

`20261226100000_newsletter_runs_discard.sql` adds `discarded_at` and `discarded_by` to
`newsletter_runs`. HQ's newsletter review now lists every open issue, not only the newest, and each
one has a Discard button behind a confirm. An issue waiting at a review step also moves to
`cancelled`, so the gate listener can't resume it. A failed run or an issue already in Mailjet (not
sent or scheduled) keeps its status and is only hidden; its Mailjet draft stays in Mailjet. HQ
leaves out every row with `discarded_at` set. A running issue can't be discarded mid-step.

## 2026-12-26 — The Treasury Note: send a test, schedule or send from HQ

`20261226090000_newsletter_mailjet_send.sql` adds six nullable columns to `newsletter_runs`:
`mailjet_test_sent_at`, `mailjet_test_recipients`, `mailjet_scheduled_for`, `mailjet_sent_at`,
`mailjet_sent_by` and `mailjet_recipient_count`. Once a run has handed its issue to Mailjet as a
draft, HQ's newsletter review (step 4, "In Mailjet") offers Send test, Schedule and Send now. Each is
a director's own press; Schedule and Send show the list and its subscriber count and ask for a
confirm first. The server actions read the campaign live from Mailjet before every write, check it
is still a draft and that the list size matches what was confirmed, and then record what was done
here so the pane can say where the issue stands and drop it a day after it went out. Mailjet stays
the source of truth for the campaign. No agent sends: `apps/agents/src/lib/mailjet.ts` still only
makes drafts.

## 2026-12-25 — Content lifecycle: draft until scheduled, and per-owner edit rights

`20261225130000_content_lifecycle_ownership.sql` does three things.

- **Lifecycle.** Moves every `content_items` row in `review` or `approved` to `draft` (one of each
  on 5 December, both founder-owned LinkedIn posts with no `approved_by`), keeping any
  `approved_by`/`approved_at` already set, then narrows `content_items_status_check` to
  `idea, draft, scheduled, published, archived`. Approval now happens when the owner schedules: the
  repository's `schedule()` stamps `approved_by` (the bound principal) and `approved_at` in the same
  update, `unschedule()` clears both, and `markPosted()` stamps them with `published_at` for posts
  published by hand.
- **Campaign views.** `v_campaign_overview` is dropped and recreated (nothing depends on it):
  `approved_count` becomes `scheduled_count`, and `pending_count` counts `status = 'draft'`.
  `v_ready_to_post` now lists campaign variants that are drafts out of Gate 3 (`gate_state` null)
  with a cleared or overridden Lex verdict; `campaigns.markVariantPosted` takes them from there to
  published and stamps `approved_by`/`approved_at`. Both views are `security_invoker`.
- **Writers.** The newsletter persist step inserts `draft` (it inserted `approved`), and the insight
  pipeline (`/discovery/pipeline`) shows Ideas · Committed · Scheduled · Posted and moves items only
  between idea and draft.
- **Ownership trigger.** `content_items_enforce_owner()` (SECURITY INVOKER, `search_path` pinned),
  BEFORE UPDATE. When `auth.uid()` is set and title, body, status, scheduled_for, approved_by,
  approved_at or social_account_id changes, it raises `42501` unless the OLD row's account has no
  owner or is owned by the caller. Agents and the service role (`auth.uid()` null) are unaffected.
  `thread_segments` is not gated: nothing in the web app updates a segment.

Why: the review/approved stages were unused (590 drafts against one row each), and the web Approve
button never set `approved_by`, so nothing approved there could be scheduled. Either founder can
still read everything; only a post's owner can edit or sign it off. The web actions check the same
rule (`apps/web/lib/content/ownership.ts`); the trigger is the structural gate behind them.
`supabase/tests/content_ownership.sql` asserts it against a database.

## 2026-12-25 — GitHub repository status watch

`20261225110000_ecosystem_github_repo_watch.sql` adds `github_repo` to the `ecosystem_watches.watch_type`
CHECK. The new adapter reads the repository itself, not its releases: it reports when the repo is
archived (`discontinuity`), when the licence GitHub detects changes (`policy_change`), and when no new
version has appeared for longer than the watch's `silence_days` (`staleness`). All three change types
were already allowed, so `ecosystem_changes` is unchanged.

---

## 2026-12-25 — A drafted register summary can be cleared as it stands

`20261225100000_allow_clearing_drafted_summary.sql` drops the `refuse_unedited_summary_draft`
trigger from `research_companies`, and `setRegisterClearance` drops its matching check. Making a
record visible to subscribers was refused whenever the summary still matched Rex's draft, so a
draft that was already right could only be cleared after a token edit, which proved nothing about
whether it had been read. Clearing still needs an internal record and a non-blank summary
(`client_clearance_needs_review`) and still records who cleared it and when. The draft is still
filtered for prohibited words and restricted metrics before it is stored, and
`research_summary_drafts` stays team-only.

---

## 2026-12-25 — News vector search judges undated items by when they were saved

`20261225050000_vector_search_news_undated_window.sql` changes the date window in
`vector_search_news`: an item with no `published_at` now counts only if its `fetched_at` falls
inside the window. Before, every undated item passed (about 1,700 rows), so the 25 Dec Treasury Note
draft cited pages saved months earlier, one from October 2025, as this week's news. Dated items and
calls with no window are unchanged. The ingest dedup checks use the same function, so they now
compare only against undated items saved in their own lookback.

---

## 2026-12-24 — Faster news vector search

`20261224090000_vector_search_news_fast.sql` rewrites `vector_search_news` in plpgsql with the same
signature and results. The old SQL version's `filter_days IS NULL OR published_at >= …` filter
couldn't use the `published_at` index when called through the API, so each call scored all ~20,000
`news_items` embeddings: 7.8s warm, 15.6s cold, past the 8s API statement timeout. The newsletter's
retrieve step failed on it on 24 Dec. Now a windowed call narrows by `published_at` first and scores
only those rows (about 70ms for the newsletter's 7-day call), and a call with no window walks the
HNSW index.

---

## 2026-12-24 — Publishing and vetting for headlines in the Brief

`20261224070000_brief_headline_actions.sql` adds a `title` column to `brief_headline_reviews`, a
`paywalled` flag to `brief_headlines` (copied from `news_items.paywalled` at publish, so Minute can
mark a paywalled link as the team digest does), and
the functions HQ uses to run each day's edition: `publish_brief_headline_edition`,
`reinstate_brief_headline`, and the publisher vetting trio `approve_publisher_host`,
`map_host_to_publisher` and `ignore_publisher_host` (with `assert_host_unclaimed` and
`backfill_host_publisher` behind them). All are SECURITY INVOKER, so RLS keeps them to team
members, and EXECUTE is revoked from anon. It also sets
`action_config.brief_headlines = {enabled: true, review_mode: true, min_items: 3, max_items: 6,
vet_notify_ids: [Chris]}` on the news curation routine, unless a founder has already set it. Each run
emails those team members once when the day's picks include a site with no vetted publisher.

It also widens vetting so good stories from new sites aren't missed (in 30 days, 29 of 49 strong
search-found stories came from sites seen only once, such as the IMF and Brookings):
`publishers.status` gains `platform` for sites anyone can post on, whose stories are vetted one
at a time; a curated story from an unvetted site now reaches the morning review withheld, with
Lex's suggestion about the site (`site_*` columns on `brief_headline_reviews`); `keep_brief_story`
keeps one such story without approving the site, and the gate accepts it; and a starter list of
about 65 known quality sites is approved from day one, which also maps `reuters.com` to Reuters
Finance.

Why: publishing copies reviews into `brief_headlines` in one transaction, so the gate trigger
sees every row and a half-published edition can't happen. Review mode holds each edition as
`pending` until a founder publishes it on /news/daily; nothing reaches subscribers before then.
Vetting goes through functions so a host can belong to only one publisher and its recent items
are attributed in the same step. The generated types gain these by hand until
`pnpm db:generate-types` runs.

---

## 2026-12-24 — Publishers and headlines in the Brief

Two migrations, the data layer of "Headlines in the Brief" (Minute):

- `20261224060000_publishers.sql` adds `publishers` and `publisher_domains` (team-only), a
  `publisher_id` on `news_sources` and `news_items`, and a stored `news_items.url_host`. A trigger
  stamps every new item's publisher whichever path ingested it, and puts an approved publisher's
  name in `source_name`. It seeds one approved publisher per distinct source name (The Block and
  The Bitcoin Layer each get one publisher over two sources), their observed article hosts
  (hosts seen under two publishers, such as `federalreserve.gov`, are left for a founder to map),
  and backfills the last 90 days.
- `20261224060100_brief_headlines.sql` adds `brief_headline_editions`, `brief_headlines` and
  `brief_headline_reviews`, the gate trigger, subscriber read policies on the first two, and
  `v_publisher_queue`.

Why: the news curation routine overwrites `routines.last_result` daily, so headlines need dated
editions of their own, and a headline needs a publisher a founder has approved before it can
appear under BTS's name. The gate is in the database so application code cannot skip it. Links
followed out of newsletters already reach `news_items` unwrapped (`lib/urlClean.ts`, since
October), so they take the linked page's publisher from their own URL; the spec's separate link
resolver isn't needed. The generated types gain these tables by hand until
`pnpm db:generate-types` runs after the migration applies. Acceptance:
`supabase/tests/brief_headlines_acceptance.sql`.

---

## 2026-12-23 — Citadel Dispatch points at its RSS feed

`20261223090000_citadel_dispatch_feed_url.sql` is data only: it changes one `news_sources` row's
`feed_url` from the show's Podhome page to its Podhome RSS address, guarded on the old URL. No
columns, constraints or types change, so `schema.sql` and the generated types are untouched.

Why: the source was added with the show page as its feed URL, so every podcast ingest parsed HTML
and failed ("Attribute without value"), and no episode was ever stored. The show page lists the
RSS address under "Show RSS Feed".

---

## 2026-12-23 — `minute_usage_summary()` for HQ's dashboard

`20261223060000_minute_usage_summary.sql` adds one function, `minute_usage_summary()`: a
`SECURITY DEFINER` read that returns a single row of counts — active Minute seats, how many
signed in within 7 and 30 days, the latest sign-in time, accounts by status, unexpired invites
and `/prepare` generations in the last 30 days. It raises `42501` for anyone who isn't a team
member, is revoked from `anon` and `PUBLIC`, and returns no names or emails. The generated types
gain its row shape by hand until `pnpm db:generate-types` runs after the migration applies.

Why: HQ's dashboard now has a Minute card, and the only honest usage signal is each seat's last
sign-in in `auth.users`, which the authenticated role can't read. `client_users.last_seen_at`
was meant for this but nothing writes it, so it is null on every seat. A definer function that
hands back counts gives HQ the number without a key that reads auth directly. Magic-link
sessions last, so sign-ins undercount visits; the card says "signed in", not "visited".

---

## 2026-12-20 — 90-day realised volatility on `v_btc_trend`

`20261220200000_btc_trend_realised_vol_90d.sql` redefines `v_btc_trend` with one new column,
`realized_vol_90d`, appended after the existing ones: the sample standard deviation of 90 daily
log returns of the BTC/USD close × √365 × 100, NULL until 90 returns exist. Same method as
`realized_vol_30d`. The existing columns are unchanged, so the dependent views
(`v_btc_trend_metrics`, `v_onchain_dashboard`) stay as they are; `security_invoker` is restated.
`schema.sql` and the `v_btc_trend` row type in the generated types are updated to match.

Why: the `/prepare` fact `btc_realised_vol_90d`, bound by the board paper, trustee minute and
investment strategy addendum templates, pointed at an onchain indicator `realised_vol_90d` that
was never created. Every pack built from those templates listed realised volatility as "not
available". The fact registry now reads the 90-day figure from this view. No indicator row is
added, because nothing would store observations for it.

---

## 2026-12-20 — Newsletter runs hand off to Mailjet

`20261220150000_newsletter_mailjet_handoff.sql` adds six columns to `newsletter_runs`:
`mailjet_handoff` (default false), `publication_name`, `tagline`, `from_bts`, `mailjet_draft_id`
and `mailjet_handed_off_at`. It also sets `mailjet_handoff: true` on The Treasury Note's routine,
which stays inactive.

Why: a saved issue of The Treasury Note now becomes a Mailjet draft campaign. The hand-off runs
after the final gate, often days after launch, when the launch input is gone, so the run keeps
what it needs on its row. `mailjet_draft_id` makes the hand-off happen once per run. Only runs
that hand off write the new columns.

---

## 2026-12-15 — US CPI, US M2 and Philly Fed poll daily

`20261215000000_daily_poll_us_monthly_macro.sql` is data only: it sets `poll_frequency = 'daily'`
on the three FRED monthly series (`CPIAUCSL`, `M2SL`, `GACDFSA066MSFRBPHI`). No columns,
constraints or types change, so `schema.sql` and the generated types are untouched.

Why: `weekly` polls only on Mondays (`isDue` in `runIndicatorPoll.ts`), so a new monthly print
could sit up to six days before it landed. FRED requests cost nothing, and the ABS monthly
series already poll daily for the same reason. AU Broad Money stays weekly.

---

## 2026-12-14 — Minute usage counts

`20261214100000_client_usage_counts.sql` adds `client_section_visits` (seat, account, a
`section` from a closed list, `visited_on`, unique per seat, section and day), a
`SECURITY DEFINER` trigger `touch_client_last_seen()` that sets `client_users.last_seen_at` on
insert (revoked from anon and authenticated), a nullable `prepare_generations.client_user_id`
with the subscriber insert policy now also requiring `client_user_id = auth.uid()`, and two
`security_invoker` views: `v_client_usage` (per seat) and `v_client_brief_weekly` (per ISO week
and edition).

Why: the Minute go/no-go review needs last seen, sections opened and packs exported per
subscriber. Counts only: no column holds a URL or anything a subscriber typed. Subscribers
insert their own visit rows and read none; team members read everything via `is_team_member()`.
See [`features/client-app/build-progress.md`](./features/client-app/build-progress.md#2026-12-14--usage-counts-for-the-gono-go-review).

---

## 2026-12-14 — Subscribers lose the Directory's tables

`20261214090000_remove_directory_client_reads.sql` drops `products_services_client_read`,
`advisors_partners_client_disclosure_read` and `commercial_relationships_client_read`. Team
policies, columns and `no_fees_mvp` are unchanged.

Why: the Directory left Minute, and How we make money no longer lists arrangements, so nothing
in `apps/client` reads these tables. A grant that outlives its reader is the shape
`apps/client/lib/boundary.test.ts` guards against. Signals keeps `ecosystem_changes_client_read`
and needs none of the three, because it reads `entity_name` from the change row.

---

## 2026-12-13 — The Register is corporate-only

`20261213000000_register_corporate_only.sql` adds `current_client_type()`, a `SECURITY DEFINER`
function mirroring `current_client_account_id()`: the active subscriber's
`client_accounts.client_type`, or `NULL` for staff, a disabled seat and anon. The subscriber
policies on the four Register tables (`research_companies`, `research_company_facts`,
`treasury_events`, `company_listings`) gain `AND current_client_type() = 'corporate'` and are
otherwise restated as they were.

Why: Minute's SMSF edition has no Register. The nav hides it and the middleware refuses the
route; this keeps the rows out even if a page forgets, the same way the Library policy filters on
`client_type`. The function stays callable by anon, as `current_client_account_id()` does,
because policies call it; it is on `ANON_CALLABLE` in `packages/db/src/migrations.test.ts`. Spec:
[`features/client-app/client-edition-config-spec.md`](./features/client-app/client-edition-config-spec.md).

---

## 2026-12-12 — Minute's latest-reading views

`20261212040000_client_indicator_latest_views.sql` adds `v_client_onchain_latest` and
`v_client_indicator_latest`, both `security_invoker`. Each returns one row per indicator that
Minute serves (on-chain: active and displayed; macro: active) with its latest current
observation, the current observation immediately before it, and `change = latest - previous`,
null when only one observation is held.

Why: Minute now shows each series' change since its previous observation, and the browser does
no arithmetic on a served figure, so the difference is computed here. The views also let the
Brief and `/indicators` read one row per series instead of each series' history. No new policy:
subscribers read them through the `*_client_read` policies on the four underlying tables.

HQ's `v_indicator_latest` already carries a `change_since_prior` for macro series, with the same
meaning of "prior". Minute does not read it: that view also computes YoY and cadence, which
Minute does not serve, and keeping Minute's read surface separate lets HQ change its view
without changing what a subscriber can reach. Spec:
[`features/client-app/indicator-change-spec.md`](./features/client-app/indicator-change-spec.md).

---

## 2026-12-05 — Dashboard sparkline views

`20261205000000_dashboard_sparkline_views.sql` adds `v_onchain_sparkline` and
`v_indicator_sparkline`, both `security_invoker`. Each returns one row per indicator with its
series aggregated into parallel arrays, oldest → newest: the on-chain view keeps the last 365
current observations, the macro view the full current history.

Why: the dashboard read `v_onchain_series` whole. It held 11,196 rows on 5 December, PostgREST
caps a response at `max_rows = 1000`, and ordered by `indicator_id` the first 1,000 rows were all
`supply`, which is not on the dashboard, so every on-chain sparkline drew nothing.
`v_indicator_series` (843 rows) was heading the same way. One row per key keeps the response at
the number of indicators however long history grows. The Supabase adapter flattens the arrays back
into the existing point shapes, so the `@platform/data` contract is unchanged.
`v_onchain_series` and `v_indicator_series` stay as they are for their filtered readers (findings
engine, MVRV and ETF views, BTC price fallback). Spec:
[`features/web-progressive-loading/spec.md`](./features/web-progressive-loading/spec.md#3-the-landmine-on-chain-sparklines-are-empty).

---

## 2026-12-04 — Lex capability notes drop the AFSL/AR premise

`20261204025627_lex_capability_notes_retire_afsl.sql` updates the `notes` of the `lex` /
`content_compliance_review` row in `platform_capabilities`, removing "under AFSL/AR". BTS gives no
financial advice, holds no AFS licence and is not an Authorised Representative, and Simon routes on
these notes, so the premise had to go from the data as well as from Lex's prompt. Data only: no
table, column or constraint changes, and nothing else in the row moves.

---

## 2026-12-02 — Content inbox: `content_items.news_item_id` and stage counts

`20261202100000_content_items_news_item_id.sql` adds `content_items.news_item_id UUID NULL
REFERENCES news_items(id) ON DELETE SET NULL` with a partial index, and backfills it from
`agent_activity`: every `social_post_drafted` row carries the story in `proposed_actions[0].story_id`
and the content item in `entity_id` (TEXT, so the join casts). 543 of 581 Charlie drafts matched on
2 December; the rest, and every manual item, stay NULL. The social-post workflow now writes the
column on insert (`buildSocialPostRow`). It also adds `content_status_counts()`, a SECURITY INVOKER
function returning `(status, count)` so the inbox's stage tabs cost one grouped read; EXECUTE is
revoked from `anon`.

Why: `/content` was a six-column kanban with 574 drafts in one column. It is now an inbox of
stories, and Charlie writes LinkedIn and X from the same story, so a list of stories is half the
length of a list of drafts. The story link previously lived only in the activity log.

## 2026-11-20 — Social post images: headline cards (canon v1.4)

`20261120100000_brand_visual_v1_4.sql` adds two columns to `brand_visual`: `card JSONB NOT NULL`
(default `{ enabled: true, headline_size_max: 64, headline_size_min: 44, max_lines: 4, kicker: true }`),
the headline card settings, read through `toBrandVisual` with tolerant defaults; and
`headline_composition_block TEXT NOT NULL DEFAULT ''`, the paragraph `buildImagePrompt` sends only
for a headline card's square art. It then moves the active row to v1.4 in place with that paragraph,
guarded on `version = '1.3'`, so a canon saved from `/brand` is left alone (paste the paragraph into
Brand → Visual → Headline cards instead). No other canon text changes.

`20261120100001_content_images_headline_cards.sql` is additive. `content_images` gains `card_type`
(`'headline' | 'image_only'`, NULL on older rows), `headline`, `kicker`, `headline_verdict` (Lex on
the headline, the shape of `alt_text_verdict`) and `master_path` (the unmarked art the cards were
composed from, `master-1x1.png` or `master-16x9.png`; NULL on older rows, whose master is
`master-16x9.png` beside their cards). `content_image_requests.action` admits `'recompose'`, and a new
`card JSONB` column carries its payload (`{ generation_group_id, show_headline, headline, kicker }`),
required by `content_image_requests_card_present` when the action is `recompose`.
`agent_activity.proposed_actions` gains JSONB keys only (`card_type`, `card_reason`, `headline`,
`headlines`, `headline_choice`, `kicker`, `hook_repeat`), and `social_image_recomposed` is a new
action value (`agent_activity.action` has no CHECK).

Why: most image ideas were riddles. Abstract finance cannot be drawn literally under the no-text
rule, so the brief fell back on allegory a feed has no time to decode. A short headline set in real
type by code beside the picture carries the meaning; the picture only has to be recognised. Chris
made headline cards the default on 2026-11-20. Spec: `docs/features/social-post-image/feature-spec.md`.

---

## 2026-11-17 — News: `news_sources.multi_story`

`20261117200000_news_sources_multi_story.sql` adds `news_sources.multi_story BOOLEAN NOT NULL
DEFAULT false` and sets it on the Fear & Greed source. A multi-story source's emails are split into
sections (`apps/agents/src/lib/roundupSections.ts`) and key points are extracted per section, still
into one `news_items` row per email. Why: the 17 Nov Fear & Greed lead story (RBA minutes revealing
why three members dissented) never became a key point; extraction over the whole roundup kept only
the 3 Nov vote it restated, and the social-post routine hooked on that.

No column changes for `news_items`, but two JSONB shapes change. In `key_points[].asOf`, code now
sets the value: a `new` point gets the Melbourne date of `published_at`, and other points keep a
valid `YYYY[-MM[-DD]]` no later than publication or get `null`. It used to be free text from the
model. `rex_metadata` gains `extraction_flags` (`no_new_key_points`, `lead_has_no_new_key_point`)
for a fresh item still without a `new` point after a retry, with `needs_human_review = true`.

---

## 2026-11-09 — Social post images: canon v1.3 (data only)

`20261109300000_brand_visual_v1_3.sql` changes data, not schema: no column is added, dropped or
renamed. It moves the active `brand_visual` row to v1.3 in place: the style block's opening now
asks for "a flat, straight-on scan of the printed sheet that fills the whole frame", "a hand-pulled
print" becomes "hand printing", and one line is appended to `prohibited_block` naming the
photographed-print look (table, paper edges, perspective, shadows). Guarded to run once, and only
over an unedited v1.2 canon (`version = '1.2'` and the v1.2 style block): a canon saved from
`/brand` has a later version and is left alone. Why: a render came back as a linocut photographed
on a wooden table. `agent_activity.proposed_actions` gains JSONB keys only (`corners`,
`round_two`). Spec: `docs/features/social-post-image/feature-spec.md`.

---

## 2026-11-09 — Social post images: `v_image_pick_agreement`

`20261109200000_image_pick_agreement_view.sql` adds a view, `WITH (security_invoker = true)`, so
`content_images`' team-only RLS applies to the reader. One row per decided candidate set: the
group the founder selected and kept (`is_selected` and `review_outcome = 'kept'`) against the
group the reviewer ranked first (`image_brief->'review'->>'rank' = 1`), with each side's symbol,
layout and recognisable / twist_visible / on_hook scores, and `agreed`. Sets left on their default
selection are excluded (a default is not a pick), as are sets only regenerated or removed. Rows
are read one per `generation_group_id`, since a group has a row per draft. `agreed` is NULL when
the pick or the set has no reviewer verdict (a review fallback, or a founder's own Edit brief
render). No table changes. Read by the `/brand` Visual tab's Reviewer agreement panel; why:
evidence on whether the reviewer's scoring matches the founder's taste, before changing it.

---

## 2026-11-09 — Social post images: canon v1.2 (data only)

`20261109100000_brand_visual_v1_2.sql` changes data, not schema: no column is added, dropped or
renamed. It moves the active `brand_visual` row to v1.2 in place, as the `/brand` save action
does: a linocut style block, a three-entry palette (paper, ink, gold), a big-subject full-bleed
composition block, three lines appended to `prohibited_block`, v1.1's 25 stock-symbol terms
removed from `prohibited_terms` (the v1.0 finance clichés stay), `style_anchor_paths` cleared
(the objects stay in storage), v1.1's four layouts set `is_active = false` and four added
(`hero_left`, `close_crop`, `diagonal`, `against_gold`). Guarded to run once, and only over the
unedited v1.1 style block. `content_images.image_brief` now holds `{ tension, symbol, twist,
subject, layout, alt_text }` for new images; older rows keep their shape and `readStoredBrief`
reads all three. Why: v1.1's images were clever concept sketches that did not read at phone
size. Spec: `docs/features/social-post-image/feature-spec.md`.

---

## 2026-11-08 — Social post images: canon v1.1 and candidates

`20261108100000_brand_visual_v1_1.sql` adds `brand_visual.layouts` (JSONB, `[{ key, label,
description, is_active }]`) and moves the active canon to v1.1 in place, as the `/brand` save
action does: a style block built on the drawn/undrawn device, a bright-paper palette entry, a
layout-led composition block, four seeded layouts, and a stock-symbol list (hourglass, clock,
compass and the rest) appended to `prohibited_terms`. Guarded to run once (only while `layouts`
is empty). `motifs` is kept, untouched: v1.0 images reference it. Why: v1.0's motif list mapped
a post's topic to a stock symbol, and the first real post came back as a centred hourglass on
yellowed paper.

`20261108100001_content_image_candidates.sql` adds `content_images.candidate_set_id` (UUID),
`candidate_index` (SMALLINT) and `is_selected` (BOOLEAN NOT NULL DEFAULT true, which backfills
every existing row as selected), and extends `review_outcome`'s CHECK with `not_chosen`. A run
renders up to three candidates, each its own generation group sharing a candidate set; one is
selected, per run rather than per platform, and everything that consumes an image reads
`is_selected = true` only. Unpicked candidates stay, marked `not_chosen` when a founder picks
another, as the signal a later feedback step reads. Spec:
`docs/features/social-post-image/feature-spec.md`.

---

## 2026-11-08 — `platform-files` storage limited to team members

`20261108000004_platform_files_team_only.sql` rewrites the bucket's four `storage.objects`
policies from "any `authenticated` session" to `authenticated` and `is_team_member()`, the form
the `papers` and `product-images` buckets already use. Minute subscribers are `authenticated`
too, so they could list and read the whole bucket, which since the social post image step
includes unpublished draft images. Unaffected: the agents server (service-role key bypasses
RLS), signed URLs already issued (the draft email's 7-day image links, previews, downloads carry
their own token), and the anon `platform_files_objects_public_select` policy behind `/share/<id>`.
The `reports` bucket has the same open pattern and is not changed here.

---

## 2026-11-08 — Social post images: capability row

`20261108000003_capability_social_post_images.sql` registers `charlie` /
`social_post_images` in `platform_capabilities` so Simon's capacity check knows the image step
exists. Guarded with `WHERE NOT EXISTS`, since the table has no unique key on
`(agent_name, capability)`.

---

## 2026-11-08 — Social post images: `content_image_requests`

`20261108000002_content_image_requests.sql` adds the queue behind the image slot on
`/content/[id]`. The web app cannot reach the agents server over HTTP, so "Regenerate image",
"Render with this brief" and an alt-text edit insert a row (`regenerate`, `render_brief`,
`recheck_alt_text`); `contentImageRequestListener` claims it via Realtime (`pending` →
`working`) and resolves it to `done` or `failed` with an error the page shows. A CHECK
requires `brief` on `render_brief`. Rows are kept as the record of who asked for what.
`is_team_member()` RLS; in the Realtime publication with `REPLICA IDENTITY FULL`. Spec:
`docs/features/social-post-image/feature-spec.md`.

---

## 2026-11-08 — Social post images: `brand_visual`, `content_images` provenance

`20261108000000_add_brand_visual.sql` adds `brand_visual`, the versioned visual canon for the
daily social post image (app-layer singleton like `brand_voice`, `is_team_member()` RLS), seeded
with v1.0: light, hand-drawn sketch style, one gold accent, a closed vocabulary of ten motifs.
It is a table rather than code so the founders can tune it without a deploy, and every image
records the version it used. `prohibited_block` is sent to the image model; `prohibited_terms`
is not — it feeds the deterministic brief linter. The same migration widens
`model_configs.scope_type` to admit `image_step`, because an image scope resolves to a model id
string rather than a language model and never falls back to an agent.
`20261108000001_extend_content_images.sql` adds nullable provenance columns to
`content_images` (`generation_group_id`, `image_brief`, `assembled_prompt`,
`brand_visual_version`, `model_id`, `generation_ref`, `cost_usd`, `is_style_anchor`,
`review_outcome`, `alt_text_verdict`), so any generated image can be explained later — which
prompt, which model, which canon, what it cost. Uploads are unaffected. Spec:
`docs/features/social-post-image/feature-spec.md`.

---

## 2026-10-24 — Newsletter extraction: raw HTML, per-source link rules

`20261024000000_newsletter_extraction.sql` adds `news_item_raw`, one row per email item
holding the body as received (capped at 1 MB, with `raw_chars` recording the length before the
cap and `extractor_version` naming the cleaner that wrote the current `body_markdown`), so
extraction can be re-run as the cleaner improves. It is its own table rather than a column on
`news_items` because raw newsletter HTML carries subscriber tokens: its only policy is
`is_team_member()`, and it must never reach a client read model. `news_sources` gains
`link_allow_patterns`, `link_deny_patterns` (host or host-plus-path prefixes) and
`link_extract_config` (Jina `targetSelector`/`removeSelector`), all applied to a followed
link's real URL before any fetch. `news_items.body_truncated` marks a body the HTML or Jina cap
cut. `news_items_backfill_snapshot` (team-only) holds the original of every row the one-off
backfill changes; it carries the tokens being removed, so a follow-up migration drops it once
the acceptance queries pass. The migration also switches off link following for the Seeking Alpha source: 1,031
followed items averaged 0.10 and 21 reached 0.5. Spec:
`docs/news-source-email-extraction-spec.md`; build notes:
`docs/news-source-email-extraction-build-progress.md`.

---

## 2026-10-13 — Turn-aware transcript segments

`20261013000000_turn_aware_transcript_segments.sql` adds `transcript_segments.speakers`
(TEXT[], GIN-indexed) and the `podcast_transcript_utterances` side table. `buildSegments`
used to keep a segment's `speaker` only when one voice held the whole ~600-token window, so
75% of Deepgram segments had none. Windows now break on a speaker change once they hold 600
chars, `speaker` means the primary speaker (75% of the chars), and `speakers` lists everyone.
The utterance table keeps the raw Deepgram labels and the label → name map, so naming can be
re-run without re-transcribing. It is not a column on `podcast_episodes` because that table is
on realtime and a ~150 KB blob would ride every change event. Team-only RLS through
`is_team_member()`. Spec: `docs/features/podcast-transcripts/turn-aware-chunking-spec.md`.

---

## 2026-10-19 — Minute library papers: resolve commit and the daily watch

`20261025000000_paper_resolve.sql` adds `commit_paper_resolve(payload)`. The function writes
one paperResolve result in one transaction: the paper, its venue, copies, authors, the
published-version edge for a draft, notices and reconciliation verdicts. It deduplicates on
DOI, then OpenAlex ID, arXiv ID, handle and URL, and never on a title. A re-run updates
metadata and copies but reclassifies only a `candidate` without an override, and it never
un-retracts a paper. The function is invoker-rights, revoked from `anon` and
`authenticated`, and granted to `service_role`. The migration also adds `paper_watch` to
`routines.action_type`, seeds the daily watch routine inactive, and seeds the default "bitcoin
in title or abstract" watch. Why: `docs/features/client-app/library-papers-build-progress.md`.

---

## 2026-10-18 — Minute library: peer-reviewed papers (data layer)

`20261018100000_library_papers.sql` adds the twelve `paper_*` tables behind `/library/papers`,
the private `papers` storage bucket, `pg_trgm` (in `extensions`), and five `security_invoker`
views. Four rules are enforced in the schema, not in code. First, no stored PDF can exist for
a licence a named person has not approved, or for one its own confirmed location does not
carry. Second, `access_tier` (`read_here`, `read_at_source`, `metadata_only`) is derived by
`refresh_paper_access()` and logged to `paper_events` whenever a copy, licence decision or
peer-review status changes; a preprint never lifts its published version, and a repository
copy counts only once `verified_at_host`. Third, publishing needs Lex, peer review, a relevant
tier, a slug, a summary and an accepted venue. Fourth, a publisher's abstract, and abstract and
full-text chunks, reach a subscriber only for a `read_here` paper, by RLS on their own tables.
The spec's source reconciliation rules that are facts about a copy are `CHECK`s: SSRN is never
a published or accepted version, and a preprint server's copy is a submitted version. A draft
is its own paper, linked to its published version by `published_version_of`. `papers.handle` and `papers.source_url` identify works with no
DOI, OpenAlex or arXiv ID. The seed approves CC BY, BY-SA, CC0 and public domain (decided by
Chris Pollard); everything else is link-out. Where this differs from the spec's reference DDL,
and why: `docs/features/client-app/library-papers-build-progress.md`.

---

## 2026-10-10 — `podcast_episodes` joins the Realtime publication

`20261010000000_enable_realtime_podcast_episodes.sql` adds `podcast_episodes` to
`supabase_realtime`. The `/news/podcasts` per-row actions write `pending_action` for
`podcastActionListener`, but the table was never published, so those writes emitted no
event and only ran when the listener's 5-minute reconcile sweep found them. Replica identity
stays DEFAULT: the handler reads only `id` and `pending_action`, and FULL would log the old
`transcript_text` to WAL on every update. Applied to live by hand first; the migration is
guarded on `duplicate_object`, so the push is a no-op.

---

## 2026-10-09 — RBA cash rate reads the daily target

`20261009000000_rba_cash_rate_daily_table.sql` repoints the `RBA Cash Rate Target` indicator
from F1.1 to `F1:FIRMMCRTD`. F1.1's FIRMMCRT is the target's monthly average, so the
29 September hike to 4.60 was stored as 4.36. The RBA adapter now keeps the last daily value
of each month. The averaged observations are marked `is_current = false`, not deleted, and
the next indicator poll backfills the series from F1.

---

## 2026-10-06 — Corporate holdings: discovery into `research_documents`

`20261006010000_research_filing_discovery.sql` gives a `report_watch` source a company
binding, so filings it finds are registered for the research ingest instead of acquired
for the news feed.

- `news_sources.research_company_id`. A CHECK makes a bound source EDGAR only, and EDGAR
  bound only: an unbound 8-K feed would reach the news feed, and a bound RSS feed would
  register documents with no form type to class them by.
- `report_candidates` admits discovery method `edgar` and status `registered`, and gains
  `research_document_id`.
- A partial unique index on `research_documents (company_id, venue, announcement_id)`, so
  one filing is never registered twice. Live had no duplicates.
- Seeds an EDGAR source for each SEC filer on the register (Strategy, Sequans, RUM Group,
  Angel Studios), from filings dated 1 September onward, with 8-K items 1.01, 2.02, 7.01
  and 8.01. The CIKs come from each record's hand-entered filing URLs and also go into
  `company_identifiers` as `sec_cik`.

---

## 2026-10-06 — Corporate holdings: the ingest drafts the subscriber summary

`20261006000000_research_summary_drafts.sql` adds `research_summary_drafts` and a trigger
on `research_companies`.

- A table of its own rather than a column on `research_companies`. A subscriber's session
  can read a cleared record's row, and RLS is per row, not per column. As a column, every
  redraft would also flag the record "changed since review".
- Team-only RLS through `is_team_member()`.
- `refuse_unedited_summary_draft` refuses clearance (or a cleared summary rewritten)
  when `client_summary` matches the draft, whitespace collapsed.

---

## 2026-10-05 — Corporate holdings: content changed since review

`20261005100000_content_changed_since_review.sql` adds `content_updated_at` and
`changed_since_review` to `research_companies`, `treasury_events`,
`research_company_facts` and `research_findings`.

- A reviewed record kept saying "reviewed" after direct SQL rewrote its content. On
  333D the curator notes, tier and summary changed with the old `reviewed_at` intact.
- `updated_at > reviewed_at` would have flagged records nobody edited, because a
  clearance or any other workflow write bumps `updated_at`.
- A `BEFORE UPDATE` trigger, `stamp_content_updated_at`, sets `content_updated_at` when a
  column outside its exclusion list changes. The list covers review, clearance, audit and
  run columns, so a new column counts as content by default. A client summary written in
  the same update as a clearance is covered by that clearance.
- `changed_since_review` is a stored generated column. It is true for an `internal` row
  whose `content_updated_at` is later than `reviewed_at`, or whose `reviewed_at` is NULL
  (every row the 20261003 backfills made `internal`).
- It flags and does not demote. `v_research_review_queue` lists changed records and rows
  with their counts. The ledger, publishable, facts and absences views carry the column.
- `v_research_publishable` also gains `ingest_run_id`, which the internal app's shared
  ledger column list already selected.

---

## 2026-10-05 — Routines: "Run now" works on a switched-off routine

`20261005000000_routines_run_requested_at.sql` adds `routines.run_requested_at`.

- "Run now" used to set `next_run_at` to now, but the scheduler selects only active
  routines, so a switched-off routine never ran while the page said it was queued.
- "Run now" now sets `run_requested_at`. The scheduler runs any routine with one, active
  or not, claims it by clearing the request, and leaves `is_active` and `next_run_at`
  alone.

---

## 2026-10-04 — Corporate holdings: the weekly ingest routine

`20261004010000_research_ingest_routine.sql` extends `routines.action_type` with
`'research_ingest'` and seeds "Weekly corporate research ingest".

- It is seeded inactive, so the first run is started by hand.
- Each firing runs the ingest once per record that is not retired, and emails the team
  when draft rows are waiting.

---

## 2026-10-04 — Corporate holdings: the run that wrote a row

`20261004000000_ingest_run_id.sql` adds `ingest_run_id` to `treasury_events` and
`research_findings`, so a reviewer can approve exactly what one ingest run produced.

- `commit_research_ingest` stamps it from `payload.run_id`. A later run that changes a
  row's facts takes over its run id with its draft state; an unchanged re-read keeps
  both.
- `v_research_ledger` and `v_research_absences` carry the column, restated
  `security_invoker`.

---

## 2026-10-03 — Corporate holdings: review state on rows

`20261003220000_row_review_state.sql` adds `review_state` (default `draft`), `reviewed_by`
and `reviewed_at` to `treasury_events`, `research_findings` and `research_company_facts`.
Existing rows inherit their company's state.

- **Policies:** the client read policies on events and facts check the row as well as
  the record.
- **Views:** `v_research_publishable` requires a reviewed row. `v_research_ledger`,
  `v_company_facts` and `v_research_absences` carry `review_state` and drop retired
  rows. The new `v_research_review_queue` lists every record with a draft record or
  draft rows. All are `security_invoker`.
- **Ingest:** `commit_research_ingest` sends a row back to draft, taking the new
  headline and detail, only when one of its facts changed. An unchanged re-read keeps
  the row's state and its reviewed wording.

---

## 2026-10-03 — Corporate holdings: `is_published` dropped

`20261003210000_drop_research_companies_is_published.sql` drops
`research_companies.is_published`. It is the contract half of `20261003200000`, which
replaced it with `review_state`. Nothing on live depended on it (no view, policy, function
or index), and no code read it. `jurisdiction_notes.is_published` is unaffected.

---

## 2026-10-03 — Corporate holdings: `review_state` and the subscriber summary

`20261003200000_research_review_state.sql` adds `review_state`
(`draft`/`internal`/`retired`), `reviewed_by`, `reviewed_at` and `client_summary` to
`research_companies`.

- **Why.** `is_published` meant "on the internal register" and could not tell a record an
  agent had created from one a human had read.
- **Backfill.** The three hand-seeded records and every client-cleared one become
  `internal`; the rest stay `draft`.
- **Six clearances revoked.** `client_clearance_needs_review` requires a cleared record
  to be `internal` with a non-blank summary. No cleared record had a summary, so Locate,
  DigitalX, Block, Strategy, Metaplanet and Sequans are withheld from Minute until one is
  written.
- **Policies and view.** The four client read policies and `v_research_publishable` gate
  on `review_state = 'internal'`. The view is restated with `security_invoker = true`.
- **Expand only.** `is_published` is left in place, and a later migration drops it.

---

## 2026-10-03 — `paywalled_domains`

`20261003120100_add_paywalled_domains.sql` adds the list of publishers whose
articles are marked paywalled without reading the page, edited from
`/news/sources`.

- **Why a list.** Our direct page fetch is blocked on every Bloomberg (558) and
  FT (509) article in the last 60 days, so neither page signal from
  `news_items.paywalled` ever fires for them. Being blocked is not itself evidence: The
  Block, Reuters and CryptoSlate block the fetch too and are free. The publisher
  has to be named.
- **Metered counts.** SMH, The Age, Project Syndicate and similar are seeded
  alongside the hard paywalls — a metered wall still stops a reader partway
  through the month.
- **Host or subdomain.** `ft.com` covers `markets.ft.com`. Stored bare and
  lowercase (no `www.`), enforced by a CHECK; the web action normalises a pasted
  URL down to its host first.
- **Only ever adds the flag.** A listed domain sets `paywalled = true`; an
  unlisted one falls back to the page and body signals. Removing a domain does
  not clear the flag on articles already ingested.
- **Alongside it, a wider body check.** Paywall wording is now looked for across
  the whole fetched body, not the first 2,000 characters, and includes FT's
  "Subscribe to unlock this article" — present in 453 of those 509 FT bodies,
  about 12,000 characters in.
- RLS: `is_team_member()`, one `FOR ALL` policy.

---

## 2026-10-03 — `news_items.paywalled`

`20261003120000_add_news_item_paywalled.sql` adds a nullable **`paywalled
BOOLEAN`** so the daily `news_curation` digest can mark stories a reader will hit
a paywall on.

- **Detected at ingestion, from the page we already fetch.** The web-page paths
  (RSS scan, Tavily search ingest, newsletter followed links) fetch each article's
  HTML for its og:image; `fetchPageMeta` reads the paywall signal from the same
  response — schema.org `isAccessibleForFree: false` (the markup publishers give
  Google for paywalled content) or `article:content_tier` of `locked`/`metered`.
  A subscribe-to-continue stub in the Jina body also counts.
- **Null is not false.** Null means nobody checked: rows from before this column,
  email newsletter bodies (the subscription already paid for them), report PDFs,
  and pages that could not be fetched. False means the page was read and carried
  no paywall signal. The digest only marks `true`.
- **No backfill.** Older rows stay null; the digest looks back 24 hours, so the
  pill is accurate from the first run after deploy.

---

## 2026-10-03 — Security-definer functions anon could call

`20261003020000_lock_security_definer_functions.sql`. Two earlier migrations restricted
SECURITY DEFINER functions with `REVOKE … FROM PUBLIC` plus a narrow `GRANT`.
Supabase grants EXECUTE on new `public` functions directly to `anon`, `authenticated`
and `service_role`, so that revoke removed nothing. On live, `anon` could call:
- `social_credential_token`, which decrypts a stored LinkedIn token;
- `store_social_credential` and `delete_social_credential`;
- `audit_permissive_policies`.

No token was stored, so nothing was readable. But the account ids were in
`v_campaign_matrix`, which anon could read until `20261003010000`.

Now:
- **Token:** service role only.
- **Store and delete:** revoked from `anon`, and they check `is_team_member()` (or the
  service role) inside, because `authenticated` also covers Minute subscribers.
- **Policy audit:** revoked from `anon`.

Checked on live inside a rolled-back transaction:
- `anon` and a subscriber are refused.
- A team member can store but not read a token.
- The service role can read one.
- RLS still answers anon with empty results, not errors.

`packages/db/src/migrations.test.ts` fails on any SECURITY DEFINER function never
revoked from `anon` by name, except a short allowlist with reasons.

---

## 2026-10-03 — Every view runs as the caller (security_invoker)

`20261003010000_views_security_invoker.sql` — sets `security_invoker = true` on all 33
views in `public`. The Supabase advisor flagged every one as a security-definer view
(ERROR, lint 0010). A view without the option reads its tables with its owner's
privileges, past RLS, and `anon` and `authenticated` hold SELECT on it through the
default grants. The anon key ships in both apps' browser bundles, so with no session
`/rest/v1/` returned the CRM (533 rows of `v_recent_interactions`, 25 of
`v_contacts_overview`), the whole research ledger and the rest. A Minute subscriber
could read the same.

Measured on live inside a rolled-back transaction before shipping:
- **Team member:** identical row counts on all 33 views.
- **Anon:** zero rows on every one.
- **Minute subscriber:** only what the client policies already admit.

Nothing in `apps/client` reads a view, and `apps/agents` uses the service role, which
bypasses RLS either way.

`CREATE OR REPLACE VIEW` resets a view's options, so a later redefinition silently
undoes this. Write every new or redefined view `WITH (security_invoker = true)`.
`packages/db/src/migrations.test.ts` replays the migrations and fails if any view ends
without the option. It replays filenames, so a view-redefining migration also needs a
timestamp later than everything already on `main`.

---

## 2026-10-02 — Corporate holdings: the ingest records the filing item it read

`20261002200000_commit_ingest_source_section.sql` — `commit_research_ingest` writes
`source_section_id` on `treasury_events`, insert and update. The gate already judged a
claim by its section's class when one was cited; the RPC never passed one, so every
ingested event was judged by its whole document's class. The body is otherwise
20260904000000's, unchanged.

---

## 2026-10-02 — Corporate holdings: encumbrance on the position view

`20261002100000_position_view_encumbrance.sql` — `v_company_position` selects
`encumbered_quantity`, `encumbrance_counterparty` and `encumbrance_obligation`, appended
to 20261001030000's definition. The columns were added to the snapshots table in
`20261001100100`, but the view never selected them.

---

## 2026-10-02 — Corporate holdings: canonical event natural keys

`20261002000000_canonical_event_natural_keys.sql` — rewrites the twelve
`treasury_events.natural_key` values not in the `<slug>:<code>:<YYYY-MM-DD>` form the
ingest now computes. Otherwise the first real run would reconcile them as new and
duplicate the rows. A row is skipped where its canonical key is already taken.

---

## 2026-10-01 — Corporate holdings: drop the per-scheme identifier columns

`20261001120000_drop_research_company_identifier_columns.sql` — the contract half of
`20261001100000`. Drops `research_companies.acn`/`abn`/`arbn`/`isin`/`lei` and their
partial unique indexes, after refusing to run if any value exists only in those
columns. Their guarantee, that no two companies share a registration number, moves to
a unique index on `company_identifiers(scheme, value)`.

---

## 2026-10-01 — Corporate holdings: identity, holdings vocabulary, absence and divergence

Steps 2–4 of `docs/features/corporate-holdings/schema-ingest-spec.md`, one migration each.

- **`20261001100000_research_identity_and_calendars.sql`** — `company_identifiers`
  (scheme/value, with validity dates), backfilled from `acn`/`abn`/`arbn`/`isin`/`lei`.
  Those columns stay for now: migrations apply on merge, before the apps redeploy,
  so dropping a column the deployed app still selects would break it. A later
  migration drops them. `jurisdiction` becomes nullable with `jurisdiction_basis`
  and a check that a NULL jurisdiction says `unknown` (Hamak, RUM Group, which held
  the string `unknown`). `company_listings.security_class`. `fiscal_calendar_type`,
  with Goodfood's week-based sentence moved out of `financial_year_end`.
  `reporting_standard` admits `jgaap` (Metaplanet, was `other`).
- **`20261001100100_research_holdings_vocabulary.sql`** — `etf_wrapped` basis
  (not comparable). Encumbrance columns on snapshots, as a flag rather than a basis
  per the 29 September decision, so there is no `pledged_collateral` basis.
  `cost_basis_convention` (Strategy inclusive, Metaplanet net). `holding_status` +
  `exited_on` (Sequans exited 24 September 2026). `restricted_metrics`, seeded with
  six issuer metrics. No `asset_class` on snapshots: they already carry `asset`.
- **`20261001100200_research_absence_and_divergence.sql`** — `ledger_absence_reason`,
  backfilled for the seven records without a ledger. `research_documents.resolution_status`,
  which the ingest now maintains. `secondary_claims`. `tracker_divergence` finding type.

---

## 2026-10-01 — Corporate holdings: rank by filing item, per-field source sets

`20261001030000_source_sections_and_allowed_classes.sql` replaces the source
gate's single rank threshold. Spec: `docs/features/corporate-holdings/schema-ingest-spec.md`
(Decisions 1 and 2, and the 29 September decisions).

- **`field_source_classes`** — each field accepts a set of source classes.
  `field_source_minimums.min_source_rank` is dropped; the table keeps the field
  catalogue, rationale and `client_fact_class`. A threshold could not say that
  custody may come from a 10-K's business description while the ledger may not.
- **`source_classes`** — `filed_financials` (10-Q statements and notes) and
  `filed_narrative` (10-K/10-Q Items 1–7, MD&A) added; `investor_presentation`
  renamed `furnished_release` and its documents moved across. `rank` is now
  display order only.
- **`research_document_sections`** — a claim may cite one section of a
  document; facts, events and snapshots gain a nullable `source_section_id`. The
  gate uses the section's class when one is cited, and refuses a section from a
  different document.
- **`assert_source_accepted(doc, section, field)`** replaces
  `assert_source_minimum(doc, field)`. `v_research_ledger`, `v_company_facts`
  and `v_company_position` report the cited section's class and append
  `source_filing_item`.
- **Data:** the six 10-Qs registered as `audited_accounts` with
  `is_audited = false` (Angel Studios, RUM Group) become `filed_financials`.
- Every set contains everything the old threshold admitted, and the migration
  re-checks every stored claim and fails if any would now be refused.

---

## 2026-10-01 — Corporate holdings register records 4–12

`20261001010949_seed_register_records_4_to_12.sql`, generated by
`packages/db/src/seeds/dump-register-seed.ts`, puts the nine records written
directly to the live database (Strategy, Metaplanet, 333D, Hamak Strategy,
Panther Metals, Angel Studios, RUM Group, Goodfood, Sequans) into the migration
history, so a reset or a branch reproduces all twelve. Every statement is
`INSERT … WHERE NOT EXISTS` on the row's natural key, so against live it is a
no-op. Records land unpublished and uncleared.

---

## 2026-09-23 — Product image gallery with a featured image and focal point

`20260923000000_product_images.sql` lets a product or service carry several
uploaded images instead of one pasted URL.

- **`product_images`** — one row per uploaded file in the new private
  `product-images` bucket (10 MB, image types only). Rows cascade with the
  product; `deleteProduct` removes the files, which do not.
- **The featured image is a pointer on the parent**, `products_services.featured_image_id`,
  not an `is_featured` flag on the child. One column can only name one image, so
  two featured images is unrepresentable rather than guarded. The key is composite
  — `(featured_image_id, id) → product_images(id, product_service_id)` — so it
  cannot name another product's image, and deleting the featured image clears only
  the pointer (PG15 column-list `SET NULL`). With no pointer the app falls back to
  the first image in gallery order.
- **One focal point per image, not one crop per shape.** `focal_x`/`focal_y` are
  percentages fed straight to CSS `object-position` under `object-fit: cover`, so the
  same stored point keeps the subject in frame for a square tile and a 16:9
  banner. The default 50/50 is exactly what `cover` does with no position, so an
  untouched image renders as it always would have.
- **Storage policies use `is_team_member()`**, not the `authenticated` role the
  `platform-files` policies still carry.
- **`product_image_url` is retired, not dropped.** The web app no longer reads or
  writes it — the gallery replaces the URL field on the product forms. It held an
  external link, not a stored file, so there was nothing to migrate, and dropping
  the column would discard links already entered. Drop it in a later migration
  once nobody needs them.

---

## 2026-09-16 — `privacy_policy_url` onto `company_profile`

`20260916010000_privacy_policy_url_on_profile.sql` retires the last Service
Statement variable that did not live in the database.

- **It was an environment variable, in two places.** `bts_privacy_policy_url`
  was `source: 'manual'` in the variable schema and read from
  `NEXT_PUBLIC_PRIVACY_POLICY_URL` — by the gate in `apps/client` and by the
  publish page in `apps/web`, which are separate Vercel projects. Publishing one
  document meant setting one string twice and redeploying both, because Next.js
  fixes `NEXT_PUBLIC_` values at build time.
- **The failure mode was indistinguishable from a bug.** A complete profile plus
  an unset variable still blocked the gate, and `/compliance` named a key with no
  field on the form under it. Setting it on Minute and then reading `/compliance`
  say it was unset is what actually happened; `20260916000000`'s notes record it.
- **The reasoning that kept it out was true and not load-bearing.** The page it
  points at is a commitment that a page exists rather than a fact about the
  company. So is an ABN a commitment that the entity is registered, and a person
  verifies both before the statement goes active either way. What the variable
  bought was a value `/compliance` could not fix.
- **Nullable and unseeded**, like the rest of the table — a placeholder URL would
  ship inside a document subscribers acknowledge. No backfill is possible from
  SQL, so wherever the variable is already set the column starts empty and the
  gate stays closed until the value is typed into `/compliance`. Afterwards the
  variable can be deleted from both Vercel projects.
- **No policy change.** `company_profile_client_read` is a table policy with no
  column list, so a subscriber can read the new column without one.

---

## 2026-09-16 — Consolidate company identity onto `company_profile`

`20260916000000_consolidate_company_identity.sql` gives the company's legal
identity one home. It had two.

- **The overlap was five fields.** `20260424000000` seeded `company_record_types`
  with built-in `legal_name`, `trading_name`, `abn`, `acn` and `website`, and
  they were filled in. `20260911010000` then created `company_profile` as a typed
  singleton for the Service Statement and the `/prepare` front matter, with the
  same five values among its thirteen columns — and nobody filled it in, because
  doing so meant typing them a second time.
- **Three consumers, two tables.** The newsletter footer and the news digest
  email read `company_records`; the Minute gate, the `/prepare` front matter and
  `/compliance` read `company_profile`. They had not yet disagreed only because
  the second copy was empty. `assembly.ts` already carried an alias map
  (`bts_abn` → `abn`, `public_website` → `website`) reconciling the two naming
  schemes.
- **`company_profile` won on RLS, not on taste.** A subscriber must read legal
  identity to render the Service Statement, and `company_profile` already carries
  `company_profile_client_read`. `company_records` is team-only and its types are
  user-extensible from `/company`, so opening it to subscribers would mean an
  allowlist policy on `type_key` that the next custom record type silently
  escapes. It is also EAV, which collapses "the field is blank" and "the type
  does not exist" into one answer — the distinction `resolveDocument` exists to
  draw.
- **The record types go, not just the rows.** Leaving them would let someone add
  a second `legal_name` from `/company` tomorrow, and `deleteCompanyRecordType`
  refuses to remove a built-in, so the UI could not undo it. `tagline`, `logo`,
  `mission`, `vision`, `values`, `about` and `cert_incorp` are untouched —
  free-form reference material with no fixed schema and no subscriber reading it
  is what `company_records` is good at.
- **Both cleanup statements are guarded on the copy having succeeded.**
  `legal_name` and `trading_name` are NOT NULL, so a profile row can only be built
  when both exist. Where they do not, the INSERT is a no-op and the DELETEs are
  skipped in turn rather than deleting originals that were never copied.
- **This seeds a real ABN, and `20260911010000` said nothing in it would be
  seeded.** That rule was about not inventing a placeholder that ships to whoever
  reads an export. Every value here is copied from a row a founder typed.

The eight remaining profile fields — registered address, state and postcode,
public phone and email, and the three complaints fields — existed nowhere in the
schema and are still blank. Nothing can copy them.

## 2026-09-04 — Corporate holdings register

`20260904000000_add_corporate_holdings.sql` adds the fourteen tables, one
trigger and five views behind the corporate research register — companies
holding bitcoin on their balance sheet, read by Australian CFOs deciding
whether and how to do the same. Spec:
[`corporate-research-spec.md`](./features/corporate-holdings/corporate-research-spec.md).

- **Three rules are enforced in the schema, not in code comments.**
  `holding_bases.comparable` decides what may enter an aggregate;
  `enforce_source_minimum()` rejects a ledger row sourced from below the field's
  minimum source class at write time; and no table keys on a ticker —
  `company_former_names` and `company_listings` are the lookup paths, because
  three research records produced six identifier changes between them.
- **Open vocabularies are tables, not CHECKs.** `holding_bases`,
  `source_classes` and `field_source_minimums` are seeded lookups, so adding a
  fifth basis is an INSERT rather than a migration. Four bases were discovered
  empirically across three records; assume a fifth exists.
- **AUD is computed, never stored.** `fx_rates` plus a join in
  `v_research_ledger`. `consideration_aud` comes back NULL where no rate exists
  for the event date — a missing rate is a gap to fill, not a number to invent —
  and every converted figure carries the rate that made it.
- **`research_findings` is a new table rather than a widening of the findings
  engine.** The spec left this open, assuming the existing engine took a
  polymorphic subject. It does not: `finding_metric_config`,
  `finding_thresholds` and `finding_watch` are keyed on metric series for the
  daily market report and carry no subject columns. Both engines keep the same
  rule — the deterministic payload commits before any narration, so `summary`
  and `materiality` are nullable.
- **Two corrections to the reference DDL shipped with the spec.** The
  `enforce_source_minimum()` trigger declared a local named `field_key`, which
  shadows the `field_source_minimums` column of the same name and fails at write
  time with a "missing FROM-clause entry" rather than the intended error; the
  local is now `target_field`. And `document_chunks.embedding` is indexed with
  HNSW to match every other embedding index in this schema, rather than ivfflat
  with `lists = 100`, which would have been built against an empty table.
- **Nothing is published.** All three seeded `jurisdiction_notes` land with
  `is_published = FALSE`. v1 is internal only, and
  `v_research_publishable` requires both gates — the company published AND the
  field classified publishable by Lex — so an unreviewed field defaults to
  internal rather than leaking.
- **`research_company_facts` closes a gap in the reference DDL.** The spec seeds
  `field_source_minimums` with `custody`, `accounting_treatment`, `mandate`,
  `covenants` and `operating_metric`, and gives none of them a column to live
  in — so five of the seven gated fields were unenforceable. Facts now carry
  their own source document and their own field key, gated by a second trigger
  reading `NEW.field_key`. A superseded claim is exempt from the gate and kept:
  the About page's self-custody claim has to be storable in order to be shown
  losing, and `v_company_facts` attaches it to the fact that beat it.
- **`commit_research_ingest` is the ingest workflow's persist step.** PostgREST
  has no transactions, and four sequential inserts from the agent server can
  half-succeed — leaving events committed while the classifications that gate
  them are missing, which fails in the one direction that matters. Everything is
  upserted on the natural key and the result separates inserted from updated,
  because "zero new rows on a re-run" is an acceptance criterion and "wrote
  nothing" is a different claim.
- **Acceptance.** `supabase/tests/corporate_holdings_acceptance.sql` runs the
  three session-1 criteria inside a transaction that rolls back. It hand-enters
  a fictional record end to end and keeps it out of the register, which is the
  same requirement seen twice.
  `supabase/tests/research_ingest_persist.sql` does the same for the RPC,
  including that a gated payload rolls back whole rather than committing the
  rows before the rejection.

---

## 2026-09-04 — The Locate Technologies record, hand-entered

`20260904010000_seed_locate_technologies.sql` seeds the first real record in the
corporate holdings register from
[the discovery dossier](./features/corporate-holdings/locate-technologies-dossier.md):
one company, three listings, one former name, ten documents, nine ledger events,
five holdings snapshots, six qualitative facts and eighteen classifications.

- **The regional register is seeded by hand, deliberately.** Discovery
  automation costs more than the manual pass, and the manual pass produces the
  ground truth the ingest workflow is diffed against.
- **Three things the source-class gate changed.** The 31 December 2025 holdings
  figure is absent, because its only source is an investor presentation — rank 4
  against a required rank 2. The website's custody claim is stored only as a
  superseded fact. And the Treasury Management Policy PDF is registered as a
  document that populates nothing: it is a company-directory file, so it could
  not populate the mandate field even once parsed, and the mandate comes from
  the offer document where its terms were actually read.
- **Dates are recorded no more precisely than the sources give them.** Where a
  document gives a month, the note says so; where a source gives no date,
  `published_at` is NULL rather than a plausible guess. A register built on
  provenance cannot invent a date and stay one.
- **Nothing is published.** `is_published` is FALSE, no classification is
  approved, and `v_research_publishable` requires both — so the record returns
  zero rows to any client-facing read.

---

## 2026-08-24 — One current vintage per on-chain observation day

`20260824110000_onchain_one_current_vintage_per_day.sql` demotes duplicate
current rows on `onchain_observations` and adds
`uq_onchain_obs_current UNIQUE (indicator_id, observed_at) WHERE is_current`.

- **What went wrong.** The poll loaded an indicator's current rows with an
  unbounded PostgREST select, which truncates at max-rows (1000). Every day
  outside that window read as "no observation yet", so each run inserted a
  second row for the day and marked it current too — about 1,640 duplicates per
  run for `btc_price_usd` alone. 2,643 days of price history had accumulated
  77,144 current rows.
- **Why it surfaced as a 500 on `GET /`.** `v_btc_mvrv` joins the price, supply
  and realised-cap series on `observed_at`, so 29 current rows per day on each
  side multiplied into a 15.8M-row join. `v_onchain_dashboard` took 27s against
  the `authenticated` role's 8s `statement_timeout`; PostgREST returned 500. The
  dashboard had always issued that query and always discarded its error, so the
  panel just rendered empty. Moving the read behind
  `IndicatorsRepository.getDashboard`, which throws on a failed read, turned the
  same long-standing failure into a 500 on the page.
- **The invariant, now enforced.** The views have always assumed one current
  vintage per (indicator, day); nothing said so in the schema. The partial
  unique index does. A genuine revision still passes it — the poll demotes the
  prior vintage before inserting the replacement — while a truncated read that
  re-inserts a day now fails loudly instead of corrupting the series.
- **Nothing is deleted.** Superseded rows stay on the table as history, the
  same as a real revision.
- **Reader fix.** `apps/agents/src/lib/onchain/runOnchainPoll.ts` now pages the
  current-observation read and probes for existing history per indicator rather
  than in one unbounded select.

---

## 2026-08-10 — US spot ETF flow metrics

`20260810000000_add_etf_flow_indicators.sql` adds three metrics on the existing
`onchain_indicators` / `onchain_observations` pair: `etf_net_flow` (daily net
flow across all US spot Bitcoin ETFs), `etf_flow_streak` (derived), and
`etf_net_assets` (total net assets).

- **New `etf_flows` metric group.** These are not on-chain metrics — they are
  TradFi fund flows. They reuse the on-chain tables for the machinery (daily
  poll, supersession, staleness, views), not the meaning, the same way
  `market_snapshot` does. Like that group they are excluded from the
  `/dashboard` on-chain panel, whose subtitle promises "what the network reports
  about itself", and surface as the daily `market_report` email's "ETF Flows"
  section.
- **New provider `sosovalue`** (provider + source CHECKs widened). Two endpoints
  off one adapter: `historicalInflowChart` for the flow series (full history in
  one call) and `currentEtfDataMetrics` for the asset level (point-in-time, so
  that series accumulates a day at a time rather than backfilling). Needs
  `SOSOVALUE_API_KEY` on Railway. **The response shape is not hand-verified** —
  no third-party network egress from the environment it was written in, same
  situation as the bgeometrics adapter. The parsers fail loudly with the raw body
  attached; a units mismatch is what they cannot catch, so eyeball the first live
  poll against sosovalue.com.
- **Stored scaled, not in raw dollars** — flows in `usd_million`, assets in
  `usd_billion`. The report formats with a plain `toLocaleString` and a unit
  suffix (no compact formatter anywhere in the stack), so raw dollars would print
  as `98,850,000 USD`. Same trick `economic_indicators` already uses with
  `usd_billion`. The adapter divides, driven by the indicator's `unit` — the
  contract's normalisation seam.
- **`etf_flow_streak` is derived, not stored** (`v_etf_flow_streak`, unioned into
  `v_onchain_dashboard`): the current unbroken run of same-direction sessions,
  summed — variable length, so five consecutive inflow days is a five-session
  streak and one outflow day starts a new run. Run length and direction ride
  along as the neutral signal chip ("5 sessions inflow"): what the run IS, never
  what it implies. Honours fetched-is-stored / derived-is-computed.
- **`finding_metric_config` row for `etf_flows`** — `vol_class` `'high'`, so the
  findings engine treats a single loud session as a watch-item rather than a
  verdict; `thesis_weight` 1.20. Without the row the group would have silently
  defaulted to `'low'`.
- **Staleness tolerance** — `etf_*` keys are session-cadence like the daily FRED
  macro series (5 days, not 2). ETFs do not trade on weekends, so the 2-day
  default would have raised a false "stale feed" ops finding every Monday.

Known, pre-existing: derived metrics carry no observations, so each one produces
a standing ops-only "no stored observations" staleness finding (`fee_share`,
`realised_price`, `mvrv` already do). `etf_flow_streak` joins them. Ops-visible
only — never narrated in the client report.

---

## 2026-08-03 — Fix: `db push` silently stopped applying migrations on 30 July

`.github/workflows/migrate.yml` had been failing on every push to `main` since
`20260730120000_realised_cap_bgeometrics_source` landed. Nothing merged after
that date reached the database, and the failure was invisible from the app: the
merge succeeded, Vercel and Railway deployed, and the schema just never changed.

**Cause.** `20260730000000_add_news_item_image.sql` was merged *after*
`20260730120000`, but is dated *before* it. `supabase db push` refuses to apply a
local migration that sorts earlier than the last one on remote, and aborts the
entire run rather than skipping it:

> Found local migration files to be inserted before the last migration on remote
> database. Rerun the command with --include-all flag to apply these migrations.

This is the normal case in this repo, not an edge case — a migration is dated
when it is written, not when its PR lands, so any two branches open at once can
merge out of order.

**Fix.** The push step now runs `supabase db push --include-all --yes`. Every
migration here is written idempotently, so applying a straggler late is a no-op:
`add_news_item_image` is a bare `ADD COLUMN IF NOT EXISTS`, and its column was
already present in production (added out of band, which is why the ledger and the
live schema disagreed).

Worth knowing for next time: a green merge is **not** evidence a migration
applied. `supabase migration list`, or the `list_migrations` MCP call, is.

**Follow-up.** The fix above merged and then did nothing, because the workflow
only triggered on `paths: supabase/migrations/**` — and a fix to the migration
workflow changes the workflow, not a migration. Two additions close that:

- `.github/workflows/migrate.yml` is now in its own `paths` filter, so a change
  to the migration process runs the migration process.
- `workflow_dispatch` lets it be run by hand. That is the only way to reconcile
  a drifted ledger without inventing a throwaway migration to trigger a push,
  and drift is precisely the situation where you need it most.

---

## 2026-08-03 — Report ingestion: report_watch sources, candidates, artefacts, segments

Adds the fifth `news_sources` type. Report publishers are the one source shape
that hands the platform no change signal — River, Fidelity, ARK, Bitwise and the
ASIC/AUSTRAC publication pages put a PDF on a marketing page and expect a human
to notice. Spec: `docs/features/html-pdf-monitoring/html-pdf-monitoring.md`.

- **`news_sources` additive columns** — `detection_strategies TEXT[]`,
  `detection_config JSONB`, `detection_last_success_at`,
  `detection_consecutive_empty`, `redistribution_default`, `licence_notes`,
  `ocr_enabled`, `ocr_page_limit`, `crawl_delay_seconds`,
  `max_candidates_per_run`. All defaulted, so existing rows are untouched.
  `source_type` CHECK widened with `'report_watch'`, and
  `news_sources_feed_required` gains an OR branch for it — a report watch has
  neither a `feed_url` nor an `inbound_address`; its URLs live in
  `detection_config`.
- **`report_candidates`** — every URL discovery has surfaced, *including the
  rejections*. This is the table people would be tempted to skip. It earns its
  place on the rejections: a sitemap diff on a large publisher returns hundreds
  of URLs of which perhaps three are reports, and without a memory of what was
  already rejected every run re-evaluates the same rubbish. Discovery is
  idempotent — a second run produces no new rows, only a fresh `last_seen_at`.
- **`reports`** — the acquired artefact, one row per distinct piece of *content*
  rather than per URL. `content_hash` (sha256 of the raw bytes) is identity, not
  the URL: publishers re-upload the same PDF at new paths and CDN-bust
  filenames, which a UNIQUE index on the hash catches. The reverse case — same
  URL, different hash — is a silent in-place revision; it creates a new row
  linked by `revision_of_report_id` and stamps `superseded_at` on the
  predecessor. Both rows are retained, because deleting the version BTS actually
  read would defeat the point of storing it (the `variable_values` argument from
  `generated_documents`).
- **`report_segments`** — page-anchored chunks with `VECTOR(1536)` embeddings, so
  a retrieved passage can cite a page. Written only when `extraction_quality` is
  `good` or `partial`: a `failed` extraction still produces a stored artefact and
  a feed item marked `needs_review`, but no embeddings. Indexing garbage is worse
  than indexing nothing, because garbage retrieves.
- **`news_items.report_id`** — the only change to the feed. Reports arrive as
  ordinary `news_items` and Rex's rubric needs no special case, which was the
  point of the original design. Note that `news_items` dedup stays on its
  existing `url` UNIQUE path — `content_hash` lives on `reports`, not here.
- **`v_report_watch_health`** — the operational surface for the feature's primary
  risk: a scraper that returns nothing looks exactly like a publisher that has
  not published. Its counts come from scalar subqueries rather than the spec's
  two LEFT JOINs, which would have multiplied every candidate count by the
  source's report count.
- **`v_recent_reports`** — browse surface; hides archived and superseded rows.
- **`search_segments()` RPC** — one retrieval surface across `report_segments`
  and the previously-orphaned `transcript_segments`. A vector index cannot be
  built on a view, so the function unions two subqueries that each carry their
  own `ORDER BY ... LIMIT` (so both HNSW indexes are actually used) and merges.
  Column names on `transcript_segments`/`podcast_episodes` were read from the
  deployed definitions rather than assumed from the podcast spec — `start_seconds`
  is `NUMERIC(10,2)`, hence the `ROUND()` in the locator. Every row carries
  `redistribution` (NULL for transcripts) so a licence restriction cannot be lost
  between retrieval and drafting.
- **Storage bucket `reports`** — private, 50MB cap, with `storage.objects`
  policies scoped to the bucket (mirroring `platform-files`). Access is via a
  60-second signed URL minted server-side; the path is never a public URL.
- **`routines.action_type`** — extended with `'report_watch_scan'` and a daily
  07:00 routine seeded, ahead of Simon's 08:00 run. Scheduling goes through the
  existing `routines` table rather than the Mastra-native-schedule bypass
  `ecosystemScanWorkflow` uses: ecosystem needed that bypass for hourly
  granularity `routines.frequency` cannot express, and report watching needs only
  one uniform daily cadence.

Migrations: `20260803000000_add_report_watch.sql`,
`20260803010000_add_report_watch_routine.sql`

---

## 2026-07-30 — Repoint realised_cap from Coin Metrics to BGeometrics (CapRealUSD never actually worked)

- **`onchain_indicators.provider` / `onchain_observations.source`** — widened to add `'bgeometrics'` alongside the existing on-chain providers. Coin Metrics' free community tier has never served `CapRealUSD`: confirmed via production data — `realised_cap` has **zero** observations ever, while sibling metrics on the same batched call (`SplyCur`, `AdrActCnt`) have ~36,000 rows apiece going back to 2019. Same Pro-gating that hit `CapMVRVCur` (`20260710000000_derive_mvrv.sql`), except realised cap can't be derived from data already on hand (it's cost-basis-weighted, not price × supply), so it needed an actual replacement source.
- This is why `realised_price` (`realised_cap ÷ supply`) has never displayed a value, and — since `mvrv` was redefined in the same earlier migration to derive from `realised_cap` too — why the MVRV card has silently been **missing from the dashboard entirely** as well (its per-day series view inner-joins on `realised_cap`, which has never had a row).
- **`realised_cap` repointed to `bgeometrics`** (`api.bgeometrics.com`, free self-serve API key, no card — needs `BGEOMETRICS_API_KEY` set). Adapter: `apps/agents/src/lib/onchain/adapters/bgeometrics.ts`.
- The adapter's response-shape parsing was **not hand-verified against a live call** (no network egress available while writing it) — same caveat as the Gold API fix below. It fails loudly with the raw response body attached on any shape it doesn't recognise.

Migration: `20260730120000_realised_cap_bgeometrics_source.sql`

---

## 2026-07-29 — Repoint gold from Stooq to the Gold API (Stooq never actually worked)

- **`economic_indicators.provider` / `indicator_observations.source`** — widened to add `'gold_api'` alongside the existing `'stooq'`. The 20260719000000 migration moved gold off a discontinued FRED series and onto Stooq's keyless CSV feed, but that has failed on every `indicator_poll` run since — Stooq answers server-side requests to `/q/d/l/` with an HTML bot-verification page, not CSV, so gold has had zero rows in `indicator_observations` for the whole 10+ days that migration has been live. Confirmed via `agent_activity.notes` on the "Daily economic indicator poll" routine, which logs the raw failure body on every run.
- **Gold repointed to `gold_api`** (`api.gold-api.com`) — free, keyless, current-price-only (no backfill endpoint used; the daily poll builds history one observation at a time, same as any newly-seeded indicator). Adapter: `apps/agents/src/lib/indicators/adapters/goldApi.ts`.
- The adapter's response-shape parsing was **not hand-verified against a live call** (no network egress available while writing it) — it fails loudly with the raw response body attached on any shape it doesn't recognise, so a wrong guess surfaces in `agent_activity` exactly like the Stooq failure did, rather than silently storing garbage or the JS-challenge page as a "value".
- **`indicator_observations` cleared for Gold** — same clean-first-ingest pattern as the Stooq migration.

Migration: `20260729130000_gold_price_gold_api_source.sql`

---

## 2026-07-29 — ecosystem signals: watches + detected changes

**Migration:** `20260729000000_add_ecosystem_signals.sql`

The Ecosystem registers (`products_services`, `advisors_partners`) have been human-maintained reference tables with no agent touching them. This adds the first agent-adjacent layer *on top of* them — typed watches and the changes an adapter detected — as a separate layer that references the registers by FK and never writes back. The registers stay director-owned.

- **`ecosystem_watches`** — one typed watch per register row, `watch_type` selecting the adapter (`regulatory_register`, `github_release`, `github_advisory`, `rss`, `newsletter`, `status_page`, `attestation`, `policy_diff`) and `config` carrying its settings, whose shapes are typed in `@platform/shared` rather than constrained here — the eight variants have nothing in common structurally, and a JSONB CHECK would be unmaintainable against a discriminated union that changes with each adapter.
- **`last_state` is the diff anchor, and it is what makes detection cheap and idempotent.** Last-seen release id, item guids, content hash, attestation date, register status. The adapter is a pure function of `(config, last_state, fetched) → (changes[], next_state)`, which is also what makes it testable against a recorded fixture with no network and no Supabase.
- **`CHECK (num_nonnulls(product_service_id, advisor_partner_id) = 1)`** — a watch belongs to exactly one register entity. Enforced in the server actions too (the `contracts` `contact_id`/`company_id` pattern); the constraint is belt and braces against a direct insert.
- **`centrality NUMERIC(3,2)` on the watch** — an explicit materiality weight, answering the spec's open question the way it recommends. Inferring an entity's importance from `australian_owned` or `category` would bake a guess into the score with no way for a director to correct it.
- **`ecosystem_changes` is deliberately two-phase, and the nullability is the point.** Detection commits `payload`, `title`, `dedup_key`, `occurred_at`, `external_url`; `summary`, `materiality`, `severity` and `compliance_class` are all NULLABLE and filled by a second pass. A failed enrichment leaves a valid, verifiable, un-narrated change in the feed rather than losing it — facts never depend on the LLM being up. Re-enrichment is a re-run over `summary IS NULL`, which `idx_changes_unenriched` serves.
- **`UNIQUE (watch_id, dedup_key)`** — the idempotency guard, the same idiom as `news_items_source_ingestion_ref_uniq` and `podcast_episodes (source_id, guid)`. Both columns are `NOT NULL` here, so the usual NULLs-are-distinct trap does not apply and no partial index is needed. Overlapping scan ticks and re-runs cannot double-insert.
- **`entity_name` denormalised onto the change** — preserves who a change was about even if the register row is later renamed, the same rationale as `contracts.counterparty_name`. `product_service_id` / `advisor_partner_id` are denormalised off the watch too, so the feed view needs no double join.
- **`compliance_class` is nullable, and NULL is treated as restrictively as a non-neutral class.** Lex classifies at ingest so the client-promotion gate has its answer before anyone asks; a failed classification must not become an accidental promotion, so `flagClientRelevant` refuses anything that is not explicitly `'neutral'`. The gate is built now and dormant — it activates the day a client-facing surface consumes this data, as a **new, narrower** RLS policy over the `client_relevant = true AND compliance_class = 'neutral'` subset, never a loosening of the two policies added here.
- **`change_type` carries no valence.** A `release` is an event, not good news. The CHECK list is neutral categories only, and the UI rule that follows from it (no success-green on any change) is in the spec.
- **Views** — `v_ecosystem_feed` (the internal feed: pinned, then most material, excluding dismissed/archived, carrying both register slugs so a row can deep-link without a second query) and `v_ecosystem_watch_health` (failing/degraded first, never-checked before stale — an unattended failing watch is a quieter trust failure than a missed change, so it gets a surface rather than a log line).
- Spec: `docs/features/ecosystem/ecosystem-signal-feature.md`.

---

## 2026-07-27 — news_sources.follow_links / max_followed_links

- **`follow_links` + `max_followed_links` on `news_sources`** — research newsletters are frequently link roundups where the substance sits behind the links rather than in the email body. When `follow_links` is true, `researchMailListener` extracts the substantive links from the newsletter HTML, fetches each article, and ingests it as its own `news_items` row with a real `http(s)` URL. That fixes two things at once: the linked articles become first-class, dedupable, individually-scored items, and the digest email gets a clickable heading instead of the unlinkable synthetic `email://…` URL.
- **Default `false`** — every followed link costs a Jina Reader fetch plus two LLM calls (metadata extraction + Rex rubric), so this is opt-in per source and nothing starts spending on deploy. A global per-poll-cycle cap in the listener bounds the damage when several newsletters land in the same 5-minute window.
- **`CHECK (max_followed_links BETWEEN 0 AND 20)`** — the one guardrail worth a constraint: a typo of `500` in the source form would otherwise turn a single poll cycle into a four-figure LLM bill.
- **Not restricted to `source_type = 'email'`** — the columns sit alongside the other shared curation settings (`tier`, `relevance_threshold`) rather than in the email block, so an RSS path could adopt them later without a second migration.
- Parent↔child linkage needs no column: children carry `ingestion_ref = '{parent-ref}#link:{url}'` (unique per `source_id`, so re-delivery is deduped before any spend) and `rex_metadata->>'from_newsletter_item_id'`.

---

## 2026-07-25 — LinkedIn posting: social_credentials, oauth_states, publish tracking

- **`social_credentials` table** — one OAuth credential per `social_accounts` row (LinkedIn-only CHECK for now, extensible to X later). Kept separate from `social_accounts` so credential columns are never selected by existing UI queries. `author_urn` stores the LinkedIn post author (`urn:li:person:…` for founders, `urn:li:organization:…` for the company page). `expires_at` tracks the 60-day LinkedIn token lifetime (no refresh tokens for standard apps — reconnect via the same OAuth flow). Fastmail-style error columns (`last_error`, `consecutive_failures`) drive auto-disable + reconnect badges.
- **Access tokens in Supabase Vault, not in the table** — a LinkedIn token can post publicly as a founder, so it is not stored the way `fastmail_accounts.token` is. The ciphertext lives in `vault.secrets` and only `access_token_id` (the secret's UUID) is stored on the row. The `vault` schema is not exposed over PostgREST, so three `SECURITY DEFINER` wrappers with pinned `search_path` are the only access path: `store_social_credential()` creates-or-rotates the secret and upserts the row in one call (GRANT: `authenticated`, `service_role` — the web app can store a token it can never read back), `social_credential_token()` decrypts it (**GRANT: `service_role` only** — granting this to `authenticated` would put the token back within reach of any signed-in session and undo the point of using Vault), and `delete_social_credential()` drops the row and its ciphertext together. `EXECUTE` is revoked from `PUBLIC` on all three first, since Postgres grants it by default.
- **`oauth_states` table** — short-lived CSRF state for the net-new web OAuth flow: `/api/integrations/linkedin/start` writes a row, the callback validates + deletes it (rejecting states older than 10 minutes). Persisted server-side rather than a cookie so it survives across Vercel invocations.
- **`content_items` publish columns** — `publish_error`, `publish_attempts`, `publish_locked_at`. `publish_locked_at` is the atomic claim marker used by the `socialPublishListener` poller (conditional UPDATE from NULL) so overlapping ticks can never double-post. Partial index `idx_content_scheduled_due` on `scheduled_for WHERE status='scheduled' AND publish_locked_at IS NULL` keeps the 60s poll cheap.
- Spec: `docs/features/linkedin-posting/feature-spec.md`.

---

## 2026-07-20 — renumber findings-engine / gold migrations off a duplicate version

The findings-engine and gold-price migrations were both authored as
`20260719000000_*`. `supabase_migrations.schema_migrations.version` is a primary
key, so only one could be recorded: `gold_price_stooq_source` won the slot and
applied, and `supabase db push` then silently treated the findings migration as
"already applied" (version match) and skipped it — while
`20260719010000_add_market_report_feedback` was blocked behind the collision.
Net effect in prod: the findings tables (`market_reports`, `finding_*`) were
never created, so the nightly market report failed soft at `loadFindingConfig`
and sent metrics-only (no narration).

Fix: gold keeps `20260719000000` (it is the version genuinely recorded in prod);
the two unapplied migrations are renumbered *above* it, in dependency order
(findings must precede the `market_report_feedback` → `market_reports` FK):

- `20260719000000_gold_price_stooq_source.sql` — unchanged; already applied
- `20260720000000_add_findings_engine.sql` — renumbered from `20260719000000`
- `20260720020000_add_market_report_feedback.sql` — renumbered from `20260719010000`

Because gold's version stays put, every remote ledger row still maps to a local
file (no orphan), so no `migration repair` is needed — the next `db push` simply
applies the two new versions. Both are idempotent (`IF NOT EXISTS`,
`ON CONFLICT DO NOTHING`).

---

## 2026-07-19 — market report feedback → distilled narration guidelines

**Migration:** `20260720020000_add_market_report_feedback.sql`

The daily market report email now links to `/market-reports/{id}`; founders can
leave feedback there. Mirrors the social-draft loop (`20260717010000`):

- **`market_report_feedback`** — raw feedback log written by the review page's
  server action, snapshotting a `narration_excerpt` so the distiller needs no
  joins. `distilled_at` is the claim column.
- **`market_report_guidelines`** — the distilled state: a **singleton** row
  (`id = 1` — one report stream, unlike per-account social guidelines) holding a
  JSONB `string[]` injected into every future narration as tone/emphasis
  guidance. The narration's hard compliance rules always win over guidelines.
- **Realtime** — `market_report_feedback` gets `REPLICA IDENTITY FULL` and joins
  the `supabase_realtime` publication so an INSERT wakes the agents-side
  `marketReportFeedbackListener`.

## 2026-07-19 — findings engine: deterministic config + persisted market reports

**Migration:** `20260720000000_add_findings_engine.sql`

The daily market-report email narrated raw indicator levels with no baseline or
history. The findings engine (docs/features/findings-engine-spec.md, implemented
in `apps/agents/src/lib/findings/`) computes scored, compliance-classified
findings deterministically; the LLM only narrates the findings selected as
material. These tables carry its config and output:

- **`finding_metric_config`** — per metric-group scoring config: `thesis_weight`
  (static CFO/liquidity-thesis prior), `vol_class` (drives the persistence guard
  that stops single-day noise being narrated as a verdict), and `allowed_vocab`
  (the only characterising words the narrator may use). "capitulation"/"recovery"
  are in NO group's vocab by design — they attach only to a hash-ribbons
  state-transition finding (the capitulation lock).
- **`finding_divergence_pairs`** — curated correlation pairs (never all-pairs).
  Macro legs use the unified `macro:<slug>` key form (`macroMetricKey` in
  `@platform/shared`). The US M2 pair's window is 540d ≈ 18 monthly prints once
  resampled to monthly (90d over a monthly series would be 3 points).
- **`finding_thresholds`** — pre-registered level crossings (MVRV 1.0/3.0, Mayer
  1.0/2.4, RSI 30/70, 50d×200d cross, F&G bands). `valuation_sensitive` rows
  route the narration through Lex review. `btc_price_usd × ma_200w` is a dynamic
  threshold computed in code against `v_btc_trend`, not seeded.
- **`finding_watch`** — human watch boosts (curator-note analogue) that
  temporarily lift a group's/pair's thesis weight. No UI yet; rows are inserted
  directly, `note` retained as audit context.
- **`market_reports`** — one row per report date (upsert on `as_of`): status
  (`published` = narration passed lint + Lex and went into the email; `held` =
  withheld, email sent without it; `error` = pipeline failed), report mode
  (`normal`/`quiet`), the narration markdown, and the full selected findings +
  ops (staleness) findings + lint/Lex results as JSONB — the audit chain from
  every narrated claim back to its deterministic evidence.

## 2026-07-17 — social draft feedback → distilled per-account guidelines

**Migration:** `20260717010000_add_content_feedback.sql`

The daily `social_post_from_news` routine emails founders their drafts but captured no
feedback, so nothing improved future generations. This adds the feedback loop:

- **`content_feedback`** — raw feedback log written by the `/content/[id]` review page.
  `platform` / `post_form` are denormalised and `draft_excerpt` snapshots the draft text
  at submit time so the distiller needs no joins (and survives draft deletion —
  `content_item_id` is `ON DELETE SET NULL`). `distilled_at` is the distiller's claim
  column: `NULL` = not yet folded into the account's guidelines.
- **`account_feedback_guidelines`** — the distilled state: one row per `social_accounts`
  row holding a compact JSONB `string[]` of standing guidelines, injected into every
  future generation and editable in Brand Hub. Deliberately NOT a key inside
  `social_accounts.voice_profile`, which is human-curated override data with merge
  semantics (override counting / cleaning on save would fight machine writes).
  `updated_by NULL` = distiller wrote it; non-`NULL` = human edit.
- **Realtime** — `content_feedback` gets `REPLICA IDENTITY FULL` and joins the
  `supabase_realtime` publication so an INSERT wakes the agents-side
  `feedbackDistillListener` (web→agents handoff, same pattern as the campaign gates).

## 2026-07-17 — `news_sources.image_url` — show-level artwork

**Migration:** `20260717000000_add_news_source_image.sql`

The podcasts page (`/news/podcasts/feeds`) shows one card per podcast/YouTube
source with artwork. Until now the artwork was borrowed from the most recently
published episode's `image_url`, which is unreliable (per-episode art, or none
at all). This adds a nullable **`image_url TEXT`** to `news_sources`, populated
for podcast sources by the `podcast_ingest` routine from the feed's
channel-level `<itunes:image>` (falling back to the standard RSS
`<image><url>`) on each successful scan. Only overwritten when the feed carries
artwork — a scan that finds none leaves the stored value alone. YouTube sources
have no scan path, so they stay null and the UI keeps its episode-image
fallback.

## 2026-07-16 — human-friendly slugs on detail-page tables

**Migration:** `20260716020000_add_human_friendly_slugs.sql`

Detail-page URLs used raw UUIDs (`/crm/companies/9b2e4c1a-…`). This adds a readable
`slug` handle (`/crm/companies/acme-corp`) to every table that backs a detail page,
without touching primary keys — all foreign keys and `agent_activity.entity_id`
references still point at `id`. `slug` is a secondary, human-facing handle only.

- **`slug TEXT NOT NULL UNIQUE`** added to: `projects`, `companies`, `personas`,
  `contacts`, `champions`, `tasks`, `mvp_templates`, `content_items`,
  `podcast_episodes`, `advisors_partners`, `products_services`, `documents`,
  `campaigns`, `decks`.
- **Generation is centralised in the DB**, not per-insert-site (inserts come from both
  the web app and the agents server). A `BEFORE INSERT` trigger (`set_slug`) fills the
  slug from the row's name/title column(s) via shared helpers `slugify(text)` and
  `compute_unique_slug(table, base, id)`. Slugs are generated **once on insert** and are
  **not** regenerated on rename, so URLs stay stable. Collisions get a numeric suffix
  (`acme-corp`, `acme-corp-1`); rows with no usable source text fall back to a short
  slice of their id.
- **Existing rows were backfilled** (oldest first, so the unsuffixed slug goes to the
  earliest row).
- **Views `v_campaign_overview` and `v_campaign_matrix`** gained a trailing `slug`
  column (appended last, since `CREATE OR REPLACE VIEW` can only add columns at the end)
  so the campaign UI can build slug URLs.
- **Web routing** resolves a detail param by `slug` or, when it looks like a UUID, by
  `id` (`apps/web/lib/utils.ts` → `idColumn`), so old bookmarked UUID links keep working.

## 2026-07-16 — `podcast_episodes` — episode intelligence (Phase 1: summary)

**Migration:** `20260716010000_add_podcast_episode_summary.sql`

The podcast-pages review (`docs/reviews/podcast-pages-review`, P0-1) calls for a synthesis
layer over raw transcripts: an agent-written summary a client can read instead of a
90-minute transcript. Phase 1 is summary-only and ships behind a publish-wall — the summary
is generated as `proposed` and only becomes client-visible once a human approves it.

- **`podcast_episodes.episode_summary`** (`TEXT`) — the synthesised brief. The draft lives
  here the whole time; visibility is gated by `summary_status`.
- **`podcast_episodes.summary_status`** (`TEXT NOT NULL DEFAULT 'none'`, CHECK
  `none|proposed|approved`) — the publish-wall. `roger` narrates a `proposed` summary;
  approval (a plain web action) flips it to `approved`; a reject returns it to `none`.
- **`podcast_episodes.summary_lex_verdict`** (`JSONB`) — Lex's structured verdict
  (passes / flags / rationale / suggested_rewrite) so the director sees the AFSL/AR
  compliance signal at the approval wall.
- **`podcast_episodes.summary_generated_at` / `summary_approved_at`** (`TIMESTAMPTZ`) and
  **`summary_approved_by`** (`UUID REFERENCES team_members(id)`) — provenance for the brief.
- **`podcast_episodes.pending_action`** CHECK widened to accept **`'summarize'`** (was
  `refetch|deepgram|retry`) — the episode page's "Generate brief" button writes it and
  `podcastActionListener` claims it to run the intelligence pass. No new agent_activity
  CHECK is needed: `roger` and `lex` are already permitted names.

## 2026-07-12 — `match_voice_snippets` — optional `p_snippet_types` filter

**Migration:** `20260712010000_voice_snippet_type_filter.sql`

The daily social-post routine's cadence pass (proposal 4) needs to retrieve a founder's
characteristic *openers* and *closers* specifically, so Charlie borrows their rhythm — not just
on-topic phrasing. The `match_voice_snippets` RPC ranked purely by topical similarity with no way
to restrict by `snippet_type`.

- **`match_voice_snippets`** — gains a trailing `p_snippet_types TEXT[] DEFAULT NULL` argument and
  an `AND (p_snippet_types IS NULL OR vs.snippet_type = ANY(p_snippet_types))` clause. NULL (the
  default) imposes no filter, so every existing caller is unchanged. The parameter is added last
  with a DEFAULT; PostgREST resolves arguments by name, so the JS caller is order-independent.
  Adding a parameter changes the function identity, so the migration DROPs the prior six-argument
  signature first (RPC-only — nothing depends on it) then recreates on the precedence-aware body.
  `@platform/voice` (`retrieve.ts`, `resolve.ts`) threads a `snippetTypes` option through to it.

## 2026-07-12 — `content_items.post_form` — persist the daily social post's editor-chosen form

**Migration:** `20260712000000_add_content_item_post_form.sql`

The `social_post_from_news` routine (`docs/daily-social-posts.md`) has the internal
`editor` agent pick a post *form* (share_with_context, teach, and now four skeleton-less
shapes: flat_observation, contrarian_take, small_note, numbers_first). Until now the
chosen form was only recorded in `agent_activity.proposed_actions` and
`routines.last_result` — neither a practical query surface.

To make the feed feel less automated, each morning's run now reads an account's recent
drafts and biases the editor toward a form it has not used lately. That needs the form on
the row we already write, so:

- **`content_items.post_form`** (new, nullable `TEXT`) — the editor-chosen form of a daily
  social post. Plain TEXT, not an enum: the form vocabulary is application code
  (`apps/agents/src/workflows/socialPost/forms.ts`) and is expected to grow; the reader
  (`socialPost/history.ts`) tolerates unknown/null values. Existing non-social
  content_items are unaffected (stays NULL).

## 2026-07-10 — `onchain_indicators` — derive MVRV locally instead of fetching CapMVRVCur

**Migration:** `20260710000000_derive_mvrv.sql`

Coin Metrics' `CapMVRVCur` (MVRV) is **not** on the free community tier. Because the
`coinmetrics` adapter batches every metric into one request, the keyless community
host answered **HTTP 403** to the whole batch (confirmed in `agent_activity`: the
`onchain_poll` failed daily, first with 401 on the old Pro host, then 403 on the
community host after the host was corrected). That sank `btc_price_usd`, `supply`,
`active_addresses` and `realised_cap` alongside MVRV — the entire coinmetrics leg
ingested nothing, so the market report's Trend & Valuation section (derived from the
`btc_price_usd` close series) never appeared.

MVRV is not independent data: `MVRV = market value / realised value =
(btc_price_usd × supply) / realised_cap`, and all three inputs are community-entitled
and already polled. So the `mvrv` registry row flips `fetched` → `derived` (provider
`NULL`, no polling, no `CapMVRVCur` in the batch → no more 403), mirroring how
`realised_price` is already derived.

- **`onchain_indicators`** — `mvrv` row updated to `derivation='derived'`,
  `provider=NULL`, with a `derivation_spec` documenting the formula. Any stray
  observations deleted (a derived metric stores none; there were none).
- **`v_btc_mvrv`** (new) — per-day MVRV series joining the three current input series
  on `observed_at`. Feeds the dashboard card **and** the MVRV band alert in
  `runOnchainPoll` (`evalBands` reads latest + prior from here, since a derived metric
  has no `onchain_observations`).
- **`v_onchain_dashboard`** — rebuilt; the `mvrv` card is now sourced from `v_btc_mvrv`
  (latest value + prior-day delta) instead of a fetched observation row.

Belt-and-braces: the adapter also gained a per-metric 403 fallback (see
`apps/agents/.../adapters/coinmetrics.ts`) so a future Pro-gated metric can never again
sink the whole community batch.

---

## 2026-07-16 — `onchain_indicators` — surface `btc_price_usd`

**Migration:** `20260716000000_surface_btc_price_usd.sql`

Flips **`btc_price_usd`** from `is_displayed=false` to `true`. Seeded as a hidden raw input in `20260708000000`, it now renders on the dashboard's Trend & Valuation panel (first, above the moving averages derived from it, with a sparkline of its stored series). No schema change — a single-row data flip; `metric_group` stays `trend_valuation`.

- **Web:** `TrendValuation` now receives `v_onchain_series` and draws the price sparkline; `btc_price_usd` leads its `ORDER`.
- **Market report (non-schema):** `runMarketReport` adds `btc_price_usd` to the live-fetched **Bitcoin** snapshot section, directly below `btc_price_aud`, and excludes it from the report's **Trend & Valuation** section so it renders once. The `coingecko` adapter now fetches AUD and/or USD driven by the requested indicator keys; the poll still asks it only for `btc_price_aud`, so the CM-sourced USD series is never double-written.

---

## 2026-07-08 — `onchain_indicators` — Trend & Valuation metrics (moving averages, Mayer Multiple, cross, RSI, volatility, drawdown)

**Migration:** `20260708000000_add_btc_trend_valuation.sql`

Adds the price-derived "chart metrics" the founders asked to surface on both the dashboard and the daily market report: 200-day / 50-day / 200-week moving averages, the Mayer Multiple, a 50d/200d cross, RSI(14), 30-day annualised realised volatility, and drawdown from the observed high. Reuses the existing `onchain_indicators`/`onchain_observations` registry (from `20260621170000`) and the derived-view pattern of `v_hash_ribbons` — the ONLY new stored input is a daily BTC/USD close; every metric is computed in a view, never stored.

- Widens `onchain_indicators.metric_group` CHECK to add **`trend_valuation`**.
- Seeds one raw input — **`btc_price_usd`** (Coin Metrics `PriceUSD`, `is_displayed=false`) — picked up automatically by the existing `coinmetrics` adapter (it batches every CM metric into one call). USD, not AUD: the 200-week MA and Mayer Multiple are conventionally USD and `PriceUSD` has the deep history the 200-week window needs. The existing `btc_price_aud` snapshot card is unaffected.
- Seeds 8 derived display metrics (`ma_50d`, `ma_200d`, `ma_200w`, `mayer_multiple`, `ma_cross`, `rsi_14`, `realized_vol_30d`, `drawdown_from_high`), all `derivation='derived'`, `provider=NULL`, empty `alert_config` (display-only — they never propose a content beat).
- New views **`v_btc_trend`** (per-day computed columns) and **`v_btc_trend_metrics`** (latest row unpivoted, shaped like `v_onchain_dashboard`), and rebuilds **`v_onchain_dashboard`** to union the trend rows in. The 200-week MA is implemented as a 1400-day SMA (the standard proxy); windows count ROWS not calendar days (same caveat as `v_hash_ribbons`).
- Bumps the `onchain_poll` routine's `backfill_days` to **2600** so the 200-week window and the drawdown high (incl. the 2021 cycle high) populate on first ingest.

**Adapter change (non-schema):** `coinmetrics.ts` now sends an explicit `start_time` window (a rolling `now − windowDays` anchor) with a matching `page_size`, instead of a bare `page_size`. Coin Metrics sorts time-ascending from the start of history, so a bare bounded page returns the OLDEST days — a deep backfill would have fetched 2010-era data. The window anchor makes both the steady poll (last few days) and a backfill (last N days) return the RECENT series regardless of default sort. This also affects the existing CM metrics (MVRV, realised cap, supply, active addresses) — they now poll a bounded recent window rather than `page_size=2` from the default page.

Compliance: valuation/trend is the platform's highest advice-risk surface. Every metric renders factually (value + direction only); the 50d/200d cross is labelled neutrally (above / below / crossed above / crossed below) — it states what the relationship IS, never a buy/sell implication.

The `v_onchain_dashboard` column shape is unchanged, so generated types are unaffected; the new `v_btc_trend*` views are not referenced from TypeScript.

---

## 2026-07-07 — `v_indicator_latest` — fix "next release" cadence (period-based, not release-based)

**Migration:** `20260707000000_fix_indicator_cadence_period_based.sql`

The economic-indicator cards showed a nonsensical "next release" — e.g. AU Broad Money "released 1 July · next release ~ 1 July", a next release on the day it was released and already in the past. Root cause: `v_indicator_latest` computed `expected_next_release` as `released_at + median(gap between successive released_at values)`, but v1 adapters supply no publication date, so `runIndicatorPoll` substitutes the **fetch date** for `released_at`. A first-ingest backfill therefore writes its whole history with one `released_at`, making every release gap 0, the median 0, and `expected_next_release = released_at`. The backfill's many 0-gaps also dominate the median in steady state, so it never self-corrects.

Fix: derive the cadence from **`period_date`** spacing instead. Every adapter normalises each observation to the first day of its period (a hard convention), so period gaps are the series' true publication cadence — ~30/31d monthly, ~91d quarterly. `expected_next_release` becomes `released_at + median(period gap)` — roughly a month/quarter after the last print, as expected. View-only change (recreated with `DROP`/`CREATE`); no table or column changes, so generated types are unaffected.

---

## 2026-07-04 — `onchain_indicators`/`onchain_observations` — Bitcoin snapshot (block height, BTC/AUD price, Fear & Greed)

**Migration:** `20260704160000_add_bitcoin_snapshot_indicators.sql`

Adds three indicators the founders wanted on the daily market report: block height, Bitcoin price in AUD, and the Crypto Fear & Greed Index. Reuses the existing `onchain_indicators`/`onchain_observations` registry (from `20260621170000`) rather than a new table, so they get daily-history storage and revision handling for free via the existing generic `onchain_poll` routine/adapter loop — no changes needed there.

- Widens `onchain_indicators.provider` and `onchain_observations.source` CHECKs to add two new keyless providers: **`coingecko`** (Bitcoin/AUD spot price) and **`alternative_me`** (Fear & Greed Index) — the same endpoints `apps/web`'s dashboard widgets (`BitcoinPriceAUD.tsx`, `FearGreedIndicator.tsx`) already call for live display.
- Widens `onchain_indicators.metric_group` CHECK to add **`market_snapshot`** — none of the three are network-security or holder-behaviour/valuation metrics.
- Seeds `block_height` (mempool, new `/blocks/tip/height` branch on the existing adapter), `btc_price_aud` (new `coingecko` adapter), `fear_greed` (new `alternative_me` adapter).

Unlike every other `market_report` line, these three render from a **live fetch at send time** (same adapters, called directly, no DB write) rather than the last `onchain_poll` run's stored value — see `apps/agents/src/lib/report/runMarketReport.ts`. The stored observations exist for history and to compute the report's day-over-day delta; if the live fetch fails, the report falls back to the last stored value like everything else.

---

## 2026-06-30 — `brand_voice.content_policy` — canon topic & positioning policy

**Migration:** `20260630000000_add_brand_voice_content_policy.sql`

Part of the move to make social/content generation voice-driven rather than hard-coded. The strategic-content lists that previously lived only as prose in `docs/brand-voice.md` (and as dangling references in Charlie's hard-coded system prompt) move into a structured, editable canon field:

- **`content_policy`** (JSONB, `NOT NULL DEFAULT '{}'`) on `brand_voice`. Shape: `topics_endorsed` / `topics_avoided` / `aligned_voices` / `contrarian_views`, all optional `string[]`.

Canon-only (not on `social_accounts.voice_profile`): topic policy is a company stance, not a per-account voice override. Surfaced through the voice resolver (`@platform/voice` → `ResolvedVoiceContext.contentPolicy`) and rendered into the `<brand-voice>` prompt block, so every generation gets topic guidance from data instead of hard-coded text. Editable in Brand Hub (Company Voice tab). Seeded from the doc lists via `seed:voice`. Default `'{}'` leaves existing rows valid.

---

## 2026-06-22 — Variant Gate 3 web-approval columns on `content_items`

**Migration:** `20260622020000_add_variant_gate_columns.sql`

Step 6 of the Social Campaigns build. The Variant Generation workflow suspends at Gate 3 for human approval; the variant editor in the web app drives it. Mirroring the newsletter web gate (`newsletter_runs.gate_message`/`pending_decision`), three nullable columns are added to `content_items` (which *is* the variant) so the suspended gate context and the web→agents decision handoff have a home:

- **`workflow_run_id`** (TEXT) — the Mastra run to resume, written when the gate suspends.
- **`gate_state`** (JSONB) — the suspend preview payload the variant editor renders (platform, copy/segments, char count + limit, Lex verdict).
- **`pending_decision`** (JSONB) — the web writes the approve / request-change decision here; the `variantGateWeb` listener claims it atomically and resumes the run.

All nullable, so existing non-variant `content_items` rows are unaffected.

---

## 2026-06-22 — Campaign agents: register Margot and Lex in the `agent_name` CHECKs

**Migration:** `20260622010000_add_campaign_agents.sql`

Step 5 of the Social Campaigns build (`docs/CAMPAIGNS_BUILD_ORDER.md`). Margot (marketer/strategist) is a new first-class agent (`docs/agents/margot.md`) and logs to `agent_activity`, so the `agent_name` CHECK on `agent_activity`, `platform_capabilities`, and `routines` is extended to include **`margot`**; `VALID_AGENT_NAMES` (`agentActivityProcessor.ts`) gains `margot` so its spans are recorded. **`lex`** (the shared compliance officer) was already added to `agent_activity` + `platform_capabilities` by the on-chain indicators feature (`20260621170002`); this migration re-affirms it and extends it to `routines`. Lex stays out of `VALID_AGENT_NAMES` (it logs via its own explicit insert, not the span processor — matching the on-chain feature, to avoid double-logging). Each change is a strict superset of the prior constraint — safe against existing rows. The campaigns compliance role reuses the existing `lex` agent (`docs/agents/compliance.md`), not a second one.

---

## 2026-06-22 — Campaigns schema: strategy, beats, variants, compliance, metrics

**Migration:** `20260622000000_add_campaigns_schema.sql`

Step 4 of the Social Campaigns build (`docs/CAMPAIGNS_BUILD_ORDER.md`), per `docs/social-campaigns-spec.md`. The strategy layer above the existing content pipeline: a campaign produces ordered beats, each beat fans out into per-account, per-platform variants that reuse `content_items`. `social_accounts` / `brand_voice` / `voice_snippets` already existed (Step 1).

- **`campaigns`** — the strategy container + global cadence config. `strategy` JSONB **locks at the application layer** once `status = plan_approved` (no DB enforcement); major pivots require a new campaign. `audience_filter` conditions the copy (it is not a recipient list — social is broadcast). `post_slots` + `posts_per_week` drive Phase-1 planning targets; precise dispatch is Phase 2. `timezone` defaults to `Australia/Melbourne`.
- **`campaign_accounts`** — composite-PK join of which accounts a campaign fans out to (`ON DELETE CASCADE` from `campaigns`).
- **`campaign_beats`** — ordered platform-agnostic core messages. `status` is a light roll-up (`planned`/`generating`/`variants_ready`/`complete`); authoritative state lives on the variant rows.
- **`content_items` (ALTER)** — reused **as** the variant. Adds `campaign_id` / `beat_id` / `social_account_id` (all `ON DELETE SET NULL`), `is_thread`, `char_count`, the Lex compliance columns (`compliance_status`, `compliance_classification`, `needs_disclaimer`, `disclaimer_snippet_id`, `compliance_rationale`, `compliance_checked_at`, `compliance_overridden_by`), and `approved_by` / `approved_at`. New columns are nullable (or default false) so existing non-campaign rows are unaffected. The **`source` CHECK** is dropped and re-added extended from `manual`/`coordinator_agent`/`content_agent`/`archivist_agent` to also include **`margot`** and **`charlie`** (the live constraint already carried `archivist_agent`, which is preserved). The existing `type` and `status` CHECKs already cover the variant values, so they are untouched.
- **`thread_segments`** — ordered child rows of a threaded variant, `UNIQUE (content_item_id, sequence)`, `ON DELETE CASCADE`.
- **`content_images`** — images at variant level, or (for threads) at segment level via `thread_segment_id` (NULL = applies to the post). Bytes live in the private Supabase bucket via `packages/storage`; the row holds path + alt text + crop. `source` reserves `ai_generated` for Phase 2.
- **`platform_specs`** — editable per-platform limits (`UNIQUE platform`), so a limit change is a row edit, not a deploy. Conformance is enforced in the app (at generation and at save), not by a DB constraint. **Seeded** X (280 / premium 25000) and LinkedIn (3000).
- **`compliance_snippets`** — keyed (`UNIQUE`), versioned, reusable disclaimers Lex selects from; `applies_to` lets them be shared with Contracts/Compliance. **Seeded** `general_advice_warning` and `no_personal_advice` (AU general-advice framing, on-voice). Created before the `content_items` ALTER because `disclaimer_snippet_id` FKs it.
- **`post_metrics`** — manual post-hoc numbers, one row per published variant (`UNIQUE content_item_id`), updated in place — no snapshots — with a platform-flexible `extra` JSONB.
- **Views** — `v_campaign_overview` (progress + timeline, with `end_date` = `start_date + duration_weeks*7`), `v_campaign_matrix` (every variant with beat/account/platform/status/compliance), `v_ready_to_post` (approved + scheduled variants with the resolved disclaimer text). Thread segments and images are fetched per-row by the app — a view can't cleanly nest ordered children.
- **RLS** — `authenticated` *and* `service_role` with `WITH CHECK` on all new tables, matching the Step 1 convention (agents write via `service_role`).

Type generation (`pnpm db:generate-types`) is a post-merge follow-up once the migration applies on `main`.
## 2026-06-20 — Economic indicators: `indicator_poll` routine (Session 2)

**Migration:** `20260620000001_add_indicator_poll_routine.sql`

Session 2 (ingest workflow) wiring. Extends `routines_action_type_check` with `'indicator_poll'` and seeds one active daily routine (`agent_name='simon'`, 08:00 Australia/Melbourne, `action_config={"backfill_periods":18}`). The poll runs inside the existing `executeRoutineWorkflow` (new `runIndicatorPoll` handler): for each active indicator that is due per its own `poll_frequency` (weekly indicators poll only on Mondays) and whose provider has an adapter (FRED/RBA; ABS deferred), it fetches via the provider adapter, applies the fetch-date `released_at` fallback, runs the insert/supersede/no-op revision rules, and — for an already-tracked series printing a new latest value, when `alert_on_new_print` or `alert_change_threshold` fires and no beat was proposed in the last 7 days — writes an `agent_activity` `proposed_actions:[{agent:'charlie'}]` row that `contentCreatorListener` turns into a `content_items` **draft** (publish wall respected). No schema change beyond the CHECK + seed; the data layer (tables/views) shipped in `20260620000000`.

---

## 2026-06-20 — Economic indicators: `economic_indicators`, `indicator_observations`, two views

**Migration:** `20260620000000_add_economic_indicators.sql`

Session 1 (data layer) of the Economic Indicators feature (`docs/features/economic-indicators/`). Adds the slow-moving macro layer (money supply, inflation, policy rates) beneath the existing live tickers, persisted as a time series so it serves both the dashboard and the agents (Rex citing exact figures; a fresh print triggering a content beat). This migration is the schema only — the ingest workflow (Session 2) and dashboard panel (Session 3) are separate, gated for review.

- **`economic_indicators` table** — the source-discriminated registry, one row per tracked series. `region` (`au`/`us`/`global`, drives local/global grouping), `category` (`policy_rate`/`money_supply`/`inflation`), `provider` (`fred`/`rba`/`abs` — the adapter discriminator), `provider_series_code` (FRED series_id) / `provider_table_ref` (RBA/ABS table or dataflow). `poll_frequency` (`daily`/`weekly`) is **stored deliberately** as operational config — it is how often we hit the API, distinct from the data's natural frequency, which is *computed* in `v_indicator_latest` and never stored. `alert_on_new_print` + optional `alert_change_threshold` gate the content-beat proposal. `updated_at` trigger reuses the shared `update_updated_at()`.
- **`indicator_observations` table** — the observation time series, agnostic to which provider delivered it. One row per **(indicator, period, vintage)**: uniqueness is `(indicator_id, period_date, released_at)` so multiple revisions of one period coexist. `period_date` (reference period, normalised to the first day of the period) is deliberately distinct from `released_at` (when the provider published — v1 substitutes the fetch date). Revisions flip the prior row's `is_current=false`, set `is_revision=true` and `superseded_value`. Append/supersede-only: **no `updated_at`**, never edited in place, which is what makes it a clean audit trail.
- **Views (computed, nothing stored)** — `v_indicator_series` (current-vintage observations oldest→newest, for sparklines and Rex) and `v_indicator_latest` (one row per active indicator: current value, change-since-prior, and YoY via a **calendar-year `period_date` join** — frequency-agnostic and gap-tolerant, which works because adapters normalise `period_date` to first-of-period — plus a computed cadence: median release gap → `expected_next_release`). The view exposes both `yoy_change` (pp, for policy rates) and `yoy_pct_change` (the rate itself, for inflation/money supply); the component picks by `category`.
- **RLS** — `"<table>_all"` FOR ALL to `authenticated` + `service_role` (with `WITH CHECK`), matching the project convention for tables agents write to (the scheduled poll runs as `service_role`).
- **Seed** — six v1 indicators (RBA cash rate target, US Fed funds, US M2, AU broad money, US CPI; **AU CPI seeded `is_active=false`** until the ABS adapter exists). FRED series codes are stable; the RBA target column headers and the ABS dataflow must be confirmed against the live sources at Session 2 build. `routines_action_type_check` is **unchanged** here — the `'indicator_poll'` action type and the routine row land in Session 2 with the workflow.

---

## 2026-06-17 — Email newsletter sources + Rex relevance rubric

**Migration:** `20260617000000_add_email_news_sources_and_rubric.sql`

Extends the news ingestion stack to a third source type — paid email newsletters that never surface via RSS or podcast (Gromen *Tree Rings*, Bitwise CIO memos, Fidelity Digital Assets, Lyn Alden Premium). Per `docs/news-source-email-spec.md`, but scoped to **extend the existing pipeline** rather than build a parallel one: email items land in the same `news_items` table and `/news` UI as RSS/podcast. Newsletters arrive at per-source plus-addresses (`research+{slug}@<domain>`) filed into a dedicated Fastmail folder, polled by a listener (`researchMailListener`, Phase 3) — so this is **not** a cron routine and `routines_action_type_check` is unchanged.

- **`news_sources` extended** — `'email'` added to `source_type`. Email columns: `slug` (plus-address suffix + URL slug, **partial unique index** `WHERE slug IS NOT NULL`), `inbound_address` (the computed `research+{slug}@<domain>`), `sender_allowlist` (`TEXT[]`, may start empty and seed from the first email's From via "Trust this sender"). Shared curation fields for the Rex rubric across all source types: `tier` (`tier_1`/`tier_2`/`tier_3`, nullable) and `relevance_threshold` (`NUMERIC(3,2)`, default `0.70`). The `news_sources_feed_required` CHECK gains a third arm: `source_type='email'` requires `inbound_address`.
- **`news_items` extended** — `source_id` FK → `news_sources` (`ON DELETE SET NULL`); legacy rows linked by `source_name` text only, email items carry the FK. `ingestion_ref` (email Message-ID) is the idempotency key, deduped via a **partial unique index** `(source_id, ingestion_ref) WHERE ingestion_ref IS NOT NULL` *before* the existing URL + semantic dedup. `canonical_url` keeps the real "view in browser" link (`url` stays `NOT NULL UNIQUE` and is synthesized from the Message-ID for emails without a URL, leaving the existing dedup path untouched). Email metadata: `author`, `has_pdf_attachment`, `attachment_count`. Rex rubric output: `relevance_reasoning` (candid internal voice), `curator_notes` (Rex's suggestion, human-editable), `rex_metadata` JSONB (dimension scores, flags, `rubric_version`).
- **Fastmail** — `fastmail_accounts.research_folder` (the folder the research listener polls) and `fastmail_sync_state.research_query_state` (its JMAP incremental marker), keeping research mail wholly separate from the Inbox/Sent CRM sync (no `interactions`, no Della dispatch).

---

## 2026-06-06 — Podcast ingestion: `podcast_episodes`, `transcript_segments`, `news_sources` podcast columns

**Migration:** `20260606120000_add_podcast_ingestion.sql`

Backend for the podcast ingestion feature (`docs/podcast-ingestion-spec.md`, build plan `docs/podcast-ingestion-build-plan.md`). A podcast is just another feed, so the existing `news_sources` registry is reused with a `source_type` discriminator; episodes and their transcripts get dedicated tables.

- **`news_sources` extended** — `source_type` (`rss`/`podcast`/`youtube`, default `rss`), `youtube_channel_url`, `transcribe_with_deepgram` (the Deepgram opt-in, default off), `preferred_transcript_lang`, `max_backfill_episodes`, `max_episode_age_days`. `feed_url` was `NOT NULL UNIQUE`; a `youtube` source has no feed URL, so it is now nullable with a **partial unique index** (`WHERE feed_url IS NOT NULL`) plus a per-type presence CHECK. The daily `news_source_scan` routine now filters to `source_type='rss'` so podcast rows don't get parsed as article feeds.
- **`podcast_episodes` table** — one row per episode. Transcript state machine (`transcript_status`: pending→resolving→[transcribing]→available / skipped / failed), provenance (`transcript_source`, `transcript_format`, `has_timestamps`), Deepgram correlation (`deepgram_request_id`, indexed), and a `curator_note` for brief-driven ingestion. Dedupe: `UNIQUE (source_id, guid)` for feed episodes plus a **partial unique index on `guid WHERE source_id IS NULL`** for ad-hoc/brief episodes (NULLs are distinct in Postgres, so the composite unique misses them). FTS generated column mirrors `news_items`.
- **`transcript_segments` table** — chunked, embedded transcript content for RAG. Per-chunk `start_seconds`/`end_seconds`/`speaker` (NULL when the source had no timestamps) so retrieval can deep-link to a moment. `embedding VECTOR(1536)` with an **HNSW `vector_cosine_ops`** index, matching `content_embeddings`. `ON DELETE CASCADE` from the episode.
- **Views** — `v_podcast_ingestion_status` (health dashboard) and `v_episodes_awaiting_action` (stuck/errored episodes for Simon).
- **RPC `vector_search_transcripts`** — cosine search over `transcript_segments` joined to episode + source. Unlike `vector_search_content`, returns **one row per matching segment** (not best-per-source) because timestamp deep-links need the individual segment.
- **`routines_action_type_check`** extended with `podcast_ingest`; seeds one active daily `podcast_ingest` routine (`agent_name='archie'`), a no-op until podcast sources are added.

---

## 2026-06-05 — Voice foundations: `social_accounts`, `brand_voice`, `voice_snippets`

**Migration:** `20260605120000_add_voice_foundations.sql`

Step 1 of the Social Campaigns build (`docs/CAMPAIGNS_BUILD_ORDER.md`), and the structural half of the brand-voice migration (`docs/brand-voice-migration-spec.md`). Moves company voice from `docs/brand-voice.md` into tables and introduces per-account voice. Row content (the seeded `brand_voice` singleton and company-canon `voice_snippets`) lands in Step 3; this migration creates the structure.

- **`social_accounts` table** — the destinations a campaign posts from, and the voice each writes in. A founder on X and the same founder on LinkedIn are separate rows. `platform` (`linkedin`/`twitter_x`, matching `content_items.type`), `account_type` (`company`/`founder`), `team_member_id` (NULL for company accounts), and a per-account `voice_profile` JSONB (the account-specific application/override of the company canon). `api_credentials_ref` is reserved for Phase 2 (a secret-store reference, never the secret).
- **`brand_voice` table** — singleton company-voice canon, enforced at the application layer (same pattern as `company_profile`; no DB uniqueness constraint). `profile` JSONB shares the `social_accounts.voice_profile` shape so one editor/validator serves both. `bitcoin_capitalisation_rule` is a separate column because it is a hard editorial rule applied across all agent output, not a soft tone preference.
- **`voice_snippets` table** — the embeddable exemplar library. `social_account_id` NULL = company canon (serves every voice); a scoped row is account-specific (`ON DELETE CASCADE`). `curator_note` (why a snippet demonstrates the voice) is first-class. `embedding VECTOR(1536)` (OpenAI `text-embedding-3-small`) with an **HNSW `vector_cosine_ops`** index — chosen in Step 0 after confirming pgvector 0.8.0 is installed (the project's established index form). `source_content_item_id` (`ON DELETE SET NULL`) closes the promote-from-post loop.
- **RLS** — `authenticated` *and* `service_role` (with `WITH CHECK`), the project's real convention, because agents embed snippets via `service_role`. This is broader than the simplified `USING`-only snippet in the spec; the broader form is required for the embed-on-save path.

Pre-flight findings backing these choices are recorded in `docs/CAMPAIGNS_STEP0_VERIFICATION.md`.

---

## 2026-06-05 — `match_voice_snippets` RPC (voice retrieval)

**Migration:** `20260605130000_add_match_voice_snippets.sql`

Step 2 of the Social Campaigns build — the retrieval half of `packages/voice`. A `LANGUAGE sql STABLE` function returning the top-N `voice_snippets` by cosine similarity (`embedding <=> query_embedding`) to a query embedding, modelled on the existing `vector_search_*` functions.

- **Scoping** — `p_account_id` set returns the account's own snippets *plus* company-canon (`social_account_id IS NULL`) snippets (umbrella + override); `p_account_id` NULL returns company-canon only (non-account content like a newsletter has no override).
- **Platform** — matches the requested platform or platform-agnostic (`NULL`) rows; `p_platform` NULL imposes no filter.
- **Starred weighting** — a flat `star_boost` (default 0.05) added to similarity so best-of-best exemplars rank up. Exposed as a parameter so Step 6 can tune it against real generations.
- Default PUBLIC execute (authenticated + service_role), consistent with the other vector-search functions — no explicit GRANT.

Consumed via `retrieveVoiceSnippets` in `packages/voice`. The merge half (umbrella + override, `vocabulary_avoid` unioned, Bitcoin rule always-on) is pure TypeScript in the same package.

---

## 2026-06-02 — Newsletter `no_stories` terminal status

**Migration:** `20260602000000_newsletter_no_stories_status.sql`

Widens the `newsletter_runs.status` CHECK to allow `'no_stories'`. The newsletter retrieval step now draws primarily from `news_items` (via `vector_search_news`) with `content_items` / `interactions` as supplementary internal context. When retrieval + Rex's selection still produce no candidates, the workflow bails *before* the first approval gate — there is nothing to approve — and records a diagnostic reason in `notes` / `gate_message`. That terminal state is `no_stories`. Previously the run would suspend at gate 1 with an empty "0 stories" shortlist, asking the director to approve nothing.

---

## 2026-05-31 — Newsletter workflow: `content_embeddings`, `newsletter_runs`, `newsletter` routine action

**Migrations:** `20260531000000_add_content_embeddings.sql`, `20260531000001_add_newsletter_runs.sql`, `20260531000002_add_newsletter_routine_action.sql`

Backs the new AI newsletter workflow (Rex selects stories → Charlie drafts → an editorial agent reviews → two human Signal approval gates → saved to `content_items`).

- **`content_embeddings` table** — pgvector RAG store indexing `content_items` and `interactions` (`source_table` + `source_id`, chunked `chunk_text`, `embedding VECTOR(1536)`, HNSW `vector_cosine_ops`). Embeddings are (re)generated in the application layer by the new `contentEmbeddingListener` (embed-on-write when content reaches `approved`/`published` or an interaction gains a `summary`, plus a bounded startup backfill) — deliberately not a DB trigger, to keep the OpenAI key server-side. Queried via the **`vector_search_content`** RPC (cosine similarity, best chunk per source, optional recency window + source filter), modelled on `vector_search_news`.
- **`newsletter_runs` table** — one row per workflow run. Tracks the lifecycle including the two suspend gates (`suspended_gate1`/`suspended_gate2`/`suspended_hold`), stores the Mastra `workflow_run_id` (for cross-process resume), `requested_by_signal` (so the Signal listener can match an inbound gate reply to the suspended run), the editorial scorecard, and the final `content_item_id`. Realtime-enabled for the `/content` in-progress status indicator.
- **`routines.action_type` constraint widened** to include `'newsletter'`. The handler (`runNewsletter` in `executeRoutineWorkflow.ts`) only *launches* the newsletter — which is its own suspendable Mastra workflow — via `startNewsletterRun`, keeping the routine batch loop's semantics intact. A dormant (`is_active = FALSE`) "Monthly newsletter" routine is seeded with a `monthly_guard` flag that gates the weekly tick down to the first Monday of each calendar month and skips if a run already exists that month.

Footer `{{...}}` placeholders resolve against the existing `company_records` table (`legal_name`, `trading_name`, `abn`, `website`, `tagline`) — no new company table was needed.

---

## 2026-05-25 — Add `news_sources` table and `news_source_scan` routine

**Migration:** `20260525000000_add_news_sources.sql`

- **`news_sources` table** — a user-curated list of publications to watch (e.g. Bitcoin Magazine, macro Substack blogs), managed from the web app (`/news/sources`) or by Simon (the `manage_news_sources` tool). Each row stores a display `name`, optional `site_url`, the `feed_url` (RSS/Atom, `UNIQUE`) actually scanned, an `is_active` flag, and per-source scan status (`last_scanned_at`, `last_status`, `last_error`). Distinct from the keyword-search `news_ingest` routines — sources name specific publications rather than search queries.
- **`routines.action_type` constraint widened** to include `'news_source_scan'`. The new handler (`runNewsSourceScan` in `executeRoutineWorkflow.ts`) reads every active source's feed, keeps items within a lookback window, dedupes (URL + semantic) against `news_items`, enriches each via the existing extractor (which now also classifies the article's `category`), and inserts into `news_items`. Unlike `news_ingest`, it applies no LLM-judge ranking and no relevance drop — the user hand-picked the source.
- **Seed** — one daily `'News: Source scan'` routine (`agent_name='rex'`, 06:30 Australia/Melbourne). It no-ops until sources are added.

---

## 2026-05-16 — Add `extraction_failed` status to `news_items`

**Migration:** `20260516000000_news_items_extraction_failed_status.sql`

Extends the `news_items.status` CHECK constraint to allow a new value `'extraction_failed'` alongside `'new' | 'reviewed' | 'archived' | 'promoted'`.

The `news_ingest` routine used to silently fall back to the raw Tavily snippet (and empty `key_points` / `topic_tags`) whenever the LLM metadata extraction call returned a response that did not parse as the expected JSON schema. The failures were invisible: `routines.last_status` was `'success'`, the rows were stored with `status='new'`, and the only signal was a `console.warn` in Railway. As a result ~61% of rows had empty `key_points`/`topic_tags` with a 500-char raw-page-boilerplate `summary`.

The workflow now uses Mastra's structured-output API (with a single retry), and on failure inserts the row with `status='extraction_failed'` so it can be excluded from digests and re-extracted later.

---

## 2026-05-02 — Fastmail account error tracking

**Migration:** `20260502000000_fastmail_account_error_tracking.sql`

Adds three columns to `fastmail_accounts`:

- **`last_error TEXT`** — most recent poll/auth failure message.
- **`last_error_at TIMESTAMPTZ`** — when that error occurred.
- **`consecutive_failures INTEGER NOT NULL DEFAULT 0`** — increments on each failed poll, resets on success.

The Fastmail listener uses these to auto-disable an account (`is_active = false`) after 3 consecutive auth (`401`) failures, so an expired token stops spamming the logs every 5 minutes and the failure becomes visible in the integrations UI. Re-activating the account through the UI clears the error fields.

---

## 2026-04-29 — Add documents tables

- **`documents`** — general-purpose document records with `type` (report, proposal, brief, memo, strategy), title, description, and tags. Mirrors `mvp_templates` structure.
- **`document_versions`** — versioned content for each document with the same `draft → approved → deprecated` status workflow as `mvp_template_versions`. Content stored as JSONB with `{ markdown: string }` shape.
- Supports the new `/docs` Docs page in the web app for free-form document writing with version management.

---

## 2026-04-28 — Fix platform-files storage RLS

**Migration:** `20260428120000_fix_platform_files_storage_rls.sql`

The `20260427120000_add_platform_files` migration created the `platform_files` table and its RLS policy, but did not create the corresponding Supabase Storage bucket or `storage.objects` policies. Supabase's `createSignedUploadUrl` checks the `storage.objects` INSERT policy before issuing a token, so all uploads to the files page were failing with "new row violates row-level security policy".

This migration adds:
- **`storage.buckets` insert** — creates the `platform-files` private bucket (50 MB limit) if not already present.
- **`storage.objects` policies** — INSERT, SELECT, UPDATE, DELETE for `authenticated` and `service_role` roles scoped to `bucket_id = 'platform-files'`.

---

## 2026-04-26 — News Items (news aggregation feed)

**Migration:** `20260426120000_add_news_items.sql`

- **`news_category` enum** — four values: `regulatory`, `corporate`, `macro`, `international`. Focused on news relevant to Australian Bitcoin/treasury customers.
- **`news_items` table** — dedicated news aggregation store. Separate from `knowledge_items` because news is high-volume, ephemeral, and freshness-centric; `knowledge_items` is curated and durable. Key fields: `url` (unique, deduplication anchor), `url_hash` (generated md5 for fast lookups), `embedding VECTOR(1536)` (semantic search + near-duplicate detection), `fts` (generated tsvector for keyword search), `relevance_score`, `status` (`new → reviewed/archived/promoted`), `knowledge_item_id` (FK to `knowledge_items` when promoted).
- **`vector_search_news` RPC** — pgvector HNSW cosine similarity search with optional category and recency filters. Used for semantic deduplication (threshold 0.95) and Rex's internal news query tool.
- **`routines.action_type` constraint** — extended to include `news_ingest`. Four seed routines inserted (regulatory, corporate, macro, international) set to run daily at 07:00 AEST.

**Design rationale:** pgvector (already in Supabase) handles all required news use cases — semantic search, deduplication, topic clustering — without adding a dedicated graph DB. The graph layer (`knowledge_connections`) remains available if promoted articles need relationship edges.

---

## 2026-04-25 — Company Domains and Subscriptions

Adds two tables for tracking BTS's own operational data on the `/company` page. These are **not** CRM tables — they hold BTS-internal records rather than client company data, following the same pattern as `company_records` (no `company_id` FK; implicitly scoped to the single BTS organisation).

- **`company_domains` table** — stores domain registrations owned by BTS: `name`, `provider`, `renewal_date`, `notes`. Separate table (not JSONB on `companies`) because `renewal_date` is time-sensitive data that warrants a dedicated index for future expiry queries. Index on `renewal_date`.

- **`company_subscriptions` table** — stores SaaS accounts and service subscriptions: `business`, `website`, `service_type`, `payment_type` (`free | paid | trial`), `expiry`, `account_email`, `notes`. Same reasoning: `expiry` benefits from a dedicated index. Index on `expiry`.

Migration: `20260425000000_add_company_domains_and_subscriptions.sql`

---

## 2026-04-24 — Company Records

Adds a flexible key-value record system for BTS's own company data (logo, legal name, mission, etc.), managed via the `/company` page.

- **`company_record_types` table** — catalogue of record types (built-in + custom). `content_type` constrains to `text | markdown | image | file`. `is_singleton` prevents duplicate records for types like `logo` or `legal_name`. `is_builtin` marks platform-defined types that cannot be deleted.

- **`company_records` table** — the actual data rows, each linked to a type via `type_key`. Text/markdown stored in `value`; files/images stored in Supabase Storage with `storage_path`, `filename`, `mime_type`. `is_pinned` surfaces records at the top of the company page. `display_order` controls card ordering within a category.

Migration: `20260424000000_add_company_records.sql`

---

## 2026-04-22 — Slide Builder

Adds the browser-first slide authoring tool so directors can create presentation decks without leaving the platform.

- **`assets` table** — shared media library for uploaded slide images. Stores bucket, path, filename, mime_type, dimensions, and alt_text. `org_id` column kept for future multi-tenancy; hardcoded to the BTS constant in MVP. `uploaded_by` FK to `auth.users`. Storage bucket: `slide-assets` (private).

- **`decks` table** — top-level deck entity. `theme_id` defaults to `'company-default'` (neutral white theme); `status` is `draft | published | archived`; `aspect_ratio` defaults to `16:9`. Both `created_by` and `updated_by` FK to `auth.users` for audit trail.

- **`deck_slides` table** — individual slides belonging to a deck (`deck_id` cascades on delete). `type` is constrained to the 8 template types: `title | section | agenda | two_column | image_caption | kpi_grid | quote | closing`. `order_index` determines display order; `content_json` is the JSONB payload whose shape is discriminated by `type` (validated by Zod in `apps/web/lib/decks/schema.ts`). No `deck_exports` table — PPTX files are streamed on demand.

Migration: `20260422000000_add_slide_builder.sql`

---

## 2026-04-21 — Routines supersede research_monitors

Replaces the Rex-only `research_monitors` table with a generic `routines` table that schedules any agent on a daily/weekly/fortnightly cadence. The internal platform needed a UI for directors to CRUD scheduled agent jobs (e.g. "every morning Rex pulls daily bitcoin headlines"), and the old table was too specialised to the monitor change-detection flow.

- **`routines` table** — `name`, `description`, `agent_name` (same CHECK as `agent_activity`), `action_type` (`research_digest` | `monitor_change`), `action_config JSONB` (shape depends on action_type — see `packages/shared/src/routines.ts`), `frequency` + `time_of_day` + `timezone` (default `Australia/Melbourne`) define the schedule, `next_run_at`/`last_run_at` drive the listener, `last_result JSONB` holds the structured output (shape common across action types so dashboard tiles can render generically), `last_status`/`last_error` for observability, `show_on_dashboard` + `dashboard_title` gate dashboard tile rendering, `is_active` pauses without deletion. Partial indexes on `next_run_at WHERE is_active` and `show_on_dashboard WHERE show_on_dashboard`. Standard `updated_at` trigger and authenticated+service_role RLS policy.
- **Data migration** — every existing `research_monitors` row is INSERT'd into `routines` as `agent_name='rex'`, `action_type='monitor_change'`, with `action_config` preserving `subject`/`context`/`search_queries`/`notify_signal`/`notify_agent`/`last_digest` and `last_result.digest` populated from the prior `last_digest`. Then `research_monitors` is dropped.
- **`platform_capabilities` augmented** — `rex.topic_monitoring` row's note updated to reference the new table; new `rex.scheduled_digests` row added for `action_type='research_digest'`.

Migration: `20260421000000_add_routines_table.sql`

---

## 2026-04-18 — Phase 2: Professional Presence & Testing

Adds four new capabilities on top of the Phase 1 discovery foundation: a corporate lexicon, MVP template library, feedback repository, and insight pipeline (LinkedIn content Kanban).

- **`pain_points` table** — normalises `discovery_interviews.pain_points TEXT[]` into individual rows (id, interview_id, content). Backfilled from existing data via `unnest()`. `feedback` and `content_items` (insight pipeline) FK to this table so items can be linked to a specific pain point, not just an interview. FK cascades on interview delete.

- **`corporate_lexicon` table** — term/professional_term pairs with definition, category, example usage, status (`draft`/`approved`/`deprecated`), and version counter. `approved_by` FK to `team_members`. GIN index on FTS vector (`term || professional_term`). Version increments on every update, tracking terminology evolution.

- **`mvp_templates` + `mvp_template_versions` tables** — two-table design: `mvp_templates` holds metadata (type: `one_pager`/`briefing_deck`, title, tags) and `mvp_template_versions` holds versioned JSONB content. Only one version per template can be `approved` at a time; approval action deprecates the previous approved version. UNIQUE constraint on `(template_id, version_number)`.

- **`feedback` table** — captures MVP test feedback and testimonials. FK to `contacts`, `companies`, and `pain_points` (all SET NULL on delete). `source` and `category` enums. `sentiment JSONB` (score, magnitude, label) populated by Della after creation. Soft-delete via `deleted_at`. Partial index on active entries.

- **`content_items` augmented** — three nullable columns added: `pain_point_id UUID` (FK to `pain_points`), `score INTEGER` (priority), `research_links JSONB DEFAULT '[]'`. The insight pipeline Kanban is a filtered view of `content_items WHERE type = 'linkedin'`; no new table needed.

All new tables have RLS enabled (authenticated read/write), `updated_at` triggers where applicable, and appropriate indexes.

Migration: `20260418000000_phase2_professional_presence.sql`

---

## 2026-04-17 — Discovery interviews foundation

Adds structured discovery interview tracking, pain point audit logging, stakeholder role tagging on contacts, and segment scorecards to support the 15–20 discovery interviews planned for Q2 validation.

- **`stakeholder_role` enum** — `CFO`, `CEO`, `HR`, `Treasury`, `PeopleOps`, `Other`. Applied to `contacts.role`.
- **`trigger_event_type` enum** — `FASB_CHANGE`, `EMPLOYEE_BTC_REQUEST`, `REGULATORY_UPDATE`, `OTHER`. Applied to `discovery_interviews.trigger_event`.
- **`contacts.role stakeholder_role`** — nullable column; existing contacts default to `NULL` (displayed as "Unassigned" in the portal).
- **`discovery_interviews`** — records each outreach or interview. Includes `status` (scheduled/completed/cancelled/no_show), `channel`, `pain_points TEXT[]`, `trigger_event`, and optional `email_thread_id` for future Fastmail thread linking. FK to `contacts` cascades on delete; FK to `companies` sets null on delete (preserving interview history if a company is removed).
- **`pain_point_log`** — audit trail for `pain_points` array changes. Populated by the `pain_points_audit` trigger, which guards against flooding on unrelated field updates (`NEW.pain_points IS DISTINCT FROM OLD.pain_points`).
- **`segment_scorecards`** — lightweight scorecard table: `need_score` and `access_score` (1–5 integers), `planned_interviews`, `notes`. Weighted score (`need × access`) is calculated client-side.
- All three new tables have RLS enabled (authenticated read/write), `updated_at` triggers, and appropriate indexes.

Migration: `20260417000000_add_discovery_interviews.sql`

---

## 2026-04-14 — Add source column to companies table

- **`companies.source`** — new nullable TEXT column with `DEFAULT 'manual'` and a CHECK constraint (`'manual'`, `'web'`, `'coordinator_agent'`, `'recorder_agent'`, `'call_transcript'`). The web UI (`apps/web/app/actions/companies.ts`) was inserting `source: 'web'` on every company creation, causing "Could not find the 'source' column of 'companies' in the schema cache" errors. Mirrors the pattern already established on `contacts.source`.

Migration: `20260414000000_add_source_to_companies.sql`

---

## 2026-04-01 — Fastmail watched_addresses filter

Added `watched_addresses TEXT[] NOT NULL DEFAULT '{}'` to `fastmail_accounts`.

When non-empty, the polling listener skips any email where none of the participants (From, To, Cc) match a watched address. This supports Fastmail accounts with multiple aliases where only specific addresses should be monitored. Empty array (the default) retains the original behaviour of logging all emails on the account.

Migration: `20260401130000_fastmail_watched_addresses.sql`

---

## 2026-04-01 — Fastmail JMAP email auto-logging

Three new tables plus extended source enums to support automatic email logging from Fastmail inboxes.

- **`fastmail_accounts`** — stores one row per team member Fastmail account (username, app-specific password token, display name, active flag). Managed via the web UI at `/settings/integrations/fastmail`. RLS allows `authenticated` and `service_role`.
- **`fastmail_exclusions`** — domains and email addresses to silently skip during sync (e.g. `stripe.com`, `noreply@example.com`). Type is `'domain'` or `'email'`. Managed via web UI.
- **`fastmail_sync_state`** — one row per `fastmail_accounts` row. Stores Fastmail's JMAP `queryState` for Inbox and Sent mailboxes to enable incremental sync (no re-processing old emails). Cascades on account deletion.
- **`contacts.source` extended** — `'fastmail_sync'` added to the check constraint. Contacts auto-created from email are tagged `['needs-review']` and have `pipeline_stage = 'lead'`.
- **`interactions.source` extended** — `'fastmail_sync'` added. Internal (team-to-team) emails land with `direction = 'internal'` and `contact_id = null`.
- **`platform_capabilities` seed** — `simon / fastmail_email_sync` row inserted.

Migration: `20260401120000_add_fastmail_sync.sql`

---

## 2026-03-30 — Fix agent_activity RLS, CHECK constraints, and workflow agent names

Three bugs that blocked all agent audit logging:

- **RLS missing `service_role`** — `agent_activity`, `platform_capabilities`, and `capacity_gaps` policies only allowed `auth.role() = 'authenticated'`. The Mastra server authenticates with the service role key, so every agent insert was rejected at the RLS layer. Policies now use `auth.role() IN ('authenticated', 'service_role')`, matching the pattern already set on `agent_conversations`.
- **`'della'` missing from CHECK constraints** — The `20260327000000_rename_agent_names` migration added `agent_activity_agent_name_check` and `platform_capabilities_agent_name_check` without including `'della'` (Relationship Manager). Her listener was writing `agent_name: 'della'`, causing every insert to fail with a constraint violation. Both constraints now include `'della'`.
- **Workflow agent_name mismatch (code fix)** — The Recorder workflow (`recorder/workflow.ts`) still wrote `'recorder'` and the PM workflow (`pm/workflow.ts`) still wrote `'pm'` — the pre-rename names. These were rejected by the CHECK constraints that require `'roger'` and `'petra'`. Fixed in TypeScript source; no additional schema migration needed.

Migration: `20260330000000_fix_agent_activity_rls_and_constraints.sql`

---

## 2026-03-29 — Add source_activity_id to tasks

- **`tasks.source_activity_id`** — new nullable FK column referencing `agent_activity(id)`. The PM workflow (`pmListener`) passes the `agent_activity.id` of the Simon dispatch row as `sourceActivityId` when creating tasks; the column was missing, causing every PM-triggered task creation to fail with "Could not find the 'source_activity_id' column". Note: `source_interaction_id` (FK to `interactions`) remains for tasks created from call/meeting interactions — these are semantically distinct audit links.
- **Index** — `idx_tasks_source_activity` added for efficient reverse-lookup.

---

## 2026-03-26 — Adopt Supabase CLI migration workflow with CI/CD auto-apply

- **Migration tooling adopted** — schema changes are now managed via the Supabase CLI. Migration files live in `supabase/migrations/` and are applied automatically on push to `main` via `.github/workflows/migrate.yml` (`supabase db push`). No manual SQL execution required.
- **Baseline migration** — `20260319000000_initial_schema.sql` captures the full schema as of the 2026-03-19 initial setup. Written idempotently (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE TRIGGER/VIEW`, `DROP POLICY IF EXISTS` + `CREATE POLICY`) so it can be safely applied to the existing live database.
- **Source-on-contacts migration** — `20260319000001_add_source_to_contacts.sql` records the `source` column addition as a discrete migration step (`ADD COLUMN IF NOT EXISTS` for idempotency against the baseline).
- **`schema.sql` role change** — `schema.sql` at the repo root is now a human-readable consolidated reference only. Do not execute it directly. The migration sequence in `supabase/migrations/` is the authoritative execution source of truth.
- **`supabase/seed.sql`** — the `platform_capabilities` INSERT block moved from `schema.sql` into `supabase/seed.sql`. Supabase CLI applies this automatically on `db reset` for local dev.
- **New scripts** — `db:migrate`, `db:diff`, `db:pull`, `db:reset` added to `packages/db/package.json` and mirrored at the root.
- **Developer workflow** — see `packages/db/MIGRATIONS.md` for the full day-to-day process.

---

## 2026-03-26 — Add research_monitors table for Researcher agent

- **`research_monitors` table** — stores scheduled research monitoring topics for the Researcher agent. Each monitor has a `subject`, an array of `search_queries` to run on each check, a `frequency` (daily/weekly/fortnightly), and a `last_digest` field storing a prose summary of the previous result for semantic change comparison. The `notify_signal` and `notify_agent` fields control how changes are surfaced. Supports the Researcher's `purpose: 'monitor'` workflow — a cron-triggered process queries due monitors, runs web searches, and compares current findings against the prior digest to detect material changes.
- **Partial index on `next_run_at`** — filtered `WHERE is_active = TRUE` so the hourly monitor check only scans active records.

---

## 2026-03-25 — Fix agent_conversations RLS policy for Supabase Realtime

- **`agent_conversations_all` policy** — added `'service_role'` to the `auth.role()` check. Standard Supabase API calls bypass RLS when using the `service_role` key, but `postgres_changes` Realtime subscriptions perform their own authorization check using the JWT claim. `auth.role()` returns `'service_role'` for that key, which the `= 'authenticated'`-only policy rejected — causing the Realtime subscription to hang silently until timeout and never reach `SUBSCRIBED`.

---

## 2026-03-19 — Initial schema

Consolidated schema established. Key design decisions:

- **`agent_activity` as universal audit trail** — every agent write operation logs here before touching the target table. Provides a tamper-evident record of all automated actions without relying on Postgres triggers.
- **`platform_capabilities` + `capacity_gaps`** — Simon uses these to track what the platform can and cannot do. `capacity_gaps` accumulates patterns of recurring capability shortfalls, informing what to build next.
- **`knowledge_items` with `VECTOR(1536)` + HNSW index** — uses pgvector for semantic search. Dimension matches OpenAI `text-embedding-3-small`. HNSW chosen over IVFFlat for lower query latency at the cost of higher build time (acceptable for this dataset size).
- **`knowledge_connections` graph edges** — separate table for entity relationships, traversed via recursive CTEs in `packages/db/src/rpc/`. Keeps the graph queryable without a dedicated graph DB.
- **`content_items` state machine** — `idea → draft → review → approved → published` enforced at application layer (not DB constraints) to allow agents to move items through the pipeline with human approval gates.
- **`requirements` with `user_stories` JSONB** — structured JSONB rather than a separate join table; the BA agent writes structured objects here during elicitation. Shape documented in `docs/agents/ba.md`.
- **`extracted_data` JSONB on several tables** — allows agents to store structured output without schema migrations during iteration. Shapes are documented per-agent in `docs/agents/`.
- **RLS: authenticated team members read/write everything** — two-person team, no row-level isolation needed between users. RLS is enabled (Supabase default) but policies grant full access to `authenticated` role.
