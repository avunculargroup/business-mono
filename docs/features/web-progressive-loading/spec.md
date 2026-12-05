# Spec — Progressive loading in `apps/web`

**Feature:** Render the shell and page header immediately, then stream each block as its data
arrives, instead of holding the whole page until the slowest fetch returns.
**Status:** Draft — not started
**Last updated:** 2026-12-05

Every structural decision below traces to evidence: a file in the repo, a query against
`bts-internal` (run 2026-12-05), or an existing pattern in `apps/web`. Where something could
not be verified from here it is marked **Verify**.

---

## 1. The problem

The founders wait on blank screens. The dashboard is the worst case, and the causes are
mostly shared with every other route:

| # | Cause | Evidence | Who it hurts |
|---|---|---|---|
| 1 | The dashboard has no streaming boundary at all | `app/(app)/page.tsx` awaits a 7-query `Promise.all`; no `loading.tsx` above it, no `<Suspense>` in it | Dashboard |
| 2 | Five external API calls block the dashboard render | `FearGreedIndicator`, `BitcoinPriceAUD`, `BitcoinPriceUSD`, `BlockHeight`, `OpenRouterCredits` are async server components rendered bare in the page, each with a 5 s abort | Dashboard |
| 3 | The on-chain series read hits PostgREST's row cap, so the on-chain sparklines are blank | See [§3](#3-the-landmine-on-chain-sparklines-are-empty) | Dashboard (correctness, not speed) |
| 4 | The layout blocks the shell, and the skeleton sits inside the layout | `app/(app)/layout.tsx` awaits `team_members` and `agentActivity.countPending` before `AppShell` renders. `loading.tsx` is a child of the layout, so no skeleton can paint until both resolve | Every route |
| 5 | Up to four Supabase Auth round trips per request | `middleware.ts` → `getUser()`; `layout.tsx` → direct `getUser()`; `getPrincipal()` → `getUser()` (via `getRepositories`); `page.tsx` (dashboard) → direct `getUser()` | Every route |
| 6 | 35 routes have no loading boundary | Script in [§8](#8-verification-queries) — news (incl. all podcast routes), research, campaigns, decks, docs, discovery, market reports, compliance, clients, and the dashboard itself | Those routes: clicks appear dead until the full RSC payload lands, because Next.js does not prefetch a dynamic route with no loading boundary |
| 7 | Probable region mismatch | Supabase `bts-internal` is in `ap-northeast-1` (Tokyo). No `vercel.json` and no `preferredRegion` in `apps/web`, so functions run in Vercel's default region unless the project setting overrides it. **Verify** in Vercel → Project → Settings → Functions | Every server round trip |

Items 4, 5 and 7 multiply: each serial hop in a render costs a full trans-Pacific round trip
if the function is not co-located with the database.

## 2. What already works (the pattern to copy)

`app/(app)/signals/page.tsx` is the house pattern: a synchronous page that renders
`<PageHeader>` and wraps an async server component (`SignalsContent`) in
`<Suspense fallback={<SkeletonLoader … />}>`. Projects, tasks, advisors and products do the
same. This spec applies that pattern; it introduces no new mechanism.

`PageSkeleton` and `SkeletonLoader` already exist in `@platform/ui`.

## 3. The landmine: on-chain sparklines are empty

`createIndicatorsRepository().getDashboard()` in
`packages/data-supabase/src/repositories/indicators.ts` runs
`client.from('v_onchain_series').select('*')` with no filter or limit.

- `v_onchain_series` has **11,196** rows across 12 keys.
- `supabase/config.toml` sets `max_rows = 1000`, so PostgREST returns the first 1,000.
- The view orders by `indicator_id, observed_at`. The first 1,000 rows are **all `supply`**
  (verified: `select key, count(*) from (select key from v_onchain_series limit 1000) …`).
- `supply` is not on the dashboard. Every on-chain card that should draw a sparkline
  (`btc_price_usd`, `hash_rate`, `active_addresses`, `fear_greed`, `block_height`,
  `btc_price_aud`, `next_difficulty_adjustment`) gets an empty array and draws nothing.

`v_indicator_series` (macro) is 843 rows today — under the cap, but it will cross it. Per
indicator: 20 to 194 points.

**Verify** that the hosted project's API max rows matches `config.toml` (Dashboard → Settings
→ API). If it was raised there, the bug is absent but the dashboard is pulling 11k rows per
load, which is the speed problem instead.

**Fix (principle 7, computed over stored):** two new views that return **one row per key**,
with the series aggregated into arrays. Row count is then the number of indicators, and the
cap can never bite again. The repository flattens the arrays back into the existing
`OnchainSeriesPoint[]` / `IndicatorSeriesPoint[]` shapes, so the `@platform/data` contract,
the fixture adapter and every component stay untouched.

```sql
-- supabase/migrations/<timestamp later than main>_dashboard_sparkline_views.sql

-- One row per on-chain indicator: its last 365 current observations, oldest → newest.
-- Aggregated so the response is one row per key and stays far under PostgREST's
-- 1,000-row cap however long the history grows. Served by
-- uq_onchain_obs_current (indicator_id, observed_at) WHERE is_current.
create or replace view public.v_onchain_sparkline
with (security_invoker = true) as
select
  i.id        as indicator_id,
  i.key,
  i.short_label,
  array_agg(o.observed_at order by o.observed_at) as observed_at,
  array_agg(o.value       order by o.observed_at) as value
from public.onchain_indicators i
join lateral (
  select observed_at, value
  from public.onchain_observations
  where indicator_id = i.id and is_current
  order by observed_at desc
  limit 365
) o on true
group by i.id, i.key, i.short_label;

-- One row per macro indicator: full current history (20–194 points today), oldest → newest.
-- No window: these are monthly/weekly series and the sparklines already show full history.
create or replace view public.v_indicator_sparkline
with (security_invoker = true) as
select
  o.indicator_id,
  i.short_label,
  array_agg(o.period_date order by o.period_date) as period_date,
  array_agg(o.value       order by o.period_date) as value,
  array_agg(o.released_at order by o.period_date) as released_at
from public.indicator_observations o
join public.economic_indicators i on i.id = o.indicator_id
where o.is_current
group by o.indicator_id, i.short_label;
```

Both views carry `security_invoker = true` (CLAUDE.md, "Creating or redefining a database
view"; `packages/db/src/migrations.test.ts` enforces it). Leave `v_onchain_series` and
`v_indicator_series` alone: the findings engine (`apps/agents/src/lib/findings/`) and the
BTC price fallback (`apps/web/lib/dashboard/btcPrice.ts`) read them with key filters and are
unaffected by the cap.

**Open decision (default chosen):** the on-chain window is 365 points. It is currently zero,
so any value is a visible change. `RangeMarker` labels its scale "observed range"; with a
365-point window that is a 12-month range. It only renders for keys with a series, and MVRV
(its intended user) is derived and has none, so the label is moot today. Revisit if a
derived metric gains a stored series.

## 4. Changes

### 4.1 Dashboard: stream every block (items 1, 2)

`app/(app)/page.tsx` becomes a synchronous component that renders `<PageHeader>` and the
layout grid immediately. Each data-dependent block moves into its own async server
component under `components/dashboard/` and gets its own `<Suspense>`:

| Block | New async component | Fallback |
|---|---|---|
| Each of the five banner cards | Already async — wrap each in its own `<Suspense>` | Card-sized `SkeletonLoader` |
| Trend/valuation + macro + on-chain panels | `DashboardIndicators` — calls `repositories.indicators.getDashboard()` and renders the three panels | `SkeletonLoader` sized to one panel |
| Open tasks | `OpenTasksCard` | `SkeletonLoader lines={8}` inside the card |
| Routine tiles | `DashboardRoutines` | One tile-height `SkeletonLoader` |
| Quick-add | `QuickAddCard` — loads companies, team members, projects, contacts | Button row skeleton |

Rules:
- Each banner card gets its own boundary, never a shared one. A CoinGecko 429 or a slow
  mempool.space must cost one card, not the row.
- No change to the cards' fetch logic, timeouts or `revalidate` values.
- The page no longer calls `auth.getUser()`; `OpenTasksCard` gets the user id from
  `getPrincipal()` (see 4.3).
- Every new component follows the bts-design skill; check at 375 px and 320 px. Skeletons
  must hold the final block's height so the page does not jump when content lands.

### 4.2 Layout: paint the shell first (item 4)

- `app/(app)/layout.tsx` keeps awaiting the auth check and the `team_members` row (both gate
  rendering and feed `UserProvider`).
- It stops awaiting `countPending`. It starts the promise and passes it down:
  `AppShell pendingCount={pendingCountPromise}` → `Sidebar`.
- `Sidebar` (already `'use client'`) renders each badge inside `<Suspense fallback={null}>`
  in a small `PendingBadge` component that calls React 19's `use(promise)`. The nav paints
  without the badge; the badge appears when the count lands.
- Add `app/(app)/loading.tsx` returning `<PageSkeleton />`. Combined with the above, the shell
  plus a skeleton paints after one auth round trip and one `team_members` read.

### 4.3 One auth round trip per render (item 5)

- `layout.tsx` and `page.tsx` stop calling `supabase.auth.getUser()` directly and use the
  existing `cache()`-wrapped `getPrincipal()` in `lib/repositories.ts`. `getPrincipal` is
  then the only server-render call site. The three API routes that call `getUser()` stay as
  they are.
- **Optional, gated on Verify:** if `bts-internal` uses asymmetric JWT signing keys
  (Dashboard → Settings → JWT Keys), change `getPrincipal` to `supabase.auth.getClaims()`.
  supabase-js 2.99.3 is installed, which has it. With asymmetric keys it verifies the token
  locally, with no network call; with the legacy shared secret it falls back to the server, so
  there's no gain from switching. Do not switch signing keys as part of this work.
- `middleware.ts` does not change. It is what refreshes the session cookie.

### 4.4 Loading boundaries everywhere (item 6)

The `app/(app)/loading.tsx` from 4.2 also covers the 35 routes with no boundary, because a
route falls back to the nearest parent `loading.tsx`. Routes that already have their own keep
it. Tailored per-section skeletons are out of scope.

### 4.5 Region (item 7)

**Verify first; no code if it's already right.** If the Vercel project's function region is
not Tokyo, set it to `hnd1` in the project settings. That puts every Supabase call next to the
database and moves the one browser-to-server hop from Melbourne to Tokyo. Do the same for the
Minute project, which reads the same database. Prefer the dashboard setting over a
`vercel.json`, so region stays a deployment concern.

## 5. Must not change

- The `@platform/data` interfaces, `DashboardIndicators`, the fixture adapter and the
  contract suite. The fix is inside `@platform/data-supabase` only.
- `v_onchain_series`, `v_indicator_series` and their other consumers.
- `middleware.ts`.
- Any card's fetch logic, timeout or cache lifetime.
- Neutral delta colour (principle 5). Skeletons use existing tokens only.

## 6. Tests

| Change | Test |
|---|---|
| New views | `packages/db/src/migrations.test.ts` already fails on a view without `security_invoker`; confirm it picks up the new migration |
| Repository reads the sparkline views and flattens them | `packages/data-supabase/src/repositories/indicators.test.ts`: reads `v_onchain_sparkline` / `v_indicator_sparkline`; flattens arrays to points in oldest → newest order; a key with an empty array yields no points; an error from either view still throws |
| Dashboard page renders without waiting | New `app/(app)/page.test.tsx`: the header renders while every data component is suspended (mock each to a never-resolving promise) |
| Each dashboard block | One test per new async component, using the repository fakes in `test/mocks/repositories.ts`, asserting its read and its rendered output (pattern: `app/(app)/crm/companies/page.test.tsx`) |
| Pending badge | `Sidebar.test.tsx`: badge absent while the promise is pending, shows the count once it resolves, absent at 0 |
| One auth call | `lib/repositories.test.ts` (new if absent): two `getPrincipal()` calls in one render make one `getUser` (or `getClaims`) call |

Then `pnpm test` and `pnpm --filter @platform/web typecheck` at the root, and the `steward`
skill before opening the PR.

## 7. Acceptance (in production)

- Dashboard: header and banner skeletons paint before any card resolves. A failing CoinGecko
  call delays only its own card.
- On-chain cards show sparklines again (BTC/USD, hash rate, active addresses, fear & greed,
  block height, BTC/AUD, next difficulty adjustment).
- Navigating between sections shows a skeleton immediately on every route, including news,
  research, campaigns and decks.
- The sidebar renders before the pending-approvals badge.
- Vercel function logs show one Supabase Auth call per page render in place of three.

## 8. Verification queries

```sql
-- Row counts behind the dashboard reads
select (select count(*) from v_onchain_series)  as onchain_series,   -- 11,196 on 2026-12-05
       (select count(*) from v_indicator_series) as indicator_series; -- 843

-- What the capped read actually returns
select key, count(*) from (select key from v_onchain_series limit 1000) s group by key;
-- → supply | 1000

-- After the migration: one row per key
select key, cardinality(value) from v_onchain_sparkline order by key;
```

```bash
# Pages under app/(app) with no loading.tsx in their own segment or any parent
cd apps/web && for p in $(find "app/(app)" -name page.tsx); do d=$(dirname "$p"); f=""; \
  while [ "$d" != "app" ]; do [ -f "$d/loading.tsx" ] && f=1 && break; d=$(dirname "$d"); done; \
  [ -z "$f" ] && echo "$p"; done
```

## 9. Out of scope, noted

- `agent_activity` holds 1,341 rows with `status = 'pending'` out of 12,416. The count query
  is indexed and cheap; the backlog itself is a separate question.
- Quick-add loads four picklists on every dashboard visit only to feed slide-over forms.
  Moving it behind its own boundary (4.1) takes it off the critical path; loading on open is
  a later refinement.
