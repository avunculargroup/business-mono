'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AbsentFact,
  CompanyIdentity,
  Fact,
  LawItem,
  PrepareTemplate,
  TemplateSection,
} from '@platform/data';
import { composePack, packProgress } from '@/lib/prepare/compose';
import { lawChange, lawIndex } from '@/lib/prepare/lawChanges';
import {
  exportWorkingCopy,
  getPack,
  getSnapshot,
  importWorkingCopy,
  listCitations,
  listFindingCitations,
  listLawCitations,
  listResponses,
  removeCitation,
  removeFindingCitation,
  removeLawCitation,
  responseKey,
  savePack,
  saveResponse,
  saveLawCitation,
  saveSnapshot,
  type StoredCitation,
  type StoredFindingCitation,
  type StoredLawCitation,
  type StoredPack,
  type StoredResponse,
  type WorkingCopy,
} from '@/lib/prepare/store';
import { Freshness } from '@/components/Freshness';
import { LawStanding } from '@/components/LawStanding';
import styles from '../prepare.module.css';

/**
 * The interview.
 *
 * Not a form and not a wall of headings. Each step is a **line of enquiry** and
 * shows four things: the question, why a board or auditor asks it, the bound
 * facts as labelled blocks, and a text field. It should feel like being
 * interviewed by someone competent rather than handed a template.
 *
 * Everything typed here goes to IndexedDB on blur and on a debounce, and
 * nowhere else. There is no save button, no unsaved-changes modal, and no
 * network call in this file — `lib/prepare/prose.test.ts` asserts the last of
 * those over the source.
 *
 * The one thing that leaves is `onExport`, a server action the page binds to
 * the template slug before handing it down. It is called with no arguments, so
 * an export tells the server *that* a pack went out and nothing about what it
 * said. `lib/usage.test.ts` asserts the call carries nothing.
 */
export function PackEditor({
  template,
  facts,
  absent,
  factsFetchedAt,
  identity,
  informationNotice,
  initialPackId,
  lawCurrent = null,
  onExport,
}: {
  template: PrepareTemplate;
  facts: Fact[];
  absent: AbsentFact[];
  factsFetchedAt: string;
  identity: CompanyIdentity | null;
  informationNotice: string;
  initialPackId?: string;
  /**
   * The whole published law and rulings list for this edition, so a cited
   * entry whose standing has moved can say so. The list is read whole, and
   * compared here on the device, so nothing tells the server what a pack
   * cites. Null when it was not read.
   */
  lawCurrent?: LawItem[] | null;
  onExport?: () => Promise<void>;
}) {
  const [pack, setPack] = useState<StoredPack | null>(null);
  const [responses, setResponses] = useState<Map<string, StoredResponse>>(new Map());
  const [citations, setCitations] = useState<StoredCitation[]>([]);
  const [findingCitations, setFindingCitations] = useState<StoredFindingCitation[]>([]);
  const [lawCitations, setLawCitations] = useState<StoredLawCitation[]>([]);
  const current = useMemo(() => lawIndex(lawCurrent), [lawCurrent]);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  // Open the named pack, or start one. Creating on open rather than on first
  // keystroke means a subscriber who types one sentence and closes the tab
  // still has a pack when they come back.
  useEffect(() => {
    let cancelled = false;

    async function open() {
      const id = initialPackId ?? crypto.randomUUID();
      const existing = initialPackId ? await getPack(initialPackId) : undefined;

      const now = new Date().toISOString();
      const acceptsFindings = template.sections.some((section) => section.acceptsFindings);
      let opened: StoredPack = existing ?? {
        id,
        templateSlug: template.slug,
        templateVersion: template.version,
        artefactType: template.artefactType,
        title: template.title,
        status: 'in_progress',
        // Copied from the template so /register can offer this pack — or not —
        // without loading templates.
        acceptsCitations: template.sections.some((section) => section.acceptsCitations),
        acceptsFindings,
        createdAt: now,
        updatedAt: now,
      };

      if (!existing) await savePack(opened);
      // Refreshed on every open rather than only at creation, so a pack started
      // before its template gained a findings section is offered on the Brief
      // once it is next opened.
      else if (Boolean(existing.acceptsFindings) !== acceptsFindings) {
        opened = { ...existing, acceptsFindings };
        await savePack(opened);
      }

      const stored = await listResponses(opened.id);
      const snapshot = await getSnapshot(opened.id);
      const cited = await listCitations(opened.id);
      const citedFindings = await listFindingCitations(opened.id);
      const citedLaw = await listLawCitations(opened.id);

      // Snapshot the facts the first time a pack is opened, so a refresh later
      // has something to diff against. Facts refresh; prose persists.
      if (!snapshot) {
        await saveSnapshot({ packId: opened.id, fetchedAt: factsFetchedAt, facts });
      }

      if (cancelled) return;
      setPack(opened);
      setResponses(new Map(stored.map((response) => [response.sectionId, response])));
      setCitations(cited);
      setFindingCitations(citedFindings);
      setLawCitations(citedLaw);
    }

    open().catch(() => {
      // IndexedDB unavailable. The page stays readable and nothing is
      // persisted, which is better than a blank screen with no explanation.
      if (!cancelled) setPack(null);
    });

    return () => {
      cancelled = true;
    };
  }, [initialPackId, template, facts, factsFetchedAt]);

  const persist = useCallback(
    async (sectionId: string, body: string, skipped: boolean) => {
      if (!pack) return;

      const response: StoredResponse = {
        id: responseKey(pack.id, sectionId),
        packId: pack.id,
        sectionId,
        body,
        skipped,
        updatedAt: new Date().toISOString(),
      };

      await saveResponse(response);
      await savePack({ ...pack, updatedAt: response.updatedAt });

      setResponses((current) => new Map(current).set(sectionId, response));
      setSavedAt(response.updatedAt);
    },
    [pack],
  );

  if (!pack) {
    return (
      <p className={styles.localNotice}>
        This browser will not let Minute store anything on the device, so a pack cannot be
        started here. Private browsing and blocked site data are the usual causes.
      </p>
    );
  }

  const progress = packProgress(template, responses);

  return (
    <>
      {/* Counts, never a percentage. A percentage implies the document is a
          task to be finished rather than a piece of thinking to be done. */}
      <p className={styles.progress}>
        {progress.answered} of {progress.total} lines of enquiry addressed
        {progress.skipped > 0 ? `, ${progress.skipped} skipped` : ''}
        {savedAt ? ` · saved ${savedAt.slice(11, 16)}` : ''}
      </p>

      {template.sections.map((section) => (
        <Enquiry
          key={section.id}
          section={section}
          facts={facts.filter((fact) => section.facts.includes(fact.key))}
          absent={absent.filter((fact) => section.facts.includes(fact.key))}
          // Every citation lands in the one section that declared
          // accepts_citations. The validator guarantees there is at most one.
          citations={section.acceptsCitations ? citations : []}
          // Likewise the one section that declared accepts_findings.
          findingCitations={section.acceptsFindings ? findingCitations : []}
          // Law lands beside register facts, in the precedent section.
          lawCitations={section.acceptsCitations ? lawCitations : []}
          lawCurrent={current}
          response={responses.get(section.id)}
          onPersist={persist}
          onUncite={async (id) => {
            await removeCitation(id);
            setCitations((current) => current.filter((citation) => citation.id !== id));
          }}
          onUnciteFinding={async (id) => {
            await removeFindingCitation(id);
            setFindingCitations((current) => current.filter((citation) => citation.id !== id));
          }}
          onUnciteLaw={async (id) => {
            await removeLawCitation(id);
            setLawCitations((cited) => cited.filter((citation) => citation.id !== id));
          }}
          onRefreshLaw={async (citation, now) => {
            // The entry as it stands now, cited from today. The words written
            // around it stay the author's to revisit.
            const next = { ...citation, item: now, citedAt: new Date().toISOString() };
            await saveLawCitation(next);
            setLawCitations((cited) => cited.map((one) => (one.id === next.id ? next : one)));
          }}
        />
      ))}

      <Toolbar
        pack={pack}
        template={template}
        responses={responses}
        facts={facts}
        absent={absent}
        factsFetchedAt={factsFetchedAt}
        identity={identity}
        informationNotice={informationNotice}
        citations={citations}
        findingCitations={findingCitations}
        lawCitations={lawCitations}
        lawCurrent={current}
        {...(onExport ? { onExport } : {})}
      />
    </>
  );
}

function Enquiry({
  section,
  facts,
  absent,
  citations,
  findingCitations,
  lawCitations,
  lawCurrent,
  response,
  onPersist,
  onUncite,
  onUnciteFinding,
  onUnciteLaw,
  onRefreshLaw,
}: {
  section: TemplateSection;
  facts: Fact[];
  absent: AbsentFact[];
  citations: StoredCitation[];
  findingCitations: StoredFindingCitation[];
  lawCitations: StoredLawCitation[];
  lawCurrent: ReadonlyMap<string, LawItem> | null;
  response: StoredResponse | undefined;
  onPersist: (sectionId: string, body: string, skipped: boolean) => Promise<void>;
  onUncite: (id: string) => Promise<void>;
  onUnciteFinding: (id: string) => Promise<void>;
  onUnciteLaw: (id: string) => Promise<void>;
  onRefreshLaw: (citation: StoredLawCitation, now: LawItem) => Promise<void>;
}) {
  const [body, setBody] = useState(response?.body ?? '');
  const [skipped, setSkipped] = useState(response?.skipped ?? false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rehydrate once the pack loads. Keyed on the stored value rather than on
  // every render, so it does not stamp over what is being typed.
  useEffect(() => {
    if (response) {
      setBody(response.body);
      setSkipped(response.skipped);
    }
  }, [response?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function change(next: string) {
    setBody(next);
    if (timer.current) clearTimeout(timer.current);
    // Autosave on a debounce as well as on blur. No save button and no
    // unsaved-changes modal: a document being written is not a form.
    timer.current = setTimeout(() => void onPersist(section.id, next, false), 800);
  }

  return (
    <section className={styles.enquiry}>
      <p className={styles.enquiryLabel}>Line of enquiry</p>
      <h2 className={styles.prompt}>{section.prompt}</h2>

      {/* The teaching layer — why a board or auditor asks this. It is what
          makes the pack worth more than a blank document with headings. */}
      <p className={styles.why}>{section.why}</p>

      {section.regulatoryReference ? (
        <p className={styles.enquiryLabel}>{section.regulatoryReference}</p>
      ) : null}

      {facts.length > 0 || absent.length > 0 ? (
        <div className={styles.factBlock}>
          {facts.map((fact) => (
            <div key={fact.key} className={styles.factRow}>
              <span className={styles.factLabel}>{fact.label}</span>
              {/* A labelled block, never interpolated into a sentence. A
                  sentence characterises what it contains; a row does not. */}
              <span className={styles.factValue}>
                {fact.value}
                {fact.unit ? ` ${fact.unit}` : ''}
              </span>
              <Freshness
                asAt={fact.asAt}
                {...(fact.expectedCadenceDays !== undefined
                  ? { expectedCadenceDays: fact.expectedCadenceDays }
                  : {})}
              />
              <span className={styles.factLabel}>{fact.sourceName}</span>
            </div>
          ))}
          {absent.map((fact) => (
            <div key={fact.key} className={styles.factRow}>
              <span className={styles.factLabel}>{fact.label}</span>
              {/* Absence as a fact, in the same block rather than omitted. */}
              <span className={styles.factAbsent}>Not available as at this date</span>
            </div>
          ))}
        </div>
      ) : null}

      {section.acceptsCitations ? (
        <div className={styles.citations}>
          <p className={styles.enquiryLabel}>
            Precedent cited from the register ({citations.length})
          </p>
          {citations.length === 0 ? (
            <p className={styles.citationsEmpty}>
              Nothing cited yet. On a register entry, use <strong>Cite in a pack</strong> on any
              fact to bring it here with its source attached.
            </p>
          ) : (
            citations.map((citation) => (
              <div key={citation.id} className={styles.factRow}>
                <span className={styles.factLabel}>
                  {citation.entityName} — {citation.fact.label}
                </span>
                <span className={styles.factValue}>
                  {citation.fact.value}
                  {citation.fact.unit ? ` ${citation.fact.unit}` : ''}
                </span>
                <Freshness asAt={citation.fact.asAt} />
                <button
                  type="button"
                  className={styles.skip}
                  onClick={() => void onUncite(citation.id)}
                >
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}

      {section.acceptsCitations ? (
        <div className={styles.citations}>
          <p className={styles.enquiryLabel}>
            Law and rulings cited ({lawCitations.length})
          </p>
          {lawCitations.length === 0 ? (
            <p className={styles.citationsEmpty}>
              Nothing cited yet. In Law and rulings, use <strong>Cite in a pack</strong> on a
              section, ruling or case to bring it here with its source attached.
            </p>
          ) : (
            lawCitations.map((citation) => {
              const change = lawChange(citation, lawCurrent);
              return (
                <div key={citation.id} className={styles.lawRow}>
                  <div className={styles.factRow}>
                    <span className={styles.factLabel}>{citation.item.citation}</span>
                    <LawStanding standing={citation.item.standing} />
                    <button
                      type="button"
                      className={styles.skip}
                      onClick={() => void onUnciteLaw(citation.id)}
                      aria-label={`Remove ${citation.item.title}`}
                    >
                      Remove
                    </button>
                  </div>
                  {change ? (
                    <div className={styles.lawChange} role="status">
                      <span>
                        <strong>Changed since you cited it.</strong> {change.line}
                      </span>
                      {change.kind === 'standing' ? (
                        <button
                          type="button"
                          className={styles.skip}
                          onClick={() => void onRefreshLaw(citation, change.now)}
                        >
                          Use the current standing
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {section.acceptsFindings ? (
        <div className={styles.citations}>
          <p className={styles.enquiryLabel}>
            Findings cited from the Brief ({findingCitations.length})
          </p>
          {findingCitations.length === 0 ? (
            <p className={styles.citationsEmpty}>
              Nothing cited yet. On the Brief or a past edition, use <strong>Cite in a pack</strong>{' '}
              on a finding to bring it here with its figures and source attached.
            </p>
          ) : (
            findingCitations.map((citation) => (
              <div key={citation.id} className={styles.factRow}>
                <span className={styles.factLabel}>{citation.finding.headline}</span>
                <span className={styles.factLabel}>Brief of {citation.briefDate}</span>
                <button
                  type="button"
                  className={styles.skip}
                  onClick={() => void onUnciteFinding(citation.id)}
                  aria-label={`Remove ${citation.finding.headline}`}
                >
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* The prompt above is the label, so the field carries it via aria-label
          rather than being wrapped in a second, visually-empty one. */}
      <textarea
        className={styles.textarea}
        value={body}
        onChange={(event) => change(event.target.value)}
        onBlur={() => void onPersist(section.id, body, skipped)}
        aria-label={section.prompt}
        disabled={skipped}
      />

      <div className={styles.enquiryActions}>
        <button
          type="button"
          className={`${styles.skip} ${skipped ? styles.skipped : ''}`}
          onClick={() => {
            const next = !skipped;
            setSkipped(next);
            void onPersist(section.id, body, next);
          }}
        >
          {skipped ? 'Skipped — address this instead' : 'Skip this'}
        </button>
        {skipped ? (
          <span className={styles.saved}>
            Will appear in the export as &ldquo;Not addressed&rdquo;
          </span>
        ) : null}
      </div>
    </section>
  );
}

function Toolbar({
  pack,
  template,
  responses,
  facts,
  absent,
  factsFetchedAt,
  identity,
  informationNotice,
  citations,
  findingCitations,
  lawCitations,
  lawCurrent,
  onExport,
}: {
  pack: StoredPack;
  template: PrepareTemplate;
  responses: Map<string, StoredResponse>;
  facts: Fact[];
  absent: AbsentFact[];
  factsFetchedAt: string;
  identity: CompanyIdentity | null;
  informationNotice: string;
  citations: StoredCitation[];
  findingCitations: StoredFindingCitation[];
  lawCitations: StoredLawCitation[];
  lawCurrent: ReadonlyMap<string, LawItem> | null;
  onExport?: () => Promise<void>;
}) {
  // Counted, never described: no argument goes with it. A count that fails is
  // a missing row; it must not interrupt an export.
  function countExport() {
    onExport?.().catch(() => {});
  }

  function download(filename: string, contents: string, type: string) {
    // A blob and an object URL. The bytes never leave the browser — there is
    // no upload step and no server round trip, which is the point.
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportMarkdown() {
    const markdown = composePack({
      pack,
      template,
      responses,
      facts,
      absent,
      identity,
      informationNotice,
      factsFetchedAt,
      citations,
      findingCitations,
      lawCitations,
      lawCurrent,
      now: new Date(),
    });

    download(`${pack.templateSlug}-${pack.id.slice(0, 8)}.md`, markdown, 'text/markdown');
    countExport();
  }

  async function downloadWorkingCopy() {
    const copy = await exportWorkingCopy(pack.id);
    download(
      `${pack.templateSlug}-working-copy-${pack.id.slice(0, 8)}.json`,
      JSON.stringify(copy, null, 2),
      'application/json',
    );
  }

  async function importFile(file: File) {
    const copy = JSON.parse(await file.text()) as WorkingCopy;
    // A new id, always. Importing over an existing pack is how someone loses an
    // afternoon's writing to a file they thought was newer.
    const id = await importWorkingCopy(copy, crypto.randomUUID());
    window.location.search = `?pack=${id}`;
  }

  return (
    <div className={styles.toolbar}>
      <button type="button" className={styles.action} onClick={exportMarkdown}>
        Export markdown
      </button>
      <button
        type="button"
        className={`${styles.action} ${styles.secondary}`}
        onClick={() => {
          window.print();
          countExport();
        }}
      >
        Print or save as PDF
      </button>
      <button
        type="button"
        className={`${styles.action} ${styles.secondary}`}
        onClick={() => void downloadWorkingCopy()}
      >
        Download working copy
      </button>
      <label className={`${styles.action} ${styles.secondary}`}>
        Import working copy
        <input
          type="file"
          accept="application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importFile(file);
          }}
        />
      </label>
    </div>
  );
}
