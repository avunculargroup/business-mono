# Cite a finding into a pack

**Status:** Ready to build.
**Last updated:** 2026-12-12
**Parent:** [edition and navigation spec](./edition-navigation-spec.md), Phase 2 item 4.
**Builds on:** Cite in a pack, from `/register` (`apps/client/app/(app)/register/[slug]/CiteInAPack.tsx`).

---

## Summary

A finding on the Brief, or on a past edition, can be cited into a pack in progress, the same way
a register fact can. It lands in the template section that declares the new key
`accepts_findings: true`, and it carries its figures and its source with it.

Signals are not in scope. They carry compliance classes, some solvency-adjacent, and need their
own rule on what a pack may quote. They follow once findings are in production.

## Decisions

| Decision | Reason |
|---|---|
| A new template key, `accepts_findings`, separate from `accepts_citations` | `accepts_citations` marks the precedent section: how other entities implemented this. A market finding is not precedent. In the board paper it belongs in `market-context`. |
| At most one section per template sets `accepts_findings` | The same rule as `accepts_citations`, for the same reason: a cited finding needs one definite home, and the cite action and the export must agree on it. |
| No migration changes a template | Published template bodies are immutable. The board paper gets the key in a new version cut from `/compliance`, which goes through Lex review before it can be active. Until then no pack accepts findings and the cite action says so. |
| A pack carries the finding's headline, evidence, date and source. Not its detail | The headline and evidence rows are the measurement. The detail is the Brief's explanatory sentence ("The persistence is the story, not the level"), which reads as commentary once it sits in a board paper under the author's name. |
| A finding with no source is not citable | A pack's provenance appendix is what lets a reader check the argument. A finding the Brief shows as "Source not attached" would enter it with nothing to check. |
| Stored locally, like every other citation | Which findings a subscriber chose is part of the argument they are building. Same IndexedDB database, a new object store, nothing transmitted. |

## Template format

```
::section id=market-context
prompt: >
  What context does the board need about current conditions, and what
  period are you asking them to consider?
why: >
  …
facts: [btc_spot_aud, btc_realised_vol_90d, au_cash_rate]
accepts_findings: true
::
```

- `ParsedSection.acceptsFindings` in `packages/shared/src/prepare.ts`; `validateTemplate` rejects
  more than one.
- `TemplateSection.acceptsFindings` in `packages/data/src/repositories/client.ts`. Both adapters
  already hand the parsed sections through, so neither changes.

## Local store

`apps/client/lib/prepare/store.ts`, database version 3:

```ts
interface StoredFindingCitation {
  id: string;          // `${packId}:${briefId}:${findingId}`
  packId: string;
  briefId: string;
  briefDate: string;   // YYYY-MM-DD, the edition it came from
  finding: Finding;    // whole, as served
  citedAt: string;
}
```

- `StoredPack.acceptsFindings?`, copied from the template when the pack opens, as
  `acceptsCitations` is.
- `WorkingCopy` goes to version 3 and carries `findingCitations`. Import accepts 1 to 3.

## Surfaces

- **Finding cards** (`components/edition/Edition.tsx`, on `/` and `/editions/[date]`) gain
  **Cite in a pack** beside the source line. Same menu as the register: packs in progress whose
  template accepts findings, a tick on those already holding it, select again to remove. No such
  pack: "No pack to cite into", with a title saying a board paper with a market-context section
  takes findings. A finding without a source shows no action.
- **Pack editor** (`/prepare/[slug]`): the `accepts_findings` section lists "Findings cited from
  the Brief (n)", each with its headline, edition date and a Remove action.
- **Export** (`lib/prepare/compose.ts`): in that section, a table of cited findings (finding,
  evidence, as at, source). In the provenance appendix, "Cited from the Brief", with basis,
  edition date and cited date, and a line saying these were selected by the author from the
  Brief and were not bound by the template.

## Must not change

- Register citations: storage, rendering and export.
- `prose.test.ts`: the store holds no transport.
- Published template bodies.

## Build sequence

1. Shared parser and validator, with tests; contract type.
2. Store (version 3, new object store, working copy version 3), with tests for upgrade and
   import of a version 2 copy.
3. Compose, with tests for the section block and the appendix.
4. The cite action on finding cards, and the pack editor list, with component tests.
5. Check at 320px.

After merge: cut board paper 1.1 in `/compliance` with `accepts_findings: true` on
`market-context`, put it through Lex review and publish it.
