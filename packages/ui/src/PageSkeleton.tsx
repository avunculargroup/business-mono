import styles from './PageSkeleton.module.css';

export type SkeletonVariant = 'table' | 'detail' | 'cards' | 'feed' | 'article' | 'form';

interface PageSkeletonProps {
  /** Shape of the placeholder — match it to the page that's loading. */
  variant?: SkeletonVariant;
  /** Toolbar (title + action) placeholder. Used by `table` and `cards`. */
  hasToolbar?: boolean;
  /** Header bar placeholder (back link + title). Used by `detail`. */
  hasHeader?: boolean;
  /** Row count for `table`, field count for `detail` and `form`. */
  rows?: number;
  /** Tile count for `cards`, item count for `feed`. */
  cards?: number;
}

// Fixed widths, so the server and the browser draw the same markup.
const LINE_WIDTHS = [94, 88, 91, 64, 97, 82, 90, 58, 92, 86, 76];

function Lines({ widths }: { widths: number[] }) {
  return (
    <div className={styles.lines}>
      {widths.map((width, i) => (
        <div key={i} className={styles.line} style={{ width: `${width}%` }} />
      ))}
    </div>
  );
}

function Toolbar() {
  return (
    <div className={styles.toolbar} data-testid="skeleton-toolbar">
      <div className={styles.titleBlock} />
      <div className={styles.buttonBlock} />
    </div>
  );
}

/**
 * What a page looks like while the server is still answering.
 *
 * Grey blocks only, laid out on the same boxes as the real page so nothing
 * moves when it lands. The blocks pulse together, gently, and the whole shape
 * waits 120 ms before it shows, so a page that arrives quickly never flashes a
 * skeleton on its way in.
 */
export function PageSkeleton({
  variant = 'table',
  hasToolbar = true,
  hasHeader = true,
  rows,
  cards = 6,
}: PageSkeletonProps) {
  const root = {
    className: styles.page,
    role: 'status',
    'aria-label': 'Loading',
    'aria-busy': true,
    'data-variant': variant,
  } as const;

  if (variant === 'detail') {
    return (
      <div {...root}>
        {hasHeader && (
          <div className={styles.header} data-testid="skeleton-header">
            <div className={styles.headerBack} />
            <div className={styles.headerTitle} />
          </div>
        )}
        <div className={styles.detail}>
          <aside className={styles.profile}>
            {Array.from({ length: rows ?? 6 }).map((_, i) => (
              <div key={i} className={styles.field} data-testid="skeleton-field">
                <div className={styles.fieldLabel} />
                <div className={styles.fieldValue} />
              </div>
            ))}
          </aside>
          <div className={styles.detailMain}>
            <div className={styles.sectionTitle} />
            {[0, 1, 2].map((i) => (
              <div key={i} className={styles.card}>
                <Lines widths={LINE_WIDTHS.slice(i * 3, i * 3 + 2)} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <div {...root}>
        {hasToolbar && <Toolbar />}
        <div className={styles.cards}>
          {Array.from({ length: cards }).map((_, i) => (
            <div key={i} className={styles.cardTile} data-testid="skeleton-card">
              <div className={styles.cardTileTitle} />
              <div className={styles.cardTileLine} />
              <div className={styles.cardTileLineShort} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'feed') {
    return (
      <div {...root}>
        <div className={styles.feed}>
          {Array.from({ length: cards }).map((_, i) => (
            <div key={i} className={styles.feedItem} data-testid="skeleton-feed-item">
              <div className={styles.feedTitle} style={{ width: `${[56, 64, 48, 60, 52][i % 5]}%` }} />
              <Lines widths={[LINE_WIDTHS[i % LINE_WIDTHS.length], 72]} />
              <div className={styles.feedMeta} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'article') {
    return (
      <div {...root}>
        <div className={styles.article}>
          <div className={styles.articleEyebrow} />
          <div className={styles.articleTitle} />
          {[0, 1, 2].map((p) => (
            <div key={p} data-testid="skeleton-paragraph">
              <Lines widths={LINE_WIDTHS.slice(p * 3, p * 3 + 4)} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'form') {
    return (
      <div {...root}>
        <div className={styles.form}>
          {Array.from({ length: rows ?? 4 }).map((_, i) => (
            <div key={i} className={styles.field} data-testid="skeleton-field">
              <div className={styles.fieldLabel} />
              <div className={styles.input} />
            </div>
          ))}
          <div className={styles.formActions}>
            <div className={styles.buttonBlock} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div {...root}>
      {hasToolbar && <Toolbar />}
      <div className={styles.content}>
        {Array.from({ length: rows ?? 6 }).map((_, i) => (
          <div key={i} className={styles.row} data-testid="skeleton-row">
            <div className={`${styles.cell} ${styles.cellPrimary}`} />
            <div className={`${styles.cell} ${styles.cellSecondary}`} />
            <div className={`${styles.cell} ${styles.cellMeta}`} />
            <div className={`${styles.cell} ${styles.cellMeta}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
