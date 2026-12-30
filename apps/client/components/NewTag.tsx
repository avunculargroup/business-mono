import styles from './NewTag.module.css';

/** "New", in gold, before the title of a report added in the last two days. */
export function NewTag() {
  return <span className={styles.tag}>New</span>;
}
