# @platform/agents

The Mastra agent server. Runs Simon and the specialist agents, the deterministic workflows,
the long-lived listeners, and the three inbound webhooks. Deployed to Railway.

**Last updated:** 2026-08-11

## Getting started

```bash
# From the monorepo root
pnpm install
cp apps/agents/.env.example apps/agents/.env    # heavily commented — read it, don't skim
pnpm dev:agents                                 # or: pnpm --filter @platform/agents dev
```

`.env.example` is the reference for configuration. Each optional key documents what
degrades when it is unset, which matters here — most of them disable one ingestion path
rather than breaking the server.

Two settings worth knowing on day one:

- `SIGNAL_LISTENER_ENABLED=false` skips the Signal subscription on boot. Set it locally
  unless you have a registered number, or boot logs an authentication failure every poll.
- `CONTENT_EMBEDDING_LISTENER_ENABLED=false` and `VOICE_EMBEDDING_LISTENER_ENABLED=false`
  skip the startup embedding backfills, which otherwise spend OpenAI credits on every
  local boot.

## Layout

```
src/
  agents/          # One directory per agent — index.ts (+ tools.ts, workflow.ts for hybrids)
  workflows/       # Deterministic pipelines, registered and unregistered (see below)
  listeners/       # Long-lived loops: polling, Supabase Realtime, gate resumes
  webhooks/        # Telnyx, Zoom, Deepgram inbound handlers
  tools/           # Shared tool implementations (supabase, deepgram, signal, openai, youtube…)
  lib/             # Non-agent logic: JMAP, feeds, email rendering, indicators, findings, logger
  config/          # Model resolution (model.ts) and memory configuration (memory.ts)
  mastra/          # The Mastra instance — agent, workflow and API-route registration
  observability/   # Exporter wiring + span processors (agent_activity mirror, trace recorder)
  seeds/           # One-off seed scripts (seed:voice)
  scripts/         # One-off backfills (backfill:rechunk — turn-aware transcript re-chunk;
                   #   backfill:newsletter — newsletter body and link clean;
                   #   backfill:papers — seed the library papers register;
                   #   backfill:key-point-kinds — re-extract recent news key points
                   #   as new/background/opinion; dry run unless --apply;
                   #   backfill:key-point-asof — normalise key point asOf dates,
                   #   no LLM; dry run unless --apply)
evals/             # LLM-touching evals — real model calls, on demand, never in CI
test/              # Shared Vitest helpers: setup.ts, mocks/supabase.ts, factories.ts
assets/fonts/      # Bundled static TTFs + OFL licences for social image headline cards
                   #   (Playfair Display Bold, DM Sans SemiBold), read at runtime
```

## Agents, workflows, listeners — which is which

**Agent** — open-ended judgment. Give it tools and a system prompt and let it decide.
Specialists are registered on Simon's `agents:` map in `src/agents/simon/index.ts`, which is
what turns them into `agent-<name>` delegation tools.

**Workflow** — a deterministic pipeline, optionally with reasoning steps inside it. Two
kinds live here, and the difference trips people up:

- *Registered* workflows are on the Mastra instance in `src/mastra/index.ts` and can be
  triggered by the scheduler or by a tool: `recorder`, `pm`, `executeRoutine`,
  `pruneStorage`, `ecosystemScan`, `newsletter`, `researchIngest`, `paperResolve`, `strategy`,
  `variant`.
- *Unregistered* workflow modules are plain functions that routines and listeners call
  directly — the news pipeline (`ingestNewsItem`, `newsCuration*`, `newsDedup`,
  `newsRelevance`, `newsRubric`), `podcastIntel/`, `libraryAnswer/`, `libraryDraft/`, `socialPost/`. They
  are workflows in shape, not in registration, so they will not appear in Mastra's
  workflow list or the run history.

**Listener** — a long-lived loop started at boot. Either a poll (Signal, JMAP) or a
Supabase Realtime subscription.

### `papers/` — the library papers register

`src/workflows/papers/`. Finds peer-reviewed bitcoin research and resolves each work into
the `papers` register behind Minute's `/library/papers`. Spec:
[`library-papers-spec.md`](../../docs/features/client-app/library-papers-spec.md); build
notes and decisions:
[`library-papers-build-progress.md`](../../docs/features/client-app/library-papers-build-progress.md).

- **`paperResolve`** (registered, and `resolvePaper()` called directly by the watch): OpenAlex
  → Crossref → repository confirmation → the six source reconciliation rules → peer-review
  status → a deterministic relevance band → **Rex confirms the tier** (scope
  `paperResolve.confirm_relevance`, skipped for a clear exclude) → one
  `commit_paper_resolve` RPC. The access tier is never computed here: the database derives
  it from the copies written.
- **`paper_watch` routine** (`watch.ts`, daily, seeded inactive): runs every active
  `paper_watches` query from its high-water mark, resolves only works the register does not
  hold, and stops at `max_resolve_per_run`. A run that defers or fails anything leaves the
  mark where it was. `crossref_query` and `arxiv_category` watches have no runner yet and are
  reported as skipped.
- **`backfill:papers`** (`src/scripts/paperBackfill.ts`): the same watch with no high-water
  mark, resumable, with `--no-rex` for a cheap first pass.

Four things are load-bearing:

- **OpenAlex is the index, not the authority.** `reconcile.ts` corrects it before anything is
  written, and logs each correction as a `reconciled` event with its rule. Licences come only
  from OpenAlex, the publisher's Crossref deposit and the repository's own record, never from
  a web page (rule 6).
- **Nothing is matched on a title** (rule 5). No identifier, no resolve.
- **A draft is always its own record** (rule 4), committed after its published version so the
  `published_version_of` edge has something to point at.
- **`accessTier.ts` is a mirror for the eval, not a source of truth.** It and the SQL are both
  checked against the golden set; change one and the other's test goes red.

Needs `OPENALEX_API_KEY`. `evals/library-papers.eval.ts` runs the golden set against the real
APIs and Rex (network required).

### `researchIngest` — the corporate research pipeline

`src/workflows/researchIngest/`. Twelve steps over the corporate holdings register:
resolve → fetch → chunk and embed → split and admit → **extract (Rex)** → validate →
reconcile → **score (Rex)** → **classify (Lex)** → persist → **draft summary (Rex)** →
record run. Spec:
[`corporate-research-spec.md`](../../docs/features/corporate-holdings/corporate-research-spec.md),
amended by [`schema-ingest-spec.md`](../../docs/features/corporate-holdings/schema-ingest-spec.md).

Six things about it are load-bearing and easy to undo by accident:

- **`validateNumerics` is not a model call and must not become one.** Every figure an
  extraction claims is re-located in the source text arithmetically, and the whole event
  is held back if any figure is missing. A validator that can hallucinate is not a
  validator, and this step is the reason the rest of the pipeline can be trusted.
- **Deterministic before LLM.** Facts commit before anything narrates them, so a model
  being slow, down, or wrong costs a narration rather than a ledger. All three agent steps
  fall back to "nothing" rather than throwing.
- **Persist and stop; review happens on `/research`.** Nothing suspends. Every row a run
  writes or changes lands as a draft stamped with the run's id, and a person approves that
  run's rows from the record's page. The run is logged to `agent_activity` as `auto`, not
  `pending`, so it never appears in the generic approvals list, whose approve button
  would not touch the rows. A quiet run writes no draft, so it queues nothing.
- **Scheduled as the `research_ingest` routine.** `run.ts` runs the workflow once per
  record that is not retired, in sequence. It then emails the team, through the shared
  `deliverTeamEmail` transport, the records left draft rows (`sendReviewQueueDigest`).
  Nothing is sent on a week where nothing is waiting. The routine is seeded inactive,
  and is switched on from `/routines`.
- **The extractor reads only what the ledger accepts.** An SEC filing (venue `sec`) is
  split on its item headings by `edgarSections.ts` — string work, never a model — and each
  item stored in `research_document_sections` with its own class; other documents are read
  whole. Only units whose class is in `field_source_classes` for `ledger_event` reach Rex,
  and each event cites the section it came from. The source-class trigger raises rather
  than skipping, so one event from a news article or an MD&A would otherwise fail the
  whole commit.
- **Event keys are computed, not asked for.** `naturalKey.ts` builds
  `<slug>:<code>:<date>` from the record; a key that varied between runs would duplicate
  ledger rows on reconcile.
- **Persist goes through the `commit_research_ingest` RPC.** PostgREST has no
  transactions, and four sequential inserts can half-succeed — leaving events committed
  with the classifications that gate them missing.
- **The summary draft is inert.** For a record with no `client_summary`, Rex drafts one
  from implementation facts only (never `curator_notes`), filtered by `summaryDraft.ts`
  for the prohibited words and the `restricted_metrics` table, and retried once if the
  filter refuses it. It lands in the team-only `research_summary_drafts` table, never in
  `client_summary`, until a person clears it from the record's page.

It resolves registered documents to URLs; it does **not** discover them. Discovery is
reportWatch's job: a `report_watch` source bound to a research company
(`news_sources.research_company_id`, EDGAR only) registers the filings it finds in
`research_documents` through `lib/reportWatch/registerFiling.ts`, on the daily
`report_watch_scan` routine. Every other venue is still registered by hand. No venue announcement-URL
templates ship: set `RESEARCH_PDF_BASE_<VENUE>` (with `{id}` for the announcement id) to
configure one, and a venue without a configured base resolves as unresolved rather than
being sent to a guessed address.

| Listener | Kind | What it does |
|---|---|---|
| `signalListener` | Poll | Simon's Signal number. Also intercepts replies that resolve a suspended newsletter gate. |
| `fastmailListener` | Poll (5 min) | CRM mail — Inbox/Sent → `interactions` → dispatches Della |
| `researchMailListener` | Poll (5 min) | Research folder → paid email newsletters → `news_items`. Never creates `interactions`. Bodies are cleaned on the DOM (`lib/emailClean.ts`) and the raw HTML kept in `news_item_raw`; followed links are resolved to their real URL (`lib/urlClean.ts`) and filtered on it before any fetch. Spec: [`news-source-email-extraction-spec.md`](../../docs/news-source-email-extraction-spec.md) |
| `webDirectives` | Realtime | Directives issued from the web UI |
| `newsletterGateWeb` | Realtime | Resumes a suspended newsletter run when `/content` writes a decision |
| `newsletterStats` | Poll (15 min) | Saves sent issues' Mailjet figures (hourly for a week, then daily for a month) and joins and leaves on the newsletter list |
| `strategyGateWeb` / `variantGateWeb` | Realtime | The same pattern for the campaign workflows |
| `contentCreatorListener` | Realtime | Persists Charlie's draft output |
| `pmListener` | Realtime | Picks up Petra's proposed actions |
| `podcastActionListener` | Realtime | Retry / Deepgram decisions from the podcast triage page |
| `libraryQuestionListener` | Realtime | Claims pending `library_questions` and runs `libraryAnswer` |
| `libraryBriefListener` | Realtime | Claims pending `client_library_briefs` and runs `libraryDraft`: Charlie drafts a Minute Library entry from the brief's sources, then the copy check and Lex, into the `/compliance` queue |
| `socialPublishListener` | Realtime | Publishes approved social variants |
| `contentEmbeddingListener` | Realtime + backfill | Keeps `content_embeddings` in sync for newsletter RAG |
| `voiceEmbeddingListener` | Realtime + backfill | Keeps the brand-voice embedding store in sync |
| `complianceRecheck` | Realtime | Re-runs Lex when a variant's copy is edited |
| `feedbackDistillListener` | Realtime | Distils director feedback into reusable guidance |
| `marketReportFeedbackListener` | Realtime | The same loop for market reports |
| `contentImageRequestListener` | Realtime + 5-min sweep | Founder image actions from `/content/[id]` (`content_image_requests`): regenerate, render with an edited brief, re-check alt text, and `recompose` (rebuild a headline card's platform cards from the stored art with new words: no render, Lex re-checks the headline). Fails requests left `working` |
| `briefHeadlinesRerunListener` | Realtime + 5-min sweep | "Run Lex again" on `/news/daily` (`brief_headline_rerun_requests`): redoes a pending Brief headlines edition from the editor's picks after a run that found the model out of credit. Fails requests left `working` |

## Webhooks

Three inbound routes, registered as `apiRoutes` on the Mastra server. Payloads and
authentication are specced in `../../docs/webhooks.md`.

| Route | Trigger |
|---|---|
| `POST /webhooks/telnyx` | Phone recording ready (HMAC verified) |
| `POST /webhooks/zoom` | Video recording ready |
| `POST /webhooks/deepgram` | Transcription complete (multichannel) |

All three feed the Recorder workflow.

## Testing

```bash
pnpm --filter @platform/agents test         # fully mocked, ~2s, no secrets
pnpm --filter @platform/agents typecheck    # both are red-gates on CI
pnpm --filter @platform/agents test:eval    # real LLM calls — on demand, NOT in CI
```

Run the first two before opening a PR; `.github/workflows/test.yml` gates on both.

Put a `*.test.ts` next to the module. Reuse `test/mocks/supabase.ts` (a chainable
query-builder fake) and `test/factories.ts` (webhook, JMAP and activity payload builders)
rather than building one-off fixtures — new tests that hand-roll a Supabase mock tend to
mock a shape the real client does not have.

Run the evals after changing Simon's routing, a specialist registration, or any system
prompt. They cost real tokens, which is why they are opt-in.

## Logging

Never use `console.*` in `src/`. Railway splits multi-line stderr into one "error" entry
per line, so a stack trace becomes forty unrelated-looking errors.

```ts
import { createLogger } from '<rel>/lib/logger.js';
const log = createLogger('<component>');

log.info({ rowId }, 'dispatch received');   // structured fields in the object
log.error({ err }, 'dispatch failed');      // { err } carries the stack on one JSON line
```

The message is a short static string, not an interpolated sentence — that is what makes
the logs groupable. `authorization`, `apikey` and `token` are auto-redacted. For
message-only logging that must not dump a raw object, use `describeError(err)` from the
same module.

## Adding things

**A new agent:** create `src/agents/<name>/`, implement `tools.ts` and `index.ts`, register
it on Simon's `agents:` map (or leave it off if it is internal to one pipeline), add a row
to `platform_capabilities` so Simon can route to it, register it in `MODEL_SCOPES`
(`packages/shared/src/modelScopes.ts`) so it appears in `/settings/models`, add it to the
`agent_activity.agent_name` CHECK if it writes activity rows, write a spec in
`../../docs/agents/<name>.md`, and add a fixture to `evals/simon-routing/fixtures.json`.

**A workflow step that calls an LLM:** register it in `MODEL_SCOPES` with `fallbackAgent`
set, and wrap the `agent.generate(...)` call with `stepRequestContext('<workflow>.<step>')`
so the step can override its owning agent's model.

**A span processor:** implement `SpanOutputProcessor` in `src/observability/` and register it
in the `spanOutputProcessors` array in `src/mastra/index.ts`. Two exist:
`AgentActivitySpanProcessor` mirrors spans into the `agent_activity` audit table, and
`TraceRecorderProcessor` records one run into a `TraceBundle` for the public demo — the latter
off unless `TRACE_RECORDER_TRACE_ID` names the run to capture. Do **not** copy
`VALID_AGENT_NAMES` from the activity processor into a new one: it silently drops spans whose
agent is not in its list, `lex` included.

**Anything Mastra-shaped:** verify the API against the installed version rather than from
memory — invoke the `mastra` skill, or read `node_modules/@mastra/core/dist/docs/`.

## Deployment

Railway, per `railway.toml`: Docker build via `Dockerfile`, `mastra build` bundling to
`.mastra/output/`, health check on `GET /health`, restart on failure up to 3 times.

The start command sets `--max-old-space-size=512` deliberately — V8 otherwise auto-sizes to
around 256 MB, which is where the recurring OOM crashes hit. Keep it below the container's
memory limit or the OS OOM-killer replaces a recoverable heap error with a SIGKILL.
`railway.toml` carries the full reasoning, as does the `bundler` block in
`src/mastra/index.ts` for the packages that must stay external to the bundle.

`mastra build` bundles source only, so loose files are copied by the `Dockerfile`: `docs/`
(brand voice) and `apps/agents/assets/` → `/app/assets`. The social image headline cards
(`workflows/socialPost/headlineCard.ts`) read their fonts from `assets/fonts/` beside the
source in development and from `/app/assets/fonts` in production. The type is drawn as SVG
paths with `opentype.js`, so the container needs no fontconfig or system fonts. If the fonts
cannot be read, the run renders the image-only card instead; it never fails on them.
