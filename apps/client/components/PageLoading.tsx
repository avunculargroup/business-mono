import styles from './PageLoading.module.css';

/**
 * What a page looks like while the server is still answering.
 *
 * Shown by the `loading.tsx` files in `app/(app)`. Next.js prefetches a
 * loading boundary with each link, so a tap swaps the page for this shape at
 * once rather than leaving the old page frozen until the new one arrives.
 *
 * Two shapes, matching the two kinds of page: `edition` for The Brief and a
 * past edition (gold rule, masthead, numbered sections with a margin rail),
 * and `page` for everything else (title, lede, rows). The blocks are grey and
 * carry no words: nothing here should read as content.
 */
export function PageLoading({ variant }: { variant: 'edition' | 'page' }) {
  return (
    <div className={styles.loading} role="status" aria-busy="true" data-variant={variant}>
      <span className={styles.visuallyHidden}>Loading</span>
      {variant === 'edition' ? <EditionShape /> : <PageShape />}
    </div>
  );
}

function EditionShape() {
  return (
    <>
      <div className={styles.masthead}>
        <div className={`${styles.block} ${styles.eyebrow}`} />
        <div className={`${styles.block} ${styles.title}`} />
        <div className={`${styles.block} ${styles.line}`} style={{ width: '72%' }} />
      </div>
      {[0, 1].map((section) => (
        <div key={section} className={styles.section}>
          <div className={styles.body}>
            <div className={`${styles.block} ${styles.label}`} />
            <Lines widths={[94, 88, 91, 64]} />
          </div>
          <div className={styles.margin}>
            <Lines widths={[90, 76]} />
          </div>
        </div>
      ))}
    </>
  );
}

function PageShape() {
  return (
    <>
      <div className={styles.header}>
        <div className={`${styles.block} ${styles.title}`} />
        <div className={`${styles.block} ${styles.line}`} style={{ width: '64%' }} />
      </div>
      <div className={styles.rows}>
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className={styles.row}>
            <div className={`${styles.block} ${styles.line}`} style={{ width: `${[38, 46, 32, 42, 36][row]}%` }} />
            <div className={`${styles.block} ${styles.line}`} style={{ width: `${[78, 70, 84, 66, 74][row]}%` }} />
          </div>
        ))}
      </div>
    </>
  );
}

/** Fixed widths, so the server and the browser draw the same markup. */
function Lines({ widths }: { widths: number[] }) {
  return (
    <div className={styles.lines}>
      {widths.map((width, index) => (
        <div key={index} className={`${styles.block} ${styles.line}`} style={{ width: `${width}%` }} />
      ))}
    </div>
  );
}
