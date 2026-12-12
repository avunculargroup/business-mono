# Feature Spec — Minute: the Editions archive

**Platform:** Minute (`apps/client`), `packages/data`, both adapters. No migration.
**Status:** Ready to build
**Last updated:** 2026-12-12
**Parent:** [Edition and navigation spec, Phase 2 item 3](./edition-navigation-spec.md#phase-2-each-needs-its-own-spec-listed-so-the-ia-has-room-for-them)

---

## Summary

Every Brief Minute has published, by date. `/editions` lists them newest first, and
`/editions/[date]` shows one as it was published: its masthead, Report and Findings. Editions is
a Reference section under **Markets**, so it appears in the hub and the sub-nav with no navigation
code change. The "last seven days" list at the end of each Brief now links to those editions.

---

## Decisions

| Decision | Choice | Why |
|---|---|---|
| What an archived edition shows | Masthead, Report, Findings, end block | That is what `market_reports` stores for the day. What changed and Indicators are live reads; rendering today's figures under a past date would misattribute them, and reconstructing the day's figures is a derivation nothing records. The edition says so in its margin. |
| URL key | `as_of`, `YYYY-MM-DD` | `market_reports.as_of` is a unique date, so it names exactly one edition, and it is readable. A malformed date is a 404 before any read. |
| Listing | `Paginated<Brief>`, 30 a page, `?page=n` | The house pagination shape (`QueryOptions`, `Paginated`). Briefs rather than a summary type, so the list row can show the first finding's own words, as the "last seven days" list does. |
| Quiet days | Listed, tagged "Quiet day" | A run of quiet days is information; filtering them out would make the record look busier than it was. |
| Future dates | Not served | Same rule as `latest()`: nothing after `ctx.asOf`. |
| Edition-to-edition stepping | Not in this change | It needs a neighbours read. The list is the navigation for now. |

---

## Contract (`packages/data`)

```ts
interface ClientBriefRepository {
  // existing: latest(), recent()
  /** The published brief whose date is `date` (YYYY-MM-DD), or null. Never one after ctx.asOf. */
  byDate(ctx: ReadContext, date: string): Promise<Brief | null>;
  /** Published briefs up to ctx.asOf, newest first. */
  archive(ctx: ReadContext, opts?: QueryOptions): Promise<Paginated<Brief>>;
}
```

### Conformance (`packages/data/src/testing/client.ts`)

- `byDate()` with the latest brief's date returns that brief (same id).
- `byDate()` for a date with no edition returns `null`, not an error.
- `archive()` is newest first, contains the latest brief, and every item is on or before `asOf`.
- `archive({ limit: 1 })` reports `total` across all pages and `hasMore` when there is more than
  one; `offset` moves through them without repeating an item.
- `brief.byDate` and `brief.archive` join the reads a stale disclosure rejects.

---

## Surfaces

- **`/editions`** — header "Editions", lede "Every Brief Minute has published, newest first. An
  edition shows what was published that day: its report and findings." Rows grouped by month
  (by the edition's own date, `as_of`), each: the date (mono) linking to the edition, then the first finding's
  headline and "and n more", or a "Quiet day" tag. Older/Newer page links at the foot. No
  editions: `EmptyDay` "No brief has published yet".
- **`/editions/[date]`** — the edition layout from `/`: masthead with the date and lede, Report
  and Findings sections with their margin notes, quiet-day `EmptyDay` when quiet. The end block
  reads "That's the Brief for Friday 11 December." then links "All editions" and "Today's Brief".
  A margin note on the Report section: "As published on this date. What changed and the
  indicators are not reconstructed for past editions." A date with no edition is a 404.
- **`/` (the Brief)** — each row in "The last seven days" links to its edition. The end block
  gains an "All editions" link.
- **Navigation** — `REFERENCE_SECTIONS` gains `{ href: '/editions', label: 'Editions', group:
  'markets', description: 'Every past Brief, by date.' }`. The hub shows "n editions" from
  `archive({ limit: 1 }).total`.

The edition components (masthead, section with margin note, `FindingRow`) move out of
`app/(app)/page.tsx` into `components/edition/` so both routes render the same thing.

---

## Build sequence

1. Contract and conformance.
2. Fixture adapter; Supabase adapter (`.eq('as_of', date)`, `.range()` with `count: 'exact'`),
   each with tests.
3. Move the edition components; `/` unchanged in output, its tests green.
4. `/editions` and `/editions/[date]` with tests; navigation and hub.
5. Check at 320px with realistic data.

## Must not change

- `latest()` and `recent()` behaviour. RLS (the existing `market_reports_client_read` policy
  already limits subscribers to published rows).
- The Brief's three states and its tests.
