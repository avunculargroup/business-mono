/**
 * What the reviewer sees beside a Library entry Charlie drafted.
 *
 * The drafting pipeline stores three JSON columns on the entry: Lex's verdict,
 * the copy check's flags and the sources as they were read. They arrive as
 * `Json`, written by another process, so this reads them defensively: a field
 * in the wrong shape is dropped, never trusted. An entry a founder typed in by
 * hand has none of the three and gets `null`, so the queue shows nothing extra.
 */

export interface DraftChecks {
  lex: {
    passes: boolean;
    rationale: string;
    flags: Array<{ quote: string; issue: string }>;
    suggestedRewrite: string | null;
  } | null;
  copyFlags: Array<{ rule: string; match: string }>;
  sources: Array<{ url: string; title: string | null; read: boolean }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function toDraftChecks(row: {
  lex_verdict?: unknown;
  copy_flags?: unknown;
  draft_sources?: unknown;
}): DraftChecks | null {
  const { lex_verdict: verdict, copy_flags: flags, draft_sources: sources } = row;
  if (verdict == null && flags == null && sources == null) return null;

  const lex = isRecord(verdict) && typeof verdict.passes === 'boolean'
    ? {
        passes: verdict.passes,
        rationale: str(verdict.rationale) ?? '',
        flags: (Array.isArray(verdict.flags) ? verdict.flags : []).flatMap((flag) =>
          isRecord(flag) && str(flag.quote) !== null
            ? [{ quote: str(flag.quote)!, issue: str(flag.issue) ?? '' }]
            : [],
        ),
        suggestedRewrite: str(verdict.suggested_rewrite),
      }
    : null;

  const copyFlags = (Array.isArray(flags) ? flags : []).flatMap((flag) =>
    isRecord(flag) && str(flag.rule) !== null ? [{ rule: str(flag.rule)!, match: str(flag.match) ?? '' }] : [],
  );

  const readSources = (Array.isArray(sources) ? sources : []).flatMap((source) =>
    isRecord(source) && str(source.url)?.startsWith('https://')
      ? [{ url: str(source.url)!, title: str(source.title), read: source.read === true }]
      : [],
  );

  return { lex, copyFlags, sources: readSources };
}
