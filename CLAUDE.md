# CLAUDE.md — Agent Platform Architecture

This is the internal business platform for Bitcoin Treasury Solutions (BTS) — a Bitcoin education, consulting, and treasury implementation company. Two co-founders, pre-revenue, building an AI-powered operations platform.

**This file vs the READMEs.** This file carries the conventions you must follow — logging, imports, testing, which doc to read before touching what. The READMEs explain how a human runs and understands the platform: `README.md` (root) for the shape of the whole system, `apps/agents/README.md` and `apps/web/README.md` for their own internals. When a fact belongs in both, it lives in one and the other links to it — duplicated tables drift apart, which is exactly how the inventories in this file and the root README diverged.

## Coding Behavior

**Bias toward caution over speed. For trivial tasks, use judgment.**

### Think Before Coding
- State assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them — don't pick silently.
- If something is unclear, stop. Name what's confusing. Ask.
- If a simpler approach exists, say so and push back.

### Simplicity First
- No features beyond what was asked. No speculative abstractions or configurability.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

### Surgical Changes
- Don't "improve" adjacent code, comments, or formatting.
- Match existing style, even if you'd do it differently.
- Remove only imports/variables/functions that YOUR changes made unused.
- Mention pre-existing dead code — don't delete it.

### Logging (apps/agents)
- Never use `console.*` in `apps/agents/src`. It writes multi-line stack traces to stderr, which Railway shreds into one "error" entry per line. Use the shared pino logger instead: `import { createLogger } from '<rel>/lib/logger.js'; const log = createLogger('<component>')`.
- Log errors as `log.error({ err }, 'message')` — the `{ err }` field carries the whole stack on one JSON line. Structured fields go in the object; the message is a short static string (`log.info({ rowId }, 'dispatch received')`), not an interpolated sentence. The `<component>` replaces the old `[tag]` message prefixes.
- Sensitive keys (`authorization`/`apikey`/`token`) are auto-redacted; for message-only logging that must not dump a raw object (e.g. Realtime errors), use `describeError(err)` from the same module.

### Goal-Driven Execution
Transform tasks into verifiable goals before implementing:
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- For multi-step tasks, state a brief plan with a verify step for each.

### Testing in production (Chris's standing preference)
- Chris prefers to test in production, live, unless told otherwise for a given change. Do not build bake-offs, model comparisons, contact sheets, evaluation scripts or staging rehearsals as a step before shipping, and do not propose them as prerequisites. Ship behind the normal checks below and let real runs be the evidence.
- This does not relax the automated suite, typecheck or CI gates: those still run on every change.

### Run Tests While Developing
- After any change to `apps/agents`, run `pnpm --filter @platform/agents test` before reporting work as done. The suite is fully mocked, runs in ~2s, and needs no secrets.
- Also run `pnpm --filter @platform/agents typecheck` before submitting — both checks are gated by the GitHub Actions PR workflow (`.github/workflows/test.yml`), so red here = red on the PR.
- When you add a new tool, listener helper, webhook, or pure utility, add a `*.test.ts` next to it. Reuse `test/factories.ts` and `test/mocks/supabase.ts` rather than building one-off fixtures.
- LLM-touching evals (`pnpm --filter @platform/agents test:eval`) are NOT run in CI. Run them locally after changes to Simon's routing, specialist registrations, or any agent's system prompt.
- `apps/web` has its own Vitest suite (`pnpm --filter @platform/web test`), same convention: a `*.test.{ts,tsx}` next to the module, tests run against TS source via the `vitest.config.ts` workspace aliases. Pure-logic `*.test.ts` run in the `node` environment; component `*.test.tsx` run in `jsdom` with React Testing Library + `@testing-library/jest-dom` matchers (registered in `test/setup.ts`). The two environments are split via `test.projects` in `vitest.config.ts` — one project per environment, each matching its own file extension and carrying `extends: true` so it inherits the root `resolve.alias`, `oxc.jsx`, and `setupFiles`. A new component test only needs the `.test.tsx` extension to land in `jsdom`. Prefer role/text/attribute queries over CSS-module class names. Server-component pages are tested by mocking `@/lib/supabase/server` with the chainable fake in `test/mocks/supabase.ts` (web-side counterpart to the agents mock) and stubbing the interactive client child via `vi.mock`, then asserting query wiring + prop hand-off (see `app/(app)/crm/companies/page.test.tsx`). Root `pnpm test` runs every package via Turborepo — `apps/agents`, `apps/web`, `packages/ui`, `packages/voice` — so all are gated by the PR workflow.
- `packages/ui` has its own Vitest suite (`pnpm --filter @platform/ui test`). It is jsdom throughout, with no node/jsdom project split, because every module in it renders. Shared presentational components and their `*.test.tsx` live here, **not** in `apps/web/components/` — there is no `components/ui/` in the app any more. Design tokens live in `packages/ui/src/tokens.css`; `apps/web/app/globals.css` only carries app-level base styles and defines no tokens.
- `packages/data`, `packages/data-supabase` and `packages/data-fixtures` each have their own Vitest suite (`pnpm --filter @platform/data test`). A new repository domain adds its cases to the shared contract harness in `packages/data/src/testing/` — parameterised over an adapter and imported as `@platform/data/testing` — rather than building its own; both the live and fixture adapters must pass the same suite (`@platform/data-fixtures` runs the demo one in `src/bundle.test.ts` and the client one in `src/client.conformance.test.ts`). **A green conformance run against a new adapter is not evidence on its own** — assertion 7 passed vacuously once, because its fixture was defined and never wired in. Break the adapter deliberately, one rule at a time, and check the suite catches each; the client fixture adapter was signed off that way. Do not add fields to `ReadContext`: it is guarded at compile time and by `context.test.ts`, because scoping belongs at bundle construction and never in a method argument (see `docs/features/demo-app/repository-contract.md`).
- `apps/client` has its own Vitest suite (`pnpm --filter @platform/client test`), same
  node/jsdom project split as `apps/web` and `apps/demo`. Five of its tests are structural
  rather than behavioural and should be treated as load-bearing: `lib/boundary.test.ts` (no
  agent stack, no service-role key, no direct table write), `lib/prepare/prose.test.ts` (the
  modules holding subscriber prose contain no transport at all),
  `lib/prepare/templates.test.ts` (every seeded `/prepare` template parses and validates), and
  `lib/serviceStatement.test.ts` (the seeded Service Statement resolves against the variable
  resolver, and the claims it makes about the product — no facility for personal
  circumstances, prose never transmitted, every fact carries a link — are still true). That
  last one is the only test that reads a migration as its fixture, because the statement is a
  string in SQL and nothing else connects it to the code that renders it. The fifth is
  `lib/copy.test.ts`, the copy lint: it fails on the constructions the copy rewrite took out
  ("not X but Y", "rather than", "nothing here is", talk of narrators, materiality floors or
  series) in any string or JSX text in the app's source.
  Its page tests use `@platform/data-fixtures` as the test double, via
  `test/mocks/repositories.ts`, rather than a hand-written fake — that adapter already passes
  the client contract suite, so a page test exercises something production-shaped instead of a
  mock free to answer in shapes no real adapter can produce. It is a **devDependency**, which
  `lib/boundary.test.ts` permits by design: that test checks runtime dependencies only, so a
  fixture package can be used in tests without ever reaching the bundle.
  `packages/shared` and `packages/db` now have suites too — the first because the `/prepare`
  template parser and the compliance-document resolver live there, the second because of the
  pending-types bridge below.
- Design tokens are guarded by `apps/web/app/globals.test.ts`, which asserts the canonical set and that `.claude/skills/bts-design/colors_and_type.css` stays identical to it. That skill file is a deliberate copy, not an `@import`, because the skill's workflow is to copy assets out of the repo — change a token in one and you must change it in the other in the same commit, or the build goes red.
- Visual regression (`e2e/`, Playwright) is **advisory and separate** from `pnpm test`. Run it with `pnpm test:visual`, which shells out to the same container image CI uses — baselines are container-specific, so a raw local run (`test:visual:local`) diffs on text-heavy specimens and is not a regression. See `.github/workflows/e2e.yml`.

-----

## Monorepo Structure

```
├── apps/
│   ├── agents/          # Mastra AI agents server (Railway)
│   │   ├── evals/       # LLM-touching evals (runEvals + scorers) — `pnpm test:eval`
│   │   └── test/        # Shared Vitest helpers (mocks, factories, setup)
│   ├── client/          # Minute — invite-only paid subscription app (Next.js, Vercel)
│   ├── demo/            # Public fixture-backed demo (Next.js) — no DB client, no auth, read-only
│   └── web/             # Next.js frontend (Vercel) — dashboards, approvals, settings, per-agent pages
├── packages/
│   ├── agent-traces/    # Recorded workflow traces + the BTS-owned trace schema (no deps at all)
│   ├── data/            # Repository interfaces + contract test harness (no DB client)
│   ├── data-fixtures/   # Fixture repositories — the demo's, and the client contract's second adapter (no DB client)
│   ├── data-supabase/   # Live repository implementation over Supabase
│   ├── db/              # Supabase client, types, migrations, RPC functions
│   ├── shared/          # Shared types, constants, utilities
│   ├── signal/          # TypeScript client for signal-cli REST API sidecar
│   ├── ui/              # Design tokens + shared presentational components (consumed by apps/web)
│   └── voice/           # Voice/transcription helpers
├── e2e/                 # Playwright visual regression — advisory, separate from `pnpm test`
├── infra/
│   └── signal-cli/      # Docker config for signal-cli sidecar (not in pnpm workspace)
├── docs/
│   ├── agents/          # Individual agent specifications
│   ├── brand-voice.md   # Brand voice, tone, terminology, Bitcoin stance (content source of truth)
│   ├── DESIGN_BRIEF.md  # Legacy, kept for history — use the bts-design skill; add anything it lacks to the skill
│   ├── schema-changes.md  # Changelog: what changed from original schema and why
│   └── webhooks.md
├── schema.sql           # Consolidated database schema (source of truth)
├── CLAUDE.md            # This file — architecture, routing, conventions
├── pnpm-workspace.yaml
└── turbo.json
```

**Package manager**: pnpm workspaces | **Build**: Turborepo | **Deploy**: `apps/agents` → Railway, `apps/web` → Vercel

### Package naming

- `@platform/agent-traces` — the trace schema for the demo's replay, plus recorded bundles. Depends on **nothing**, and must never import from `@mastra/core`: the recorder translates spans into this schema so a Mastra upgrade breaks the recorder, not the already-recorded demo
- `@platform/data` — repository interfaces, `ReadContext`/`Paginated`, the demo/live error types, the React provider (`@platform/data/provider`), and the contract test harness (`@platform/data/testing`). Imports no database client
- `@platform/data-supabase` — the live repository implementation over Supabase
- `@platform/data-fixtures` — the fixture repository implementation the demo runs on. Implements the demo's seven domains (`DEMO_DOMAINS`) and, separately, the nine client read domains via `createClientFixtureContext` — the latter exists so the client contract suite has two adapters to be a contract between, not because the client app has a demo surface. Every write throws `DemoWriteBlockedError`. No database client, no network, no filesystem
- `@platform/db` — database client, generated types, migration SQL, Supabase RPC wrappers
- `@platform/shared` — shared TypeScript types, constants, enums, utility functions
- `@platform/signal` — typed HTTP client for signal-cli REST API sidecar
- `@platform/ui` — design tokens (`src/tokens.css`) and shared presentational components
- `@platform/voice` — voice/transcription helpers
- `@platform/agents` — Mastra agent server (not consumed by other packages)
- `@platform/demo` — the public demo app (not consumed by other packages)
- `@platform/client` — Minute, the client app (not consumed by other packages)
- `@platform/web` — Next.js frontend (not consumed by other packages)

### Import rules

- `apps/agents` imports from `@platform/agent-traces`, `@platform/db`, `@platform/shared`, and `@platform/signal`
- `apps/web` imports from `@platform/data`, `@platform/data-supabase`, `@platform/db`, `@platform/shared` and `@platform/ui` (NOT `@platform/signal`)
- `apps/client` imports the same set as `apps/web`. It holds a database client, because it is
  an authenticated app — what its boundary test asserts instead is that it cannot reach
  `@platform/signal`, `@platform/voice` or the agent stack, cannot name a service-role key, and
  writes to no table directly. Every tenancy guarantee it makes is an RLS policy, so one
  service-role key would make the whole hardening migration decorative
- `apps/demo` imports from `@platform/agent-traces`, `@platform/data`, `@platform/data-fixtures`, `@platform/shared` and `@platform/ui` — and nothing else. It must never gain a dependency that can open a database connection; `apps/demo/lib/boundary.test.ts` asserts the whole transitive graph, so adding one goes red
- `packages/data` imports from `@platform/shared` only — no database client, no app code. Its read
  models reuse the enums the ingestion side already defines rather than re-declaring them.
  `packages/data-supabase` imports from `@platform/data`, `@platform/db` and `@platform/shared`;
  `packages/data-fixtures` imports from `@platform/data` and `@platform/shared` only — its lack of a
  database dependency is what makes the demo unable to reach one. The
  split is what lets a fixture-backed app depend on the interfaces without being able to reach a
  database
- `packages/ui` imports from `@platform/shared` only — never from `apps/*`. It is consumed by
  `apps/web` today and by `apps/demo` later, so any dependency on app code breaks that. React and
  `lucide-react` are peer dependencies.
- `packages/db` imports from `@platform/shared`
- `packages/shared` imports from nothing (leaf package). Its `exports.import` condition
  resolves to `dist/`, not to source, so a **value** imported from it (a constant, a `const`
  object) needs `tsc` to have run there first, while a `import type` is erased and needs
  nothing. Build through Turborepo — `pnpm turbo build --filter=<app>` — never
  `pnpm --filter <app> build`, which passes on a machine with a stale `dist/` lying around
  and fails on a clean checkout. That is how a `Module not found: '@platform/shared'`
  reached CI once already.
- `apps/*` never import from each other

-----

## Tech Stack

- **Frontend**: Next.js 15 App Router (`apps/web`) → Vercel. Authenticated shell at `app/(app)/` with feature pages (activity, crm, projects, tasks, routines, content, simon, settings, etc.). Server actions in `apps/web/app/actions/` (e.g. `approvals.ts`, `modelConfigs.ts`, `fastmail.ts`).
- **Agent Server**: Mastra AI (`apps/agents`) → Railway — TypeScript, ES2022 modules
- **Database**: Supabase (Postgres + pgvector + RLS)
- **Mastra storage**: Separate Postgres for thread memory, working memory, semantic recall, and the native scheduler — connection string is `MASTRA_DB_URL` (Railway Postgres recommended; Supabase direct works only with the IPv4 add-on). Distinct from the Supabase JS client used for app data.
- **Observability**: `DefaultExporter` (local OTLP) is always on; `CloudExporter` ships traces to Mastra Cloud when `MASTRA_CLOUD_ACCESS_TOKEN` is set, otherwise self-disables.
- **Communication**: Signal CLI (Simon's dedicated number)
- **Email**: Fastmail JMAP (polling every 5 min, accounts stored in DB). Two inbound paths off one JMAP client: CRM mail (Inbox/Sent → `interactions` → Della) and research newsletters (a per-account research folder → `news_items` via the news pipeline). One outbound path: the `news_curation` routine emails the curated digest to all team members after each run (`apps/agents/src/lib/sendNewsDigest.ts` → branded HTML via `newsDigestEmail.ts` → JMAP `Email/set` + `EmailSubmission` in `fastmailJmap.ts`), sent from the `avuncular@fastmail.com` row in `fastmail_accounts` (reusing its stored token) as the `hq@btreasury.com.au` send identity — independent of the inbound CRM poll, so it never creates `interactions`.
- **Phone Recording**: Telnyx Voice API (dual-channel, auto-record)
- **Video Recording**: Zoom webhooks (recording-ready events)
- **Transcription**: Deepgram Nova-3 (callback/webhook pattern, multichannel)
- **Embeddings**: OpenAI text-embedding-3-small (1536 dimensions) — used for both knowledge-base vectors AND Simon's semantic-recall memory
- **Models**: `anthropic/claude-sonnet-4-5` is the default (`packages/shared/src/constants.ts`). Per-agent and per-workflow-step overrides are stored in the `model_configs` table and editable from `/settings/models`. Available choices come from `POPULAR_MODELS` in `packages/shared/src/modelScopes.ts`.

### TypeScript config (all packages)

Mastra requires ES2022 modules. All packages extend `tsconfig.base.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "strict": true
  }
}
```

-----

## Architecture: Hub-and-Spoke

Simon is the central coordinator. Directors interact ONLY with Simon via Signal (future: also via `apps/web`). Specialists never message humans directly.

```
Directors (Signal / Web UI) <-> Simon <-> Specialist Agents
                                              |
                                      Supabase (shared DB)
```

### Inter-agent communication rules

1. **Via Simon**: Simon dispatches work to specialists and relays results to directors. Default path. Implemented as Mastra native subagent delegation — specialists are registered on Simon's `agents:` property and surface in tool calls as `agent-<name>` (e.g. `agent-charlie`, `agent-rex`).
1. **Via database events**: Some agent outputs trigger other agents implicitly (e.g. Recorder proposes tasks → PM picks them up from `agent_activity`).
1. **Read-only knowledge queries**: Any agent can query the Archivist's knowledge base directly. The only permitted direct cross-agent call.

### Workflows and listeners

**Workflows** (registered in `apps/agents/src/mastra/index.ts`):
- `recorderWorkflow` — transcription + entity extraction
- `pmWorkflow` — task triage + risk scan
- `executeRoutineWorkflow` — cron-driven routines from the `routines` table
- `newsletterWorkflow` — multi-stage newsletter generation (RAG retrieval → Rex story selection → Charlie drafting → editorial review) with two human approval gates (suspend/resume). Launched on demand via Simon's `start_newsletter` tool or on a schedule via a `newsletter` routine; both call `startNewsletterRun`. Gates can be resolved from two channels: Signal replies via `signalListener` (see `listeners/newsletterGate.ts`), and the `/content` page, which writes the decision to `newsletter_runs.pending_decision` for `newsletterGateWebListener` to resume (see `listeners/newsletterGateWeb.ts`). On suspend, `startNewsletterRun` persists `gate_message` (+ `gate_draft_markdown` at gate 2) so the web UI has something to render. At every step (story picks, draft, hold, saved, no stories, failed) it also emails the approver — the team member whose Signal number the run notifies, else the whole team — through `deliverTeamEmail`, with a button into `/content` (`workflows/newsletter/gateEmail.ts`). A run started with `mailjetHandoff` (The Treasury Block's routine sets `mailjet_handoff`) then hands the saved issue to Mailjet as a **draft campaign only** — never sent, scheduled or tested from code; a person sends it in Mailjet — rendered by `workflows/newsletter/subscriberEmail.ts` (publication header, optional "From BTS" slot, the information-only notice, why-you-get-this and Mailjet's `[[UNSUB_LINK_EN]]`), then emails the approver that it's ready (`workflows/newsletter/mailjetHandoff.ts`, `lib/mailjet.ts`). The hand-off settings live on the `newsletter_runs` row so a resumed run still has them.

All other agents (Simon, Archivist, BA, Content Creator, Researcher, RM) are pure agents — no workflow file. The newsletter workflow also uses a dedicated internal **editorial** agent (`apps/agents/src/agents/editorial/`, exported as `editor`) that is NOT on Simon's roster and NOT in the `agent_activity.agent_name` CHECK — it is invoked only inside the workflow. The `market_report` routine likewise uses an internal **marketAnalyst** agent (`apps/agents/src/agents/marketAnalyst/`, exported as `marketAnalyst`) to write the email's ≤50-word intro — same internal status (not on Simon's roster, not in the CHECK), invoked only by the routine. The `news_curation` routine uses a third, **newsVerifier** (`apps/agents/src/agents/newsVerifier/`), to fact-check the digest intro against the curated stories — same internal status again, invoked only from `workflows/newsCurationVerify.ts`. All three are registered in `MODEL_SCOPES`, so they are still configurable from `/settings/models`.

**Listeners** (`apps/agents/src/listeners/`):
- `webDirectivesListener` — Supabase Realtime, web UI directives
- `signalListener` — polling loop for Simon's Signal number (also intercepts replies to suspended newsletter gates)
- `contentCreatorListener` — persists Charlie's draft outputs
- `pmListener` — picks up Petra's proposed actions
- `fastmailListener` — JMAP polling every 5 min, dispatches to Della (CRM email → `interactions`)
- `researchMailListener` — JMAP polling every 5 min of each account's research folder for paid email newsletters (`research+{slug}@<domain>`), routed by slug to a `source_type='email'` `news_sources` row, validated (sender allowlist + SPF/DKIM), HTML→markdown, and fed through the shared `ingestNewsItem` pipeline into `news_items`. Separate from `fastmailListener` — never creates `interactions` or dispatches to Della, and deliberately skips the CRM `shouldSkipEmail` filter (newsletters carry the bulk/List-Unsubscribe headers it drops on). See `apps/agents/src/listeners/researchMailListener.ts`.
- `contentEmbeddingListener` — keeps the `content_embeddings` RAG store in sync (embed-on-write + startup backfill) for the newsletter workflow
- `newsletterGateWebListener` — Supabase Realtime on `newsletter_runs`; resumes a suspended newsletter gate when the `/content` page writes a `pending_decision` (the web-side counterpart to the Signal gate path)
- `libraryBriefListener` — Supabase Realtime on `client_library_briefs`; drafts a Minute Library entry from a founder's brief (Charlie from the brief's sources only, then the copy check and Lex) into the `/compliance` queue as `lex_review`. Never publishes. See `apps/agents/src/workflows/libraryDraft/`.

### Capacity awareness

Simon checks for gaps before routing any directive: no agent for the task, missing tool on an existing agent, workload overload, or broken capability chain. When a gap is found, Simon surfaces what CAN/CANNOT be done and recommends alternatives. Gaps are logged to `capacity_gaps` and included in the morning briefing. See `docs/agents/simon.md` for the full spec.

-----

## Agent Roster

|Agent          |Mastra Type     |Spec                                         |Primary Domain                                                         |
|---------------|----------------|---------------------------------------------|-----------------------------------------------------------------------|
|Simon          |Agent           |`docs/agents/simon.md`                       |Orchestration, Signal interface, conflict detection, capacity awareness|
|Recorder       |Workflow + Agent|`docs/agents/recorder.md`                    |Transcription, entity extraction, CRM sync                             |
|Archivist      |Agent           |`docs/agents/archivist.md`                   |Knowledge management, hybrid search                                    |
|PM             |Workflow + Agent|`docs/agents/pm.md`                          |Projects, tasks, risk tracking                                         |
|BA             |Agent           |`docs/agents/ba.md`                          |Requirements analysis, clarification loops                             |
|Content Creator|Agent           |`docs/agents/content-creator.md`             |Content drafting, iteration, brand consistency                         |
|Researcher     |Workflow + Agent|`docs/agents/researcher-agent-spec.md`       |Web research, fact verification, URL ingestion, topic monitoring       |
|Della (RM)     |Agent           |`docs/agents/relationship-manager.md`        |CRM management, relationship health, pipeline advice                   |
|Margot         |Agent           |`docs/agents/margot.md`                      |Campaign strategy — turns an objective into a structured strategy and an ordered beat plan (Campaign Strategy workflow)|
|Lex            |Agent           |`docs/agents/compliance.md`                  |Compliance review — flags advice-framed content drafts; logs verdicts, never auto-approves|

**Agent vs Workflow**: Use Agent for open-ended judgment tasks; Workflow for deterministic pipelines; Hybrid where a pipeline has reasoning steps.

-----

## Approval Philosophy

Every agent starts with maximum guardrails. Write operations graduate: one-at-a-time → batch approval → autonomous (notified after). Read-only is always auto-approved. Emails and public content are ALWAYS human-approved — no graduation.

Implementation: approval state lives in `agent_activity.status`; the approve/reject handler is `apps/web/app/actions/approvals.ts`. PM's `requires_approval` boolean on tasks is the per-row gate.

-----

## Database (`packages/db`)

Schema changes go through the **Supabase CLI migration workflow**. `supabase/migrations/` is the execution source of truth, applied automatically on push to `main`. `schema.sql` is a human-readable reference only — do not execute it directly. See `packages/db/MIGRATIONS.md` for the full workflow.

Key principles:

- All agents log to `agent_activity` — this is the audit trail
- Use `source` columns to identify which agent created a record
- `extracted_data` JSONB fields follow shapes documented in agent specs
- RLS: authenticated team members can read/write everything (two-person team)
- Supabase client: `packages/db/src/client.ts` | Generated types: `packages/db/src/types/database.ts`
- RPC functions (graph traversal, semantic search): `packages/db/src/rpc/`
- Simon's capacity check uses `platform_capabilities` and `capacity_gaps` tables
- Fastmail sync uses `fastmail_accounts`, `fastmail_exclusions`, `fastmail_sync_state` tables

```bash
pnpm --filter @platform/db generate-types
```

-----

## Knowledge Layer

Three complementary query strategies (all within Supabase, wrapped as RPC in `packages/db`):

1. **pgvector**: Semantic similarity (HNSW on VECTOR(1536))
1. **Recursive CTEs**: Graph traversal on `knowledge_connections`
1. **Postgres FTS**: tsvector/tsquery on `knowledge_items.raw_content`

-----

## Naming Conventions

- **Packages**: `@platform/{name}`
- **Agent names in code**: camelCase (`simon`, `recorder`, `contentCreator`)
- **Tool names**: snake_case (`supabase_query`, `deepgram_transcribe`). Exception: auto-generated subagent delegation tools are `agent-<name>` (hyphen) — produced by Mastra from the `agents:` map, not by us.
- **Webhook routes**: `/webhooks/{service}`
- **Database tables**: snake_case, plural (`knowledge_items`)
- **TypeScript files**: camelCase for modules, PascalCase for components/classes
- **Env vars**: SCREAMING_SNAKE_CASE, prefixed by service (`TELNYX_API_KEY`)
- **Railway internal URLs**: `http://{service-name}.railway.internal:{port}`
- **Shared types**: live in `packages/shared` — do NOT duplicate between apps
- **Agent file paths vs exports**: doc specs use kebab-case (`docs/agents/content-creator.md`), code directories use camelCase (`apps/agents/src/agents/contentCreator/`), and the exported agent variable uses the persona name (`charlie`). Subagent delegation tools auto-generate as `agent-<persona>` (e.g. `agent-charlie`).

-----

## Key Files

|File                               |Purpose                                                                                                        |
|-----------------------------------|---------------------------------------------------------------------------------------------------------------|
|`schema.sql`                       |Consolidated schema — human-readable reference only (not executable; use `supabase/migrations/`)               |
|`supabase/migrations/`             |Migration files — applied sequentially via `supabase db push` (auto on push to `main`)                        |
|`packages/db/MIGRATIONS.md`        |Developer workflow for creating and applying migrations                                                        |
|`docs/DESIGN_BRIEF.md`             |**Legacy**, kept for history — invoke the `bts-design` skill instead. Anything the skill lacks gets added to the skill, not read from here|
|`docs/brand-voice.md`              |**Content source of truth** — tone, terminology, Bitcoin stance, banned words, content lengths, microcopy rules|
|`docs/schema-changes.md`           |Schema changelog — what changed from original and why                                                          |
|`docs/webhooks.md`                 |Webhook endpoint specs, payloads, authentication                                                               |
|`docs/agents/*.md`                 |Individual agent specifications                                                                                |
|`packages/db/src/types/database.ts`|Generated Supabase types                                                                                       |
|`packages/db/src/client.ts`        |Supabase client initialisation                                                                                 |
|`packages/db/src/rpc/vectorSearch.ts`, `fulltextSearch.ts`, `graphTraverse.ts`, `newsSearch.ts`|Knowledge query wrappers — use these instead of writing raw RPC calls                              |
|`packages/shared/src/types.ts`     |Shared TypeScript types and enums                                                                              |
|`packages/shared/src/prepare.ts`   |`/prepare` template parser, validator and the prohibited-conclusion blocklist. Three packages consume it; a second implementation would eventually disagree with this one about what a valid template is|
|`packages/shared/src/complianceDocument.ts`|Variable substitution for the Service Statement and anything else in `compliance_documents`. Fails closed: a body with one unresolved `{{placeholder}}` renders as nothing at all and names the missing keys, because a half-substituted document looks finished and is not. `apps/client/lib/serviceStatement.test.ts` checks the seeded body against it|
|`packages/shared/src/modelScopes.ts`|Registry of every agent and AI-using workflow step that can be model-configured via `/settings/models`. Add new entries here whenever you add an agent or an LLM-calling workflow step|
|`packages/signal/src/client.ts`    |Signal CLI HTTP client                                                                                         |
|`infra/signal-cli/README.md`       |Sidecar deployment and registration instructions                                                               |
|`apps/agents/vitest.config.ts`     |Fast unit/integration test suite for the agent server. `pnpm test` (root) or `pnpm --filter @platform/agents test`. All external services are mocked — no secrets required.|
|`apps/agents/test/`                |Shared Vitest helpers — `setup.ts` (env defaults), `mocks/supabase.ts` (chainable query-builder fake), `factories.ts` (webhook + JMAP + activity payload builders). Reuse these before inventing new fixtures.|
|`apps/agents/evals/`               |LLM-touching evals via Mastra's `runEvals` + `createScorer`. `pnpm --filter @platform/agents test:eval` (real LLM, on-demand, not in CI). Add new `*.eval.ts` files alongside `simon-routing.eval.ts`; share scorers via `evals/scorers/`.|

-----

## When Working On…

Read the relevant docs BEFORE writing code.

|Task                                                     |Read first                                                   |Why                                                                                           |
|---------------------------------------------------------|-------------------------------------------------------------|----------------------------------------------------------------------------------------------|
|Any UI component, page, or styling                       |Invoke `bts-design` skill                                    |Colours, typography, spacing, component specs, CSS tokens, accessibility rules, **mobile rules** — every UI change is checked at 375px and 320px (tap targets ≥44px, no horizontal scroll) before it is reported done|
|CSS tokens or custom properties                          |Invoke `bts-design` skill                                    |Canonical token names — do not invent new ones or use raw hex values                          |
|UI copy, empty states, labels, microcopy                 |`docs/brand-voice.md` → UI Microcopy Rules section           |Tone, action label patterns, banned phrases                                                   |
|Content drafts, Content Creator agent                    |`docs/brand-voice.md`                                        |Tone, terminology, banned words, Bitcoin stance, content lengths                              |
|Any agent (building, modifying, adding tools)            |`docs/agents/{agent-name}.md`                                |Triggers, capabilities, tools, schema deps, approval gates                                    |
|Simon specifically                                       |`docs/agents/simon.md`                                       |Conflict detection flow, capacity awareness, morning briefing spec                            |
|New agent or capability                                  |`docs/agents/simon.md` (capacity awareness) + `packages/shared/src/modelScopes.ts`|Update `platform_capabilities` when adding new capabilities. Also register the agent in `MODEL_SCOPES` so it appears in `/settings/models` and picks up DB-backed model overrides|
|Webhook handlers or external service integration         |`docs/webhooks.md`                                           |Payloads, authentication, handler logic                                                       |
|Database changes, new tables, migrations                 |`packages/db/MIGRATIONS.md` + `docs/schema-changes.md`       |Migrations in `supabase/migrations/` are the execution source of truth                        |
|Shared types or enums                                    |`packages/shared/src/types.ts`                               |Check if type already exists before creating                                                  |
|Supabase queries, RPC functions, vector/graph search     |`packages/db/src/rpc/`                                       |Check existing wrappers before writing raw queries                                            |
|Corporate research — the register, the ingest workflow, the pages|`docs/features/corporate-holdings/build-progress.md` first, then `corporate-research-spec.md`|The spec bundle was written without the repo to hand; build-progress records every name that moved and two pieces of its reference DDL that would have failed at run time. Three rules are enforced in the schema and must not be re-implemented in code: `holding_bases.comparable` gates aggregates, a trigger gates source class at write time, and no lookup keys on a ticker|
|Repository interfaces, a new data domain, `apps/web` data wiring|`docs/features/demo-app/repository-contract.md` + `docs/features/demo-app/build-progress.md`|Read models not tables, filtering pushed into the adapter, scoping at construction never in a signature, one contract suite both adapters pass|
|Anything in `apps/client` (Minute), the client tables, `/prepare`|`docs/features/client-app/build-progress.md` first, then `changelog.md`, then the spec docs|**BTS does not give financial advice and holds no AFS authorisation** — bundle 0.4.0 removed the licensing premise an earlier draft rested on, so any AFSL, AR, licensee or retail/wholesale language you find is stale and should go. Four rules must not be re-litigated in code: the write surface is exactly four methods (`acknowledgeDisclosure`, `recordGeneration`, `recordVisit`, `recordFeedback`) and none takes free text; composed subscriber prose never leaves the device; `/register` carries implementation facts and never outcome facts; and there is no service-role key in that app, ever. (A fifth, that a financial product's Directory card carried no anchor, went with the Directory in December 2026)|
|RLS policies, on any table|`supabase/migrations/20260910000000_rls_hardening.sql`|`is_team_member()` is the team predicate and `current_client_account_id()` the subscriber one. `audit_permissive_policies()` must return zero rows — a new table copying the old `auth.role()` or `USING (true)` pattern is how 114 policies accumulated unnoticed|
|Writing a `SECURITY DEFINER` function|`supabase/migrations/20261003020000_lock_security_definer_functions.sql`|`REVOKE … FROM PUBLIC` does **not** stop `anon`: Supabase grants EXECUTE on new `public` functions to `anon` and `authenticated` directly. Revoke `FROM anon` (and `authenticated` where needed) by name, and check `is_team_member()` inside anything a Minute subscriber's session must not reach — they are `authenticated` too. `packages/db/src/migrations.test.ts` fails on a definer function left callable by anon unless it is on its allowlist with a reason|
|Creating or redefining a database view|`supabase/migrations/20261003010000_views_security_invoker.sql`|Write it `WITH (security_invoker = true)`. Without it the view reads past RLS and `anon` can select it with the key in the browser bundle — all 33 views did until October 2026. `CREATE OR REPLACE VIEW` drops the option, so restate it on every redefinition, and give that migration a timestamp later than everything on `main`. `packages/db/src/migrations.test.ts` fails on any view left without it|
|Client-facing copy, or naming anything|`.claude/skills/bts-design/references/naming.md`|Three registers of the company name, the Minute lockup, the vernacular, and a prohibited word list that is longer than it looks — "advice", "advise", "recommend", "should", "best" and "signal" as a verb are all on it. "Financial adviser" and "financial planner" are restricted under s923C and BTS is neither|
|The Service Statement, the information-only notice, or the disclosure gate|`docs/features/client-app/compliance/service-statement.md` + `supabase/migrations/20260911010000_compliance_documents.sql` + `20260912050000_frozen_bodies.sql`|The gate serves a **Service Statement**, never an FSG — `doc_type`'s CHECK constraint rejects `fsg`, because publishing one would imply an authorisation BTS does not hold. The standing notice is an **information-only notice**, never a "general advice warning", which implies licensed general advice. The statement is seeded as a **draft** and its `{{variables}}` resolve from `company_profile` at render, so it cannot go active until that row is filled — and its text makes claims the app must keep true (no facility for personal circumstances, prose never transmitted, every fact carries a link), which `apps/client/lib/serviceStatement.test.ts` asserts. Documents and `/prepare` templates are edited from `/compliance` in `apps/web`, and **a published body is immutable** — `client_disclosures.document_version` and `prepare_generations.template_version` are denormalised copies recording what was acknowledged and what a pack was built from, so editing live text would leave both pointing at wording that no longer exists. A trigger enforces it; changing something live means cutting a new version. Editing a template body also clears its Lex review, because a review describes specific text|
|Anything touching Bitcoin terminology                    |`docs/brand-voice.md`                                        |Capital B = network/protocol, lowercase b = currency/unit                                     |
|Signal integration, Simon's messaging                    |`packages/signal/` + `infra/signal-cli/README.md`            |Client API and sidecar deployment                                                             |
|Fastmail accounts, exclusions, email review queue        |`apps/web/app/(app)/settings/integrations/fastmail/`         |Web UI for managing DB-stored accounts and exclusions                                         |
|Fastmail JMAP polling, email-to-interaction sync         |`apps/agents/src/lib/fastmailJmap.ts` + `apps/agents/src/listeners/fastmailListener.ts`|JMAP client, skip logic, contact matching, Della dispatch|
|Email newsletter ingestion (news feed, not CRM)          |`apps/agents/src/listeners/researchMailListener.ts` + `apps/agents/src/lib/newsletterExtract.ts` + `apps/agents/src/workflows/ingestNewsItem.ts`|Research-folder poll, plus-address routing, HTML→markdown, shared ingest pipeline. Spec: `docs/news-source-email-spec.md`|
|Newsletter links, tracking wrappers, subscriber tokens, the news reader|`packages/shared/src/newsUrl.ts` + `apps/agents/src/lib/urlClean.ts` + `docs/news-source-email-extraction-build-progress.md`|`newsUrl.ts` is the one definition of a tracking wrapper and a subscriber token, shared by ingest, `ArticleMarkdown` and the client app. Never store or render a URL it flags: unwrap or resolve it first (`urlClean.ts`), and filter or dedupe only on the real URL. Raw newsletter HTML lives in `news_item_raw`, which is team-only and never reaches a client read model. Fixtures in `apps/agents/test/fixtures/newsletters/` are synthetic, because the repository is public|
|News relevance scoring (Rex rubric)                       |`apps/agents/src/workflows/newsRubric.ts` + `newsExtract.ts`|3-dimension rubric (material/novelty/citation), structured output; shared by all news ingestion|
|News sources / feed web UI (incl. email sources)         |`apps/web/app/(app)/news/sources/` + `apps/web/app/actions/newsSources.ts` + `apps/web/lib/news/emailSource.ts`|Source CRUD, per-type form, inbound-address computation|
|Simon's routing logic or specialist registrations        |`apps/agents/evals/simon-routing.eval.ts` + `apps/agents/evals/simon-routing/fixtures.json`|Add a fixture row, then run `pnpm --filter @platform/agents test:eval` to spot-check routing accuracy (real LLM) before merging|
|Scheduled routines (cron-driven jobs)                    |`apps/agents/src/workflows/executeRoutineWorkflow.ts` + `routines` table|Routines run via Mastra's native scheduler — `executeRoutine` workflow is triggered per row in the `routines` table at the configured cron|
|New workflow step that calls an LLM                      |`packages/shared/src/modelScopes.ts` + `apps/agents/src/config/model.ts`|Register the step in `MODEL_SCOPES` (with `fallbackAgent` set) and wrap the `agent.generate(...)` call with `stepRequestContext('<workflow>.<step>')` so the step shows up in `/settings/models` and can override its owning agent|
|Trace recording, or the demo's replay surface             |`apps/agents/src/observability/traceRecorderProcessor.ts` + `packages/agent-traces/src/schema.ts`|The recorder is a second `SpanOutputProcessor`, off unless `TRACE_RECORDER_TRACE_ID` is set. Do NOT copy `VALID_AGENT_NAMES` from `agentActivityProcessor.ts` — it drops `lex` spans, and the compliance verdict is what the trace exists to show. Redaction runs on the way in, never as a cleanup pass|
|Logging / console output in `apps/agents`                |`apps/agents/src/lib/logger.ts`                              |Use `createLogger('<component>')` + `log.error({ err }, 'msg')` — never `console.*`. Single-line JSON to stdout so Railway parses each event as one entry (see Coding Behavior → Logging)|
|Adding an agent, workflow, listener or workspace package |`apps/agents/README.md` (agents/workflows/listeners), `apps/web/README.md` (routes), root `README.md` (packages, subsystems)|**Update the README in the same PR.** These inventories drift within weeks otherwise — a README review in Aug 2026 found 3 undocumented agents, 2 unregistered workflows, 8 missing listeners and a whole workspace package (`@platform/voice`) absent from every doc. Keep inventories next to the code they describe: per-app READMEs own their own lists, the root README links to them|
|Adding or moving a doc that others link to             |`node scripts/check-doc-links.mjs`                           |Relative links **and their `#section` anchors** in the entry-point and build-progress docs are CI-gated. Run the checker locally before pushing — it is offline and takes under a second|
|Citing another doc from a doc                          |`node scripts/check-doc-links.mjs`                           |Link to a section anchor (`./file.md#the-section-heading`), never a line number. Line numbers rot silently and cannot be checked; a renamed or deleted heading goes red. See `docs/features/demo-app/build-progress.md` for the house style|
|Finishing any change — before reporting it done, committing or opening a PR|Invoke the `steward` skill                              |It runs `.claude/skills/steward/scripts/steward.mjs` to list the docs this change obliges you to update, the inventory gaps it introduced and any retired framing in docs it touched, then you fix them in the same PR. If nothing is due it says so in one line. `/steward --all` audits the whole repo|

**If in doubt, read `docs/brand-voice.md`.** It's the most commonly needed reference after this file.

### Source of truth boundaries

|Topic                                            |Source of truth                                            |
|-------------------------------------------------|-----------------------------------------------------------|
|Visual identity, CSS tokens, component specs     |`bts-design` skill                                         |
|Brand voice, banned words, Bitcoin terminology   |`docs/brand-voice.md`                                      |
|Database schema                                  |`supabase/migrations/` (execution), `schema.sql` (reference)|
|Per-agent / per-step model selection             |`model_configs` table via `/settings/models`               |

If `docs/brand-voice.md` contains visual identity values (colours, hex codes), treat them as illustrative reference only — the implementation spec lives in the `bts-design` skill.
