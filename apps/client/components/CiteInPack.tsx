'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CITE_KINDS, loadCiteState, type CitationByKind, type CiteKind } from '@/lib/prepare/cite';
import type { StoredPack } from '@/lib/prepare/store';
import { placeMenu, type MenuPlacement } from '@/lib/menuPlacement';
import styles from './CiteInPack.module.css';

/**
 * **Cite in a pack**: the one menu behind the register's facts, the Brief's
 * findings and law and rulings entries. Each caller says which kind it cites,
 * how to recognise its item among stored citations, and how to build a new
 * citation for a pack; this component owns the rest.
 *
 * A client component because packs are in IndexedDB and the server has never
 * seen one.
 */
export function CiteInPack<K extends CiteKind>({
  kind,
  itemKey,
  label,
  noneTitle,
  matches,
  build,
  size = 'touch',
  prefer = 'end',
}: {
  kind: K;
  /** Changes when the item does, so the cited state is read again. */
  itemKey: string;
  /** The item's name, for the menu's accessible label: "Cite {label}". */
  label: string;
  /** The tooltip on "No pack to cite into". */
  noneTitle: string;
  /** Whether a stored citation is this item. */
  matches: (citation: CitationByKind[K]) => boolean;
  build: (pack: StoredPack) => CitationByKind[K];
  /** `touch` is a 44px target; `compact` is the register's small label. */
  size?: 'touch' | 'compact';
  /** The side the menu opens from when both have room. */
  prefer?: 'start' | 'end';
}) {
  const [packs, setPacks] = useState<StoredPack[] | null>(null);
  // pack id -> citation id
  const [cited, setCited] = useState<Map<string, string>>(new Map());
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<MenuPlacement>({ side: prefer });
  const citeRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLSpanElement>(null);

  // The latest matcher without making it an effect dependency: callers pass
  // an inline function, and itemKey already says when the item changed.
  const matchesRef = useRef(matches);
  matchesRef.current = matches;

  // Measured before paint, so the menu never shows on the wrong side first.
  // A row that wraps on a phone can put the button at either edge.
  useLayoutEffect(() => {
    if (!open) return;

    function place() {
      const anchor = citeRef.current?.getBoundingClientRect();
      const menu = menuRef.current;
      if (!anchor || !menu) return;
      setPlacement(
        placeMenu({
          anchorLeft: anchor.left,
          anchorRight: anchor.right,
          menuWidth: menu.offsetWidth,
          viewportWidth: document.documentElement.clientWidth,
          prefer,
        }),
      );
    }

    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, prefer]);

  useEffect(() => {
    let live = true;

    loadCiteState(kind)
      .then(({ packs: accepting, citations }) => {
        if (!live) return;
        // Both at once, so the button never shows "Cite in a pack" for an
        // item that is already cited.
        setPacks(accepting);
        setCited(
          new Map(
            citations
              .filter((citation) => matchesRef.current(citation))
              .map((citation) => [citation.packId, citation.id]),
          ),
        );
      })
      // IndexedDB unavailable (private browsing, blocked site data): the page
      // still reads, and only the cite action is missing, which is the right
      // thing to lose.
      .catch(() => {
        if (live) setPacks([]);
      });

    return () => {
      live = false;
    };
  }, [kind, itemKey]);

  if (packs === null) return null;

  if (packs.length === 0) {
    return (
      <span className={styles.none} title={noneTitle}>
        No pack to cite into
      </span>
    );
  }

  async function toggle(pack: StoredPack) {
    const store = CITE_KINDS[kind];
    const existing = cited.get(pack.id);

    if (existing) {
      await store.remove(existing);
      setCited((current) => {
        const next = new Map(current);
        next.delete(pack.id);
        return next;
      });
      return;
    }

    const citation = build(pack);
    await store.save(citation);
    setCited((current) => new Map(current).set(pack.id, citation.id));
  }

  return (
    <span className={styles.cite} ref={citeRef}>
      <button
        type="button"
        className={styles.button}
        data-size={size}
        onClick={() => {
          // Measure afresh on each open, from the unconstrained width.
          setPlacement({ side: prefer });
          setOpen((current) => !current);
        }}
        aria-expanded={open}
      >
        {cited.size > 0 ? `Cited in ${cited.size}` : 'Cite in a pack'}
      </button>

      {open ? (
        <span
          ref={menuRef}
          className={styles.menu}
          data-side={placement.side}
          style={
            placement.maxWidth === undefined
              ? undefined
              : { maxWidth: placement.maxWidth, minWidth: 0 }
          }
          role="group"
          aria-label={`Cite ${label}`}
        >
          {packs.map((pack) => (
            <button
              key={pack.id}
              type="button"
              className={styles.option}
              data-size={size}
              onClick={() => void toggle(pack)}
              aria-pressed={cited.has(pack.id)}
            >
              <span aria-hidden="true">{cited.has(pack.id) ? '✓ ' : ''}</span>
              {pack.title}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
