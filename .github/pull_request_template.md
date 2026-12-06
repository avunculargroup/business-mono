<!--
Delete any section or checklist that doesn't apply. Unticked boxes in a
section you kept mean "not done", so either do it or say why.
-->

## What and why

<!-- One or two sentences on what changes and the problem it solves. -->

## Evidence

<!-- What this decision traces to: a spec, a dossier, a production result
(agent_activity / content_items row ids), or an existing pattern in the repo. -->

- Spec / handoff:
- Evidence:

## Scope

- [ ] `apps/web` (HQ)
- [ ] `apps/agents` (Mastra, Railway)
- [ ] `apps/client` (Minute)
- [ ] `apps/demo`
- [ ] Database (migrations, views, RLS, triggers)

## How it was checked

<!-- What you ran or looked at. For agent work, name the live rows you
inspected, e.g. agent_activity ids or a sample of content_items. -->

---

### Database

- [ ] Migration included and runs cleanly against a copy of current schema
- [ ] New tables have RLS on; internal access uses `is_team_member()`, never `auth.role() = 'authenticated'`
- [ ] Minute subscribers can't reach anything internal through this change
- [ ] Raw series stored, derived metrics computed in views
- [ ] No ticker used as a key
- [ ] Source class gated at ingest by trigger, not app code

### Agents and workflows

- [ ] Workflow vs Agent choice stated, with the reason
- [ ] Facts computed and committed before any LLM step; narrators get structured finding rows, not raw series
- [ ] Generation inputs stored (prompt, model, version, cost, variable values)
- [ ] Every action logs to `agent_activity`
- [ ] Quiet path handled: nothing material means saying so, not padding
- [ ] Human approval is a suspend/resume step or review queue, not a follow-up
- [ ] Checked installed Mastra docs (`node_modules/@mastra/core/dist/docs/`) for any API used

### Anything client-facing

- [ ] Promotion passes the Lex compliance gate
- [ ] Copy states facts, not conclusions or advice
- [ ] Curator notes and provenance carried through, absences shown as absences

### UI

- [ ] Follows `.claude/skills/bts-design/`
- [ ] Delta colours neutral (no green-up / red-down); gold only for freshness
- [ ] No up-and-to-the-right imagery

### Demo

- [ ] Only wholly fictional entities (anonymised real ones don't count)

### General

- [ ] Test next to every new utility
- [ ] No secrets or real client data in code, fixtures or screenshots

---

## Deploy and rollback

<!-- Env vars to add (Vercel / Railway), deploy order, backfills to run,
and how to back it out if it misbehaves in production. -->

## Screenshots

<!-- UI changes, or a sample of generated output. -->
