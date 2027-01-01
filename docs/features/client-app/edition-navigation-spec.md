# Feature Spec — Minute: the Brief as an edition, and three-place navigation

**Platform:** Minute (`apps/client`)
**Status:** Ready to build (Phase 1). Phase 2 items are scoped here and need their own specs.
**Last updated:** 2026-12-12
**Design reference:** Chris's design canvas "Minute — three UX directions", row A (The Edition).
The canvas is private to Chris; this document is self-contained and does not require it.
Where the canvas and this spec differ, this spec wins (see [Departures from the mockups](#departures-from-the-mockups)).

---

## Summary

Minute's navigation today is one flat row of eight links (`components/Nav.tsx`). Below 900px it
wraps to a second row that scrolls sideways, and it gives `/prepare`, the subscription's main
value, the same weight as `/directory`.

This change reorganises Minute into **three places**:

| Place | What it is | Routes |
|---|---|---|
| **The Brief** | Today's edition: finite, read top to bottom, with a clear end | `/` |
| **Reference** | Everything Minute keeps, reached from the edition or browsed | `/reference` (new hub), `/indicators`, `/signals`, `/register`, `/directory`, `/library` |
| **Prepare** | Packs | `/prepare` |

Plus **Account** (`/account`).

On desktop the three places are a top bar; inside Reference a second strip lists the sections.
On a phone they are a four-tab bottom bar (The Brief, Reference, Prepare, Account).

The Brief is restyled as an edition: a dated masthead, named sections, a margin rail that states
how each section was produced, and an end-of-edition block.

**No route moves, and no repository, view, policy or migration changes in Phase 1.**

---

## Evidence for each structural decision

| Decision | Evidence |
|---|---|
| Three places, not eight | The Brief is the habit surface (`app/(app)/page.tsx` docblock) and `/prepare` is the value driver (bundle README). Reference material is visited when needed. Finite-format products (Economist Espresso, FT Edit) succeed on curation and finishability. |
| Four-tab bottom bar on phones | Bottom tab bars work best with 3–5 destinations and must not scroll; the current nav scrolls (`.links { overflow-x: auto }`) and wraps below 900px. |
| Breakpoint stays at 900px | Existing `Nav.module.css` breakpoint. One breakpoint for the shell, not a second one. |
| Routes stay flat (`/register`, not `/reference/register`) | Existing links, `CiteInAPack` round trips, page tests and middleware all use the flat paths. Grouping is a navigation concern, not a URL concern. Moving URLs costs redirects for no subscriber benefit. |
| "The Brief" keeps its name | `.claude/skills/bts-design/references/naming.md`: *The Brief* is the route `/` and nav term. |
| No change column on indicators | `IndicatorPoint.value` is a string so the browser never does arithmetic on a served figure (`packages/data/src/repositories/client.ts`). A 7-day change is a derivation and belongs in a view (principle: computed over stored). Phase 2. |
| No "what was checked" panel on a quiet day | Nothing records which series and registers the findings engine evaluated for a given report. Showing counts from other sources would assert something the data does not. Phase 2, upstream. |
| No headlines section yet | `Brief` has no headlines field and no client read model exposes them. Adding one is a data-layer change with a compliance gate. Phase 2. |
| No search button yet | No search exists. A control that does nothing is a stated feature that is absent. Phase 2. |
| Gold only on `Freshness` | `components/Freshness.tsx` docblock and the neutral delta rule. Active nav states use `--color-surface-subtle` and `--color-text-primary`, never accent or gold. |
| Notice stays in the layout | `app/(app)/layout.tsx` docblock, rule 3: the notice lives in the shell and nowhere else. |

---

## Information architecture

One source of truth: **`apps/client/lib/navigation.ts`** (new). The desktop nav, the tab bar,
the Reference sub-nav and the `/reference` hub all read from it, so a section added later
appears everywhere or nowhere.

```ts
// lib/navigation.ts — shape, not final code
export type PrimaryKey = 'brief' | 'reference' | 'prepare' | 'account';

export const PRIMARY: ReadonlyArray<{ key: PrimaryKey; href: string; label: string }> = [
  { key: 'brief',     href: '/',          label: 'The Brief' },
  { key: 'reference', href: '/reference', label: 'Reference' },
  { key: 'prepare',   href: '/prepare',   label: 'Prepare' },
  { key: 'account',   href: '/account',   label: 'Account' },
];

export type ReferenceGroup = 'markets' | 'precedent' | 'ecosystem';

export const REFERENCE_GROUPS: ReadonlyArray<{ key: ReferenceGroup; title: string; caption: string }> = [
  { key: 'markets',   title: 'Markets',   caption: 'What the numbers did, and when' },
  { key: 'precedent', title: 'Precedent', caption: 'How others handled accounting, custody and disclosure' },
  { key: 'ecosystem', title: 'Ecosystem', caption: 'Who provides what' },
];

export const REFERENCE_SECTIONS: ReadonlyArray<{
  href: string; label: string; group: ReferenceGroup; description: string;
}> = [
  { href: '/indicators', label: 'Indicators', group: 'markets',   description: 'Each series with its source and update cadence.' },
  { href: '/signals',    label: 'Signals',    group: 'markets',   description: 'Changes on the registers and provider pages Minute watches.' },
  { href: '/register',   label: 'Register',   group: 'precedent', description: 'Entities holding bitcoin: what each disclosed, and where.' },
  { href: '/library',    label: 'Library',    group: 'precedent', description: 'Dated, reviewed reference material for your role.' },
  { href: '/directory',  label: 'Directory',  group: 'ecosystem', description: 'Providers, their registrations and published fees.' },
];

/** Which primary place a pathname belongs to. */
export function primaryFor(pathname: string): PrimaryKey;
/** True for /reference and every REFERENCE_SECTIONS href, including sub-paths. */
export function isReferencePath(pathname: string): boolean;
/** The REFERENCE_SECTIONS entry a pathname is in, or null (the hub returns null). */
export function referenceSectionFor(pathname: string): (typeof REFERENCE_SECTIONS)[number] | null;
```

Matching rules (all covered by `lib/navigation.test.ts`):

- `/` → `brief`. Only exactly `/`.
- `/reference` and any path starting with a section href followed by `/` or end of string →
  `reference`. `/register/locate-technologies` → `reference`. `/registers` (hypothetical) must
  **not** match `/register`: match on segment boundaries, not `startsWith`. The current
  `isCurrent` uses bare `startsWith` and would get this wrong.
- `/prepare`, `/prepare/[slug]` → `prepare`.
- `/account` and sub-paths → `account`.
- Anything else (e.g. `/directory/how-we-make-money`) follows its first segment's section.
  `/directory/how-we-make-money` → `reference`.
- Unknown paths → `null` and no item is marked current.

---

## Navigation behaviour

### Desktop (≥ 901px)

**Top bar** (`components/Nav.tsx`, rewritten), white surface, bottom border, content constrained to
`--content-max-width`:

1. Lockup (existing `Lockup variant="horizontal"`), linking to `/`. Keep its `aria-label`.
2. Primary links: The Brief, Reference, Prepare. Current item: `aria-current="page"`,
   `--color-surface-subtle` background, `--color-text-primary`, weight 600. Others: secondary
   text, weight 500. Hover as today.
3. Account, pushed right.

**Reference sub-nav** (`components/ReferenceNav.tsx`, new, client component). It renders only
when `isReferencePath(pathname)`. It is a second row inside the same `<header>`, separated by a
hairline (`--color-surface-subtle`):

- First item "All reference" → `/reference`.
- Then `REFERENCE_SECTIONS` in array order.
- Current item: `--color-text-primary`, weight 600, 2px bottom border in `--color-text-primary`.
  `aria-current="page"` on the hub only when the path is exactly `/reference`, and on a section
  for that section and all its sub-paths.
- `<nav aria-label="Reference sections">`. It wraps on narrow desktop widths and never scrolls.

### Phone (≤ 900px)

**Top bar:** the lockup alone (compact: "Minute" in Playfair Display 600, 22px), 56px tall.
The desktop primary links and Account are hidden at this width.

**Tab bar** (`components/TabBar.tsx`, new, client component), fixed to the bottom:

- Four equal columns from `PRIMARY`: The Brief, Reference, Prepare, Account. Each has an icon
  above a label, and the label is always visible. Icons are inline stroke SVG, `aria-hidden`,
  1.5px stroke (1.75px on the current tab).
- Height 64px plus `env(safe-area-inset-bottom)`. White surface, top border.
- Current tab: `--color-text-primary`, weight 600, `aria-current="page"`. Others:
  `--color-text-secondary`, weight 500. No accent, no gold, no badge counts.
- `<nav aria-label="Main">`. The desktop top-bar links share that label but are
  `display: none` at this width, so only one main nav is exposed at a time.
- The shell adds bottom padding equal to the tab bar height plus safe area, so the
  `InformationNotice` and the last content are never hidden behind it.

**Inside a Reference section on a phone:** there is no sub-nav strip. A back link
"‹ Reference" → `/reference` sits above the page header, rendered by `ReferenceNav` at this
width when `referenceSectionFor(pathname)` is not null. The Reference tab stays current.

**`/prepare/[slug]` (the pack editor):** no change in Phase 1. The tab bar shows there.
Focus mode for the editor is out of scope.

### Shell

`app/(app)/layout.tsx` becomes:

```
<div shell>
  <header> <Nav/> <ReferenceNav/> </header>
  <main content>{children}</main>
  <InformationNotice/>
  <TabBar/>
</div>
```

Keep the layout's docblock and its reasoning. `InformationNotice` stays here and only here.
Add a skip link ("Skip to content" → `#content`) as the first focusable element, and give
`<main>` that id.

---

## Surfaces

### The Brief (`/`) as an edition

Data stays as it is. The page adds two reads that already exist on the repository bundle:

| Section | Source | Shown when |
|---|---|---|
| Masthead | `brief.publishedAt` | A brief exists |
| Report | `brief.narration` via `Markdown` | Populated brief |
| Findings | `brief.findings`, rendered by the existing `FindingRow` | Populated brief with ≥ 1 finding |
| What changed | `repositories.signals.list(ctx, { since: previous.publishedAt, limit: 20 })` | A brief exists **and** a previous brief exists |
| Indicators | `repositories.indicators.available(ctx)` then `.series(ctx, keys)`; last point of each | Always, when ≥ 1 series |
| Earlier briefs | existing `RecentDays` (`brief.recent(ctx, 7)`) | As today |

`previous` is the brief in `recent` with the greatest `publishedAt` strictly less than
`brief.publishedAt`. Pick it by that rule, not by array position, so the result does not depend
on the adapter's sort order.

Fetch `latest`, `recent`, `indicators.available` in one `Promise.all`. Then fetch
`signals.list` (needs `previous`) and `indicators.series` (needs keys) in a second
`Promise.all`.

> **Check before building:** `indicators.series` with every key returns full histories. The
> Indicators page already makes this call, so it works, but measure the payload in production.
> If it is heavy, the fix is a `latest` method on the repository in a later session (contract
> plus conformance). Do not trim points in the page and do not compute anything from them.

#### States

The three states in the current docblock remain three, and the existing tests for them must keep
passing:

- **No brief:** masthead without a date, then the existing `EmptyDay` "No brief has published yet"
  copy. No What changed. Indicators shown.
- **Quiet day:** masthead with date, then `EmptyDay` with "Nothing cleared the materiality floor"
  and the narration, as today. Then What changed (if a previous brief exists), Indicators and the
  end block.
- **Populated:** masthead, Report, Findings, What changed, Indicators, end block.

#### Layout

- **Masthead:** an eyebrow with the date, formatted `en-AU` in `Australia/Melbourne`
  (e.g. "Friday 11 December 2026"), uppercase caption style; then the H1 "The Brief" in Playfair
  Display; then a lede. The lede is the counts in words: "3 findings and 2 register changes",
  with singulars handled and nothing for a zero (e.g. "1 finding"). A quiet day reads "A quiet
  day." The masthead ends with a 1px rule in `--color-text-primary`.
- **Sections:** each is a `<section>` with an `id` (`report`, `findings`, `changes`,
  `indicators`) and a two-column row on desktop: content column (max 760px) plus a margin
  rail (260–300px, `--text-sm`, `--color-text-secondary`). They are separated by hairlines.
  Section heads are Playfair Display italic, sentence case, with the turning gold block
  (`GoldBlock`) beside them and no number ("Report"). They replaced the numbered mono captions
  ("01 · REPORT") in January 2027; see `build-progress.md`.
- **Findings:** keep `FindingRow` and everything in it (type label, as-at, evidence `dl`,
  provenance rail). Restyle it from a bordered card to an unboxed article separated by spacing.
  The evidence inset panel stays.
- **What changed:** one row per signal: entity name (weight 600), change type (secondary), and
  `previousState → currentState` in mono, with `previousState` omitted when null. Link the row to
  `/signals` (anchor by signal id if the page has one; otherwise the page). An absence signal
  uses the same row with its own label. Zero rows renders a one-line stated absence: "No changes
  on the watched registers since the previous Brief."
- **Indicators:** a plain `<table>` with columns Series (`th scope="row"`), Latest (mono, right),
  As at (`Freshness` with `asAt = lastObservedAt` and `expectedCadenceDays`). Unit after the value
  when present. No change column and no arrows. A link "All indicators" → `/indicators`.
- **End block:** a centred block above a 1px `--color-text-primary` rule: "That's the Brief for
  Friday 11 December." in Playfair, then the existing `RecentDays` disclosure, then one secondary
  link "Open Prepare" → `/prepare`. Do not state the time of the next edition. Nothing in the
  data says when it will publish.
- **Phone:** the margin rail stacks under each section's content as a caption. A row of anchor
  chips (Report, Findings n, Changes n, Indicators) sits under the masthead and sticks below the
  top bar while scrolling. It may scroll sideways. Plain anchors, no scroll-spy, and no reading
  progress bar in Phase 1. The edition stays a server component with no client JS.

#### Margin rail copy (exact)

| Section | Copy |
|---|---|
| Report | Narrated from the findings below. The narrator never sees raw series. |
| Findings | A finding appears only after it clears a materiality floor. On days when none does, the Brief says so. |
| What changed | Changes on the registers and provider pages Minute watches. Each row links to its source. |
| Indicators | Shown in one colour. A rise is a figure, not news. |

Run all copy past `naming.md` "Words to avoid". Australian English, no exclamation marks.

### `/reference` (new hub)

`app/(app)/reference/page.tsx`, a server component.

- `page.header` with H1 "Reference" and lede: "Everything Minute keeps. The Brief is the front
  page; each item in it links to its page here."
- Three groups from `REFERENCE_GROUPS`, in a responsive grid (`repeat(auto-fit, minmax(300px, 1fr))`).
  Each has its title in Playfair, its caption, then one link row per section in the group: label
  (weight 600), description (secondary), and an optional meta string on the right in mono.
- Meta, where an existing read gives it cheaply. Each is fetched in one `Promise.all`, and a
  failed or empty read shows no meta rather than "0":
  - Indicators: `indicators.available(ctx).length` + " series"
  - Signals: `signals.list(ctx, { since: <7 days ago> }).length` + " this week"
  - Register: `register.list(ctx).length` + " records"
  - Library, Directory: none.
- Phone: the same groups as stacked white panels of 50px link rows with a chevron. Each panel has
  its group title above it.

### `/library` (restyle)

Data and the `client_type` sectioning are unchanged. Keep the docblock.

- Desktop: a two-column layout. On the left is a section index (220–250px) listing the populated
  sections with entry counts. Each links to `#<section.key>`, and the first is shown as current.
  On the right are the sections as today, each `<section id={section.key}>`. Entry `<details>`
  and the meta row stay as they are.
- Phone: the index becomes a horizontal row of anchor chips above the first section.
- Papers: **not in Phase 1.** When `/library/papers` ships under its own spec
  (`library-papers-spec.md`), add it to the index under a "Research" label as a link to that
  route. Papers is part of Library, not a separate Reference section.

### Unchanged in Phase 1

`/indicators`, `/signals`, `/register`, `/register/[slug]`, `/directory`, `/prepare`,
`/prepare/[slug]` and `/account` keep their content. They gain the new shell and, for Reference
sections, the sub-nav or back link.

---

## Accessibility

- Every target ≥ 44px in at least one dimension on phones, including tabs, chips and the back
  link.
- `aria-current="page"` on exactly one item per nav.
- Visible focus via `--color-focus-ring` on all links in both navs and the tab bar.
- Icons in the tab bar are `aria-hidden`; the label is the accessible name.
- Colour contrast: `--color-text-tertiary` is not used for any text in the new components.
  Captions use `--color-text-secondary`.
- Respect `prefers-reduced-motion`. The new components add no motion, but sticky chips must not
  animate.

---

## Departures from the mockups

| Mockup | Spec | Why |
|---|---|---|
| Tab and nav label "Today" | "The Brief" | `naming.md` vernacular |
| H1 "Today's minute" | "The Brief" | Same; avoids overloading the product name |
| Headlines section first | Phase 2 | No client read model for headlines |
| 7-day change column | Removed | Browser arithmetic on served figures; needs a view column |
| "⌘K Search Minute" button | Removed | No search exists |
| "Next edition Monday 7:00 am" | Removed | No publication schedule in the data |
| "Start a pack from today's findings" | "Open Prepare" link | Citing a finding into a pack is not built (only register facts are) |
| Quiet day "What was checked" counts | Removed | The engine doesn't record what it evaluated |
| Reading progress bar, scroll-spy chips | Removed | Zero client JS on the edition in Phase 1 |
| Editions, Papers, Media in the hub | Phase 2 | Routes don't exist yet |
| Library index includes Papers | Added when `/library/papers` ships | Papers spec owns that route |

---

## Phase 2 (each needs its own spec; listed so the IA has room for them)

1. **Headlines in the Brief**, above the Report (Chris's stated placement). A client read model
   over the internal daily headlines, promoted through the Lex gate. It would be either
   `Brief.headlines` or `ClientBriefRepository.headlines(ctx, briefId)`, added to the contract and
   the conformance suite, with an RLS policy on `is_team_member()` for internal tables and a
   subscriber view for promoted rows.
2. **Media** (`/media`, Reference › Ecosystem): headlines and podcast episodes with BTS briefs and
   collections. The data layer, promotion gate and RLS come first.
3. **Editions** (Reference › Markets): every past Brief by date. Needs `brief.byDate(ctx, date)`
   and `/editions/[date]`.
4. **Cite a finding into a pack**: extend the `CiteInAPack` mechanism to findings and signals.
5. **Search** across Reference.
6. **Quiet day "what was checked"**: the findings engine records the series and registers it
   evaluated per report (provenance: store the inputs). Minute renders it.
7. **Indicator change**: a derived change column in the client indicators view. Minute renders
   it in the neutral colour.

`REFERENCE_SECTIONS` and `REFERENCE_GROUPS` take these as new rows. No navigation code changes.

---

## Build sequence (Phase 1)

Data layer: none. Workflow: none. UI only, in this order:

1. **`lib/navigation.ts` and `lib/navigation.test.ts`.** The config and the three functions, with
   matching rules tested, including the segment-boundary case and
   `/directory/how-we-make-money`.
   *Done when:* the test passes and nothing imports the file yet.
2. **Shell:** rewrite `Nav.tsx`, add `ReferenceNav.tsx` and `TabBar.tsx` (each with a
   `.test.tsx`), update `layout.tsx` and `shell.module.css`.
   *Done when:* component tests assert `aria-current` for `/`, `/register/x`, `/prepare/y` and
   `/account`; the sub-nav renders only on Reference paths; and every existing page test passes.
3. **`/reference` hub** and `reference/page.test.tsx`.
   *Done when:* it renders all three groups and five sections from fixtures; a failing meta read
   hides that meta and doesn't break the page; and there is no Media, Editions or Papers.
4. **The Brief as an edition**, keeping `page.test.tsx`'s three-state tests green and adding:
   - masthead date formatting in Melbourne time;
   - section ids present;
   - What changed uses `since` = the previous brief's `publishedAt`, chosen by date not position;
   - stated absence for zero signals;
   - no What changed without a previous brief;
   - indicators table has no change column;
   - quiet day still renders `EmptyDay` with the narration.

   *Done when:* all pass.
5. **`/library` restyle.** *Done when:* the index lists populated sections only, anchors match
   section ids, and the existing behaviour is untouched.
6. **Verify on production** after deploy (Chris's standing preference). Check the Brief on a
   populated day and on a quiet day, on a phone and on desktop, and check the indicators payload
   size.

`pnpm --filter @platform/client test` and the typecheck must be green before each step is
reported done.

---

## Must not change

- Any repository interface in `packages/data`, any adapter, any migration, view or RLS policy.
- `lib/boundary.test.ts`, `lib/prepare/*`, `lib/serviceStatement.test.ts` and what they guard.
- `InformationNotice`'s text and its single placement in the layout.
- `Freshness` and `EmptyDay` behaviour (restyling their surroundings is fine).
- `FindingRow`'s content: evidence and provenance rail stay.
- Route paths. No redirects are needed because nothing moves.
- `apps/demo` (it has its own `Nav`). `apps/web`.
- Design tokens. Use existing `--space-*`, `--text-*`, `--color-*`, `--radius-*`. If a value is
  missing, stop and ask; don't add a token here (the tokens are guarded by `globals.test.ts`).
