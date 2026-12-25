# Feature Spec — Minute: indicator change since the previous observation

**Platform:** Minute (`apps/client`), `packages/data`, both adapters, one migration
**Status:** Ready to build
**Last updated:** 2026-12-12
**Parent:** [Edition and navigation spec, Phase 2 item 7](./edition-navigation-spec.md#phase-2-each-needs-its-own-spec-listed-so-the-ia-has-room-for-them)

---

## Summary

Each indicator gains one derived figure: how far its latest observation moved from the one
before it, in the series' own unit, with the date of that earlier observation. "+1,222 AUD since
10 Dec". It appears on the Brief's indicators table and on `/indicators`.

The figure is computed in Postgres by a view, formatted once in the adapter, and served as a
string. The browser does no arithmetic, the same as every other served figure.

The same read also returns the latest value of each series without its history, which closes
the Phase 1 follow-up about the Brief fetching every series' full history.

---

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Window | Since the previous observation | Series run daily, on decision days, monthly and quarterly. "Since the previous observation" means the same thing at every cadence. A fixed 7-day window shows nothing for a quarterly print for most of the quarter, or compares across a gap the data doesn't have. |
| Form | Absolute, in the series' own unit | A percentage change on a price is the shape of a performance figure, and a percentage of a percentage confuses. A `percent` series reports its change in percentage points (`pp`). |
| Sign | Always shown for a non-zero change (`+`, `-`); zero is `0` | A signed figure states direction as a fact. Colour and arrows would characterise it, so there are none. |
| Colour | `--color-text-primary`, never green, red, accent or gold | The neutral delta rule. Gold is freshness only. |
| One observation only | No change (`null`), rendered as an em dash with no explanation needed in the table | Absence is a fact; the page doesn't invent a comparison. |
| Where computed | Two views, `security_invoker` | Computed over stored (principle). Subscriber access stays the RLS already on the four indicator tables. |
| Contract | New method `indicators.latest(ctx)`; `series()` unchanged | The Brief and `/indicators` only ever use the last one or two points. A separate method keeps `series()` for history and makes the Brief's payload one row per series. |

### The standing objection, and why it no longer holds

`/indicators` was built to show the previous observation as a figure with its own date rather
than as a delta: "A delta invites an arrow, an arrow invites a colour, and a coloured arrow next
to a price is an editorial position." That chain is cut at the first link here. The change is a
signed figure in the neutral text colour, with no arrow, served with its date and its basis
(`derived`). The page docblock is rewritten to say so.

---

## Data

### Views (one migration)

`v_client_onchain_latest` — one row per active, displayed on-chain indicator with at least one
current observation:

| Column | Source |
|---|---|
| `key`, `name`, `short_label`, `unit`, `decimals`, `provider`, `poll_frequency` | `onchain_indicators` |
| `latest_at`, `latest_value` | newest current observation |
| `previous_at`, `previous_value` | the current observation immediately before it, or null |
| `change` | `latest_value - previous_value`, or null |

`v_client_indicator_latest` — the same for active `economic_indicators`, keyed by
`short_label` (the adapter derives the `macro:` key, so the slug rule lives in one place), with
`period_granularity` in place of `poll_frequency` and `period_date` for the dates.

Both: `WITH (security_invoker = true)`, `is_current` observations only, `LATERAL ... LIMIT 1`
reads served by the existing `(indicator_id, observed_at|period_date) WHERE is_current` indexes.
No new policy: a subscriber reads them through the `*_client_read` policies on the four
underlying tables.

### Contract (`packages/data`)

```ts
export interface IndicatorChange {
  /** Signed, pre-formatted: '+1,222', '-0.25', '0'. */
  value: string;
  /** The unit the change is in. 'pp' for a percent series. */
  unit?: string;
  /** The previous observation's date: what the change is measured from. */
  since: string;
  basis: 'derived';
}

export interface IndicatorReading {
  key: string;
  label: string;
  unit?: string;
  sourceName: string;
  sourceUrl?: string;
  expectedCadenceDays: number;
  lastObservedAt: string;
  value: string;
  change: IndicatorChange | null;
}

interface ClientIndicatorRepository {
  // existing: series(), available()
  latest(ctx: ReadContext): Promise<IndicatorReading[]>;
}
```

### Conformance (`packages/data/src/testing/client.ts`)

- `latest()` serves `value` and `change.value` as strings (and is non-empty, so the check
  isn't vacuous).
- `latest()` answers exactly the keys `available()` advertises.
- Every `change` has `basis: 'derived'` and a `since` earlier than `lastObservedAt`.
- `indicators.latest` joins the list of reads a stale disclosure rejects.

---

## Surfaces

- **The Brief:** the indicators table gains a **Change** column between Latest and As at:
  the signed value, its unit, and "since 10 Dec" under it in secondary text. Mono,
  right-aligned, `--color-text-primary`. An em dash when `change` is null. The table reads
  `latest()` instead of `available()` + `series()`. The phone column widths are rebalanced so
  the 320px rule from Phase 1 still holds; the figure itself never breaks.
- **`/indicators`:** each card's "Previous X on date" line becomes "+1,222 AUD since 10 Dec",
  or "No previous observation held". The page reads `latest()`.
- The Brief's margin rail copy stays: "Shown in one colour. A rise is a figure, not news."

---

## Build sequence

1. Migration with both views; `database.ts` gets the two view types by hand (regenerated after
   the migration applies, as with `v_onchain_sparkline`); `schema.sql` and
   `docs/schema-changes.md` updated.
2. Contract types and method, conformance cases.
3. Fixture adapter: `latest()` from authored fixture rows (change strings authored, not computed).
4. Supabase adapter: `latest()` over the two views, formatting with the indicator's `decimals`;
   `indicators.test.ts` covers the sign, the `pp` unit, null change, and the macro key.
5. Client UI and tests. *Done when* the Brief test asserts the Change column and no arrows or
   colour classes, and both pages pass at 320px with realistic data.
6. Verify on production after the migration applies.

## Must not change

- `series()` and `available()` behaviour.
- RLS on any table. No new policy.
- `Freshness`, `InformationNotice`, the Brief's three states.
