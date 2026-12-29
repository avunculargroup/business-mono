# @platform/web

Next.js 15 App Router frontend for the BTS agent platform. Deployed to Vercel.

**Last updated:** 2026-08-11

## Getting started

```bash
# From the monorepo root
pnpm install

# Copy the example env and fill in your Supabase credentials
cp apps/web/.env.example apps/web/.env.local

# Run the dev server
pnpm --filter @platform/web dev
```

The app runs at `http://localhost:3000`.

**You will land on a login page.** `middleware.ts` gates every route except `/login` and
the public `/share/<id>` links, and there is no self-serve sign-up — the login form calls
`signInWithPassword` only. Create the first user in the Supabase dashboard under
**Authentication → Users → Add user**, ticking "Auto Confirm User". RLS gives any
authenticated team member read/write across the app tables, so one user sees everything.

## Environment variables

`.env.example` is the reference and documents each key's failure mode. In short:

| Variable | Required | Unset behaviour |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | App cannot start |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | App cannot start |
| `OPENROUTER_API_KEY` | No | Dashboard credits card reads "Credits unavailable" |
| `VERCEL_ANALYTICS_TOKEN` / `VERCEL_TEAM_ID` / `VERCEL_WEBSITE_PROJECT_ID` | No | Dashboard Website card reads "Not connected to Vercel yet" |
| `MAILJET_API_KEY` / `MAILJET_SECRET_KEY` / `MAILJET_LIST_ID` / `MAILJET_MINUTE_LIST_ID` | No | Dashboard Subscribers card reads "Not connected to Mailjet yet"; a list with no id is left off. Without the keys, the newsletter review's Mailjet step says HQ isn't connected and can't test, schedule or send |
| `OPENAI_API_KEY` | No | Podcast transcript search fails with a humane message |
| `NEXT_PUBLIC_RESEARCH_INBOUND_DOMAIN` | No | Inbound-address preview defaults to `btreasury.com.au` |
| `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET` | No | LinkedIn "Connect" returns `?error=not_configured` |

The optional ones each disable exactly one feature, and the UI says so rather than
failing — that is deliberate, so a partial local setup is still usable.

Nothing here gates the Service Statement any more. The privacy policy URL used to —
`NEXT_PUBLIC_PRIVACY_POLICY_URL`, set on this Vercel project *and* on Minute's, with a
redeploy of each because Next.js fixes `NEXT_PUBLIC_` values at build time. It is
`company_profile.privacy_policy_url` as of migration `20260916010000`, typed into the profile
form on `/compliance` like every other placeholder the statement uses. If you find the
variable still set on either project, delete it: nothing reads it.

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start Next.js dev server |
| `pnpm build` | Production build |
| `pnpm start` | Start production server |
| `pnpm typecheck` | Run TypeScript type checking |
| `pnpm lint` | Run Next.js linting |
| `pnpm test` | Run the Vitest suite |
| `pnpm test:watch` | Vitest in watch mode |

## Routes

Everything under `app/(app)/` sits inside the authenticated shell (sidebar + header).

| Route | Purpose |
|---|---|
| `/` | Dashboard — approvals queue, activity, indicators, credits, audience (website, subscribers, Minute) |
| `/activity` | `agent_activity` audit trail and approve/reject actions |
| `/simon` | Conversational interface to Simon |
| `/crm` | Contacts, companies, and the discovery sub-sections: `personas`, `segments`, `interviews`, `champions`, `community` |
| `/company` | Single-company view |
| `/projects`, `/tasks` | PM surfaces — list, detail, kanban and table views |
| `/content` | Content inbox: stories (a news item's LinkedIn and X drafts as one row) by stage tab and account, with the draft editor beside the list on desktop and full screen on mobile, all state in the URL (`?stage=&account=&item=`); plus the newsletter approval gates. `/content/[id]` renders the same editor full width for links from email. A social draft's editor carries its image slot (choose between the run's candidates, download, regenerate, edit brief, alt text, style anchor); `/content/[id]/copy` offers the image download |
| `/campaigns` | Campaign strategy, beats, and per-platform variants with compliance state |
| `/news` | Research feed, `daily` digest, `sources` management, and `podcasts` (see below) |
| `/market-reports` | Daily narrated market reports — published, held, or un-narrated |
| `/research` | Corporate research register — companies holding bitcoin, by tier. No holdings figure on this page by design |
| `/research/[slug]` | One company's record — position, ledger, qualitative facts, stated absences, withheld list. Also the subscriber-clearance control: `client_cleared` is a different question from `is_published` |
| `/research/jurisdictions` | Accounting and listing-rule notes, keyed on standard and venue rather than on company |
| `/signals` | Ecosystem change feed |
| `/discovery` | `pipeline`, `lexicon`, `templates`, `feedback` |
| `/products`, `/advisors` | Ecosystem registers — human-maintained, no agent writes. A product's detail page carries the `is_financial_product` classification, where `true` means the Minute directory card emits no anchor at all |
| `/routines` | Scheduled agent routines |
| `/brand` | Brand hub — assets, the voice editor, and the Visual tab (the `brand_visual` canon for generated social images, and the read-only Reviewer agreement panel from `v_image_pick_agreement`) |
| `/clients` | Minute subscriber administration — accounts, seats, and invitation issuance. The only place a `client_invites` row is created; the link is shown once because only its hash is stored. Also the operational readout: who is locked out by the current Service Statement, and whether anyone has opened the app |
| `/clients/feedback` | Minute feedback: every tap a subscriber made on the Brief or on Help and feedback, newest first, with counts and a status to set (new, looked at, fixed, logged for review). Reads `client_feedback`; Minute has no column for words |
| `/compliance` | Everything that must be true before a Minute subscriber can log in: the `company_profile` singleton, the compliance documents (edit, resolve-preview, publish), the Minute library (sections and entries), and the Lex approval queue for `/prepare` templates and client library entries. Bodies are editable while unpublished and frozen once live — a live one is changed by cutting a new version |
| `/decks`, `/docs`, `/files` | Supporting workspace pages |
| `/settings` | `integrations` (Fastmail, LinkedIn), `team`, `models` (per-agent/per-step model selection) |

Outside the shell: `/login`, and `/share/<id>` for files marked public.

Two route folders carry their own detailed READMEs, and both are worth reading as worked
examples of the house pattern — server component fetches, client component renders:

- [`app/(app)/news/podcasts/README.md`](<./app/(app)/news/podcasts/README.md>) — the
  fullest UI reference in the repo: file map, transcript lifecycle, cost model.
- [`../../docs/features/ecosystem/README.md`](../../docs/features/ecosystem/README.md) —
  the `/products` and `/advisors` trees.

## Project structure

```
app/
  (app)/              # Authenticated shell — see the route table above
  actions/            # ~50 server actions, one module per domain
  api/                # Route handlers (LinkedIn OAuth callback)
  login/              # Public login page
  share/              # Public file-share links
components/           # One directory per domain (crm, content, news, podcasts, campaigns…)
  ui/                 # Shared primitives: Button, Modal, DataTable, Toast, StatusChip…
  app-shell/          # Sidebar, PageHeader, shell layout
hooks/                # useEntityForm, useEntityList, useOptimisticList, useRealtimeSubscription…
lib/
  supabase/           # Browser and server client setup
  news/, podcasts/, indicators/, onchain/, decks/, ecosystem/, linkedin/
providers/            # ToastProvider, UserProvider
middleware.ts         # Auth session refresh + route protection
```

## Testing

```bash
pnpm --filter @platform/web test
```

Put a `*.test.ts` or `*.test.tsx` next to the module. The extension picks the environment —
`vitest.config.ts` defines two projects, `node` for `*.test.ts` (pure logic) and `jsdom` for
`*.test.tsx` (components, via React Testing Library with `@testing-library/jest-dom`
matchers from `test/setup.ts`). A new component test only needs the `.tsx` extension to
land in the right one.

Tests run against TypeScript source through the `resolve.alias` entries in
`vitest.config.ts`, so workspace packages do not need building first.

Two conventions worth following:

- Prefer role, text and attribute queries over CSS-module class names.
- Test server-component pages by mocking `@/lib/supabase/server` with the chainable fake in
  `test/mocks/supabase.ts` and stubbing the interactive client child with `vi.mock`, then
  asserting query wiring and prop hand-off. `app/(app)/crm/companies/page.test.tsx` is the
  reference.

## Workspace dependencies

- `@platform/data` — repository interfaces and read models; no database client of its own
- `@platform/data-supabase` — the live implementation of those interfaces, which is how pages
  and server actions read and write
- `@platform/db` — Supabase client, generated types, RPC wrappers
- `@platform/shared` — shared types, constants, enums
- `@platform/ui` — design tokens and shared presentational components

It does **not** import `@platform/signal` or `@platform/voice` — both are agent-server only —
and never `@platform/data-fixtures`, which exists for `apps/demo`.

Pages converted to the repository seam call `getRepositories()` (`lib/repositories.ts`); server
actions call `getAuthedRepositories()` (`lib/action.ts`). Surfaces not yet converted still use
`@/lib/supabase/server` directly — see the vertical table in
[`build-progress.md`](../../docs/features/demo-app/build-progress.md) for which is which.

## Design references

- **Visual design**: invoke the `bts-design` skill for colours, typography, spacing,
  component specs, CSS tokens and mobile rules. `docs/DESIGN_BRIEF.md` is legacy and kept
  for history only — the skill is the source of truth, and anything it lacks gets added to
  the skill rather than read from the brief.
- **UI copy**: [`../../docs/brand-voice.md`](../../docs/brand-voice.md) → UI Microcopy Rules
  — action label patterns, empty states, banned phrases.
