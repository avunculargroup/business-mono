import styles from './GoldBlock.module.css';

const FACES = ['front', 'right', 'back', 'left', 'top', 'bottom'] as const;

/**
 * The solid gold block: Minute's mark beside each section head.
 *
 * A block, as in the chain, built in CSS 3D and drawn without perspective so
 * it keeps the isometric look. It turns slowly on its vertical axis, and
 * stands still at the isometric angle under Reduce Motion and in print.
 *
 * It is decoration, so it is hidden from assistive technology: the heading
 * beside it reads as its own words. This is the one place Minute fills a
 * shape with gold. Elsewhere gold is a line (the current place) or an
 * underline (a fresh age, see Freshness), and never text or a figure.
 */
export function GoldBlock({ size = 24 }: { size?: number }) {
  const edge = Math.round(size * 0.6);
  return (
    <span
      className={styles.block}
      aria-hidden="true"
      data-gold-block=""
      style={{ width: size, height: size, ['--edge' as string]: `${edge}px` }}
    >
      <span className={styles.cube}>
        {FACES.map((face) => (
          <span key={face} className={`${styles.face} ${styles[face]}`} />
        ))}
      </span>
    </span>
  );
}
