# Feature Spec — Minute: the client edition config

**Last updated:** 2026-12-13
**Source:** the Claude Doc "Minute edition config: feature spec". Where this file and the doc differ, this file is what was built against.

---

## Summary

The edition config gives each Minute edition one file that says what its subscribers see: navigation, page copy, reachable routes and Signals ordering. Today those choices are scattered across pages as `client_type` checks, and three pages fall back to the corporate edition when no session is found.

This change:

- adds `apps/client/lib/client-editions/`, with one config per edition (`corporate`, `smsf`) and a shared base;
- resolves the edition once per request and **fails closed** when there is none;
- filters the desktop nav, tab bar, Reference sub-nav and Reference hub by edition;
- gates routes per edition in the middleware, and makes the Register corporate-only in RLS;
- moves page ledes and page copy into the config **verbatim** (the rewrite is a separate task);
- removes the Directory from both editions.

**Status:** ready to build. **Platform:** Minute (`apps/client`). **Plan:** [Minute: editions, build and launch plan](https://claude.ai/artifact/LHeybtMRaWzoM4qrazdynE), Phase 0.

**Repo path:** `docs/features/client-app/client-edition-config-spec.md`. Add it to the client-app README's document map and to `docs/README.md`, as was done for the navigation spec.

## Evidence for each structural decision

Every decision below traces to the repo as it stood on 13 December 2026 (`main` at `5b5417c`) or to the launch plan.

| Decision | Evidence |
| --- | --- |
| One app, one config per edition | Launch plan, "Shared platform". `client_type` already drives Library sections (RLS), Signals ordering and Prepare templates, each in its own page. |
| An edition is the existing `ClientType`, with no new enum | `client_accounts.client_type` is `NOT NULL` with `CHECK (client_type IN ('corporate', 'smsf'))` (`20260911020000_client_tables.sql`). `ClientType` already exists in `packages/data/src/repositories/client.ts`. |
| Fail closed on a missing edition | `library`, `signals` and `prepare` pages use `session?.clientType ?? 'corporate'`. Because the column is `NOT NULL`, a missing value means a missing session, which should never render a page. Principle 10, client isolation. |
| Entitlement in RLS and middleware; relevance in the config | Launch plan rule. Precedent: the Library policy filters on `client_type` in the database "so a page that forgot to filter still cannot show a trustee the corporate sections" (`20260911050000_client_library.sql`). |
| Register corporate-only, enforced in RLS | Launch plan, "The two editions". The Register's client policies filter on `client_cleared` and the account, with no `client_type` check (`20261003220000_row_review_state.sql`). |
| Edition reaches the nav through a provider | `Nav`, `TabBar` and `ReferenceNav` are client components reading static arrays from `lib/navigation.ts`. A server layout can read the session once and hand the edition down. |
| `navigation.ts` stays the catalogue; editions select from it | Its docblock: one place, so a section "appears everywhere or nowhere". The config picks which catalogue entries an edition shows. |
| Route rule lives in `lib/gates.ts` | `decideGate` is a pure, tested function, and the middleware only does I/O. |
| Copy moves verbatim; the rewrite is separate | Launch plan, "Page copy". Moving and rewriting in one diff makes both hard to review. |
| Directory removed in this change | Decision of 13 December 2026. `REFERENCE_SECTIONS` and the hub are where it appears, and this change rewrites both. |

## The edition model

An edition is a plain, serialisable object keyed by `ClientType`. It holds no functions and reads no data, so the server can pass it straight to client components.

**Naming.** In this codebase "edition" already means one issue of the Brief: `lib/edition.ts` (`editionLede()`), `components/edition/`, the `/editions` archive and `editions-spec.md`. This spec's edition is the subscriber's product edition, so its code uses `ClientEdition` names in `lib/client-editions/`. Nothing in this change goes in `lib/edition.ts`.

**Files**

```
apps/client/lib/client-editions/
  types.ts          ClientEditionConfig, RouteKey, PageKey
  shared.ts         copy and settings both editions share
  corporate.ts      the Boards edition
  smsf.ts           the Trustees edition
  index.ts          CLIENT_EDITIONS map, toClientEdition(), allows()
  fill.ts           fills {name} tokens in copy strings
  resolve.ts        requireClientEdition() for server components
  context.tsx       ClientEditionProvider and useClientEdition() for client components
  client-editions.test.ts
  resolve.test.ts
  fill.test.ts
  context.test.tsx
```

**Shape** (final names are Claude Code's call; the fields are the contract)

```ts
// types.ts
import type { ClientType } from '@platform/data';

/** Every route a subscriber can be granted. Media and BTS services are reserved. */
export type RouteKey =
  | 'brief' | 'editions' | 'indicators' | 'signals' | 'register'
  | 'library' | 'prepare' | 'account';

/** Every page whose header copy the config owns. */
export type PageKey =
  | 'editions' | 'indicators' | 'signals' | 'register' | 'library'
  | 'reference' | 'prepare' | 'prepareTemplate' | 'account' | 'notInEdition';

export interface ClientEditionConfig {
  key: ClientType;
  /** Shown on Account. Placeholder until the edition names are decided. */
  name: string;
  /** Routes this edition may reach. Anything absent is refused. */
  routes: ReadonlyArray<RouteKey>;
  /** Signals change-type prefixes, most relevant first. Ordering only; hides nothing. */
  signalWeights: ReadonlyArray<EcosystemChangeType>;
  copy: {
    ledes: Readonly<Record<PageKey, string>>;
    /** The Brief's margin rail, keyed by section. */
    briefMargin: Readonly<Record<'report' | 'findings' | 'changes' | 'indicators', string>>;
    /** Reference hub and sub-nav text, keyed by RouteKey. */
    referenceDescriptions: Readonly<Partial<Record<RouteKey, string>>>;
  };
}
```

**The two editions on day one**

|  | `corporate` | `smsf` |
| --- | --- | --- |
| `routes` | all eight | all except `register` |
| `signalWeights` | regulatory\_change, corporate\_event, policy\_change, pricing\_change, staleness, discontinuity, incident, advisory | regulatory\_change, staleness, discontinuity, incident, advisory, policy\_change, pricing\_change, corporate\_event |
| `copy.ledes.library` | today's corporate Library lede | today's SMSF Library lede |
| every other lede | from `shared.ts` | from `shared.ts` |

The signal weights are `change_type` values from the `ecosystem_changes` CHECK, matched whole (the first set were invented names that matched nothing, corrected 19 Dec 2026). Both Library ledes are today's, moved from `library/page.tsx`.

**Helpers** in `index.ts`:

- `CLIENT_EDITIONS: Readonly<Record<ClientType, ClientEditionConfig>>`
- `toClientEdition(clientType: string | null | undefined): ClientEditionConfig | null`, which returns `null` for anything that isn't a known key and never defaults.
- `allows(edition, route: RouteKey): boolean`
- `routeFor(pathname): RouteKey | null`, matching on segment boundaries as `navigation.ts` already does, so `/registers` never matches `/register`.

## Resolving the edition

The edition is read once per request from the subscriber's session, and a page that can't find one doesn't render.

**Server components: `requireClientEdition()`** in `resolve.ts`

1. Reads `repositories.session.current(ctx)`.
2. Passes `session?.clientType` to `toClientEdition()`.
3. Returns the `ClientEditionConfig`, or calls `redirect('/no-access')` when the result is `null`.

Wrap it in React's `cache()` so the layout and the page share one session read per request.

`/no-access` already exists for signed-in users who aren't active subscribers. A session with no edition is the same situation as far as the subscriber can tell, so it goes to the same place. It never falls back to an edition.

**Client components: `ClientEditionProvider` and `useClientEdition()`** in `context.tsx`

- `app/(app)/layout.tsx` becomes an async server component. It calls `requireClientEdition()` and wraps the shell in `<ClientEditionProvider edition={edition}>`.
- `useClientEdition()` throws if it is called outside the provider. A component that renders without an edition is a bug, and should fail loudly in tests.
- `Nav`, `TabBar` and `ReferenceNav` read the edition from `useClientEdition()`.

**What replaces the fallbacks**

| Today | After |
| --- | --- |
| `library/page.tsx`: `session?.clientType ?? 'corporate'` | `const edition = await requireClientEdition()`, then `edition.key` and `edition.copy.ledes.library` |
| `signals/page.tsx`: `session?.clientType ?? 'corporate'` plus a local `WEIGHTS` map | `requireClientEdition()`, then `edition.signalWeights`. The local map is deleted. |
| `prepare/page.tsx`: `session?.clientType ?? 'corporate'` | `requireClientEdition()`, then `edition.key` |
| `account/page.tsx`: `clientType === 'smsf' ? 'SMSF' : 'Corporate'` | `CLIENT_EDITIONS[subscription.clientType].name` |

After this change, `grep -rn "?? 'corporate'" apps/client` returns nothing outside tests.

## Route access per edition

A route outside an edition is blocked in three layers, the same pattern the Service Statement gate uses: the nav never shows it, the middleware refuses it, and RLS returns no rows.

**1. Navigation.** `navigation.ts` keeps the full catalogue. Each `PRIMARY` and `REFERENCE_SECTIONS` entry gains a `route: RouteKey`. `Nav`, `TabBar`, `ReferenceNav` and the `/reference` hub show only entries where `allows(edition, entry.route)`. A Reference group left with no sections is not rendered, and the hub skips meta reads for sections it doesn't show.

**2. Middleware.** `middleware.ts` already reads `client_users` for `status`. Extend that one query to fetch the account's `client_type` through `account_id`, so there is no second round trip, and pass `edition: ClientType | null` to `decideGate`.

`decideGate` in `lib/gates.ts` gains one rule, after the disclosure gate:

- an active subscriber with no edition goes to `/no-access`;
- a path whose `routeFor()` is a `RouteKey` the edition doesn't allow redirects to `/not-in-edition`;
- a path with no `RouteKey` (`/disclosure`, `/logout`, `/no-access`, unknown paths) is unaffected.

**The not-in-edition page.** `app/(app)/not-in-edition/page.tsx` sits inside the shell, so the nav still shows. It has one heading and one line saying the section isn't part of this edition, with links to the Brief and Reference. It names no other edition. Its copy lives in the config like every other page's, so `PageKey` gains `notInEdition`. The path has no `RouteKey`, so both editions reach it.

The order stays: authenticated, then subscriber, then disclosure-current, then edition. An unacknowledged trustee asking for `/register` still lands on `/disclosure` first.

**3. RLS.** A migration adds `current_client_type()`, a `SECURITY DEFINER` function that mirrors `current_client_account_id()`: it reads the active user's account, filters on `status = 'active'`, and has the same grants. Every policy that admits subscribers to Register data gains `AND current_client_type() = 'corporate'`. At least these exist today:

RLS policies call it, so it stays callable by `anon`, exactly as `current_client_account_id()` does: revoking it would turn an empty result into a permission error on every anon read, and it reads `auth.uid()`, so it returns `NULL` for `anon`. Add it to `ANON_CALLABLE` in `packages/db/src/migrations.test.ts` with that reason, or the test fails on a definer function left callable by `anon` (see `20261003020000_lock_security_definer_functions.sql`).

- `research_companies_client_read`;
- `research_company_facts_client_read`;
- `treasury_events_client_read`;
- `company_listings_client_read`.

The vocabulary tables (`holding_bases`, `source_classes`, `field_source_minimums`) hold no entity data and keep their policies.

List the full set with `select policyname, tablename from pg_policies where policyname like '%client%'` before writing the migration, and cover every Register table it shows.

The Library and Prepare policies already filter on `client_type` and are left as they are.

**The Directory.** It is removed from both editions in this change:

- delete the `/directory` entry from `REFERENCE_SECTIONS`, and the `ecosystem` group if it is left empty;
- delete `app/(app)/directory/page.tsx` and `DirectoryCard` with its test and styles;
- move `app/(app)/directory/how-we-make-money/page.tsx` to `app/(app)/account/how-we-make-money/page.tsx` with its copy unchanged, and link it from Account and from the footer beside the information notice (the rewrite is its own task);
- leave the directory tables' subscriber read policies in place. How we make money reads `commercial_relationships`, `products_services` and `advisors_partners` through `repositories.directory.disclosures()`, so narrowing those policies belongs to its rewrite. `repositories.directory.list()` goes unused, and the contract stays.

## Per-page changes

Every file under `app/(app)` that reads `client_type` or owns page copy changes. Pages outside the group (sign-in, invite, no-access, disclosure) run before an edition is known, so their copy stays where it is.

| File | Change |
| --- | --- |
| `app/(app)/layout.tsx` | Async. Calls `requireClientEdition()` and wraps the shell in `ClientEditionProvider`. Keeps its docblock and the single `InformationNotice`. |
| `components/Nav.tsx`, `TabBar.tsx`, `ReferenceNav.tsx` | Read `useClientEdition()` and show only allowed entries. |
| `lib/navigation.ts` | Each entry gains `route`. Section descriptions and group captions move to the config. The Directory entry goes. |
| `app/(app)/page.tsx` (the Brief) | Margin rail copy from `edition.copy.briefMargin`. `editionLede()` stays: it is computed from counts. |
| `app/(app)/editions/page.tsx`, `editions/[date]/page.tsx` | Lede and margin copy from the config. |
| `app/(app)/reference/page.tsx` | Filters groups and sections by edition. Lede and descriptions from the config. No meta read for a hidden section. |
| `app/(app)/indicators/page.tsx` | Lede from the config. |
| `app/(app)/signals/page.tsx` | Lede and weights from the config. The local `WEIGHTS` map and its fallback go. |
| `app/(app)/register/page.tsx` | Lede from the config. The middleware and RLS keep trustees out. |
| `app/(app)/library/page.tsx` | `requireClientEdition()`. Lede from the config. The local `LEDE` map and its fallback go. |
| `app/(app)/prepare/page.tsx` | `requireClientEdition()`. Lede from the config. |
| `app/(app)/prepare/[slug]/page.tsx` | Lede from the config, with `{count}` filled from `template.sections.length`. |
| `app/(app)/account/page.tsx` | Edition name from the config, and a link to How we make money. |
| `app/(app)/directory/**` | List page and `DirectoryCard` deleted. How we make money moves to `account/how-we-make-money`. |
| `middleware.ts`, `lib/gates.ts` | The edition rule (Route access, layer 2). |

Two additions to the table: `app/(app)/layout.tsx` also puts a How we make money link in the footer beside `InformationNotice`, and `app/(app)/not-in-edition/page.tsx` is new (Route access, layer 2).

**Copy with a number in it.** The config holds plain strings, because a function can't cross from the server layout to a client component. A lede that needs a value carries a `{name}` token, and `lib/client-editions/fill.ts` replaces it: `fill(edition.copy.ledes.prepareTemplate, { count: 4 })`. A token with no value throws in development and in tests, so a missing value is never shown to a subscriber.

## Copy

All page copy inside the app moves into the config in this change, word for word. The rewrite is the next task, and starts from one place.

- **Moved verbatim.** Every lede, margin line and Reference description lands in the config exactly as it reads on the page today, so this change alters no visible text except the Directory's removal, the footer link and the not-in-edition page.
- **Shared by default.** A string lives in `shared.ts` unless the editions differ. Each edition spreads the shared copy and overrides only its own: today that is the Library lede.
- **Complete by type.** `ledes` is `Record<PageKey, string>`, so an edition that misses a page fails the typecheck.
- **Empty states stay in their pages for now.** `EmptyDay` headlines such as "Nothing cleared the materiality floor" are part of the rewrite's scope. They move into the config when they're rewritten.

The copy lint test (banned constructions such as "not X but Y", "rather than" and "nothing here is") is a separate task. Once the copy sits here, that test reads one folder.

## Build sequence

Seven steps, each one a commit. `pnpm --filter @platform/client test` and the typecheck pass before each step is reported done.

1. **Config, no imports yet.** `lib/client-editions/` with `types.ts`, `shared.ts`, `corporate.ts`, `smsf.ts`, `index.ts` and `fill.ts`, all copy moved verbatim. *Done when:* `client-editions.test.ts` shows both editions complete for every `PageKey`; `smsf.routes` excludes `register` and `corporate.routes` has all eight; `toClientEdition` returns `null` for `undefined`, `null`, `''` and `'both'`; `routeFor` matches on segment boundaries (`/registers` is `null`, `/register/locate-technologies` is `register`); and `fill.test.ts` shows `fill` throws on a missing token. Nothing imports the folder yet.
2. **Resolver and the fallbacks.** `resolve.ts`, then Library, Signals, Prepare and Account switched to it. *Done when:* `resolve.test.ts` shows a null session redirects to `/no-access`; the grep for `?? 'corporate'` finds nothing outside tests; and the existing page tests pass.
3. **Provider and navigation.** `context.tsx`, the async layout, `route` on navigation entries, and the three nav components filtering by edition. *Done when:* `Nav`, `TabBar` and `ReferenceNav` tests render under each edition, and Register is absent under `smsf`; `useClientEdition()` outside the provider throws; and `aria-current` tests from the navigation spec still pass.
4. **Copy into every page.** Each page in Per-page changes reads its copy from the config. *Done when:* the page tests assert the rendered lede equals the config string; and a visual check shows no text changed.
5. **Directory out.** Catalogue entry, list page and `DirectoryCard` deleted; How we make money moved under Account. *Done when:* no file in `apps/client` imports `DirectoryCard`; `/account/how-we-make-money` renders and is linked from Account and the footer; and the Reference hub shows no Ecosystem group if it is empty.
6. **Middleware rule and the not-in-edition page.** The edition passed to `decideGate`, the rule added, and the page built. *Done when:* `gates.test.ts` covers a trustee on `/register` and `/register/x` (redirect to `/not-in-edition`), a CFO on `/register` (allow), a subscriber with no edition (`/no-access`), and an unacknowledged trustee on `/register` (`/disclosure` first); and the page renders inside the shell under both editions.
7. **Migration.** `current_client_type()`, the Register policies narrowed to corporate. *Done when:* the migration applies cleanly, the db package's migrations test passes with the new allowlist entry, and a query run as each subscriber role returns Register rows for corporate and none for SMSF.

**Then verify in production**, as with every Minute change. Sign in as the existing invited SMSF account and the existing corporate account, and check the nav, the Reference hub, a direct visit to `/register`, the Library lede and the Account edition name, on a phone and on desktop.

## Must not change

- **Gate order:** authenticated, subscriber, disclosure-current, then edition. The Service Statement gate always comes before the edition rule.
- **`ClientType` and the repository contracts** in `packages/data`, and every adapter in `packages/data-supabase`. The config reads `ClientType` and doesn't rename it.
- **The Library and Prepare RLS policies.** They already filter on `client_type`.
- **`InformationNotice`:** its text and its single placement in the layout.
- **Route paths**, apart from the Directory's removal, How we make money's move and the new not-in-edition page.
- **Visible text**, apart from the Directory's removal, the footer link and the not-in-edition page. The copy rewrite is a separate task.
- **`lib/prepare/*` and `lib/boundary.test.ts`.** Packs stay on the device.
- **`client_accounts`**: no new columns. Its tripwire comment about personal circumstances stands.
- **Design tokens**, guarded by `globals.test.ts`. If a value is missing, stop and ask.
- **`apps/demo` and `apps/web`.**

## Decisions

Settled in review on 13 December 2026. Nothing is open.

- [ ] **Edition names.** Decided for now: `name` is "Corporate" and "SMSF", today's Account labels.
- [ ] **Where an out-of-edition link goes.** Decided: a short page inside the shell saying the section isn't part of this edition (see Route access, layer 2).
- [ ] **Media and the BTS services page.** Decided: both get a `RouteKey` when they are built, and both editions allow them.
- [ ] **How we make money.** Decided: linked from both Account and the footer, beside the information notice. The notice's own text and placement don't change.
