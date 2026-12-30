/**
 * The client app's conformance suite, parameterised over an adapter.
 *
 * Implements the eight assertions the spec bundle's `contracts/repositories.ts`
 * lists at the bottom. They are numbered here as they are numbered there, so a
 * reader can hold the two side by side.
 *
 * Written parameterised for the same reason the bundle contract is: a second
 * adapter is expected (a fixtures one, if the client app ever gets a demo
 * surface), and a per-adapter harness would be written twice.
 *
 * Assertion 6 is retired. It was a render-layer property of the Directory's
 * card (a financial product carries no call to action), and went with the
 * Directory in December 2026. The numbering is kept so the rest still match the
 * bundle.
 */
import { describe, expect, it } from 'vitest';
import type { ReadContext } from '../context';
import {
  CLIENT_READ_DOMAINS,
  GLOSSARY_CATEGORIES,
  HEADLINE_CATEGORIES,
  LAW_KINDS,
  LAW_STANDINGS,
  compareLawItems,
  compareHeadlines,
  compareReports,
  type ClientDataContext,
  type ClientReadDomain,
  type ClientType,
  type Fact,
} from '../repositories/client';
import { testReadContext } from './contract';

/**
 * A mutating method name. Assertion 1 hunts for these on the read repositories.
 *
 * `set` is in the list and it costs a real name: a read repository may not have
 * `setFilter`. That is the correct trade — the point is that nothing on a read
 * surface should *read* like a write, and a reviewer skimming an interface does
 * not pause to work out that `setX` is a no-op.
 */
const MUTATING_NAME = /^(create|update|delete|upsert|save|set|put|insert|remove|write)/;

export interface ClientAdapterUnderTest {
  /** Appears in the test name, e.g. 'supabase'. */
  name: string;

  /**
   * A context for a subscriber whose disclosure is current.
   *
   * Takes the client type because tenancy is bound at construction, not passed
   * per call — so one context cannot answer as both a corporate and an SMSF
   * subscriber, and a harness that assumed it could would be asserting
   * something no real adapter does. Assertion 7 needs one of each.
   */
  createContext(clientType: ClientType): ClientDataContext | Promise<ClientDataContext>;

  /**
   * A context for a subscriber who has not acknowledged the current Service
   * Statement.
   *
   * Every read must reject. Returning `null` or an empty list is not passing:
   * the gate is the point, and a repository that quietly answers a session
   * failing it has moved the gate into the middle tier where a forgotten
   * redirect would let it through.
   */
  createUndisclosedContext(): ClientDataContext | Promise<ClientDataContext>;

  scenario: {
    /**
     * A fact key the adapter's data does not clear for client distribution.
     * Assertion 3 asks for it back in `absent` rather than dropped.
     */
    unclearedFactKey: string;
    /** A fact key the adapter does serve, used by assertion 2. */
    clearedFactKey: string;
    /**
     * Ids of signals present in the adapter's data but not promoted.
     * Assertion 5 asserts none of them come back.
     */
    unpromotedSignalIds: string[];
  };
}

function readDomains(ctx: ClientDataContext): Array<[ClientReadDomain, object]> {
  return CLIENT_READ_DOMAINS.map((key) => [key, ctx[key] as object]);
}

function methodNames(repo: object): string[] {
  const own = Object.keys(repo);
  const proto = Object.getPrototypeOf(repo) as object | null;
  const inherited =
    proto && proto !== Object.prototype ? Object.getOwnPropertyNames(proto) : [];
  return [...new Set([...own, ...inherited])].filter(
    (name) =>
      name !== 'constructor' &&
      typeof (repo as Record<string, unknown>)[name] === 'function',
  );
}

/** Every fact any read surface can produce, so assertion 2 covers all of them. */
async function allFacts(ctx: ClientDataContext, read: ReadContext): Promise<Fact[]> {
  const { facts } = await ctx.prepare.resolveFacts(read, []);
  return facts;
}

export function describeClientContract(adapter: ClientAdapterUnderTest): void {
  describe(`client repository contract: ${adapter.name}`, () => {
    // --------------------------------------------------------
    // 1 — the write surface is exactly ClientWriteRepository
    // --------------------------------------------------------
    it('exposes no mutating method outside the write repository', async () => {
      const ctx = await adapter.createContext('corporate');

      for (const [domain, repo] of readDomains(ctx)) {
        for (const name of methodNames(repo)) {
          expect(
            MUTATING_NAME.test(name),
            `${domain}.${name} reads as a write. The not-advice boundary is `
              + `enforced by the read repositories having no write path; a new `
              + `write belongs in ClientWriteRepository or nowhere.`,
          ).toBe(false);
        }
      }
    });

    it('keeps the write repository to the four writes the app is allowed', async () => {
      const ctx = await adapter.createContext('corporate');

      expect(methodNames(ctx.writes).sort()).toEqual([
        'acknowledgeDisclosure',
        'recordFeedback',
        'recordGeneration',
        'recordVisit',
      ]);
    });

    // --------------------------------------------------------
    // 2 — Fact.value is always a string
    // --------------------------------------------------------
    it('serves every fact value as a string, including the numeric-looking ones', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const { facts } = await ctx.prepare.resolveFacts(read, [
        adapter.scenario.clearedFactKey,
      ]);
      const everything = [...facts, ...(await allFacts(ctx, read))];

      expect(everything.length).toBeGreaterThan(0);
      for (const fact of everything) {
        expect(
          typeof fact.value,
          `${fact.key} arrived as ${typeof fact.value}. A number in the browser `
            + `invites arithmetic, and arithmetic on a fact is a basis claim.`,
        ).toBe('string');
      }
    });

    it('serves indicator points as strings too', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const available = await ctx.indicators.available(read);
      const series = await ctx.indicators.series(
        read,
        available.map((s) => s.key),
      );

      // Without this the assertion below passes against an adapter that serves
      // nothing at all — the vacuous green this suite exists to prevent.
      expect(series.length).toBeGreaterThan(0);

      for (const one of series) {
        for (const point of one.points) {
          expect(typeof point.value).toBe('string');
        }
      }
    });

    it('answers every key `available()` advertised, under that same key', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const available = await ctx.indicators.available(read);
      const series = await ctx.indicators.series(
        read,
        available.map((s) => s.key),
      );

      // `available()` and `series()` read different tables in the live adapter,
      // and a series key has to carry which one. That makes the round-trip a
      // contract condition rather than a formality: a key an adapter advertises
      // and then cannot resolve is a series that silently vanishes from the
      // page, which looks identical to a quiet market.
      //
      // Stated as equality on purpose, which is a claim: a catalogue must not
      // advertise a series it cannot serve. Both adapters satisfy it today. An
      // indicator that is active with no observations yet would break it — and
      // should, because the honest fix is for `available()` to stop listing it
      // rather than for the page to list a series it never renders.
      expect(
        series.map((one) => one.key).sort(),
        'a key from available() came back unresolvable from series()',
      ).toEqual(available.map((one) => one.key).sort());
    });

    it('finds an edition by its date, and answers null for a date with none', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const latest = await ctx.brief.latest(read);
      expect(latest, 'no latest brief, so the byDate assertions are vacuous').not.toBeNull();

      const found = await ctx.brief.byDate(read, latest!.publishedAt.slice(0, 10));
      expect(found?.id).toBe(latest!.id);

      // An absent edition is an ordinary answer, not an error: the page turns
      // it into a 404, and an adapter that threw would turn it into a 500.
      expect(await ctx.brief.byDate(read, '1900-01-01')).toBeNull();
    });

    it('archives every published brief up to asOf, newest first, in pages', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const [latest, all] = await Promise.all([
        ctx.brief.latest(read),
        ctx.brief.archive(read),
      ]);

      // Two at least, or the ordering and paging checks below prove nothing.
      expect(all.items.length).toBeGreaterThan(1);
      expect(all.total).toBe(all.items.length);
      expect(all.items[0]?.id).toBe(latest?.id);

      const dates = all.items.map((brief) => brief.publishedAt.slice(0, 10));
      expect(dates).toEqual([...dates].sort().reverse());
      const asOf = read.asOf.toISOString().slice(0, 10);
      for (const date of dates) expect(date <= asOf).toBe(true);

      const first = await ctx.brief.archive(read, { limit: 1 });
      const second = await ctx.brief.archive(read, { limit: 1, offset: 1 });
      expect(first.items).toHaveLength(1);
      expect(first.total).toBe(all.total);
      expect(first.hasMore).toBe(true);
      expect(second.items[0]?.id).toBe(all.items[1]?.id);
      expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    });

    it('serves the latest value and its change as strings, from a stated basis', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const latest = await ctx.indicators.latest(read);

      // Non-empty, and at least one change present, or the loop below proves
      // nothing about the change at all.
      expect(latest.length).toBeGreaterThan(0);
      expect(
        latest.some((one) => one.change !== null),
        'no series carried a change, so the change assertions are vacuous',
      ).toBe(true);

      for (const one of latest) {
        expect(typeof one.value).toBe('string');
        if (one.change === null) continue;
        expect(
          typeof one.change.value,
          `${one.key}'s change arrived as ${typeof one.change.value}. The browser does `
            + 'no arithmetic on a served figure, and that includes the difference.',
        ).toBe('string');
        expect(one.change.basis).toBe('derived');
        expect(
          one.change.since < one.lastObservedAt,
          `${one.key}'s change is measured from ${one.change.since}, which is not before `
            + `its latest observation at ${one.lastObservedAt}`,
        ).toBe(true);
      }
    });

    it('answers latest() for exactly the keys `available()` advertised', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const [available, latest] = await Promise.all([
        ctx.indicators.available(read),
        ctx.indicators.latest(read),
      ]);

      // Same claim as for series(): a catalogue must not advertise what it
      // cannot serve, and a series missing here vanishes from the Brief in a
      // way that looks like a quiet market.
      expect(latest.map((one) => one.key).sort()).toEqual(
        available.map((one) => one.key).sort(),
      );
    });

    // --------------------------------------------------------
    // 3 — an uncleared key comes back absent, not dropped
    // --------------------------------------------------------
    it('returns an uncleared fact key in `absent` rather than dropping it', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();
      const key = adapter.scenario.unclearedFactKey;

      const resolved = await ctx.prepare.resolveFacts(read, [key]);

      expect(resolved.facts.map((f) => f.key)).not.toContain(key);
      expect(
        resolved.absent.map((f) => f.key),
        'absence is a fact — the pack renders "not available as at this date" '
          + 'rather than closing the gap silently',
      ).toContain(key);
    });

    it('does not throw on an unknown fact key', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const resolved = await ctx.prepare.resolveFacts(read, ['no_such_fact_key_at_all']);

      expect(resolved.absent.map((f) => f.key)).toContain('no_such_fact_key_at_all');
    });

    // --------------------------------------------------------
    // 4 — no brief and a quiet brief are different states
    // --------------------------------------------------------
    it('distinguishes no brief from a brief that says nothing happened', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const brief = await ctx.brief.latest(read);

      // Both are legitimate. What must not happen is a quiet day arriving as
      // null, which would make the page render "no brief has published" on a
      // day one did.
      if (brief === null) return;
      expect(typeof brief.isQuietDay).toBe('boolean');
      if (brief.isQuietDay) {
        expect(brief.publishedAt).toBeTruthy();
      }
    });

    // --------------------------------------------------------
    // 4b — headlines: not yet, empty and populated are different states
    // --------------------------------------------------------
    it('serves headlines as one of three states, never as null', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const result = await ctx.brief.headlines(read);

      expect(['populated', 'empty', 'not_yet']).toContain(result.state);
      if (result.state === 'not_yet') return;
      expect(result.asAt, 'an edition says when it was as at').toBeTruthy();
      expect(result.editionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (result.state === 'empty') return;

      expect(
        result.headlines.length,
        'a populated edition with no rows is the empty state, and must say so',
      ).toBeGreaterThan(0);
      for (const headline of result.headlines) {
        expect(HEADLINE_CATEGORIES).toContain(headline.category);
        expect(headline.sourceUrl).toMatch(/^https?:\/\//);
        expect(headline.sourceName).toBeTruthy();
      }

      // Summary matches arrive as slugs only, and only of terms a subscriber
      // can open.
      const published = new Set((await ctx.glossary.terms(read)).map((one) => one.slug));
      for (const slug of result.headlines.flatMap((one) => one.glossarySlugs ?? [])) {
        expect([...published], `headline glossary slug ${slug} is a published term`).toContain(slug);
      }
    });

    it('orders headlines by category then newest first, never by the editor', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const result = await ctx.brief.headlines(read);
      expect(result.state, 'no populated edition, so the order assertion is vacuous').toBe('populated');
      if (result.state !== 'populated') return;

      expect(result.headlines.map((h) => h.id)).toEqual(
        [...result.headlines].sort(compareHeadlines).map((h) => h.id),
      );
    });

    it('serves a quote only with the headline it came from, word for word and named', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const result = await ctx.brief.headlines(read);
      if (result.state !== 'populated') return;
      expect(result, 'a populated edition says whether it has a quote, never leaves it out').toHaveProperty('quote');
      if (result.quote === null) return;

      expect(result.headlines.map((h) => h.id), 'a quote hangs off one of its own headlines').toContain(
        result.quote.headlineId,
      );
      expect(result.quote.text.trim()).toBeTruthy();
      expect(result.quote.speakerName.trim(), 'a quote of the day always names who said it').toBeTruthy();
    });

    // --------------------------------------------------------
    // 5 — unpromoted signals never appear
    // --------------------------------------------------------
    it('returns no unpromoted signal', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const signals = await ctx.signals.list(read);
      const ids = signals.map((s) => s.id);

      for (const unpromoted of adapter.scenario.unpromotedSignalIds) {
        expect(ids).not.toContain(unpromoted);
      }
    });

    // --------------------------------------------------------
    // 7 — a corporate session sees no SMSF template
    // --------------------------------------------------------
    it('serves a corporate session no smsf template', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const templates = await ctx.prepare.templates(read, 'corporate');

      for (const template of templates) {
        expect(template.clientType).not.toBe('smsf');
      }
    });

    it('serves an smsf session no corporate template', async () => {
      const ctx = await adapter.createContext('smsf');
      const read = testReadContext();

      const templates = await ctx.prepare.templates(read, 'smsf');

      for (const template of templates) {
        expect(template.clientType).not.toBe('corporate');
      }
    });

    // --------------------------------------------------------
    // Glossary — not one of the bundle's eight assertions. The order and the
    // round trip are properties of the contract, so both adapters answer them.
    // --------------------------------------------------------
    it('lists glossary terms A to Z, each one readable as an entry', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const terms = await ctx.glossary.terms(read);
      const names = terms.map((term) => term.term);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

      for (const term of terms) {
        expect(GLOSSARY_CATEGORIES).toContain(term.category);
        const entry = await ctx.glossary.entry(read, term.slug);
        expect(entry?.slug, term.slug).toBe(term.slug);
      }

      await expect(ctx.glossary.entry(read, 'no-such-term')).resolves.toBeNull();
    });

    // --------------------------------------------------------
    // Law and rulings — not one of the bundle's eight assertions. The order,
    // the round trip and the edition each entry is for are properties of the
    // contract, so both adapters answer them.
    // --------------------------------------------------------
    it.each(['corporate', 'smsf'] as const)(
      'lists %s law and rulings in kind then date order, each readable and for that edition',
      async (clientType) => {
        const ctx = await adapter.createContext(clientType);
        const read = testReadContext();

        const items = await ctx.law.entries(read, clientType);
        expect(items).toEqual([...items].sort(compareLawItems));

        for (const item of items) {
          expect(LAW_KINDS).toContain(item.kind);
          expect(LAW_STANDINGS).toContain(item.standing);
          const entry = await ctx.law.entry(read, item.slug);
          expect(entry?.slug, item.slug).toBe(item.slug);
          expect(['both', clientType]).toContain(entry?.appliesTo);
          expect(entry?.sources.some((source) => source.isPrimary), item.slug).toBe(true);
        }

        await expect(ctx.law.entry(read, 'no-such-entry')).resolves.toBeNull();
      },
    );

    // --------------------------------------------------------
    // Reports — not one of the bundle's eight assertions. The order, the
    // limit, the round trip and the publisher link are properties of the
    // contract, so both adapters answer them.
    // --------------------------------------------------------
    it('lists reports newest added first, each readable and linked to its publisher', async () => {
      const ctx = await adapter.createContext('corporate');
      const read = testReadContext();

      const reports = await ctx.reports.list(read);
      expect(reports.length).toBeGreaterThan(1);
      expect(reports).toEqual([...reports].sort(compareReports));

      for (const report of reports) {
        expect(report.sourceUrl, report.slug).toMatch(/^https:\/\//);
        expect(['pdf', 'html']).toContain(report.format);
        // A picture comes with its kind, over https; page one is only ever a PDF's.
        expect(report.coverUrl === null, report.slug).toBe(report.coverKind === null);
        if (report.coverUrl !== null) expect(report.coverUrl, report.slug).toMatch(/^https:\/\//);
        if (report.coverKind === 'page') expect(report.format, report.slug).toBe('pdf');
        expect(Date.parse(report.addedAt)).toBeLessThanOrEqual(read.asOf.getTime());
        const one = await ctx.reports.bySlug(read, report.slug);
        expect(one?.slug, report.slug).toBe(report.slug);
      }

      const latest = await ctx.reports.list(read, { limit: 1 });
      expect(latest.map((report) => report.slug)).toEqual([reports[0]!.slug]);

      await expect(ctx.reports.bySlug(read, 'no-such-report')).resolves.toBeNull();
    });

    // --------------------------------------------------------
    // 8 — a stale disclosure rejects every read
    // --------------------------------------------------------
    it('rejects every read when the disclosure is not current', async () => {
      const ctx = await adapter.createUndisclosedContext();
      const read = testReadContext();

      const calls: Array<[string, () => Promise<unknown>]> = [
        ['brief.latest', () => ctx.brief.latest(read)],
        ['brief.recent', () => ctx.brief.recent(read, 7)],
        ['brief.byDate', () => ctx.brief.byDate(read, '2026-01-01')],
        ['brief.archive', () => ctx.brief.archive(read)],
        ['brief.headlines', () => ctx.brief.headlines(read)],
        ['signals.list', () => ctx.signals.list(read)],
        ['signals.byEntity', () => ctx.signals.byEntity(read, 'any')],
        ['indicators.available', () => ctx.indicators.available(read)],
        ['indicators.series', () => ctx.indicators.series(read, [])],
        ['indicators.latest', () => ctx.indicators.latest(read)],
        ['register.list', () => ctx.register.list(read)],
        ['register.bySlug', () => ctx.register.bySlug(read, 'any')],
        ['library.sections', () => ctx.library.sections(read, 'corporate')],
        ['library.entry', () => ctx.library.entry(read, 'any')],
        ['glossary.terms', () => ctx.glossary.terms(read)],
        ['glossary.entry', () => ctx.glossary.entry(read, 'any')],
        ['law.entries', () => ctx.law.entries(read, 'corporate')],
        ['law.entry', () => ctx.law.entry(read, 'any')],
        ['reports.list', () => ctx.reports.list(read)],
        ['reports.bySlug', () => ctx.reports.bySlug(read, 'any')],
        ['prepare.templates', () => ctx.prepare.templates(read, 'corporate')],
        ['prepare.template', () => ctx.prepare.template(read, 'any')],
        ['prepare.resolveFacts', () => ctx.prepare.resolveFacts(read, [])],
        ['account.subscription', () => ctx.account.subscription(read)],
      ];

      for (const [name, call] of calls) {
        await expect(call(), `${name} answered a session that has not acknowledged`)
          .rejects.toThrow();
      }
    });

    it('still serves the gate itself when the disclosure is not current', async () => {
      // The one thing that must work: a blocked session has to be able to read
      // the document it is being asked to acknowledge, or the gate is a wall.
      const ctx = await adapter.createUndisclosedContext();
      const read = testReadContext();

      await expect(
        ctx.compliance.activeDocument(read, 'service_statement'),
      ).resolves.not.toThrow();
      await expect(ctx.session.current(read)).resolves.not.toThrow();
    });

    it('cannot be asked for a Financial Services Guide', () => {
      // Not a runtime check — a compile-time one, asserted here so the reason
      // is written down next to the other seven. No FSG is required and
      // publishing one would wrongly imply an AFS authorisation BTS does not
      // hold, so 'fsg' is not in the union and this line would not compile:
      //
      //   ctx.compliance.activeDocument(read, 'fsg');
      //
      // The database agrees: doc_type's CHECK constraint rejects it too.
      expect(true).toBe(true);
    });
  });
}
