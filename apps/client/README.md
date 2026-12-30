# `apps/client` — Minute

**Minute, by Bitcoin Treasury Solutions.** An invite-only paid subscription app for Australian
CFOs and SMSF trustees. The first surface BTS charges for, and the first one anyone outside the
founding team logs into.

The product is **Minute**; the directory is `apps/client`. The monorepo names apps by role —
`web`, `demo`, `client` — and a product name in the tree would break that and age badly if the
product is ever renamed. Same for the `client_*` tables. Product name in user-facing copy, page
titles and exports; role name in paths, table names and imports.

Spec bundle: [`docs/features/client-app/`](../../docs/features/client-app/). Read
[`build-progress.md`](../../docs/features/client-app/build-progress.md) first — three of the
bundle's assumptions were wrong, one by an order of magnitude, and bundle 0.4.0 later removed
the licensing premise the first build rested on.

**BTS does not give financial advice and holds no AFS authorisation.** Every structural rule
below exists to keep that true as the product grows. With an authorisation these rules would
keep you inside a lane you are allowed to drive in; without one, they are the position
itself.

---

## Status

Sessions 1–3 are built. **Every migration is written and not applied**, and what blocks first
login is a document being signed off rather than code being written:

- **The Service Statement is seeded as a draft**, twelve sections, with `status = 'draft'` and
  version `0.1`. The gate serves the *active* statement, so nobody passes until a director
  reviews it and sets it active. That is the correct failure, and the gate names it rather than
  showing a blank page.
- **`company_profile` is empty**, and the statement's `{{variables}}` resolve from it at render.
  An unfilled profile is not a degraded document, it is no document: `resolveDocument` returns
  an empty body and the list of missing keys, and the gate refuses. A subscriber never sees
  "ABN {{bts_abn}}".
- **The not-advice position has not been confirmed against Minute specifically** (assumption
  A1) — a narrated brief, a register of named entities, monitoring of custody providers, rather
  than the education and consulting business.

Also outstanding: publishing the six seeded templates (they all ship as drafts and need a Lex
reviewer named against each — `/compliance` in `apps/web` is where that happens), the
`is_financial_product` backfill (24 rows, human judgement each — classify each on its product
page), writing the library (no sections or entries exist yet; `/compliance` is where they are
created), print fidelity in Safari, and the seasonal 30 June valuation pack.

Everything a subscriber sees is gated on a column a human sets, and every one of those gates now
has a surface in `apps/web`: `/clients` for accounts and invitations, `/compliance` for the
statement, templates and library, `/research/[slug]` for register clearance, `/products/[id]`
for directory classification, and `/signals` for signal promotion.

---

## Routes

Ten authenticated, four outside the shell. Anything not listed is out of MVP scope.

The authenticated routes are grouped into three places — **The Brief** (`/`), **Reference**
(`/reference` and the six sections under it) and **Prepare** — plus Account. The grouping is
navigation only: routes stay flat. `lib/navigation.ts` holds the places and sections, and the
top bar, the phone tab bar, the Reference sub-nav and the `/reference` hub all read from it.
See [the edition and navigation spec](../../docs/features/client-app/edition-navigation-spec.md).

Each Minute edition — `corporate` and `smsf`, from `client_accounts.client_type` — has one config
in `lib/client-editions/` holding its routes, page copy and Signals ordering. The `(app)` layout
resolves it once per request and fails closed to `/no-access`; the nav shows only the routes an
edition allows, the middleware refuses the rest, and RLS refuses the rows. Today that keeps the
Register corporate-only. See [the client edition config spec](../../docs/features/client-app/client-edition-config-spec.md).

| Route | Purpose |
|---|---|
| `/` | The Brief, laid out as a dated edition: report, findings, what changed since the previous brief, latest indicators. Three states, not two — see below |
| `/reference` | The Reference hub: the sections below in three groups, filtered by edition, with counts where a read gives them |
| `/editions` · `/editions/[date]` | Every past Brief by date, grouped by month, 30 to a page; one edition as published (Report and Findings only). See [the editions spec](../../docs/features/client-app/editions-spec.md) |
| `/signals` | What changed at the vendors and registers that matter |
| `/indicators` | Macro and on-chain series, as reference data |
| `/register` · `/register/[slug]` | Precedent research. Implementation facts only, each row citable into a pack. Corporate edition only |
| `/library` | Reference layer, sectioned by `client_type` |
| `/reports` · `/reports/[slug]` | Reports and papers from central banks, regulators and research firms: the latest set apart, the rest as covers by month, filterable by publisher; one report with BTS's summary and key points and a link to the publisher's page. The Brief shows the latest five after In the news, each marked New for two days. Both editions |
| `/glossary` · `/glossary/[slug]` | The terms the Brief uses, A to Z; one entry with its approved explainer links. Each Brief section ends with chips to the terms it uses (`lib/glossary.ts`). Both editions |
| `/law` · `/law/[slug]` | Legislation, ATO rulings and court decisions, each with its standing and official sources; `?kind=` narrows the list. Brief chips link entries by alias (`lib/law.ts`), and an entry can be cited in a pack. Both editions, each seeing `both` or its own entries |
| `/prepare` · `/prepare/[slug]` | Board papers, trustee minutes, auditor evidence packs |
| `/account` | Seats, subscription, disclosure history. Deliberately thin |
| `/account/help` | Help and feedback: taps for a problem or what to cover next, and the support and complaints contacts from `company_profile`. Linked from Account and the footer |
| `/account/how-we-make-money` | Generated from `commercial_relationships`, never hand-maintained. Linked from Account and the footer |
| `/not-in-edition` | Where the middleware sends a route outside the subscriber's edition. Names no other edition |

Outside the authenticated shell, because neither gate applies yet:

| Route | Purpose |
|---|---|
| `/login` | Magic link. No password, no sign-up form |
| `/invite/[token]` | Accepting an invitation |
| `/auth/confirm` | Where an emailed link lands. Renders a button; only the press verifies the token and redeems an invitation, so a mail scanner fetching the link spends nothing |
| `/auth/callback` | The old PKCE landing, kept for links sent before the template change. Remove once auth logs show no `grant_type: pkce` for a week |
| `/disclosure` | The blocking gate. Serves the Service Statement |
| `/no-access` | Signed in, but not an active seat |
| `/logout` | Reachable from the gate — a gate with no exit is a trap |

---

## The three things that are not obvious

### The write surface is four methods, and that is the control

Minute never captures a subscriber's personal circumstances — not fund balance, not age, not
member details, not risk tolerance, not holdings. This is enforced by there being **no columns
to put them in**, and by `ClientWriteRepository` having exactly four methods, none of which
accepts free text: acknowledging a disclosure, recording that a pack was generated or exported,
recording that a section was opened (a member of a closed list, for the usage counts), and
recording a feedback tap (`recordFeedback`: every field a member of a closed list in
`CLIENT_FEEDBACK`, checked again by the table). Feedback in words goes by email, outside Minute.

Personal circumstances are the ingredient that turns information into advice. A service that
cannot receive them cannot give it, and "we have no facility for you to tell us" is a true
statement about the schema rather than a promise about behaviour.

`lib/boundary.test.ts` asserts no source file writes to a table directly.

### Composed prose never leaves the device

`/prepare` splits everything into **facts** (BTS's, fetched, snapshotted, regenerable) and
**prose** (the subscriber's, in IndexedDB, never transmitted). Facts refresh; prose persists.

The consequence that matters: BTS's servers never hold the composed document, so the
not-advice boundary stops being a policy anyone has to remember and becomes a fact about where
bytes live.

`lib/prepare/prose.test.ts` asserts the modules holding prose contain no `fetch`, no
`sendBeacon`, no server action — there is no request body for a sentence to end up in. It is the
spec's manual network-tab check, made automatic.

### Three layers hold the Service Statement gate, not one

1. `middleware.ts` redirects an un-acknowledged session to `/disclosure`
2. every repository read throws `DisclosureRequiredError`
3. RLS policies filter on `current_client_account_id()`

The middleware runs on the edge and a matcher is an easy thing to get subtly wrong, so it is not
the only enforcement. The gate decision itself is a pure function in `lib/gates.ts`, tested
without a request — the rules are the part that must not be wrong and they do not need I/O to
exercise.

What the gate serves is checked too. `lib/serviceStatement.test.ts` reads the statement out of
its migration and asserts it against `resolveDocument` in `@platform/shared` — a placeholder
nobody wired up would otherwise surface as a gate that refuses to render on launch day. The
same test asserts the statement's claims about the product: section 3 says there is no facility
to tell us your circumstances, section 5 says prepared documents stay on the device, section 7
says every fact carries a link. Subscribers acknowledge those, so a statement that drifts from
what the app does is worse than no statement at all.

---

## Layout

```
app/
  (app)/              # the authenticated shell — nav, and the standing information-only notice
  actions/            # server actions: auth, invite, disclosure
  auth/callback/      # magic-link landing, invitation redemption
  disclosure/         # the blocking gate
  invite/[token]/     # accepting an invitation
  login/ logout/ no-access/
components/           # Lockup, Nav, ReferenceNav, TabBar, Markdown, EmptyDay, Freshness, …
lib/
  gates.ts            # the gates (session, subscriber, disclosure, edition), as a pure decision
  client-editions/    # one config per edition: routes, page copy, Signals weights
  navigation.ts       # the three places and the Reference sections, one list for every nav
  edition.ts          # the Brief's masthead date, lede and previous-brief pick (pure)
  repositories.ts     # per-request client context
  supabase/           # cookie-authed clients, anon key only
  prepare/            # store (IndexedDB), compose (pure), and their tests
middleware.ts
```

---

## Design rules this app inherits

Not restated per route. They apply everywhere, and several are asserted by tests.

- **Neutral delta colour.** No green-up, no red-down, on any metric, in any diff. Colouring a
  rising indicator as good is an implied view, and an implied view served to a paying
  subscriber is the thing the whole design avoids.
- **Implementation facts, not outcome facts.** `/register` answers how an entity did this, never
  how it went for them. Enforced by `field_source_minimums.client_fact_class` and the RLS
  policy that reads it; an unclassified field key is invisible rather than visible.
- **Gold as a dot is freshness only.** The dot appears in `Freshness` and nowhere else. Gold
  also appears as a line in the shell: the current tab and nav link, the Brief's masthead rule
  and its section ticks. Never a gold dot outside `Freshness`, never gold text, never gold on a
  figure or a delta. A colour that also means "good" means neither.
- **Absence is a fact.** State what is missing rather than leaving a gap — a stated absence on
  a register entry is often more useful than the facts around it.
- **The quiet-day path is mandatory**, and is built before the populated state on every surface
  that has one.
- **Ticker is never a key.** Display only, and an entity may have none.
- **Deterministic before LLM.** Nothing here calls a model at request time. If a task seems to
  need one, the work belongs upstream in the ingest pipeline.
- **Australian English.** Bitcoin capitalised for the network, bitcoin lowercase for the unit.
  No exclamation marks.

Copy and naming rules are in
[`.claude/skills/bts-design/references/naming.md`](../../.claude/skills/bts-design/references/naming.md) —
including the prohibited word list, which is longer than it looks.

---

## Running it

```bash
pnpm turbo build --filter=@platform/client   # always through Turborepo, never --filter alone
pnpm --filter @platform/client dev
pnpm --filter @platform/client test
pnpm --filter @platform/client typecheck
```

Three environment variables, every one of them public — copy
[`.env.example`](./.env.example) to `.env.local`, which carries the reasoning for each:

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
NEXT_PUBLIC_SITE_URL            # the magic-link origin; defaults to the deployed one
```

There was a fourth, `NEXT_PUBLIC_PRIVACY_POLICY_URL`, and it is now
`company_profile.privacy_policy_url` — migration `20260916010000`, filled in from `/compliance`
in `apps/web`. It was the Service Statement's one variable with no home on that table, so it
had to be set identically on two separate Vercel projects with a redeploy of each, and setting
it on one while reading the other's `/compliance` page report it missing is exactly what
happened. Nothing in this app reads it now; delete it wherever it is still set.

An unfilled profile field is still not a cosmetic gap: `resolveDocument` counts an empty string
as missing and returns no body at all, so the gate reports the statement as unavailable and
nobody signs in. The difference is that `/compliance` can now fix every field it names.

The site URL is where **both** magic-link paths send a subscriber back to — sign-in and
invitation alike, through [`lib/siteUrl.ts`](./lib/siteUrl.ts). Supabase decides a link's
destination when it sends the mail, so an omitted `emailRedirectTo` falls back to the project's
Site URL rather than to the request: that is how ordinary sign-in once mailed subscribers a
localhost link. Unset here it defaults to the deployed origin, which means local dev mails a
production link unless you set it.

### Passing `emailRedirectTo` is only half of it

The other half is a Supabase setting, and it is not in this repository. GoTrue matches redirect
URLs **exactly** against the project's allow-list, and a callback that is not on the list is not
rejected — it is discarded, and the link falls back to the project's Site URL. The send
succeeds, `signInWithOtp` returns no error, and the subscriber gets a link addressed somewhere
else. A fresh project's Site URL is `http://localhost:3000`, so that is where the link goes.

So a working deployment needs both, under **Authentication → URL Configuration**:

| Setting       | Value                                             |
| ------------- | ------------------------------------------------- |
| Site URL      | `https://minute.btreasury.com.au`                 |
| Redirect URLs | `https://minute.btreasury.com.au/auth/**`         |

`/auth/**` rather than an exact path, because links land on `/auth/confirm?next=%2F` or
`/auth/confirm?invite=…` and an exact entry does not match a query string. The project is
shared with `hq.btreasury.com.au`, which signs in with a password and sends no auth email, so
it needs no entry and does not read the Site URL.

No trailing slash on either. A Site URL of `https://minute.btreasury.com.au/` builds
`…//auth/callback`, which is a different string and so is not on the list — presenting as the
same bug it was set to fix. `NEXT_PUBLIC_SITE_URL`, if you set it anywhere, must name an origin
whose `/auth/callback` is registered too; that is what makes local dev work, and
[`supabase/config.toml`](../../supabase/config.toml) already registers the loopback ones for
`supabase start`. Nothing in this repository pushes the hosted values — CI applies migrations,
not configuration — so this is a dashboard change and stays one.

### Why the link is a token hash, and the email carries a code

Sign-in used PKCE: the link carried a code that only the browser which asked for it could
exchange, because the verifier is a cookie there. On a phone, Gmail and Outlook often open
links in a browser of their own, and the exchange fails. Microsoft 365's Safe Links also
fetches every link before the reader sees it, which spends a one-time link outright.

So the emails link to `/auth/confirm` with a `token_hash`, which carries everything the
verification needs. The page renders a button and verifies nothing until it is pressed
(`app/actions/confirm.ts`), so a scanner's fetch costs nothing. The email also carries the
one-time code, which `/login` and `/invite/[token]` accept for "asked on the laptop, read on
the phone".

The templates are [`supabase/templates/magic_link.html`](../../supabase/templates/magic_link.html)
(an existing user) and [`confirmation.html`](../../supabase/templates/confirmation.html) (a new
one, which is every invitation). They build the link from `{{ .RedirectTo }}`, never
`{{ .SiteURL }}`, because RedirectTo carries the invitation token. Paste both into
**Authentication → Emails → Templates** after the code that serves `/auth/confirm` is deployed,
never before. `lib/authEmails.test.ts` checks them.

Both files are generated from the shared Minute email layout in
[`packages/shared/src/minuteEmail/`](../../packages/shared/src/minuteEmail/), which every email a
subscriber gets uses: the two above, the invitation, the weekly summary, the daily alert and the
Service Statement notice. Edit the layout or `auth.ts` there, then run
`UPDATE_EMAIL_TEMPLATES=1 pnpm --filter @platform/client test -- authEmails` to rewrite the files;
any other run fails while a file and its source disagree. The renderers only render. Nothing in
the repository sends the subscriber emails yet, stores an email preference or serves an
unsubscribe page; the weekly summary and daily alert take an unsubscribe URL that the send path
will have to provide.

**There is no service-role key here and there must not be.** It bypasses RLS, and every tenancy
guarantee this app makes is an RLS policy — one key in one server action would make the
hardening migration decorative. The invite flow needs a privileged insert and gets it from a
`SECURITY DEFINER` function instead, whose whole body is readable in a migration diff.

Deployment target is `minute.btreasury.com.au`, alongside `hq.btreasury.com.au`.
