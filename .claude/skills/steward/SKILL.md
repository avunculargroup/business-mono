---
name: steward
description: Keeps business-mono's docs in step with its code. Run it at the end of every change in this repo, before reporting work done, committing or opening a PR, and on /steward for a whole-repo docs audit. Covers CLAUDE.md, the READMEs, docs/README.md, agent specs, schema.sql and schema-changes.md, build-progress logs, the bts-design token copy, and retired AFSL/AR framing.
user-invocable: true
---

# Steward

Docs in this repo drift within weeks. The August 2026 README review found three undocumented
agents, two unregistered workflows, eight missing listeners and a whole workspace package absent
from every doc. That review fixed it once. The steward keeps it fixed, by catching drift in the
change that causes it, when the fix is one line, rather than in a review months later.

It works the way the platform does: the deterministic part runs first and decides **what to
look at**, then you decide **what to write**. Don't skip the script and edit docs from memory.

## Modes

- **Change mode** (default). At the end of every change, before you say it is done, commit or
  open a PR. Looks only at what this branch and working tree changed.
- **Audit mode**: `/steward --all` or "steward audit". Looks at the whole repo. Use it when
  Chris asks, or after a large merge.

## 1. Run the script

```bash
node .claude/skills/steward/scripts/steward.mjs          # change mode, base = merge-base with origin/main
node .claude/skills/steward/scripts/steward.mjs --all    # audit mode
```

Add `--base <ref>` to compare against something else, and `--json` for structured output. It
reads git and the filesystem only. It is offline and never edits anything.

It reports four things:

| Section | Meaning |
|---|---|
| **Obligations** | A changed path matched a rule in `doc-map.json`, so a doc should have moved with it. `done` means this change already touched that doc; `OPEN` means it hasn't. Kinds: `update` (the doc must reflect the change), `reference` (check its claims are still true), `log` (append a dated entry if this change moves that build on). |
| **Inventory gaps** | An agent, listener, registered workflow, package or route that exists in code but isn't mentioned in the doc that owns its inventory. In change mode, only gaps this change introduced. |
| **Stale premises** | Lines in maintained docs that still carry a retired framing. In change mode, only in docs this change touched. |
| **Guarded docs edited** | You changed an append-only or point-in-time doc. Confirm you appended, not rewrote. |

## 2. Work each finding

**Open obligation.** Open the doc, find the section that covers what you changed, and decide
which of these it is:
- *Needs an edit.* Make it, in this change.
- *Already true.* The doc covers it at a level your change didn't disturb. Leave it.
- *Not applicable.* Say why in one line, e.g. "test-only change, build not moved".

A false positive is still an answer. Don't edit a doc just to turn an obligation green.

**Inventory gap.** Add the item to the owning doc's existing list, in that list's shape (table
row, bullet, code-tree comment). Read the code first: what it does, how it's triggered, and
whether it's registered. Agent names follow `docs/agent-naming-spec.md`: confirm the persona
from the `export const <persona> = new Agent(` line, not from memory.

**Stale premise.** The licensing framing is retired. BTS gives no financial advice, holds no AFS
licence and is not an Authorised Representative, and bitcoin is not a financial product. That
is why the platform states facts and never conclusions. When you rewrite a line:
- Keep what the line was really saying (e.g. Lex still classifies drafts and still never
  auto-approves). Only the reason changes.
- Check replacement wording against the prohibited list in
  `.claude/skills/bts-design/references/naming.md` ("advice", "recommend", "should" and others).
- Never "fix" a stale premise in agent prompts, code or seeded database rows from here. Changing
  a prompt changes behaviour, so it's its own change. Flag it in the report instead.

**Guarded doc.** Logs take new entries and never have old ones rewritten.
`docs/schema-changes.md` and `changelog.md` files are newest first, so a dated entry goes at
the top, under the file's preamble. `build-progress.md` files are arranged by topic, not date,
so an entry goes in the section it belongs to. Reviews and `docs/DESIGN_BRIEF.md` are never
edited.

## Rules for doc edits

1. **One home per fact.** Per-app READMEs own their inventories (agents README: workflows and
   listeners; web and client READMEs: routes). The root README owns packages, the agent roster
   and subsystems, and links to the rest. CLAUDE.md carries conventions, not inventories. If
   you're about to copy a table, link to it instead. Report existing duplication; don't merge
   it unless asked.
2. **Respect the genre** (`docs/README.md`, "How to read a doc's status"). Source-of-truth docs and
   agent specs are maintained. Feature specs are not rewritten after the fact: their *Draft*
   label means "not re-reviewed", so leave it. Logs are append-only. Reviews are frozen.
3. **Surgical.** In change mode, fix only drift this change caused, plus stale lines in docs you
   are already editing. Everything else goes under "Seen, not touched". In audit mode, fix
   mechanical drift across maintained docs, and list anything that needs a judgement (which doc
   supersedes which, whether a feature is live) as a question for Chris rather than guessing.
4. **Describe the code, not the spec.** Read what you're documenting. Where the code departed from
   its spec, the doc describes the code and the feature's build-progress log records the
   departure and why.
5. **Cite section anchors, never line numbers** (`./file.md#the-heading`). Line numbers rot
   silently; a broken anchor goes red in CI.
6. **Voice.** Plain, Australian spelling, the register of the doc you're in. No stock phrases,
   no "not X but Y" constructions, no marketing.

## 3. Verify

```bash
node scripts/check-doc-links.mjs                       # CI-gated: relative links and #anchors
node .claude/skills/steward/scripts/steward.mjs        # every obligation now done or explained
```

If you touched design tokens: `pnpm --filter @platform/web test globals`. If you touched the
steward itself: `node --test .claude/skills/steward/scripts/steward.test.mjs`.

## 4. Report

**The quiet path is mandatory.** If the script printed "Nothing to do. Docs in step.", say one
line, `Steward: docs in step.`, and stop. Don't go looking for edits to make.

Otherwise, give a short block in your reply and put the same block in the PR description:

```
Steward
Updated: apps/agents/README.md (listener inventory: fooListener)
Checked, still true: CLAUDE.md import rules
Not applicable: docs/features/client-app/build-progress.md (test-only change)
Seen, not touched: README.md, Lex row still says "AFSL/AR" (pre-existing)
After merge: pnpm --filter @platform/db seed:brand-voice
```

Leave out any line that has nothing in it.

## Maintaining the steward

- `doc-map.json` is the rule set, and the script reads it. When a CLAUDE.md "When Working On…"
  row creates a new doc obligation, add a rule whose `why` names the doc the obligation came
  from. Use `inventories` for a new code-owned list, and `stalePremises` (with a `correctedIf`
  negation pattern) for a newly retired framing.
- Run the tests after any change, then break the new rule deliberately and confirm a test goes
  red. A green suite on its own proved nothing once already in this repo (see the
  conformance-suite note in CLAUDE.md).
- A false positive means fixing the rule. Never reword a doc to dodge the pattern.
